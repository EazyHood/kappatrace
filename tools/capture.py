"""Read two public Yuma snapshots without a wallet or any signing library."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from async_substrate_interface import SubstrateInterface

ARCHIVE = "wss://archive.chain.opentensor.ai:443"

def decode(v):
    return getattr(v, "value", v)

def select_block(client, netuid, limit):
    head = client.get_chain_finalised_head()
    final = int(client.get_block_number(head))
    if limit is not None:
        if not 0 < limit <= final:
            raise ValueError(f"Expected a finalized block in the range 1–{final}")
        head = client.get_block_hash(limit)
    number = int(decode(client.query("SubtensorModule", "LastYumaStepBlock", [netuid], block_hash=head)))
    if number < 1 or number > (limit or final):
        raise ValueError("This subnet has no known Yuma step in that range.")
    return number

def capture(client, netuid, number):
    h = client.get_block_hash(number)
    if not h or not re.fullmatch("0x[0-9a-f]{64}", h):
        raise ValueError("Could not resolve the requested block hash.")
    def sub(key, *args):
        return decode(client.query("SubtensorModule", key, list(args), block_hash=h))
    mode = sub("SubnetEpochConsensus", netuid)
    mechanisms = int(sub("MechanismCountCurrent", netuid))
    if mode != "Yuma" or mechanisms != 1:
        raise ValueError("Capture currently supports a single Yuma mechanism.")
    stamp = decode(client.query("Timestamp", "Now", block_hash=h))
    moment = datetime.fromtimestamp(int(stamp)/1000, timezone.utc)
    threshold = int(sub("StakeThreshold"))
    graph = decode(client.runtime_call("SubnetInfoRuntimeApi", "get_metagraph", [netuid], block_hash=h))
    if not graph or graph["block"] != number or graph["last_step"] != number or int(graph["netuid"]) != netuid:
        raise ValueError("The node did not return the requested epoch boundary.")
    weights = {}
    for uid, values in client.query_map("SubtensorModule", "Weights", [netuid], block_hash=h):
        weights[int(decode(uid))] = sorted([int(k), int(v)] for k, v in (decode(values) or []) if v)
    identities = graph["hotkeys"]
    owner = next((i for i, key in enumerate(identities) if key == graph["owner_hotkey"]), None)
    size = int(graph["num_uids"])
    rows = []
    for i in range(size):
        # A consistent public hotkey digest detects UID recycling. Do not store
        # coldkeys, operational addresses, axons, identities or the raw graph.
        fingerprint = hashlib.sha256(("KappaTrace.v1/" + str(identities[i])).encode()).hexdigest()[:24]
        rows.append({
            "uid": i, "key": fingerprint,
            "registered": int(graph["block_at_registration"][i]), "updated": int(graph["last_update"][i]),
            "stake": str(int(graph["total_stake"][i])), "permit": bool(graph["validator_permit"][i]),
            "observed": int(graph["incentives"][i]), "consensus": int(graph["consensus"][i]),
            "weights": weights.get(i, [])
        })
    runtime = client.get_block_runtime_version(h)
    spec = runtime["specVersion"] if isinstance(runtime, dict) else int(runtime)
    return {
        "format": "kappatrace/1", "network": "finney", "netuid": netuid,
        "block": number, "hash": h, "time": moment.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "runtime": int(spec), "tempo": int(graph["tempo"]), "mode": mode,
        "commitReveal": bool(graph["commit_reveal_weights_enabled"]),
        "kappa": int(graph["kappa"]), "cutoff": int(graph["activity_cutoff"]),
        "threshold": str(threshold), "owner": owner, "rows": rows
    }

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--netuid", required=True, type=int)
    cli.add_argument("--block", type=int, help="Latest finalized block to consider, inclusive")
    cli.add_argument("--count", type=int, choices=range(1, 17), default=2, metavar="1..16")
    cli.add_argument("--out", type=Path, default=Path("snapshots"))
    cli.add_argument("--endpoint", default=ARCHIVE, help="A trusted Finney archive WebSocket")
    args = cli.parse_args()
    if not 0 < args.netuid < 65536:
        cli.error("netuid must be a positive unsigned 16-bit integer")
    if not args.endpoint.startswith("wss://"):
        cli.error("use a secure Finney archive (wss://)")
    args.out.mkdir(parents=True, exist_ok=True)
    with SubstrateInterface(args.endpoint, chain_name="Bittensor", retry_timeout=25, max_retries=3) as client:
        upper = args.block
        for _ in range(args.count):
            number = select_block(client, args.netuid, upper)
            upper = number - 1
            item = capture(client, args.netuid, number)
            dest = args.out / f"sn{args.netuid}-{number}.json"
            body = json.dumps(item, ensure_ascii=True, separators=(",", ":")).encode("ascii") + b"\n"
            if dest.exists() and dest.read_bytes() != body:
                raise RuntimeError(f"Refusing to overwrite a different capture at {dest}.")
            dest.write_bytes(body)
            print(dest, hashlib.sha256(body).hexdigest(), item["time"], len(item["rows"]), flush=True)
if __name__ == "__main__":
    main()
