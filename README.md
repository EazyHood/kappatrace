# KappaTrace

**Explain a change in Bittensor miner incentives at two finalized blocks.** A browser tool and a Node CLI replay the public part of Yuma, compare the result with recorded incentives, and split each miner’s change across validator weight rows, active stake and the consensus threshold κ.

[Open the tool](https://eazyhood.github.io/kappatrace/) · [Walk through four checks](https://eazyhood.github.io/kappatrace/tour.html) · [50-second film](https://eazyhood.github.io/kappatrace/demo.html) · [Model and assumptions](METHOD.md) · [Product brief](PITCH.md)

[![KappaTrace walkthrough showing the lead change on SN19](docs/assets/cover.jpg)](https://eazyhood.github.io/kappatrace/tour.html)

## Reproduce a finding

On Finney SN19, miner UID 129 fell from 19.034% to 13.520% of the modeled distribution. All eight eligible validators at the later block used one normalized weight profile. Swapping only the active stake distribution changes the modeled share by less than 0.001 basis points. The difference is attributable to weight rows in this model. Agreement alone says nothing about common control.

Run locally with Node 20+ and Python 3.11+. The CLI and site have zero npm dependencies. The included examples need no wallet, service key or network connection.

```sh
git clone https://github.com/EazyHood/kappatrace.git
cd kappatrace
npm test
python tools/audit.py
npm run sample
npm run offline
```

Open `offline/index.html` or `offline/tour.html`. For the source version use `npm run serve` and visit [localhost](http://127.0.0.1:8124). All JSON comparisons run in the browser. Local file contents and selections stay off the URL. There are no analytics calls.

## What to inspect

| Finney subnet | Earlier block | Later block | Modeled TV | Recorded TV | Largest replay gap |
| --- | ---: | ---: | ---: | ---: | ---: |
| [SN19](https://eazyhood.github.io/kappatrace/?sn=19) | 9,701,729 | 9,708,929 | 759.19 bp | 759.21 bp | 1.40 bp or less |
| [SN64](https://eazyhood.github.io/kappatrace/?sn=64) | 9,715,003 | 9,715,363 | 69.50 bp | 69.28 bp | 0.34 bp or less |
| [SN5](https://eazyhood.github.io/kappatrace/?sn=5) | 9,715,782 | 9,716,142 | 201.20 bp | 200.96 bp | 5.37 bp or less |
| [SN56](https://eazyhood.github.io/kappatrace/?sn=56) | 9,715,011 | 9,716,091 | <0.001 bp | 0.00 bp | 0.16 bp or less |

These are four deliberately different examples. The replay gap measures total variation between modeled and recorded incentive shares within one block. It is separate from the redistribution between blocks. One basis point corresponds to 0.01 percentage point. The table describes these samples only.

1. Select either side of a ribbon to follow the same hotkey digest. The ledger includes arrivals, exits and miners whose incentives are zero.
2. Inspect the validator weights. Compare normalized votes with their clipping cap and contribution to the rank.
3. Try [SN5 at 96% support](https://eazyhood.github.io/kappatrace/?sn=5&k=62914). The second replay changes, while recorded data and both fit checks remain fixed. Review the warning about commit–reveal.
4. Open **Review sensitivity** to remove one validator at a time at the original second block. Identical ballots and the largest omission answer different questions.
5. Export the JSON receipt. It includes input digests, the replay assumptions indicated by warnings, both observed and modeled changes, three signed effects per identity, and the omission test.

## Capture a pair

Use a trusted public Finney archive. The optional Python capture script makes read-only calls using [async-substrate-interface](https://pypi.org/project/async-substrate-interface/). It reads the finalized head, resolves Yuma epoch boundaries and uses the matching hash on every state query. It discards network addresses, identity descriptions and raw account keys. Hotkey digests are pseudonymous and linkable to public data.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements.txt
python tools/capture.py --netuid 64 --block 9715363 --count 2 --out snapshots
node bin/kappa.mjs diff snapshots/sn64-9715003.json snapshots/sn64-9715363.json
```

On Windows the activation command is `.venv\Scripts\Activate.ps1`. The default socket is `wss://archive.chain.opentensor.ai:443`. Omit `--block` for the latest completed step. A block argument is an inclusive upper bound. For a sparse pair such as SN56, capture each block with `--count 1`. Compare hashes with **Block details**. The browser accepts two files from the same subnet, earlier first. Files must follow [the snapshot format](METHOD.md#capture-format).

## Use a drift gate

```sh
node bin/kappa.mjs diff docs/snapshots/sn64-9715003.json docs/snapshots/sn64-9715363.json --fit-over-bp 2 --fail-over-bp 75 --json > receipt.json
```

| Exit | Meaning |
| ---: | --- |
| 0 | Successful analysis within the optional limits |
| 1 | Input, usage or read error |
| 2 | Modeled redistribution exceeds the configured limit |
| 3 | The replay gap exceeds its limit or recorded shares are unavailable |

The fit check takes precedence. Lower the drift limit to 60 bp to exercise exit 2 on SN64. A threshold is an operator decision. The example values have no universal meaning. Use `--kappa 62914` for a second-block counterfactual or `--top 12` for a longer terminal ranking.

## Reproducibility

The browser and CLI import [one estimator](docs/lib/trace.mjs). The [tests](test/trace.test.mjs) cover threshold ties above the safe-integer range, sparse rows, masks, UID reuse, unsupported projections, policy concentration, an exhaustive six-order comparison on 100 interacting examples, both CI gates and the real snapshots. The independent [Python audit](tools/audit.py) recomputes all eight baseline distributions with rational arithmetic and a different search for the cap.

Raw public captures are in [docs/snapshots](docs/snapshots). Regenerate the single web example module with `node tools/bundle.mjs` after intentionally replacing fixtures. The test command also checks that this module matches the stored files. Deployment requires only the static `docs` directory.

## Scope and credits

Built by EazyHood for the 2026 Bittensor Global Hackathon, Track 2, Developer Tools & Infrastructure. AI assistance was used for design, implementation, tests and documentation. The block observations come from the public network. This is an independent project with no endorsement by Bittensor.

The model uses public single-mechanism Yuma snapshots and estimates normalized miner shares. It excludes validator dividends, bonds, payouts, private commitments and intervening extrinsics. Read the [limitations](METHOD.md#limitations) before interpreting a gap.

Original project code is under [MIT](LICENSE). The product film uses real captures of this project, animated views of the same model outputs and an original instrumental score. Its [player](https://eazyhood.github.io/kappatrace/demo.html) includes a transcript and Spanish subtitles. The bundled IBM Plex fonts retain their [Sans](docs/assets/OFL-sans.txt) and [Mono](docs/assets/OFL-mono.txt) SIL Open Font Licenses. Public chain observations are documented with block hashes and capture times.
