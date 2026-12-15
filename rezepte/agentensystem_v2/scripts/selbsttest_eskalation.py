#!/usr/bin/env python3
"""Prueft, dass ein blockiertes Paket als Eskalation gemeldet wird, nicht als Stillstand.

Aufruf: python3 selbsttest_eskalation.py

Der Ablauf hat zwei Sicherungen (Budget an Umsetzerlaeufen, Stillstand nach vier Laeufen
ohne erledigtes Paket). Beide sind gut gemeint, aber sie duerfen eine Eskalation nicht
verdecken: sonst endet ein Nachtlauf mit "Stillstand", obwohl ein naechster Schritt
(Leiter, Kommando reparieren, ueberspringen) bereitliegt.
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
    tmp = Path(tempfile.mkdtemp(prefix="agtest3_"))
    repo = tmp / "demo3"
    repo.mkdir()
    try:
        sh(["git", "init", "-q", "-b", "main"], repo)
        sh(["git", "config", "user.email", "test@example.com"], repo)
        sh(["git", "config", "user.name", "test"], repo)
        (repo / "src").mkdir()
        (repo / "src" / "calc.py").write_text("def add(a, b):\n    return 0\n", encoding="utf-8")
        (repo / "src" / "sub.py").write_text("def sub(a, b):\n    return 0\n", encoding="utf-8")
        sh(["git", "add", "-A"], repo)
        sh(["git", "commit", "-qm", "init"], repo)
        A = [PY, str(SKRIPT)]

        def a(*args, ok=True, cwd=repo):
            return sh(A + list(args), cwd, ok)

        a("init", "--auftrag", "eskalation")
        test_add = f'"{PY}" -c "import sys;sys.path.insert(0,\'src\');import calc;assert calc.add(2,3)==5"'
        test_sub = f'"{PY}" -c "import sys;sys.path.insert(0,\'src\');import sub;assert sub.sub(5,3)==2"'
        plan = {"pakete": [
            {"id": "P01", "ziel": "add", "dateien": ["src/calc.py"], "abnahme": [test_add]},
            {"id": "P02", "ziel": "sub", "dateien": ["src/sub.py"], "abnahme": [test_sub]},
        ]}
        (repo / "plan" / "entwurf.json").write_text(json.dumps(plan), encoding="utf-8")
        a("import", "plan/entwurf.json")

        # Vier Umsetzerlaeufe ohne erledigtes Paket: beide Pakete scheitern zweimal und
        # gelten danach als blockiert (max_versuche = 2).
        for pid, datei in (("P01", "calc.py"), ("P02", "sub.py")):
            for _ in range(2):
                w = Path(json.loads(a("start", pid).stdout)["worktree"])
                (w / "src" / datei).write_text("def falsch():\n    return 1\n", encoding="utf-8")
                a("check", pid)
                a("fail", pid, "--grund", "Testfall: absichtlich falsch")

        # Beide Pakete blockiert, vier Laeufe ohne Fortschritt: die Eskalation hat Vorrang
        # vor dem Stillstand, damit der Aufrufer handeln kann statt stehenzubleiben.
        nx = json.loads(a("next").stdout)
        assert nx["aktion"] == "ESKALATION", f"Eskalation erwartet, nicht {nx}"
        assert sorted(nx["pakete"]) == ["P01", "P02"], f"blockierte Pakete fehlen: {nx}"
        print("SELBSTTEST ESKALATION BESTANDEN")
    finally:
        sh(["git", "worktree", "prune"], repo, ok=False)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
