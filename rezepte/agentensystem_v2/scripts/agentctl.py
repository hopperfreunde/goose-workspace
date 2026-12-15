#!/usr/bin/env python3
"""agentctl: deterministische Zustandsverwaltung fuer das Goose Agentensystem.

Alle Statuswechsel, Worktrees, Abnahmen und Merges laufen ueber dieses Skript,
damit kein Sprachmodell Buchhaltung oder Git selbst erledigen muss.
Schreibende Befehle sind nur aus dem Hauptrepository erlaubt, nie aus einem Worktree.
"""
from __future__ import annotations

import argparse
import datetime as dt
import fnmatch
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SCRIPT_DIR = Path(__file__).resolve().parent
AGENTS_DIR = SCRIPT_DIR.parent


def finde_repo() -> Path:
    """Hauptrepository: AGENTCTL_REPO, sonst aus dem aktuellen Ordner ermittelt (auch aus einem Worktree)."""
    env = os.environ.get("AGENTCTL_REPO")
    if env:
        return Path(env).resolve()
    r = subprocess.run(["git", "rev-parse", "--absolute-git-dir"], capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if r.returncode != 0:
        print("FEHLER: Kein Git Repository im aktuellen Ordner. Im Projektordner ausfuehren.")
        sys.exit(1)
    d = Path(r.stdout.strip())
    if d.parent.name == "worktrees":
        d = d.parent.parent
    return d.parent.resolve()


REPO = finde_repo()
PLAN_DIR = REPO / "plan"
LOG_DIR = PLAN_DIR / "logs"
STATE = PLAN_DIR / "state.json"
LOG = PLAN_DIR / "agentlog.jsonl"
PLAN_MD = REPO / "PLAN.md"
CONFIG_GLOBAL = AGENTS_DIR / "config.json"
CONFIG_REPO = REPO / ".goose-agents" / "config.json"
LOCK = PLAN_DIR / ".lock"

DEFAULT_CONFIG = {
    "worktree_root": "../{repo_name}.wt",
    "setup_befehl": None,
    "integrations_abnahme": [],
    "max_parallel": 3,
    "max_versuche": 2,
    "max_revisionen": 2,
    "max_umsetzer_laeufe": 60,
    "stillstand_nach_laeufen": 4,
    "pruefer_ab_diff_zeilen": 150,
    "ausgabe_zeilen": 40,
    "befehl_timeout_sek": 900,
    "ignoriere_muster": [
        "__pycache__/*", "*/__pycache__/*", "*.pyc", ".pytest_cache/*", "node_modules/*",
        "*/node_modules/*", "dist/*", "build/*", "coverage/*", ".coverage", "*.log",
    ],
    "geschuetzte_muster": [
        "package.json", "*/package.json", "package-lock.json", "*/package-lock.json",
        "pnpm-lock.yaml", "yarn.lock", "requirements*.txt", "*/requirements*.txt",
        "pyproject.toml", "poetry.lock", "Pipfile", "Pipfile.lock", "*.csproj",
        "go.mod", "go.sum", "Cargo.toml", "Cargo.lock", ".github/*",
        "migrations/*", "*/migrations/*", ".env*",
    ],
}

ID_RE = re.compile(r"^P\d{2,3}$")
WILDCARDS = set("*?[")


# ---------------------------------------------------------------- Hilfen

def fehler(msg: str, code: int = 1) -> None:
    print(f"FEHLER: {msg}")
    sys.exit(code)


def jetzt() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


def erkenne_setup() -> str:
    for datei, befehl in (("pnpm-lock.yaml", "pnpm install --frozen-lockfile"),
                          ("yarn.lock", "yarn install --frozen-lockfile"),
                          ("package-lock.json", "npm ci")):
        if (REPO / datei).exists():
            return befehl
    return ""


def lade_config() -> dict:
    cfg = dict(DEFAULT_CONFIG)
    for pfad in (CONFIG_GLOBAL, CONFIG_REPO):  # Projektkonfiguration ueberschreibt die globale
        if pfad.exists():
            cfg.update(json.loads(pfad.read_text(encoding="utf-8-sig")))
    if cfg["setup_befehl"] is None:
        cfg["setup_befehl"] = erkenne_setup()
    return cfg


def wt_root(cfg: dict) -> Path:
    raw = cfg["worktree_root"].replace("{repo_name}", REPO.name)
    p = Path(raw)
    return (p if p.is_absolute() else (REPO / p)).resolve()


def posix(p: str) -> str:
    p = p.replace("\\", "/")
    return p[2:] if p.startswith("./") else p


def run(cmd, cwd: Path, check: bool = True, timeout: int | None = None, shell: bool = False):
    env = dict(os.environ, CI="true", GIT_TERMINAL_PROMPT="0")
    r = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8",
                       errors="replace", timeout=timeout, shell=shell, env=env)
    if check and r.returncode != 0:
        fehler(f"Befehl fehlgeschlagen ({r.returncode}): {cmd if isinstance(cmd, str) else ' '.join(cmd)}\n"
               f"{tail(r.stdout + r.stderr, 20)}")
    return r


def git(args: list[str], cwd: Path = REPO, check: bool = True):
    return run(["git", *args], cwd, check=check)


def tail(text: str, n: int) -> str:
    lines = text.rstrip().splitlines()
    return "\n".join(lines[-n:])


# ---------------------------------------------------------------- Pruefbefehle
# Abnahmekommandos laufen im Arbeitsordner des Pakets. Ein absoluter Pfad auf das
# Hauptrepository oder in einen fremden Arbeitsordner kann dort nur ins Leere zeigen:
# die Aenderungen des Pakets liegen im Arbeitsordner, nicht im Hauptordner. Solche
# Befehle werden schon beim Import abgewiesen, damit kein Umsetzer an einem Planfehler
# scheitert; am 29.11. kostete genau das drei Versuche und acht Minuten.
ABS_PFAD_RX = re.compile(r"(?<![\w./\\:-])((?:[A-Za-z]:[\\/]|/)[^\s\"'|&;<>()`]*)")
HOME_CD_RX = re.compile(r"(?:^|[;&|]\s*)cd\s+(?:~|\$HOME|\$\{HOME\})")
GRUND_ABNAHME_RX = re.compile(
    r"abnahme[_\- ]?falsch|abnahme[\s_-]*(befehl|kommando)|pruefbefehl|prüfbefehl|"
    r"pruefweg|prüfweg|testbefehl", re.I)
UMGEBUNG_RX = re.compile(
    r"command not found|not recognized as an internal or external command|"
    r"is not recognized as the name of a cmdlet|:\s*not found\b|"
    r"(?:python3?|node|npm|pnpm|yarn|go|cargo|dotnet|java)\s*:\s*(?:command )?not found", re.I)
FEHLENDE_DATEI_RX = re.compile(
    r"no such file or directory|datei nicht gefunden|cannot find the path|"
    r"cannot find (?:the )?file|can't open file|kann die datei .* nicht", re.I)
# Ein Testmodul, das im Arbeitsordner liegt, aber nicht im Suchpfad: Python sagt dann
# "No module named 'test_x'". Das ist ein Fehler des Kommandos, nicht der Arbeit.
MODUL_FEHLT_RX = re.compile(r"No module named ['\"]?([\w.]+)['\"]?")


def pfad_im_verbot(pfad: str, cfg: dict) -> str | None:
    """Nennt den verbotenen Wurzelordner, in dem der Pfad liegt, sonst None."""
    norm = pfad.replace("\\", "/").rstrip("/")
    for name, wurzel in (("Hauptrepository", str(REPO)), ("Arbeitsordner", str(wt_root(cfg)))):
        w = wurzel.replace("\\", "/").rstrip("/")
        if norm.casefold() == w.casefold() or norm.casefold().startswith(w.casefold() + "/"):
            return name
    return None


def pruefe_abnahmebefehl(b: str, cfg: dict) -> str | None:
    """Statische Pruefung eines Abnahmekommandos. Gibt den Fehlertext zurueck oder None."""
    if not isinstance(b, str) or not b.strip():
        return "abnahme enthaelt ein leeres Kommando"
    for pfad in ABS_PFAD_RX.findall(b):
        wo = pfad_im_verbot(pfad, cfg)
        if wo:
            return (f"abnahme '{b}': der absolute Pfad '{pfad}' zeigt ins {wo}. Der Befehl laeuft "
                    f"schon im Arbeitsordner des Pakets. Nutze relative Pfade, etwa "
                    f"'cd unterordner && python3 -m unittest modul -v'.")
    if HOME_CD_RX.search(b):
        return (f"abnahme '{b}': 'cd ~' ist nicht erlaubt, der Befehl laeuft schon im "
                f"Arbeitsordner des Pakets.")
    return None


