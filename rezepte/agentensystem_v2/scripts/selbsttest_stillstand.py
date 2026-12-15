#!/usr/bin/env python3
"""Prueft, dass ein Stillstand die gescheiterten Pakete an die Eskalation gibt statt den Lauf zu beenden.

Aufruf: python3 selbsttest_stillstand.py

Der Stillstand (vier Laeufe ohne erledigtes Paket) ist als Sicherheitsnetz gedacht, nicht als
Sackgasse: solange es gescheiterte Pakete gibt, ist die Eskalation ein ausfuehrbarer naechster
Schritt (Plan teilen, Befehl berichtigen, Paket ueberspringen). Erst wenn nichts mehr zu
eskalieren ist, haelt der Lauf an.

Der Fall hier sind vier Pakete, die je einmal an einem echten Testfehler scheitern (Fehlerart
code, ein Versuch je Paket). Danach ist der Stillstand erreicht, aber kein Paket hat seine
Versuche aufgebraucht: sie stehen alle noch auf OFFEN und sind gescheitert. Genau dann muss
agentctl die Eskalation melden und nicht STOPP.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SKRIPT = Path(__file__).resolve().parent / "agentctl.py"
PY = sys.executable


def sh(args, cwd, ok=True):
    r = subprocess.run(args, cwd=str(cwd), capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if ok and r.returncode != 0:
        raise SystemExit(f"FEHLER bei {args}:\n{r.stdout}{r.stderr}")
    return r


def main():
    tmp = Path(tempfile.mkdtemp(prefix="agtest4_"))
    repo = tmp / "demo4"
    repo.mkdir()
    try:
        sh(["git", "init", "-q", "-b", "main"], repo)
        sh(["git", "config", "user.email", "test@example.com"], repo)
        sh(["git", "config", "user.name", "test"], repo)
        (repo / "src").mkdir()
        pakete = []
        for n in (1, 2, 3, 4):
            (repo / "src" / f"p{n}.py").write_text("def f():\n    return 0\n", encoding="utf-8")
            # Der Test im Paket ist echt und schlaegt echt fehl: die Arbeit ist falsch, nicht der Befehl.
            (repo / f"test_p{n}.py").write_text(
                f"from src.p{n} import f\nassert f() == 1, 'falsches Ergebnis'\n", encoding="utf-8")
            pakete.append({"id": f"P0{n}", "ziel": f"p{n}", "dateien": [f"src/p{n}.py"],
                           "abnahme": [f"python3 test_p{n}.py"]})
        sh(["git", "add", "-A"], repo)
        sh(["git", "commit", "-qm", "init"], repo)
        A = [PY, str(SKRIPT)]

        def a(*args, ok=True, cwd=repo):
            return sh(A + list(args), cwd, ok)

        a("init", "--auftrag", "stillstand")
        (repo / "plan" / "entwurf.json").write_text(json.dumps({"pakete": pakete}), encoding="utf-8")
        a("import", "plan/entwurf.json")

        # Vier Laeufe ohne Fortschritt: jedes Paket startet einmal und scheitert an seinem Test.
        for n in (1, 2, 3, 4):
            pid = f"P0{n}"
            w = Path(json.loads(a("start", pid).stdout)["worktree"])
            (w / "src" / f"p{n}.py").write_text("def anders():\n    return 2\n", encoding="utf-8")
            ch = a("check", pid).stdout
            assert "FEHLERART=code" in ch, "Codefehler erwartet: " + ch
            a("fail", pid, "--grund", "Testfall: falsches Ergebnis", "--art", "code")
            stand = json.loads(a("show", pid).stdout)
            assert stand["versuche"] == 1, "genau ein Versuch je Paket: " + str(stand)
            assert stand["status"] == "OFFEN", "Paket muss OFFEN bleiben: " + str(stand)

        # Stillstand erreicht, aber alle Pakete sind nur OFFEN und gescheitert. Statt den
        # Lauf zu beenden, gehen sie an die Eskalation.
        nx = json.loads(a("next").stdout)
        assert nx["aktion"] == "ESKALATION", f"Eskalation erwartet, nicht {nx}"
        assert sorted(nx["pakete"]) == ["P01", "P02", "P03", "P04"], f"gescheiterte Pakete fehlen: {nx}"
        st = json.loads(a("status").stdout)
        # «status» meldet die nicht erledigten Pakete unter «offen»; alle vier muessen eskaliert sein.
        assert sorted(p["id"] for p in st["offen"]) == ["P01", "P02", "P03", "P04"], f"Pakete fehlen: {st}"
        assert all(p["status"] == "ESKALIERT" for p in st["offen"]), f"Status nicht eskaliert: {st}"
        # Und es bleibt bei der Eskalation: kein zweites «Stillstand» verdeckt sie.
        assert json.loads(a("next").stdout)["aktion"] == "ESKALATION"
        print("SELBSTTEST STILLSTAND BESTANDEN")
    finally:
        sh(["git", "worktree", "prune"], repo, ok=False)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
