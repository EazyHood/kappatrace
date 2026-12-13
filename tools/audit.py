"""Independent replay for the bundled fixtures using rational arithmetic.

The equivalent quantile algorithm visits ascending weight breakpoints and
computes the supported stake at each. This is intentionally separate from JS.
"""
from fractions import Fraction as F
import hashlib
import json
from pathlib import Path
from subprocess import run

ROOT = Path(__file__).resolve().parents[1]
PAIRS = {19: (9701729,9708929), 64: (9715003,9715363), 5: (9715782,9716142), 56: (9715011,9716091)}

def replay(g):
    stake = {}
    rows = {}
    limit = int(g["threshold"])
    for r in g["rows"]:
        i = r["uid"]
        if r["updated"] + g["cutoff"] < g["block"]:
            continue
        if i != g["owner"] and (not r["permit"] or int(r["stake"]) < limit):
            continue
        w = {j:t for j,t in r["weights"] if g["rows"][j]["registered"] < r["updated"]
             and (j != i or i == g["owner"])}
        stake[i] = int(r["stake"])
        rows[i] = {j:F(t,sum(w.values())) for j,t in w.items()}
    norm = sum(stake.values())
    ranks = {}
    for dest in g["rows"]:
        ballot = {i:row.get(dest["uid"],F(0)) for i,row in rows.items()}
        cap = F(0)
        for w in sorted(set(ballot.values())):
            support = sum(stake[i] for i,weight in ballot.items() if weight>=w)
            if support * 65535 < norm * g["kappa"]:
                break
            cap = w
        ranks[dest["key"]] = sum(min(w,cap)*stake[i] for i,w in ballot.items())
    total = sum(ranks.values())
    return {k:v/total for k,v in ranks.items()}

def audit(net,edges):
    files = [ROOT / "docs" / "snapshots" / f"sn{net}-{block}.json" for block in edges]
    data = [json.loads(f.read_text("utf-8")) for f in files]
    if any(g["netuid"]!=net or g["block"]!=n for g,n in zip(data,edges)):
        raise ValueError("Wrong capture")
    result = run(["node",str(ROOT/"bin"/"kappa.mjs"),"diff",*(str(f) for f in files),"--json"],
                 check=True,capture_output=True)
    js = json.loads(result.stdout)
    a,b = map(replay,data)
    jskeys = {r["key"] for r in js["rows"]}
    if jskeys != set(a)|set(b):
        raise ValueError("Identity set mismatch")
    difference = max(max(abs(r["a"]-float(a.get(r["key"],0))),abs(r["b"]-float(b.get(r["key"],0)))) for r in js["rows"])
    if difference>1e-12:
        raise ValueError(f"Replay gap {difference}")
    digests=[hashlib.sha256(path.read_bytes()).hexdigest() for path in files]
    if digests!=js["inputSHA256"]:
        raise ValueError("File digest mismatch")
    print(f"SN{net}  {len(jskeys)} identities  maximum absolute JS deviation {difference:.2g}")

if __name__=="__main__":
    for net,edges in PAIRS.items():
        audit(net,edges)