def shim_befehl(befehl: str, cwd: Path) -> tuple[str, str | None]:
    """Ersetzt den Pfad des Hauptrepositorys durch den aktuellen Arbeitsordner.

    Der Befehl laeuft ohnehin in cwd; ein absolutes 'cd' auf das Hauptrepository meint
    immer «hier, im Arbeitsordner». Die Ersetzung wird protokolliert, damit nichts
    unbemerkt geschieht. Ein laengerer Pfad (/repo.wt/P08) bleibt unberuehrt.
    """
    muster = re.compile(re.escape(str(REPO)) + r"(?![\w.\-])", re.IGNORECASE)
    neu = muster.sub(lambda _m: str(cwd), befehl)
    return neu, (None if neu == befehl else f"{befehl} -> {neu}")


def modul_fehlt_im_suchpfad(text: str, cwd: Path | None) -> bool:
    """Liegt das fehlende Modul im Arbeitsordner, nur nicht im Suchpfad?

    Dann hat das Kommando den falschen Startordner, die Arbeit kann in Ordnung sein.
    Fehlt das Modul dagegen ueberall, bleibt es ein Codefehler (das Paket hat eine
    Datei nicht angelegt); art_nach_pruefung entscheidet das abschliessend."""
    if cwd is None:
        return False
    treffer = MODUL_FEHLT_RX.search(text)
    if not treffer:
        return False
    teile = [t for t in treffer.group(1).split(".") if t]
    if len(teile) > 1 and teile[-1] == "py":
        teile = teile[:-1]  # "No module named 'test_x.py'" meint die Datei test_x.py
    if not teile:
        return False
    gerade = Path(cwd).joinpath(*teile)
    if gerade.is_dir() or gerade.is_file() or gerade.with_suffix(".py").is_file():
        return True
    # Ein Name kann in mehreren Ordnern liegen. Fuer die Einordnung zaehlt nur, ob es die
    # Datei ueberhaupt gibt: dann startet das Kommando im falschen Ordner (abnahme), und
    # nicht die Arbeit des Pakets ist schuld.
    return bool(datei_ordner(Path(cwd), teile[-1] + ".py"))


def klassifiziere(befehl: str, ausgabe: str, code: int, timeout: bool = False,
                  cwd: Path | None = None) -> str:
    """Ordnet einen fehlgeschlagenen Befehl einer Ursache zu.

    umgebung: Werkzeug fehlt oder der Befehl lief in die Zeitgrenze.
    abnahme:  Der Befehl selbst passt nicht zum Arbeitsordner (fehlender Ordner,
              fehlende Datei oder ein Modul, das woanders liegt und nicht im Suchpfad).
    code:     Alles andere, also ein echter Fehler in der Arbeit des Pakets.
    """
    if timeout:
        return "umgebung"
    text = ausgabe or ""
    if code == 127 or UMGEBUNG_RX.search(text):
        return "umgebung"
    if re.search(r"cd:[^\n]*" + FEHLENDE_DATEI_RX.pattern, text, re.I):
        return "abnahme"
    if FEHLENDE_DATEI_RX.search(text):
        for wort in re.findall(r"[\w./\\-]+", befehl):
            mit_pfad = ("/" in wort or "\\" in wort) and len(wort) > 2
            if (mit_pfad or wort.lower().endswith((".py", ".js", ".mjs", ".ts", ".sh"))) and wort in text:
                return "abnahme"
    if modul_fehlt_im_suchpfad(text, cwd):
        return "abnahme"
    return "code"


SHELL_BUILTIN = {"cd", "echo", "export", "set", "unset", "true", "false", "source", ".", "alias",
                 "umask", "wait", "exit", "read", "shift", "trap", ":", "printf"}


def datei_ordner(cwd: Path, name: str) -> list[str]:
    """Alle Ordner im Arbeitsordner, in denen diese Datei liegt (ohne Bauordner, bis zwei Ebenen tief).

    Mehrere Fundstellen sind der Normalfall, sobald ein Projekt gleichnamige Testdateien in
    zwei Unterordnern hat. Deshalb liefert die Suche die Liste und ueberlaesst die Frage
    «welcher Ordner ist gemeint» dem Aufrufer, der mehr weiss (etwa die uebrigen Namen)."""
    treffer: list[str] = []
    for d, unter, dateien in os.walk(cwd):
        rel = Path(d).relative_to(cwd)
        if any(t in (".git", "node_modules", "__pycache__", "dist", "build") for t in rel.parts):
            unter[:] = []
            continue
        if len(rel.parts) >= 2:
            unter[:] = []
        if name in dateien:
            treffer.append(posix(str(rel)) or ".")
    return treffer


def finde_datei(cwd: Path, name: str) -> str | None:
    """Sucht eine Datei mit diesem Namen im Arbeitsordner (bis zwei Ebenen tief).

    Gibt den relativen Pfad nur zurueck, wenn er eindeutig ist. Damit laesst sich ein
    Abnahmekommando berichtigen, das einen falschen Ordner nennt."""
    ordner = datei_ordner(cwd, name)
    if len(ordner) != 1:
        return None
    return posix(name if ordner[0] == "." else ordner[0] + "/" + name)


def test_namen(befehl: str) -> list[str]:
    """Namen der Testdateien und -module, die ein Aufruf von unittest oder pytest laedt.

    'python3 -m unittest test_a.py test_b.py' nennt Dateien, 'python3 -m unittest paket.test_a'
    ein Modul; beide werden auf ihren letzten Namensteil gebracht. Schalter, Pfade und
    'discover' bestimmen keinen Ordner und bleiben aussen vor."""
    m = re.search(r"-m\s+(?:unittest|pytest)\s+(.*)", befehl)
    if not m:
        return []
    rest = re.split(r"&&|\|\||;|\|", m.group(1))[0]
    worte = [w for w in rest.split() if not w.startswith("-")]
    if not worte or worte[0].strip("'\"") == "discover":
        return []
    namen: list[str] = []
    for wort in worte:
        wort = wort.strip("'\"")
        if "/" in wort or "\\" in wort:
            wort = Path(wort).name
        if wort.endswith(".py"):
            wort = wort[:-3]
        teile = [t for t in wort.split(".") if t]
        if teile and teile[-1] not in namen:
            namen.append(teile[-1])
    return namen


def finde_ordner(cwd: Path, name: str) -> str | None:
    """Sucht einen Ordner mit diesem Namen im Arbeitsordner (bis zwei Ebenen tief)."""
    treffer: list[str] = []
    for d, unter, _ in os.walk(cwd):
        rel = Path(d).relative_to(cwd)
        if any(t in (".git", "node_modules", "__pycache__", "dist", "build") for t in rel.parts):
            unter[:] = []
            continue
        if len(rel.parts) >= 2:
            unter[:] = []
        for u in unter:
            if u == name:
                treffer.append(posix(str(Path(d, u).relative_to(cwd))))
                if len(treffer) > 1:
                    return None
    return treffer[0] if len(treffer) == 1 else None


def repariere_befehl(b: str, cwd: Path, dateien: list[str] | None = None) -> tuple[str, list[str]]:
    """Berichtigt ein Abnahmekommando ohne Modell.

    Drei Handgriffe, alle nachvollziehbar und im Protokoll genannt: Pfade ins Hauptrepo
    werden auf den Arbeitsordner umgeschrieben, ein fehlendes Werkzeug wird durch ein
    vorhandenes ersetzt (python -> python3, pytest -> python3 -m pytest), und ein Pfad,
    den es hier nicht gibt, wird durch den eindeutigen Fund im Arbeitsordner ersetzt.
    """
    neu, hinweis = shim_befehl(b, cwd)
    gruende = [f"Pfad auf den Arbeitsordner umgeschrieben ({hinweis})"] if hinweis else []
    worte = neu.split()
    if worte and "/" not in worte[0] and worte[0] not in SHELL_BUILTIN and not shutil.which(worte[0]):
        ersatz = ""
        if worte[0] in ("python", "py") and shutil.which("python3"):
            ersatz = "python3"
        elif worte[0] == "pytest" and shutil.which("python3"):
            ersatz = "python3 -m pytest"
        elif worte[0] == "node" and shutil.which("nodejs"):
            ersatz = "nodejs"
        if ersatz and (shutil.which(ersatz.split()[0])):
            neu = ersatz + neu[len(worte[0]):]
            gruende.append(f"Werkzeug {worte[0]} fehlt, ersetzt durch {ersatz}")
    for wort in re.findall(r"(?<![\w./\\:-])((?:\./)?[\w.-]+/[\w./\\-]+)", neu):
        blank = wort.rstrip(".,;:")
        ziel = (cwd / blank).resolve() if not Path(blank).is_absolute() else Path(blank)
        if ziel.exists():
            continue
        fund = finde_datei(cwd, Path(blank).name)
        if fund and fund != blank:
            neu = neu.replace(blank, fund, 1)
            gruende.append(f"Pfad {blank} hier nicht vorhanden, ersetzt durch {fund}")
    for ziel in re.findall(r"(?:^|&&|;|\|\|)\s*cd\s+([^\s&;|]+)", neu):
        blank = ziel.strip("\"'")
        if (cwd / blank).exists():
            continue
        fund = finde_ordner(cwd, Path(blank).name)
        if fund and fund != blank:
            neu = neu.replace("cd " + ziel, "cd " + fund, 1)
            gruende.append(f"Ordner {blank} hier nicht vorhanden, ersetzt durch {fund}")
    neu, modul_grund = modul_ordner_ergaenzen(neu, cwd, dateien)
    gruende += modul_grund
    return neu, gruende


