"""Copies the rice tree and one simulated year into the website, for the online version without Python.

    .venv\\Scripts\\python.exe tools\\export_web_data.py      run it again after train_model.py
"""
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))

from advisors import MODEL_PATH
from simulate_year import simulate

out = ROOT / "web" / "lib" / "data"
out.mkdir(exist_ok=True)
(out / "rice_tree.json").write_text(MODEL_PATH.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
(out / "year.json").write_text(json.dumps(simulate(dt.date.today()), separators=(",", ":")), encoding="utf-8", newline="\n")
print("Written to", out)
