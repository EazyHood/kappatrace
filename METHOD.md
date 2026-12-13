# How to read an incentive change

Start with two questions. How closely can the public inputs reproduce the recorded incentive vector at **each** block? If that agreement is good enough for the task, which input changes account for the movement **between** the two modeled vectors?

KappaTrace estimates the miner incentive stage described in [Bittensor’s consensus guide](https://www.bittensor.com/docs/internals/consensus). The implementation follows the data flow of [the sparse epoch](https://github.com/opentensor/subtensor/blob/91ecc5cc1ee943ff2c783c0cca64ef49795f0ad8/pallets/subtensor/src/epoch/run_epoch.rs#L717-L1020) and its [weighted quantile](https://github.com/opentensor/subtensor/blob/91ecc5cc1ee943ff2c783c0cca64ef49795f0ad8/pallets/subtensor/src/epoch/math.rs#L1121-L1170). These links pin a reference implementation. Each capture records its actual runtime spec version separately.

## Capture format

A capture is one UTF-8 JSON object, at most 16 MiB. [SN64 at block 9,715,363](docs/snapshots/sn64-9715363.json) is a complete example. Use the [capture script](tools/capture.py) to resolve `LastYumaStepBlock` at or before a finalized block. Every state read for the capture uses the resulting step hash. The script checks the metagraph block, last step, subnet, mechanism count and epoch mode. Keep a trusted archive connection and verify both hashes before relying on a receipt.

| Field | Meaning |
| --- | --- |
| format, network, mode | `kappatrace/1`, `finney`, `Yuma` |
| netuid, block, hash, time | Subnet number, finalized height, lowercase 0x-prefixed 32-byte block hash and UTC ISO time to whole seconds |
| runtime, tempo, cutoff | Runtime spec version, epoch tempo and activity cutoff in blocks |
| kappa, threshold | Integer support numerator in 1…65,535 and minimum stake in native integer units as a decimal string |
| owner, commitReveal | Owner hotkey slot or null, and a flag indicating commit–reveal |
| rows | 1…4,096 rows ordered from UID 0, with up to 300,000 nonzero edges overall |

Each row stores its numeric `uid`, a 24-hex-character `key`, the block numbers `registered` and `updated`, a decimal unsigned 64-bit `stake` string, a boolean `permit`, the recorded unsigned 16-bit `observed` incentive and `consensus`, and an array of unique `[destinationUID, weight]` pairs with positive 16-bit weights. The exporter keeps the first 96 bits of SHA-256 over UTF-8 `KappaTrace.v1/` followed by the archive client’s string form of the hotkey. The digest is pseudonymous. Anyone with access to public hotkeys can reproduce it. Use consistent serialization across captures.

## One replay

1. Map recipients and validators by digest before comparing two blocks. A UID may be recycled. A digest seen on only one side has zero share on the opposite side.
2. Keep positive active stake for validators with a permit and sufficient stake, allowing the owner exception. The activity condition is `updated + cutoff >= block`. A positive active stake total is required. A validator with an empty ballot still enters the denominator.
3. Remove self-votes except for the owner. Discard an edge when the source row was updated at or before the recipient’s registration block. Normalize surviving outgoing rows independently to sum to one. Absent votes have weight zero.
4. For a recipient, sort nonzero votes by descending normalized weight. Stop at the first weight for which the cumulative supporting stake times 65,535 is at least κ times total active stake. That weight is the cap. If support falls short, set the cap to zero. The support comparison uses exact BigInt arithmetic.
5. Clip each vote to its recipient’s cap. For each recipient, sum the products of active stake fraction and clipped vote. Divide these ranks by their sum to obtain incentive shares. The receipt exposes the normalizing sum. A zero sum leaves all modeled mass unallocated and raises a warning.

The support convention includes equality. The independent [rational audit](tools/audit.py) searches distinct thresholds in ascending order with exact fractions. It checks the per-identity shares and both SHA-256 digests against the CLI on every bundled pair. The 10⁻¹² tolerance applies to the two implementations of this model. The separate **replay gap** compares the model with chain data.

## Measuring and attributing a change

Recorded incentives are divided by their sum per block. All-zero observations make the fit unavailable. For distributions on the union of digests, total variation is one half the sum of absolute differences. Multiplying by 10,000 gives basis points. For example, a transfer of a 1% share from one identity to another gives 100 bp. The calculation adds an extra coordinate for unallocated mass, so a move from full allocation to zero allocation measures 10,000 bp. Treat that case as a failed allocation and investigate the warning before interpreting the change.

For each identity let `f(S)` be its share after replacing a subset S of earlier inputs with later inputs. The three inputs are the masked and normalized weight rows W, eligible active stake S including the eligibility mask, and κ. An absent row contributes zero weight in a hybrid. Each corner renormalizes ranks across the entire subnet. A change to a registration mask therefore belongs to W. A permit change belongs to active stake.

For each factor, take the marginal share change from switching it in each of the six possible orders. Average those six values. Equivalently, the weights of the four possible predecessor sets are 1/3, 1/6, 1/6 and 1/3. This is the three-player Shapley allocation. It splits interactions without privileging an order. The three signed values add to the modeled change for that identity up to floating-point rounding. The report gives the largest absolute residual. Absolute magnitudes across factors can overlap or cancel and need not sum to total variation.

A κ override changes the hypothetical later corner. Both replay gaps, observed redistribution and the omission audit retain the on-chain settings. Removing a validator redistributes stake among the remaining eligible validators and recomputes every cap. Proportional normalized ballots form one profile. The concentration index is the sum of squared profile stake fractions. Shared scoring code can produce identical ballots. Neither concentration nor omission sensitivity establishes coordination.

## Limitations

- The capture reads public state **after** a step. Permit turnover, stake changes, row edits and same-block transactions can separate this snapshot from the inputs used during execution. Pending private commitments and their runtime masks cannot be recovered here.
- The model uses binary64 for normalized weights and ranks. Runtime fixed-point operations, reward rounding, and recorded 16-bit fields can introduce differences. A fit warning above 10 bp flags cases for inspection. Choose a tolerance appropriate to the investigation.
- A digest match is an identity convention. Ownership can change, and hypothetical combinations of two states can be infeasible on-chain. Attribution describes the replay under those interventions. It does not identify anyone’s intentions.
- Only single-mechanism Finney Yuma snapshots are supported. Bonds, dividends, token emissions, prices and payout forecasts are outside the calculation. The tool makes no transfers. Uploaded JSON is checked for shape and bounds. Authenticity still depends on where the captures came from.
- With E nonzero edges and V active validators, one projection costs at most O(E log(V+1) + N) time for N identities and O(E + N) space. The comparison evaluates up to eight hybrid corners plus one baseline check. The optional V omissions run only for 2…128 voters and at most three million active edge visits before sorting. A missing omission table means the check was skipped.