def ordne_abnahme_an(pakete: list[dict]) -> list[str]:
    """Passt die Abnahmekommandos neuer Pakete einmal an den Aufbau des Projekts an.

    Ein Plan nennt oft «python3 -m unittest test_x.py», waehrend die Datei in einem
    Unterordner liegt. Das ist ein Fehler im Plan, nicht in der Arbeit. Er wird hier
    einmal berichtigt (mit Hinweis im Protokoll), damit kein Paket deswegen einen
    Umsetzerlauf und eine Zeitgrenze verbraucht. Was sich nicht sicher entscheiden
    laesst, bleibt unveraendert; dann greift die Berichtigung nach dem ersten Prueflauf."""
    hinweise: list[str] = []
    for p in pakete:
        alt = list(p.get("abnahme") or [])
        neu: list[str] = []
        for b in alt:
            x, warum = repariere_befehl(str(b), REPO, p.get("dateien"))
            hinweise += [f"{p['id']}: {w}" for w in warum]
            neu.append(x)
        if neu and neu != alt:
            p["abnahme"] = neu
    return hinweise


def naechster_ordner(kandidaten: set[str], dateien: list[str]) -> str:
    """Waehlt unter mehreren gleich aufgebauten Ordnern den, der zur Arbeit des Pakets gehoert.

    Ein Test gehoert dorthin, wo das Paket seine Dateien hat: derselbe Ordner, sonst ein
    Unterordner davon, sonst ein Ordner, in dem die Paketdateien liegen. Bleibt es bei
    Gleichstand oder passt keiner, wird nichts geraten und der Befehl bleibt, wie er ist."""
    paket = {posix(str(Path(d).parent)) for d in dateien if str(d).strip()}
    bewertet: list[tuple[int, str]] = []
    for k in sorted(kandidaten):
        kk = k.rstrip("/")
        if k in paket:
            rang = 0
        elif any(kk.startswith(p.rstrip("/") + "/") for p in paket if p not in ("", ".")):
            rang = 1
        elif any(p.startswith(kk + "/") for p in paket if p not in ("", ".")):
            rang = 2
        else:
            rang = 3
        bewertet.append((rang, k))
    bester = min(r for r, _ in bewertet)
    treffer = [k for r, k in bewertet if r == bester]
    return treffer[0] if len(treffer) == 1 and bester < 3 else ""


def modul_ordner_ergaenzen(befehl: str, cwd: Path, dateien: list[str] | None = None) -> tuple[str, list[str]]:
    """Ergaenzt 'cd <ordner> &&', wenn die genannten Testmodule in einem Unterordner liegen.

    'python3 -m unittest test_x' sucht test_x.py im Startordner. Liegen die Dateien in
    einem Unterordner, laeuft der Befehl dort. Der Ordner wird nur vorangestellt, wenn
    genau einer alle genannten Dateien enthaelt. Sind mehrere Ordner gleich aufgebaut
    (gleichnamige Tests in zwei Paketen), entscheidet die Dateiliste des Pakets: der Test
    gehoert zu dem Ordner, in dem die Arbeit des Pakets liegt. Bleibt es mehrdeutig, wird
    nichts geraten und der Befehl bleibt, wie er ist."""
    if re.match(r"\s*cd\s", befehl):
        return befehl, []
    namen = test_namen(befehl)
    if not namen:
        return befehl, []
    # Was im Startordner schon liegt, ist importierbar und braucht keinen Wechsel.
    offen = [n for n in namen if not (cwd / (n + ".py")).is_file() and not (cwd / n).is_dir()]
    if not offen:
        return befehl, []
    kandidaten: set[str] | None = None
    for n in offen:
        ordner = set(datei_ordner(cwd, n + ".py"))
        kandidaten = ordner if kandidaten is None else (kandidaten & ordner)
    ziel = ""
    if kandidaten and len(kandidaten) == 1:
        ziel = next(iter(kandidaten))
    elif kandidaten and dateien:
        ziel = naechster_ordner(kandidaten, dateien)
    elif len(offen) == 1 and not kandidaten:
        fund = finde_datei(cwd, offen[0] + ".py")
        if fund:
            ziel = posix(str(Path(fund).parent))
    if ziel in ("", "."):
        return befehl, []
    return f"cd {ziel} && " + befehl, [f"Testmodul {', '.join(offen)} liegt in {ziel}, cd ergaenzt"]


def teile_kette(b: str) -> list[str]:
    """Teilt eine Befehlskette an &&, ||, ; und | — aber nur ausserhalb von Anfuehrungszeichen.

    Noetig, weil ein Argument wie -c "import a; assert a.b" ein Semikolon enthaelt, das
    kein neuer Befehl ist. Ohne diese Trennung haelt die Vorabpruefung 'assert' fuer ein
    fehlendes Werkzeug und stoppt ein voellig gesundes Paket.
    """
    teile: list[str] = []
    jetzt: list[str] = []
    quote = ""
    i = 0
    while i < len(b):
        c = b[i]
        if quote:
            jetzt.append(c)
            if c == quote:
                quote = ""
            i += 1
            continue
        if c in "\"'":
            quote = c
            jetzt.append(c)
            i += 1
            continue
        if b[i:i + 2] in ("&&", "||"):
            teile.append("".join(jetzt))
            jetzt = []
            i += 2
            continue
        if c in ";|":
            teile.append("".join(jetzt))
            jetzt = []
            i += 1
            continue
        jetzt.append(c)
        i += 1
    teile.append("".join(jetzt))
    return [t for t in (x.strip() for x in teile) if t]


def pruefe_start_befehl(p: dict, cwd: Path) -> tuple[str, str]:
    """Prueft vor dem ersten Umsetzerschritt, ob die Abnahmekommandos hier laufen koennen.

    Geprueft werden nur zwei sichere Faelle: ein cd Ziel, das es im Arbeitsordner nicht
    gibt, und ein Werkzeug, das nicht installiert ist. Beides ist ein Fehler des Plans
    oder der Umgebung und darf keinen Umsetzerlauf kosten. Rueckgabe (art, text) mit
    art '' wenn alles passt."""
    if p.get("abnahme_aus"):
        return "", ""  # bereits als unbrauchbar vermerkt, der Pruefer entscheidet inhaltlich
    dateien = [posix(d) for d in p.get("dateien", [])]

    def entsteht_hier(pfad: str) -> bool:
        n = posix(pfad).lstrip("./")
        return any(fnmatch.fnmatchcase(n, m) or fnmatch.fnmatchcase(n, m.rstrip("/") + "/**")
                   for m in dateien)

    fehlend: list[str] = []
    werkzeuge: list[str] = []
    for b in p.get("abnahme", []):
        for teil in teile_kette(str(b)):
            worte = [w.strip("\"'") for w in teil.strip().split()]
            if not worte:
                continue
            if worte[0] == "cd":
                ziel = shim_befehl(worte[1], cwd)[0] if len(worte) > 1 else ""
                if not ziel or ziel == "-":
                    continue
                p_ziel = Path(ziel) if Path(ziel).is_absolute() else (cwd / ziel)
                if not p_ziel.exists() and not entsteht_hier(ziel):
                    fehlend.append(ziel)
                continue
            kopf = worte[0]
            if "/" in kopf or "\\" in kopf:
                if not (cwd / kopf).exists() and not Path(kopf).exists() and not entsteht_hier(kopf):
                    fehlend.append(kopf)
            elif kopf not in SHELL_BUILTIN and not shutil.which(kopf):
                werkzeuge.append(kopf)
    if fehlend:
        return "abnahme", "im Arbeitsordner nicht vorhanden: " + ", ".join(sorted(set(fehlend))[:5])
    if werkzeuge:
        return "umgebung", "nicht installiert: " + ", ".join(sorted(set(werkzeuge))[:5])
    return "", ""


