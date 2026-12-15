#!/usr/bin/env python3
"""Prueft agentctl in einem temporaeren Demo Repository. Aufruf: python selbsttest_agentctl.py"""
import json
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
    tmp = Path(tempfile.mkdtemp(prefix="agtest_"))
    repo = tmp / "demo"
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

        a("init", "--auftrag", "selbsttest")
        test_add = f'"{PY}" -c "import sys;sys.path.insert(0,\'src\');import calc;assert calc.add(2,3)==5"'
        test_sub = f'"{PY}" -c "import sys;sys.path.insert(0,\'src\');import sub;assert sub.sub(5,3)==2"'
        plan = {"pakete": [
            {"id": "P01", "ziel": "add", "dateien": ["src/calc.py"], "abnahme": [test_add]},
            {"id": "P02", "ziel": "sub", "dateien": ["src/sub.py"], "abnahme": [test_sub]},
        ]}
        (repo / "plan" / "entwurf.json").write_text(json.dumps(plan), encoding="utf-8")
        assert '"ok": true' in a("validate", "plan/entwurf.json").stdout
        a("import", "plan/entwurf.json")
        assert json.loads(a("next").stdout)["pakete"] == ["P01", "P02"], "Parallelstart erwartet"
        w1 = Path(json.loads(a("start", "P01").stdout)["worktree"])
        w2 = Path(json.loads(a("start", "P02").stdout)["worktree"])
        assert a("fail", "P01", "--grund", "x", ok=False, cwd=w1).returncode == 3, "Schreibschutz im Worktree fehlt"
        (w1 / "src" / "calc.py").write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")
        assert a("merge", "P01", ok=False).returncode != 0, "Merge ohne check darf nicht gehen"
        assert "ERGEBNIS=PASS" in a("check", "P01").stdout
        assert "STATUS=ERLEDIGT" in a("merge", "P01").stdout
        (w2 / "README.md").write_text("fremd\n", encoding="utf-8")
        out = a("check", "P02").stdout
        assert "ausserhalb" in out, "Fremde Datei nicht erkannt"
        a("fail", "P02", "--grund", "fremde Datei")
        (w2 / "README.md").unlink()
        a("start", "P02")
        (w2 / "src" / "sub.py").write_text("def sub(a, b):\n    return a - b\n", encoding="utf-8")
        assert "ERGEBNIS=PASS" in a("check", "P02").stdout
        assert "STATUS=ERLEDIGT" in a("merge", "P02").stdout
        assert json.loads(a("next").stdout)["aktion"] == "FERTIG"
        assert "[ERLEDIGT] **P02**" in (repo / "PLAN.md").read_text(encoding="utf-8")
        print("SELBSTTEST BESTANDEN")
    finally:
        sh(["git", "worktree", "prune"], repo, ok=False)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
