"""Repair against classical baselines (fault localisation, fitness search) for one model.

    python scripts/classical.py runs/main/main.pt          # writes runs/classical/main.json

Programs: a fresh held-out set (seed 424242) never used for training, tuning or
the other tables. About half an hour per model on one CPU core.
"""

import json
import sys
import time
from pathlib import Path

import torch

from hgcjepa.cli import load_model
from hgcjepa.search import one_edit_ranking, two_edit_search
from hgcjepa.train import dataset

torch.set_num_threads(1)
weights = sys.argv[1] if len(sys.argv) > 1 else None
name = Path(weights).parent.name if weights else "main"
programs = int(sys.argv[2]) if len(sys.argv) > 2 else 1500
two_cases = int(sys.argv[3]) if len(sys.argv) > 3 else 400
model, _ = load_model(weights)
data = dataset(programs, 8, 424_242)
t = time.time()
one = one_edit_ranking(model, data, ks=(1, 5, 10, 20))
print(name, "one-edit done", round(time.time() - t), "s", flush=True)
two = two_edit_search(model, data, cases=two_cases, budgets=(10, 25, 50, 100))
out = Path("runs/classical")
out.mkdir(parents=True, exist_ok=True)
result = {"model": name, "programs": programs, "data_seed": 424_242, "one_edit": one, "two_edit": two}
(out / f"{name}.json").write_text(json.dumps(result, indent=1))
print(name, "done", round(time.time() - t), "s", flush=True)