def art_nach_pruefung(art: str, grund: str, p: dict) -> str:
    """Ein fehlender Pfad, den das Paket selbst anlegen sollte, ist ein Codefehler.

    Sonst wuerde ein Paket, das seine eigene Testdatei nicht geschrieben hat, als
    «Abnahmebefehl kaputt» durchgehen und der Fehler bliebe unentdeckt.

    Entscheidend ist, ob die Datei im Arbeitsordner liegt, nicht ob ihr Name im Fehlertext
    steht: jedes fehlgeschlagene Kommando nennt seine eigenen Dateien («Kommando
    fehlgeschlagen: python3 -m unittest test_x.py»). Frueher galt deshalb fast jeder
    Modulfehler als Codefehler, das Paket verbrauchte alle Versuche an einem falschen
    Startordner und der Lauf endete im Stillstand (Vorhaben Nr. 7, 29.11.)."""
    if art != "abnahme":
        return art
    wt = p.get("worktree")
    for d in p.get("dateien", []):
        pfad = Path(d)
        name, stamm = pfad.name, pfad.stem
        if not name:
            continue
        # Der Fehlertext nennt eine Datei der Arbeit entweder mit Endung (im Kommando) oder
        # ohne (Python: «No module named 'test_x'»). Beides zaehlt als Nennung.
        genannt = name in grund or bool(stamm and re.search(
            r"(?<![\w.])" + re.escape(stamm) + r"(?![\w])", grund))
        if not genannt:
            continue
        if wt:
            # Liegt die Datei (irgendwo) im Arbeitsordner, ist sie angelegt; nur der
            # Startordner des Kommandos passt nicht. Das ist ein Fehler des Kommandos.
            if (Path(wt) / d).is_file() or datei_ordner(Path(wt), name):
                continue
        return "code"
    return art


def atomar_schreiben(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp_")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    for _ in range(20):  # Windows: Datei kann kurz vom Dashboard geoeffnet sein
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            time.sleep(0.1)
    os.replace(tmp, path)


class Sperre:
    def __enter__(self):
        PLAN_DIR.mkdir(parents=True, exist_ok=True)
        start = time.time()
        while True:
            try:
                self.fd = os.open(str(LOCK), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                return self
            except FileExistsError:
                if time.time() - LOCK.stat().st_mtime > 120:
                    LOCK.unlink(missing_ok=True)
                elif time.time() - start > 15:
                    fehler("Zustandsdatei gesperrt (plan/.lock).")
                time.sleep(0.2)

    def __exit__(self, *exc):
        os.close(self.fd)
        LOCK.unlink(missing_ok=True)


def lade_state() -> dict:
    if not STATE.exists():
        fehler("Kein Auftrag initialisiert. Zuerst: agentctl init --auftrag <name>")
    return json.loads(STATE.read_text(encoding="utf-8"))


def speichere_state(state: dict, befehl: str, paket: str | None, ergebnis: str) -> None:
    atomar_schreiben(STATE, json.dumps(state, ensure_ascii=False, indent=2))
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"zeit": jetzt(), "befehl": befehl, "paket": paket,
                            "ergebnis": ergebnis}, ensure_ascii=False) + "\n")
    rendere(state)


def nur_orchestrator(cfg: dict) -> None:
    cwd = Path.cwd().resolve()
    root = wt_root(cfg)
    if cwd == root or root in cwd.parents:
        fehler("Schreibende Befehle sind nur aus dem Hauptrepository erlaubt.", 3)


def paket(state: dict, pid: str) -> dict:
    for p in state["pakete"]:
        if p["id"] == pid:
            return p
    fehler(f"Unbekanntes Paket {pid}")


def ist_geschuetzt(datei: str, cfg: dict) -> bool:
    return any(fnmatch.fnmatchcase(posix(datei), m) for m in cfg["geschuetzte_muster"])


def ist_exklusiv(p: dict, cfg: dict) -> bool:
    return bool(p.get("geteilte_ressourcen")) or any(ist_geschuetzt(d, cfg) for d in p["dateien"])


def praefix(muster: str) -> str:
    for i, c in enumerate(muster):
        if c in WILDCARDS:
            return muster[:i]
    return muster


def kann_ueberlappen(a: str, b: str) -> bool:
    a, b = posix(a).casefold(), posix(b).casefold()
    if not (WILDCARDS & set(a)) and not (WILDCARDS & set(b)):
        return a == b
    if fnmatch.fnmatchcase(a, b) or fnmatch.fnmatchcase(b, a):
        return True
    pa, pb = praefix(a), praefix(b)
    return pa.startswith(pb) or pb.startswith(pa)


def konflikt(p: dict, q: dict) -> bool:
    return any(kann_ueberlappen(a, b) for a in p["dateien"] for b in q["dateien"])


# ---------------------------------------------------------------- Validierung

def validiere(pakete: list, cfg: dict, erledigte: set[str]) -> list[str]:
    fehlerliste = []
    ids = set()
    for i, p in enumerate(pakete):
        ort = p.get("id", f"#{i}")
        fehlend = [f for f in ("id", "ziel", "dateien", "abnahme") if f not in p]
        if fehlend:
            fehlerliste.append(f"{ort}: Felder fehlen: {', '.join(fehlend)}")
            continue
        if not ID_RE.match(p["id"]):
            fehlerliste.append(f"{ort}: id muss dem Muster P01 entsprechen")
        if p["id"] in ids or p["id"] in erledigte:
            fehlerliste.append(f"{ort}: id doppelt oder bereits erledigt")
        ids.add(p["id"])
        if not isinstance(p["dateien"], list) or not p["dateien"]:
            fehlerliste.append(f"{ort}: dateien muss eine nicht leere Liste sein")
        else:
            for d in p["dateien"]:
                if ".." in Path(d).parts or Path(d).is_absolute():
                    fehlerliste.append(f"{ort}: Pfad '{d}' muss relativ und innerhalb des Repos sein")
        if not isinstance(p["abnahme"], list) or not p["abnahme"]:
            fehlerliste.append(f"{ort}: abnahme braucht mindestens ein ausfuehrbares Kommando")
        else:
            for b in p["abnahme"]:
                g = pruefe_abnahmebefehl(b, cfg)
                if g:
                    fehlerliste.append(f"{ort}: {g}")
        if p.get("risiko", "niedrig") not in ("niedrig", "hoch"):
            fehlerliste.append(f"{ort}: risiko muss 'niedrig' oder 'hoch' sein")
    alle = ids | erledigte
    graph = {}
    for p in pakete:
        deps = p.get("abhaengig_von", [])
        graph[p.get("id")] = deps
        for d in deps:
            if d not in alle:
                fehlerliste.append(f"{p.get('id')}: Abhaengigkeit {d} existiert nicht")
            if d == p.get("id"):
                fehlerliste.append(f"{d}: haengt von sich selbst ab")
    farbe = {}

    def besuche(n: str) -> bool:
        farbe[n] = 1
        for m in graph.get(n, []):
            if m in graph and (farbe.get(m) == 1 or (farbe.get(m) is None and besuche(m))):
                return True
        farbe[n] = 2
        return False

    for n in graph:
        if farbe.get(n) is None and besuche(n):
            fehlerliste.append("Zyklische Abhaengigkeiten im Plan")
            break
    return fehlerliste


def normalisiere(p: dict) -> dict:
    return {
        "id": p["id"], "ziel": p["ziel"], "dateien": [posix(d) for d in p["dateien"]],
        "akzeptanz": p.get("akzeptanz", []), "abnahme": p["abnahme"],
        "abhaengig_von": p.get("abhaengig_von", []),
        "geteilte_ressourcen": p.get("geteilte_ressourcen", []),
        "risiko": p.get("risiko", "niedrig"),
        "status": "OFFEN", "versuche": 0, "worktree": None, "branch": None,
        "start_commit": None, "letzter_fehler": None, "check_ok": None,
        "plan_fehler": 0, "abnahme_aus": False, "abnahme_aus_grund": None,
    }


# ---------------------------------------------------------------- Git Analyse

def geaenderte_dateien(p: dict) -> list[str]:
    wt = Path(p["worktree"])
    out = git(["diff", "--name-only", "-z", p["start_commit"]], wt).stdout
    neu = git(["ls-files", "--others", "--exclude-standard", "-z"], wt).stdout
    dateien = {x for x in (out + neu).split("\0") if x}
    cfg = lade_config()
    return sorted(d for d in dateien
                  if not any(fnmatch.fnmatchcase(d, m) for m in cfg["ignoriere_muster"]))


