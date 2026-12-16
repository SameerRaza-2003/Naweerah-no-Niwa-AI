"""Trains the rice decision tree and writes model/rice_tree.json.

    python train_model.py          needs: pip install scikit-learn pandas

Data: "Dataset for Rice Irrigation System", Mendeley Data, doi 10.17632/6tgywdm28j.2, CC BY 4.0.

Choices worth knowing:
- The pump column has the codes 0, 1 and 2, which the dataset does not explain. Within each growth
  stage, 1 is used below a moisture band, 2 inside it and 0 above it. So 1 is read as "water it".
- Their light sensor measures lux and ours gives 0 to 1023, so light is left out.
- Neighbouring rows are nearly the same, so a random split would flatter the model. It is tested on
  ten whole stretches of time instead, each one never seen during that training.
- Temperature and humidity are left out too. Their air only varied from about 29 to 35 C, so a tree that
  saw it learned to water almost wet soil just because a day was cooler. Soil and growth stage alone
  also score better on unseen data.
"""
import datetime as dt
import json

import numpy as np
import pandas as pd
from sklearn.metrics import balanced_accuracy_score, precision_score, recall_score
from sklearn.tree import DecisionTreeClassifier

from advisors import MODEL_PATH

DATA = MODEL_PATH.parents[2] / "data" / "rice" / "dataset_Rice_irrigation.csv"
FEATURES = ["soil", "stage"]
BLOCKS = 10
DEPTH = 4


def load():
    d = pd.read_csv(DATA, encoding="utf-8-sig", sep=None, engine="python", decimal=",")
    d.columns = ["soil", "temp", "hum", "light", "stage", "pump"]
    d = d.apply(pd.to_numeric, errors="coerce").dropna()
    raw = len(d)
    d = d[d.soil.between(0, 100) & (d.temp >= 10) & (d.hum >= 10)].reset_index(drop=True)
    d["water"] = (d.pump == 1).astype(int)
    return d, raw


def new_tree(depth):
    return DecisionTreeClassifier(max_depth=depth, min_samples_leaf=20, class_weight="balanced", random_state=0)


def unseen_score(d, features, depth):
    block = np.arange(len(d)) * BLOCKS // len(d)
    guess = np.zeros(len(d), int)
    for b in range(BLOCKS):
        train = block != b
        guess[~train] = new_tree(depth).fit(d.loc[train, features], d.water[train]).predict(d.loc[~train, features])
    return {"balanced_accuracy": round(balanced_accuracy_score(d.water, guess), 3),
            "precision": round(precision_score(d.water, guess), 3), "recall": round(recall_score(d.water, guess), 3)}


def export(model, d):
    t, leaf = model.tree_, model.apply(d[FEATURES])

    def node(i):
        if t.children_left[i] == -1:
            rows = d.water[leaf == i]
            return {"water": int(model.classes_[t.value[i][0].argmax()]), "share": round(float(rows.mean()), 3), "rows": len(rows)}
        yes, no = node(t.children_left[i]), node(t.children_right[i])
        if "water" in yes and "water" in no and yes["water"] == no["water"]:     # same answer either way: no need to ask
            rows = yes["rows"] + no["rows"]
            return {"water": yes["water"], "share": round((yes["share"] * yes["rows"] + no["share"] * no["rows"]) / rows, 3), "rows": rows}
        return {"feature": FEATURES[t.feature[i]], "cut": round(float(t.threshold[i]), 2), "yes": yes, "no": no}
    return node(0)


if __name__ == "__main__":
    d, raw = load()
    tree, simple = unseen_score(d, FEATURES, DEPTH), unseen_score(d, ["soil"], 1)
    all_four = unseen_score(d, ["soil", "temp", "hum", "stage"], DEPTH)
    about = {"dataset": "Dataset for Rice Irrigation System", "doi": "10.17632/6tgywdm28j.2", "licence": "CC BY 4.0",
             "rows": len(d), "rows_removed": raw - len(d), "watering_rows": int(d.water.sum()), "trained": dt.date.today().isoformat(),
             "tested_on": f"{BLOCKS} unseen stretches of time", "tree": tree, "one_soil_cutoff": simple, "tree_with_temp_and_humidity": all_four}
    MODEL_PATH.parent.mkdir(exist_ok=True)
    MODEL_PATH.write_text(json.dumps({"about": about, "tree": export(new_tree(DEPTH).fit(d[FEATURES], d.water), d)}, indent=1), encoding="utf-8")
    print(json.dumps(about, indent=1))
