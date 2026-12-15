#!/usr/bin/env python3
"""Nachtrag zum Selbsttest: ein Abnahmekommando, das im Arbeitsordner nicht laufen kann.

Drei Wege werden geprueft, alle ohne Modell:
  validate             weist absolute Pfade ins Hauptrepo und 'cd ~' schon im Plan ab
  start                meldet nicht_gestartet, statt einen Umsetzerlauf zu verbrauchen
  befehl-reparieren    findet den Ordner an der richtigen Stelle wieder
  befehl-ueberspringen vermerkt den Befehl als unbrauchbar, check meldet PASS mit HINWEIS
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SKRIPT = Path(__file__).resolve().parent / "agentctl.py"
PY = sys.executable


def sh(args, cwd, ok=True):
    r = subprocess.run(args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace")
    if ok and r.returncode != 0:
        raise SystemExit(f"FEHLER bei {args}:\n{r.stdout}{r.stderr}")
    return r


def main():
    tmp = Path(tempfile.mkdtemp(prefix="agtest2_"))
    repo = tmp / "demo2"
    repo.mkdir()
    try:
        sh(["git", "init", "-q", "-b", "main"], repo)
        sh(["git", "config", "user.email", "test@example.com"], repo)
        sh(["git", "config", "user.name", "test"], repo)
        (repo / "src" / "tests").mkdir(parents=True)
        (repo / "src" / "calc.py").write_text("def add(a, b):\n    return 0\n", encoding="utf-8")
        (repo / "src" / "sub.py").write_text("def sub(a, b):\n    return 0\n", encoding="utf-8")
        (repo / "src" / "tests" / "test_x.py").write_text(
            "import unittest\n\n\n"
            "class T(unittest.TestCase):\n"
            "    def test_ok(self):\n"
            "        self.assertTrue(True)\n\n\n"
            "if __name__ == '__main__':\n"
            "    unittest.main()\n", encoding="utf-8")
        # Gleichnamige Tests in zwei Ordnern: 'python3 -m unittest test_x.py test_y.py' ist
        # ohne weitere Angabe mehrdeutig. Entschieden wird ueber die Dateiliste des Pakets.
        testkopf = ("import unittest\n\n\nclass T(unittest.TestCase):\n"
                    "    def test_ok(self):\n        self.assertTrue(True)\n\n\n"
                    "if __name__ == '__main__':\n    unittest.main()\n")
        for ordner in ("gleich", "doppelt"):
            (repo / ordner).mkdir()
            for name in ("test_x.py", "test_y.py"):
                (repo / ordner / name).write_text(testkopf, encoding="utf-8")
        (repo / "gleich" / "ding.py").write_text("def da():\n    return True\n", encoding="utf-8")
        sh(["git", "add", "-A"], repo)
        sh(["git", "commit", "-qm", "init"], repo)
        A = [PY, str(SKRIPT)]

        def a(*args, ok=True, cwd=repo):
            return sh(A + list(args), cwd, ok)

        a("init", "--auftrag", "pruefbefehl")
        plan = {"pakete": [
            {"id": "P01", "ziel": "add", "dateien": ["src/calc.py"],
             "abnahme": ["cd gibtesnicht && python3 -c 'print(1)'"]},
            {"id": "P02", "ziel": "sub", "dateien": ["src/sub.py"],
             "abnahme": ["cd tests && python3 test_x.py"]},
            {"id": "P05", "ziel": "Testmodul im Unterordner", "dateien": ["src/sub.py"],
             "abnahme": ["python3 -m unittest test_x"]},
            {"id": "P06", "ziel": "gleichnamige Tests, Paketdatei entscheidet", "dateien": ["gleich/ding.py"],
             "abnahme": ["python3 -m unittest test_x.py test_y.py"]},
            {"id": "P07", "ziel": "gleichnamige Tests ohne Bezug", "dateien": ["src/calc.py"],
             "abnahme": ["python3 -m unittest test_x.py test_y.py"]},
        ]}
        (repo / "plan" / "entwurf.json").write_text(json.dumps(plan), encoding="utf-8")
        a("import", "plan/entwurf.json")

        # start weist den Befehl zurueck, ohne einen Versuch zu verbrauchen
        out = a("start", "P01", ok=False).stdout
        assert '"nicht_gestartet": "P01"' in out, "start haette ablehnen muessen: " + out
        assert '"art": "abnahme"' in out, "Fehlerart abnahme erwartet: " + out
        assert '"versuche": 0' in a("show", "P01").stdout, "ein Versuch wurde verbraucht"

        # reparieren findet den Ordner in src/tests; der Import hat das schon erledigt
        rep = a("befehl-reparieren", "P02").stdout
        assert "cd src/tests" in rep, "Reparatur fand den Ordner nicht: " + rep
        w2 = Path(json.loads(a("start", "P02").stdout)["worktree"])
        (w2 / "src" / "sub.py").write_text("def sub(a, b):\n    return a - b\n", encoding="utf-8")
        assert "ERGEBNIS=PASS" in a("check", "P02").stdout, "berichtigter Befehl laeuft nicht"
        assert "STATUS=ERLEDIGT" in a("merge", "P02").stdout

        # nicht zu retten: ueberspringen, dann entscheidet der Pruefer inhaltlich
        a("befehl-ueberspringen", "P01", "--grund", "Testfall: Ordner gibt es hier nicht")
        w1 = Path(json.loads(a("start", "P01").stdout)["worktree"])
        (w1 / "src" / "calc.py").write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")
        ch = a("check", "P01").stdout
        assert "ERGEBNIS=PASS" in ch, "check mit unbrauchbarem Befehl sollte PASS melden: " + ch
        assert "HINWEIS=" in ch and "unbrauchbar" in ch, "Hinweis auf den unbrauchbaren Befehl fehlt: " + ch
        assert "STATUS=ERLEDIGT" in a("merge", "P01").stdout

        # "No module named 'test_x'", obwohl src/tests/test_x.py existiert: der Befehl
        # startet im falschen Ordner. Der Import berichtigt den Befehl sofort (GEAENDERT=ja
        # beim Import via HINWEIS), so dass der erste Check schon PASS meldet. Das ist
        # der neue Weg: kein Umsetzerlauf fuer einen falschen Startordner.
        w5 = Path(json.loads(a("start", "P05").stdout)["worktree"])
        (w5 / "src" / "sub.py").write_text("def sub(a, b):\n    return b - a\n", encoding="utf-8")
        ch5 = a("check", "P05").stdout
        assert "ERGEBNIS=PASS" in ch5, "berichtigter Befehl beim Import haette PASS muessen: " + ch5
        assert '"versuche": 0' in a("show", "P05").stdout, "ein Versuch wurde verbraucht"
        # befehl-reparieren findet nichts mehr zu tun (Befehl schon berichtigt)
        rep5 = a("befehl-reparieren", "P05").stdout
        assert "GEAENDERT=nein" in rep5, "Befehl wurde schon beim Import berichtigt: " + rep5
        assert "STATUS=ERLEDIGT" in a("merge", "P05").stdout

        # Gleiche Testnamen in zwei Ordnern: 'python3 -m unittest test_x.py test_y.py' ist
        # mehrdeutig. Die Dateiliste des Pakets entscheidet, in welchem Ordner der Test liegt.
        w6 = Path(json.loads(a("start", "P06").stdout)["worktree"])
        (w6 / "gleich" / "ding.py").write_text("def da():\n    return 1\n", encoding="utf-8")
        rep6 = a("befehl-reparieren", "P06").stdout
        assert "cd gleich" in rep6, "Reparatur fand den Ordner aus der Dateiliste nicht: " + rep6
        assert "ERGEBNIS=PASS" in a("check", "P06").stdout, "berichtigter Befehl laeuft nicht"
        assert "STATUS=ERLEDIGT" in a("merge", "P06").stdout

        # Ohne Bezug im Paket bleibt der Befehl mehrdeutig: nicht raten, sondern als
        # Abnahmefehler melden, damit kein Umsetzerlauf dafuer verbraucht wird.
        w7 = Path(json.loads(a("start", "P07").stdout)["worktree"])
        (w7 / "src" / "calc.py").write_text("def add(a, b):\n    return b + a\n", encoding="utf-8")
        ch7 = a("check", "P07").stdout
        assert "FEHLERART=abnahme" in ch7, "mehrdeutiges Modul ist kein Codefehler: " + ch7
        rep7 = a("befehl-reparieren", "P07").stdout
        assert "GEAENDERT=nein" in rep7, "bei Mehrdeutigkeit darf nichts geraten werden: " + rep7
        assert '"versuche": 0' in a("show", "P07").stdout, "ein Versuch wurde verbraucht"

        # validate weist typische Planfehler schon vor dem Import ab
        schlecht = {"pakete": [
            {"id": "P03", "ziel": "absolut", "dateien": ["src/calc.py"],
             "abnahme": [f"cd {repo.as_posix()} && ls"]},
            {"id": "P04", "ziel": "zuhause", "dateien": ["src/calc.py"], "abnahme": ["cd ~ && ls"]},
        ]}
        (repo / "plan" / "schlecht.json").write_text(json.dumps(schlecht), encoding="utf-8")
        v = a("validate", "plan/schlecht.json", ok=False).stdout
        assert "zeigt ins Hauptrepository" in v, "absoluter Pfad ins Hauptrepo nicht erkannt: " + v
        assert "'cd ~' ist nicht erlaubt" in v, "cd ~ nicht erkannt: " + v

        # Regression 29.11.: «Kommando fehlgeschlagen: python3 -m unittest test_x.py» nennt
        # den Dateinamen selbst, deshalb galt fast jeder Modulfehler als Codefehler. Massgeblich
        # ist, ob die Datei im Arbeitsordner liegt: dann ist nur der Startordner falsch.
        sys.path.insert(0, str(SKRIPT.parent))
        os.environ["AGENTCTL_REPO"] = str(repo)  # sonst sucht das Modul beim Import ein Repo im cwd
        import agentctl as ac  # noqa: E402  (erst hier, weil REPO beim Import bestimmt wird)
        p8 = {"worktree": str(repo), "dateien": ["src/tests/test_x.py"]}
        g8 = ("Kommando fehlgeschlagen: python3 -m unittest test_x.py (exit 1)\n"
              "ModuleNotFoundError: No module named 'test_x'")
        assert ac.art_nach_pruefung("abnahme", g8, p8) == "abnahme", \
            "Datei liegt im Unterordner, das ist kein Codefehler"
        p9 = {"worktree": str(repo), "dateien": ["src/tests/test_neu.py"]}
        assert ac.art_nach_pruefung("abnahme", "No module named 'test_neu'", p9) == "code", \
            "vom Paket selbst anzulegende Datei fehlt: Codefehler erwartet"
        print("SELBSTTEST PRUEFBEFEHL BESTANDEN")
    finally:
        sh(["git", "worktree", "prune"], repo, ok=False)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