def fingerabdruck(p: dict, dateien: list[str]) -> str:
    wt = Path(p["worktree"])
    h = hashlib.sha256()
    for d in dateien:
        h.update(d.encode())
        f = wt / d
        h.update(f.read_bytes() if f.is_file() else b"<geloescht>")
    return h.hexdigest()


def diff_zeilen(p: dict) -> int:
    wt = Path(p["worktree"])
    summe = 0
    for zeile in git(["diff", "--numstat", p["start_commit"]], wt).stdout.splitlines():
        teile = zeile.split("\t")
        if len(teile) >= 2 and teile[0].isdigit() and teile[1].isdigit():
            summe += int(teile[0]) + int(teile[1])
    for f in git(["ls-files", "--others", "--exclude-standard", "-z"], wt).stdout.split("\0"):
        if f:
            try:
                summe += len((wt / f).read_text(encoding="utf-8").splitlines())
            except Exception:
                pass
    return summe


def ausserhalb(p: dict, dateien: list[str]) -> list[str]:
    erlaubt = p["dateien"]
    return [d for d in dateien
            if not any(fnmatch.fnmatchcase(d.casefold(), m.casefold()) for m in erlaubt)]


def fuehre_abnahme(befehle: list[str], cwd: Path, cfg: dict, logname: str) -> tuple[bool, str, str]:
    """Fuehrt die Abnahmekommandos in cwd aus. Dritter Wert ist die Fehlerart der
    Klassifikation ('' bei Erfolg), damit der Ablauf Planfehler von Codefehlern trennt."""
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    protokoll = []
    for b in befehle:
        start, hinweis = shim_befehl(b, cwd)
        if hinweis:
            protokoll.append(f"# Pfad ersetzt, der Befehl laeuft im Arbeitsordner: {hinweis}")
        try:
            r = run(start, cwd, check=False, timeout=cfg["befehl_timeout_sek"], shell=True)
            ausgabe, code, zeit = r.stdout + r.stderr, r.returncode, False
        except subprocess.TimeoutExpired:
            ausgabe, zeit = f"Zeitueberschreitung nach {cfg['befehl_timeout_sek']} s", True
            code = 124
        protokoll.append(f"$ {start}\n{ausgabe}\n[exit {code}]\n")
        if code != 0:
            (LOG_DIR / logname).write_text("\n".join(protokoll), encoding="utf-8")
            return (False, f"Kommando fehlgeschlagen: {b} (exit {code})\n{tail(ausgabe, cfg['ausgabe_zeilen'])}",
                    klassifiziere(start, ausgabe, code, zeit, cwd))
    (LOG_DIR / logname).write_text("\n".join(protokoll), encoding="utf-8")
    return True, "", ""


def art_aus_lauf(p: dict, cfg: dict) -> str:
    """Prueft die Abnahmekommandos im Arbeitsordner nach, statt einer Meldung zu glauben."""
    wt = p.get("worktree")
    if not wt or not Path(wt).exists():
        return "abnahme"
    ok, _grund, art = fuehre_abnahme(p["abnahme"], Path(wt), cfg, f"{p['id']}-fail-pruefung.log")
    return "abnahme" if ok else (art or "abnahme")


def pruefe_paket(p: dict, cfg: dict, logname: str) -> dict:
    if p["status"] != "IN_ARBEIT" or not p["worktree"]:
        fehler(f"{p['id']} ist nicht in Arbeit")
    dateien = geaenderte_dateien(p)
    if not dateien:
        return {"ok": False, "grund": "Keine Aenderungen im Worktree", "zeilen": 0}
    fremd = ausserhalb(p, dateien)
    if fremd:
        return {"ok": False, "grund": "Dateien ausserhalb des Pakets geaendert: " + ", ".join(fremd[:10]),
                "zeilen": 0}
    abdruck = fingerabdruck(p, dateien)
    if p.get("abnahme_aus"):
        return {"ok": True, "grund": "", "zeilen": diff_zeilen(p), "dateien": dateien, "abdruck": abdruck,
                "art": "", "hinweis": "Abnahmekommando als unbrauchbar vermerkt ("
                + str(p.get("abnahme_aus_grund") or "")[:160] + "); der Pruefer beurteilt das Kriterium inhaltlich."}
    ok, grund, art = fuehre_abnahme(p["abnahme"], Path(p["worktree"]), cfg, logname)
    return {"ok": ok, "grund": grund, "zeilen": diff_zeilen(p), "dateien": dateien, "abdruck": abdruck,
            "art": "" if ok else art_nach_pruefung(art or "code", grund, p), "hinweis": ""}


# ---------------------------------------------------------------- Darstellung

def rendere(state: dict) -> None:
    eskaliert = {p["id"] for p in state["pakete"] if p["status"] == "ESKALIERT"}
    zeilen = [f"# PLAN: {state['auftrag']}", "",
              f"Integrationsbranch: `{state['integrations_branch']}` | Revisionen: {state['revisionen']} | "
              f"Umsetzerlaeufe: {state['umsetzer_laeufe']}", "", "## Arbeitspakete", ""]
    for p in state["pakete"]:
        s = p["status"]
        if s == "ERLEDIGT":
            marke, zusatz = "[ERLEDIGT]", ""
        elif s == "ESKALIERT":
            marke, zusatz = "[BLOCKIERT]", " (eskaliert)"
        elif set(p["abhaengig_von"]) & eskaliert:
            marke, zusatz = "[BLOCKIERT]", " (wartet auf eskaliertes Paket)"
        elif s == "IN_ARBEIT":
            marke, zusatz = "[OFFEN]", f" (in Arbeit, Versuch {p['versuche'] + 1})"
        else:
            marke, zusatz = "[OFFEN]", f" (Versuche: {p['versuche']})" if p["versuche"] else ""
        deps = f" | haengt ab von {', '.join(p['abhaengig_von'])}" if p["abhaengig_von"] else ""
        if p.get("abnahme_aus"):
            deps += " | Abnahmebefehl nicht ausfuehrbar, der Pruefer entscheidet inhaltlich"
        zeilen.append(f"- {marke} **{p['id']}**: {p['ziel']}{zusatz}{deps}")
    zeilen += ["", "## Agentenverlauf", ""]
    if LOG.exists():
        for z in LOG.read_text(encoding="utf-8").splitlines()[-30:]:
            e = json.loads(z)
            zeilen.append(f"- {e['zeit']} {e['befehl']} {e['paket'] or ''}: {e['ergebnis']}")
    atomar_schreiben(PLAN_MD, "\n".join(zeilen) + "\n")


def ausgabe(obj) -> None:
    # Zeilenumbruch am Ende: goose haengt seine strukturierte Antwort ohne Umbruch an die letzte
    # Werkzeugausgabe. Ohne Umbruch klebt das Ergebnis an diesem JSON und ist nicht mehr lesbar.
    print(json.dumps(obj, ensure_ascii=False))


# ---------------------------------------------------------------- Befehle

def cmd_init(a, cfg):
    nur_orchestrator(cfg)
    if STATE.exists():
        fehler("Es existiert bereits ein Auftrag. Fortsetzen mit 'status' oder Ordner plan/ archivieren.")
    git(["rev-parse", "--is-inside-work-tree"])
    slug = re.sub(r"[^a-z0-9]+", "-", a.auftrag.lower()).strip("-")[:40] or "auftrag"
    basis_branch = a.basis or git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip()
    basis_commit = git(["rev-parse", basis_branch]).stdout.strip()
    branch = f"agent/{slug}"
    if git(["rev-parse", "--verify", "--quiet", branch], check=False).returncode == 0:
        fehler(f"Branch {branch} existiert bereits")
    dirty = git(["status", "--porcelain"]).stdout.strip()
    common = Path(git(["rev-parse", "--git-common-dir"]).stdout.strip())
    exclude = (common if common.is_absolute() else REPO / common) / "info" / "exclude"
    exclude.parent.mkdir(parents=True, exist_ok=True)
    vorhanden = exclude.read_text(encoding="utf-8") if exclude.exists() else ""
    neu = [z for z in ("plan/", "PLAN.md") if z not in vorhanden.splitlines()]
    if neu:
        with exclude.open("a", encoding="utf-8") as f:
            f.write("\n" + "\n".join(neu) + "\n")
    root = wt_root(cfg)
    root.mkdir(parents=True, exist_ok=True)
    integ = root / "_integration"
    git(["worktree", "add", "-b", branch, str(integ), basis_commit])
    if cfg["setup_befehl"]:
        ok, grund, _art = fuehre_abnahme([cfg["setup_befehl"]], integ, cfg, "integration-setup.log")
        if not ok:
            fehler("Setup im Integrationsworktree fehlgeschlagen:\n" + grund)
    state = {"version": 1, "auftrag": a.auftrag, "slug": slug, "basis_branch": basis_branch,
             "basis_commit": basis_commit, "integrations_branch": branch,
             "integrations_worktree": str(integ), "revisionen": 0, "umsetzer_laeufe": 0,
             "laeufe_seit_fortschritt": 0, "pakete": []}
    with Sperre():
        speichere_state(state, "init", None, f"Branch {branch} ab {basis_branch}")
    ausgabe({"ok": True, "integrations_branch": branch, "warnung":
             "Uncommittete Aenderungen im Hauptordner sind NICHT enthalten" if dirty else None})


