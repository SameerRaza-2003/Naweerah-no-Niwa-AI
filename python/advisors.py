"""The two advisors. They only give an opinion: the control layer and the Arduino decide.

garden: fuzzy logic. A handful of IF-THEN rules written by us, where things can be partly true.
rice:   a decision tree that learned from a public rice irrigation dataset (see train_model.py).

Both answer {"water", "score", "why"}. `why` is what the website shows, strongest reason first.
"""
import json
from pathlib import Path

from control import moisture_percent

MODES = ("garden", "rice")
STAGES = (1, 2, 3, 4, 5, 6)         # growth stages, as numbered in the dataset
MODEL_PATH = Path(__file__).resolve().parent / "model" / "rice_tree.json"


# ----- garden: fuzzy logic -----
def rising(x, low, high):
    """0 below low, 1 above high, partly true in between."""
    return max(0.0, min(1.0, (x - low) / (high - low)))


def fuzzy(values) -> dict:
    """Each rule votes as strongly as its IF part is true. The score is the weighted average."""
    moist = moisture_percent(values["soil"])
    dry = 1 - rising(moist, 45, 60)
    nearly = min(rising(moist, 45, 60), 1 - rising(moist, 60, 72))
    damp = min(rising(moist, 60, 72), 1 - rising(moist, 75, 88))
    wet = rising(moist, 75, 88)
    thirsty_air = min(rising(values["temp"], 27, 35), 1 - rising(values["hum"], 35, 60))     # hot AND dry
    dark = 1 - rising(values["light"], 150, 250)

    rules = [
        ("IF the soil is dry THEN water", dry, 95),
        ("IF the soil is nearly dry AND the air is hot and dry THEN water early", min(nearly, thirsty_air), 75),
        ("IF the soil is nearly dry AND the air is mild THEN wait", min(nearly, 1 - thirsty_air), 25),
        ("IF the soil is nearly dry AND it is dark THEN wait for the morning", min(nearly, dark), 10),
        ("IF the soil is damp THEN wait", damp, 10),
        ("IF the soil is wet THEN do not water", wet, 0),
    ]
    score = sum(true * vote for _, true, vote in rules) / sum(true for _, true, _ in rules)
    why = [{"text": text, "strength": round(true, 2), "vote": vote} for text, true, vote in rules if true > 0.005]
    return {"water": int(score >= 50), "score": round(score), "why": sorted(why, key=lambda r: -r["strength"])}


# ----- rice: decision tree -----
class RiceTree:
    """Walks the saved tree. Plain Python, so the station does not need scikit-learn."""

    def __init__(self, path=MODEL_PATH):
        model = json.loads(Path(path).read_text(encoding="utf-8"))
        self.tree, self.about = model["tree"], model["about"]

    def __call__(self, values, stage) -> dict:
        x = {"soil": moisture_percent(values["soil"]), "stage": stage}
        node, why = self.tree, []
        while "feature" in node:
            yes = x[node["feature"]] <= node["cut"]
            if node["feature"] == "stage":
                text, seen = f"Is the rice at growth stage {int(node['cut'])} or earlier?", f"stage {stage}"
            else:
                text, seen = f"Is the soil moisture {node['cut']:.1f}% or less?", f"{x['soil']:.1f}%"
            why.append({"text": text, "answer": "yes" if yes else "no", "seen": seen})
            node = node["yes"] if yes else node["no"]
        return {"water": node["water"], "score": round(node["share"] * 100), "rows": node["rows"], "why": why}