def lade_entwurf(datei: str) -> list:
    pfad = Path(datei)
    pfad = pfad if pfad.is_absolute() else REPO / pfad
    try:
        daten = json.loads(pfad.read_text(encoding="utf-8-sig"))
    except Exception as e:
        fehler(f"Entwurf nicht lesbar: {e}")
    pakete = daten.get("pakete") if isinstance(daten, dict) else None
    if not isinstance(pakete, list) or not pakete:
        fehler("Entwurf braucht die Form {\"pakete\": [...]} mit mindestens einem Paket")
    return pakete


def cmd_validate(a, cfg):
    pakete = lade_entwurf(a.datei)
    erledigte = set()
    if STATE.exists():
        erledigte = {p["id"] for p in lade_state()["pakete"] if p["status"] == "ERLEDIGT"}
    f = validiere(pakete, cfg, erledigte)
    ausgabe({"ok": not f, "fehler": f, "exklusiv": [p["id"] for p in pakete if not f and ist_exklusiv(normalisiere(p), cfg)]})
    sys.exit(0 if not f else 1)


def cmd_import(a, cfg):
    nur_orchestrator(cfg)
    pakete = lade_entwurf(a.datei)
    with Sperre():
        state = lade_state()
        erledigte = {p["id"] for p in state["pakete"] if p["status"] == "ERLEDIGT"}
        if state["pakete"] and not a.revision:
            fehler("Plan existiert bereits. Fuer eine Planaenderung --revision verwenden.")
        if a.revision:
            if state["revisionen"] >= cfg["max_revisionen"]:
                fehler(f"Maximal {cfg['max_revisionen']} Planrevisionen erreicht. Nutzer entscheiden lassen.", 4)
            if any(p["status"] == "IN_ARBEIT" for p in state["pakete"]):
                fehler("Revision nicht moeglich, solange Pakete in Arbeit sind.")
        f = validiere(pakete, cfg, erledigte)
        if f:
            ausgabe({"ok": False, "fehler": f})
            sys.exit(1)
        if a.revision:
            for alt in state["pakete"]:
                if alt["status"] != "ERLEDIGT" and alt["worktree"]:
                    entferne_worktree(alt)
            state["pakete"] = [p for p in state["pakete"] if p["status"] == "ERLEDIGT"]
            state["revisionen"] += 1
        neue = [normalisiere(p) for p in pakete]
        angepasst = ordne_abnahme_an(neue)
        state["pakete"] += neue
        state["laeufe_seit_fortschritt"] = 0
        speichere_state(state, "import", None, f"{len(pakete)} Pakete, Revision {state['revisionen']}"
                        + ("; " + "; ".join(angepasst) if angepasst else ""))
    for h in angepasst:
        print("HINWEIS=" + h)
    ausgabe({"ok": True, "pakete": len(pakete), "exklusiv": [p["id"] for p in pakete if ist_exklusiv(normalisiere(p), cfg)]})


def cmd_next(a, cfg):
    state = lade_state()
    pk = state["pakete"]
    if not pk:
        ausgabe({"aktion": "PLANEN"}); return
    if all(p["status"] == "ERLEDIGT" for p in pk):
        ausgabe({"aktion": "FERTIG"}); return
    in_arbeit = [p for p in pk if p["status"] == "IN_ARBEIT"]
    esk = [p["id"] for p in pk if p["status"] == "ESKALIERT"]
    # Eine blockierte Sache ist ein Auftrag an die Eskalation, keine Sackgasse. Sie kommt
    # vor Budget und Stillstand, sonst endet der Lauf mit «Stillstand», obwohl ein
    # ausfuehrbarer naechster Schritt (Leiter, Kommando reparieren, ueberspringen) wartet.
    if esk and not in_arbeit:
        ausgabe({"aktion": "ESKALATION", "pakete": esk}); return
    if state["umsetzer_laeufe"] >= cfg["max_umsetzer_laeufe"] and not in_arbeit:
        ausgabe({"aktion": "STOPP", "grund": "Budget an Umsetzerlaeufen erschoepft"}); return
    if state["laeufe_seit_fortschritt"] >= cfg["stillstand_nach_laeufen"] and not in_arbeit:
        # Stillstand heisst: kein Paket wurde erledigt, obwohl Laeufe verbraucht wurden. Das ist
        # kein Grund, den ganzen Lauf zu beenden, solange es einen ausfuehrbaren naechsten Schritt
        # gibt. Gescheiterte Pakete gehen deshalb an die Eskalation; dort prueft die Leiter, ob der
        # Plan geteilt, ein Abnahmebefehl berichtigt oder ein Paket uebersprungen wird. Sind keine
        # gescheiterten Pakete mehr da, bleibt es beim Anhalten als Sicherheitsnetz.
        gescheitert = [p for p in pk if p["status"] == "OFFEN"
                       and (p.get("versuche") or p.get("letzter_fehler") or p.get("plan_fehler"))]
        if gescheitert:
            for p in gescheitert:
                p["status"] = "ESKALIERT"
            speichere_state(state, "stillstand", None,
                            "an die Eskalation: " + ", ".join(p["id"] for p in gescheitert))
            ausgabe({"aktion": "ESKALATION", "pakete": [p["id"] for p in gescheitert],
                     "grund": "Stillstand nach " + str(state["laeufe_seit_fortschritt"]) + " Laeufen"})
            return
        ausgabe({"aktion": "STOPP", "grund": f"Stillstand: {state['laeufe_seit_fortschritt']} Laeufe ohne erledigtes Paket"}); return
    fertig = {p["id"] for p in pk if p["status"] == "ERLEDIGT"}
    bereit = [p for p in pk if p["status"] == "OFFEN" and set(p["abhaengig_von"]) <= fertig]
    gewaehlt: list[dict] = []
    slots = cfg["max_parallel"] - len(in_arbeit)
    laufend_exklusiv = any(ist_exklusiv(p, cfg) for p in in_arbeit)
    for p in bereit:
        if slots <= 0 or laufend_exklusiv:
            break
        aktiv = in_arbeit + gewaehlt
        if ist_exklusiv(p, cfg):
            if not aktiv:
                gewaehlt = [p]
                break
            continue
        if any(ist_exklusiv(q, cfg) for q in gewaehlt):
            break
        if any(konflikt(p, q) for q in aktiv):
            continue
        gewaehlt.append(p)
        slots -= 1
    if gewaehlt:
        ausgabe({"aktion": "STARTEN", "pakete": [p["id"] for p in gewaehlt]}); return
    if in_arbeit:
        ausgabe({"aktion": "WARTEN", "in_arbeit": [p["id"] for p in in_arbeit]}); return
    ausgabe({"aktion": "ESKALATION", "pakete": esk} if esk else
            {"aktion": "STOPP", "grund": "Keine startbaren Pakete, Abhaengigkeiten pruefen"})


def cmd_start(a, cfg):
    nur_orchestrator(cfg)
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        if p["status"] != "OFFEN":
            fehler(f"{a.id} hat Status {p['status']}, erwartet OFFEN")
        fertig = {q["id"] for q in state["pakete"] if q["status"] == "ERLEDIGT"}
        if not set(p["abhaengig_von"]) <= fertig:
            fehler(f"{a.id}: Abhaengigkeiten noch nicht erledigt")
        if not p["worktree"] or not Path(p["worktree"]).exists():
            wt = wt_root(cfg) / a.id
            branch = f"{state['integrations_branch']}-{a.id}"
            git(["branch", "-D", branch], check=False)
            git(["worktree", "add", "-b", branch, str(wt), state["integrations_branch"]])
            p["worktree"], p["branch"] = str(wt), branch
            p["start_commit"] = git(["rev-parse", "HEAD"], wt).stdout.strip()
            if cfg["setup_befehl"]:
                ok, grund, _art = fuehre_abnahme([cfg["setup_befehl"]], wt, cfg, f"{a.id}-setup.log")
                if not ok:
                    fehler("Setup fehlgeschlagen:\n" + grund, 2)
        # Abnahmekommandos vorab gegen den Arbeitsordner pruefen: ein Befehl, der hier gar
        # nicht laufen kann (falscher Ordner, fehlendes Werkzeug), darf keinen Umsetzerlauf
        # kosten. Das Paket bleibt OFFEN, der Aufrufer bekommt die Art des Fehlers.
        art, text = pruefe_start_befehl(p, Path(p["worktree"]))
        if art:
            speichere_state(state, "start", a.id, f"nicht gestartet, {art}: {text[:100]}")
            ausgabe({"nicht_gestartet": a.id, "art": art, "grund": text,
                     "abnahme": p["abnahme"]})
            sys.exit(2)
        p["status"], p["check_ok"] = "IN_ARBEIT", None
        state["umsetzer_laeufe"] += 1
        state["laeufe_seit_fortschritt"] += 1
        speichere_state(state, "start", a.id, f"Versuch {p['versuche'] + 1}")
    ausgabe({"id": a.id, "worktree": p["worktree"], "versuch": p["versuche"] + 1})


def cmd_show(a, cfg):
    p = paket(lade_state(), a.id)
    ausgabe({k: p[k] for k in ("id", "ziel", "dateien", "akzeptanz", "abnahme", "abhaengig_von",
                                "geteilte_ressourcen", "risiko", "status", "versuche", "worktree",
                                "letzter_fehler")})


def cmd_selbsttest(a, cfg):
    p = paket(lade_state(), a.id)
    r = pruefe_paket(p, cfg, f"{a.id}-selbsttest.log")
    print("ERGEBNIS=" + ("PASS" if r["ok"] else "FAIL"))
    if not r["ok"]:
        print("FEHLERART=" + (r.get("art") or "code"))
        print(r["grund"])
    elif r.get("hinweis"):
        print("HINWEIS=" + r["hinweis"])


def cmd_check(a, cfg):
    nur_orchestrator(cfg)
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        r = pruefe_paket(p, cfg, f"{a.id}-check-v{p['versuche'] + 1}.log")
        p["letzter_fehler"] = None if r["ok"] else r["grund"][:2000]
        p["check_ok"] = r.get("abdruck") if r["ok"] else None
        speichere_state(state, "check", a.id, "PASS" if r["ok"] else "FAIL " + (r.get("art") or "code"))
    print("ERGEBNIS=" + ("PASS" if r["ok"] else "FAIL"))
    if not r["ok"]:
        print("FEHLERART=" + (r.get("art") or "code"))
        print(r["grund"])
    elif r.get("hinweis"):
        print("HINWEIS=" + r["hinweis"])
    if r["ok"]:
        pruefer = p["risiko"] == "hoch" or r["zeilen"] >= cfg["pruefer_ab_diff_zeilen"]
        print(f"DIFF_ZEILEN={r['zeilen']}")
        print("PRUEFER=" + ("JA" if pruefer else "NEIN"))


def cmd_diff(a, cfg):
    p = paket(lade_state(), a.id)
    if not p["worktree"]:
        fehler(f"{a.id} hat keinen Worktree")
    wt = Path(p["worktree"])
    text = git(["diff", "--stat", p["start_commit"]], wt).stdout
    text += git(["diff", p["start_commit"]], wt).stdout
    for f in git(["ls-files", "--others", "--exclude-standard", "-z"], wt).stdout.split("\0"):
        if f:
            try:
                inhalt = (wt / f).read_text(encoding="utf-8")
            except Exception:
                inhalt = "(nicht lesbar oder binaer)"
            text += f"\n+++ NEUE DATEI {f}\n" + "\n".join("+" + z for z in inhalt.splitlines())
    zeilen = text.splitlines()
    print("\n".join(zeilen[: a.max_zeilen]))
    if len(zeilen) > a.max_zeilen:
        print(f"... gekuerzt, {len(zeilen) - a.max_zeilen} weitere Zeilen")


def registriere_fehlschlag(state: dict, p: dict, grund: str, cfg: dict, art: str = "code") -> str:
    """Verbuchte einen Fehlschlag. Die Art entscheidet, wen er trifft.

    code:     die Arbeit des Pakets, der Versuch zaehlt (wie bisher).
    abnahme:  das Abnahmekommando passt nicht zum Arbeitsordner. Es wird kein Versuch
              verbraucht; das Kommando gilt als unbrauchbar, damit der Lauf nicht an
              einer Zeile im Plan haengt und der Umsetzer nicht dreimal dasselbe
              versucht. Ob das Paket inhaltlich fertig ist, entscheidet danach der
              Pruefer, nicht der kaputte Befehl.
    umgebung: Werkzeug fehlt oder die Zeitgrenze wurde gerissen, gleiche Behandlung.
    """
    p["check_ok"] = None
    if art in ("abnahme", "umgebung"):
        p["plan_fehler"] = int(p.get("plan_fehler", 0)) + 1
        p["abnahme_aus"] = True
        p["abnahme_aus_grund"] = grund[:600]
        p["letzter_fehler"] = f"[{art}] {grund}"[:2000]
        # Kein Versuch verbraucht heisst: das Paket steht wieder wie vor dem Start. Bliebe es
        # auf IN_ARBEIT, koennte es nie wieder gestartet werden und der Lauf wartet auf sich selbst.
        p["status"] = "OFFEN"
        return p["status"]
    p["versuche"] += 1
    p["letzter_fehler"] = grund[:2000]
    p["status"] = "ESKALIERT" if p["versuche"] >= cfg["max_versuche"] else "OFFEN"
    return p["status"]


def cmd_fail(a, cfg):
    nur_orchestrator(cfg)
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        if p["status"] != "IN_ARBEIT":
            fehler(f"{a.id} ist nicht in Arbeit")
        vorher = p.get("letzter_fehler") or ""
        grund = a.grund if not vorher or a.grund in vorher else f"{a.grund}\n{vorher}"
        art = getattr(a, "art", "") or ("abnahme" if GRUND_ABNAHME_RX.search(a.grund) else "code")
        neu = registriere_fehlschlag(state, p, grund, cfg, art)
        speichere_state(state, "fail", a.id, f"{neu}: {a.grund[:120]}")
    ausgabe({"id": a.id, "status": neu, "versuche": p["versuche"], "art": art})


def cmd_befehl_reparieren(a, cfg):
    """Berichtigt die Abnahmekommandos eines Pakets ohne Modell und ohne Versuch.

    Gedacht fuer den Fall, dass ein Kommando im Arbeitsordner nicht laufen kann, weil es
    einen Pfad ins Hauptrepository nennt, einen Ordner, den es hier nicht gibt, oder ein
    Werkzeug, das hier anders heisst. Alles, was geaendert wird, steht als HINWEIS in der
    Ausgabe und im Agentenprotokoll, damit nichts still geschieht."""
    nur_orchestrator(cfg)
    neu: list[str] = []
    gruende: list[str] = []
    geaendert = False
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        # Vor dem Start gibt es noch keinen Arbeitsordner. Dann dient das Hauptrepository
        # als Vergleich, denn der Arbeitsordner ist eine Kopie davon mit gleichem Aufbau.
        wt = Path(p["worktree"]) if p.get("worktree") and Path(p["worktree"]).exists() else REPO
        if not wt.exists():
            fehler(f"{a.id}: weder Arbeitsordner noch Hauptrepository vorhanden")
        alt = list(p.get("abnahme") or [])
        for b in alt:
            x, warum = repariere_befehl(b, wt, p.get("dateien"))
            neu.append(x)
            gruende += warum
        geaendert = neu != alt
        if geaendert:
            p["abnahme"] = neu
            p["abnahme_aus"] = False
            p["abnahme_aus_grund"] = None
            speichere_state(state, "befehl-reparieren", a.id, "; ".join(gruende)[:160])
    print("GEAENDERT=" + ("ja" if geaendert else "nein"))
    for g in gruende:
        print("HINWEIS=" + g)
    for b in neu:
        print("ABNAHME=" + b)


def cmd_befehl_ueberspringen(a, cfg):
    """Vermerkt das Abnahmekommando als unbrauchbar, ohne einen Versuch zu verbrauchen.

    Der Pruefer beurteilt das Kriterium danach inhaltlich. Das ist der Ausweg, wenn ein
    Befehl im Arbeitsordner nicht laufen kann und sich nicht berichtigen laesst: lieber
    eine ehrliche Warnung im Plan als drei Umsetzerlaeufe an einer Zeile im Plan."""
    nur_orchestrator(cfg)
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        p["plan_fehler"] = int(p.get("plan_fehler", 0)) + 1
        p["abnahme_aus"] = True
        p["abnahme_aus_grund"] = a.grund[:600]
        speichere_state(state, "befehl-ueberspringen", a.id, a.grund[:120])
    ausgabe({"id": a.id, "status": p["status"], "versuche": p["versuche"], "abnahme_aus": True})


def entferne_worktree(p: dict) -> None:
    if p.get("worktree"):
        git(["worktree", "remove", "--force", p["worktree"]], check=False)
    if p.get("branch"):
        git(["branch", "-D", p["branch"]], check=False)
    p["worktree"] = p["branch"] = p["start_commit"] = None


def cmd_merge(a, cfg):
    nur_orchestrator(cfg)
    warnung = ""
    with Sperre():
        state = lade_state()
        p = paket(state, a.id)
        if p["status"] != "IN_ARBEIT":
            fehler(f"{a.id} ist nicht in Arbeit")
        wt, integ = Path(p["worktree"]), Path(state["integrations_worktree"])
        dateien = geaenderte_dateien(p)
        if not p.get("check_ok") or ausserhalb(p, dateien) or fingerabdruck(p, dateien) != p["check_ok"]:
            fehler(f"{a.id}: kein bestandener check fuer den aktuellen Stand. Zuerst 'check {a.id}'.")
        git(["add", "-A", "--", *dateien], wt)
        if git(["diff", "--cached", "--quiet"], wt, check=False).returncode != 0:
            r = git(["commit", "-m", f"{a.id}: {p['ziel']}"], wt, check=False)
            if r.returncode != 0:
                neu = registriere_fehlschlag(state, p, "Commit fehlgeschlagen (Hook?):\n" + tail(r.stdout + r.stderr, cfg["ausgabe_zeilen"]), cfg)
                speichere_state(state, "merge", a.id, f"FAIL Commit, {neu}")
                print(f"ERGEBNIS=FAIL\nSTATUS={neu}\n{p['letzter_fehler']}"); return
        r = git(["merge", "--no-ff", "-m", f"Merge {a.id}: {p['ziel']}", p["branch"]], integ, check=False)
        if r.returncode != 0:
            git(["merge", "--abort"], integ, check=False)
            grund = "Mergekonflikt mit Integrationsstand, Paket wird auf aktuellem Stand neu begonnen:\n" + tail(r.stdout + r.stderr, 15)
            entferne_worktree(p)
            neu = registriere_fehlschlag(state, p, grund, cfg)
            speichere_state(state, "merge", a.id, f"FAIL Konflikt, {neu}")
            print(f"ERGEBNIS=FAIL\nSTATUS={neu}\n{grund}"); return
        if cfg["setup_befehl"] and ist_exklusiv(p, cfg):
            fuehre_abnahme([cfg["setup_befehl"]], integ, cfg, f"{a.id}-integration-setup.log")
        abnahme = [] if p.get("abnahme_aus") else p["abnahme"]
        ok, grund, art = fuehre_abnahme(cfg["integrations_abnahme"] + abnahme, integ, cfg, f"{a.id}-integration.log")
        if not ok and art in ("abnahme", "umgebung"):
            # Der Befehl passt nicht zur Umgebung, ueber den Code sagt sein Scheitern nichts
            # aus. Den fertigen Merge dafuer wegwerfen waere falsch: das Paket gilt, das
            # Kommando wird als unbrauchbar vermerkt, der Pruefer hat den Inhalt beurteilt.
            p["plan_fehler"] = int(p.get("plan_fehler", 0)) + 1
            p["abnahme_aus"], p["abnahme_aus_grund"] = True, grund[:600]
            warnung = f"\nWARNUNG=Integrationstest nicht ausfuehrbar ({art}): {grund[:300]}"
        if not ok and art not in ("abnahme", "umgebung"):
            git(["reset", "--hard", "ORIG_HEAD"], integ)
            neu = registriere_fehlschlag(state, p, "Integrationstest fehlgeschlagen:\n" + grund, cfg, art)
            speichere_state(state, "merge", a.id, f"FAIL Integration, {neu}")
            print(f"ERGEBNIS=FAIL\nSTATUS={neu}\n{grund}"); return
        entferne_worktree(p)
        p["status"], p["letzter_fehler"] = "ERLEDIGT", None
        state["laeufe_seit_fortschritt"] = 0
        speichere_state(state, "merge", a.id, "ERLEDIGT" + (" mit Warnung" if warnung else ""))
    print("ERGEBNIS=PASS\nSTATUS=ERLEDIGT" + warnung)


def cmd_status(a, cfg):
    state = lade_state()
    zaehler: dict[str, int] = {}
    for p in state["pakete"]:
        zaehler[p["status"]] = zaehler.get(p["status"], 0) + 1
    ausgabe({"auftrag": state["auftrag"], "zaehler": zaehler, "revisionen": state["revisionen"],
             "umsetzer_laeufe": state["umsetzer_laeufe"],
             "offen": [{"id": p["id"], "status": p["status"], "versuche": p["versuche"]}
                       for p in state["pakete"] if p["status"] != "ERLEDIGT"]})


def cmd_abschluss(a, cfg):
    nur_orchestrator(cfg)
    state = lade_state()
    offen = [p["id"] for p in state["pakete"] if p["status"] != "ERLEDIGT"]
    if offen and not a.teilweise:
        fehler("Nicht erledigt: " + ", ".join(offen) + " (mit --teilweise trotzdem abschliessen)")
    integ, br = Path(state["integrations_worktree"]), state["integrations_branch"]
    commits = git(["rev-list", "--count", f"{state['basis_commit']}..{br}"]).stdout.strip()
    stat = tail(git(["diff", "--stat", state["basis_commit"], br]).stdout, 1)
    erg = {"branch": br, "basis": state["basis_branch"], "commits": commits, "aenderungen": stat,
           "nicht_erledigt": offen}
    if a.push:
        git(["push", "-u", "origin", br], integ)
        body = PLAN_DIR / "pr_body.md"
        body.write_text(f"Automatisch erzeugt fuer Auftrag: {state['auftrag']}\n\n" + "\n".join(
            f"- {p['id']}: {p['ziel']} [{p['status']}]" for p in state["pakete"]), encoding="utf-8")
        r = run(["gh", "pr", "create", "--draft", "--base", state["basis_branch"], "--head", br,
                 "--title", f"Agent: {state['auftrag']}", "--body-file", str(body)], integ, check=False)
        erg["pr"] = (r.stdout or r.stderr).strip()[-300:]
    with Sperre():
        speichere_state(state, "abschluss", None, "Push und Draft PR" if a.push else "Zusammenfassung")
    ausgabe(erg)


def cmd_aufraeumen(a, cfg):
    nur_orchestrator(cfg)
    with Sperre():
        state = lade_state()
        for p in state["pakete"]:
            if p["status"] != "ERLEDIGT":
                entferne_worktree(p)
                if p["status"] == "IN_ARBEIT":
                    p["status"] = "OFFEN"
        if a.alles:
            git(["worktree", "remove", "--force", state["integrations_worktree"]], check=False)
        git(["worktree", "prune"], check=False)
        speichere_state(state, "aufraeumen", None, "alles" if a.alles else "Paketworktrees")
    ausgabe({"ok": True})


def main() -> None:
    cfg = lade_config()
    ap = argparse.ArgumentParser(prog="agentctl")
    sp = ap.add_subparsers(dest="cmd", required=True)
    x = sp.add_parser("init"); x.add_argument("--auftrag", required=True); x.add_argument("--basis")
    x = sp.add_parser("validate"); x.add_argument("datei")
    x = sp.add_parser("import"); x.add_argument("datei"); x.add_argument("--revision", action="store_true")
    sp.add_parser("next")
    for name in ("start", "show", "selbsttest", "check", "merge"):
        sp.add_parser(name).add_argument("id")
    x = sp.add_parser("diff"); x.add_argument("id"); x.add_argument("--max-zeilen", type=int, default=400)
    x = sp.add_parser("fail"); x.add_argument("id"); x.add_argument("--grund", required=True)
    x.add_argument("--art", choices=["code", "abnahme", "umgebung"], default="")
    x = sp.add_parser("befehl-reparieren"); x.add_argument("id")
    x = sp.add_parser("befehl-ueberspringen"); x.add_argument("id"); x.add_argument("--grund", required=True)
    sp.add_parser("status")
    x = sp.add_parser("abschluss"); x.add_argument("--push", action="store_true"); x.add_argument("--teilweise", action="store_true")
    x = sp.add_parser("aufraeumen"); x.add_argument("--alles", action="store_true")
    a = ap.parse_args()
    name = {"befehl-reparieren": "befehl_reparieren",
            "befehl-ueberspringen": "befehl_ueberspringen"}.get(a.cmd, a.cmd)
    globals()["cmd_" + name](a, cfg)


if __name__ == "__main__":
    main()
