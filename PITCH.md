# KappaTrace · a review tool for subnet maintainers

**2026 Bittensor Global Hackathon · Track 2 · Developer Tools & Infrastructure**

[Watch the 50-second demo](https://eazyhood.github.io/kappatrace/demo.html) · [Open the four-step walkthrough](https://eazyhood.github.io/kappatrace/tour.html) · [Read the method](METHOD.md) · [Run a local check](README.md#use-a-drift-gate)

## The question that starts a review

A miner’s incentive share drops by five percentage points. The miner wants to know why. The subnet maintainer needs to decide whether to examine the scoring code, a change in eligible validators, or the consensus threshold. A historical chart can locate the drop. Answering the next question takes two matching metagraphs, a reconstruction of the clipping rule and a way to inspect failed reconstructions.

KappaTrace puts those steps into a single review. The operator checks agreement with recorded incentives before using an explanation. They can follow a recycled UID back to its hotkey digest, inspect each vote and cap, and export the evidence as JSON. A CLI can fail a check separately for poor replay agreement and excessive modeled drift. A reviewer can open the same captures offline without trusting a hosted analysis service.

## Evidence from public Finney state

- **SN19.** At blocks 9,701,729 and 9,708,929, the modeled share of UID 129 went from 19.034% to 13.520%. Eight eligible validators shared one normalized ballot at the second block. Reweighting stake accounts for less than 0.001 bp of that miner’s modeled change. Start by reviewing the weight rows.
- **SN5.** One profile covered 77.98% of eligible stake at block 9,716,142. The largest individual omission changed the replay by 73.84 bp. A maintainer can inspect the corresponding ballot and try a higher κ without touching the subnet. Ballot agreement by itself cannot establish common ownership.
- **SN64 and SN56.** The other two pairs provide a smaller shift and a near-flat comparison. Together the examples let a reviewer test whether the tool can distinguish change from a quiet interval.

The four pairs are selected cases. They establish technical feasibility on real state. Customer willingness to pay remains untested.

## How to reach the first users

Start with maintainers of single-mechanism Yuma subnets that publish scoring changes. Offer a reproducible before-and-after analysis with each release discussion. Put one command and an example receipt in validator release checklists. Ask validators and miners to reproduce the same result locally.

For a first pilot, invite five subnet teams to compare the time required to explain a past incident with and without KappaTrace. Record the time to a reproducible explanation, fraction of epochs within a team-defined fit bound and false alarms per release. A useful first milestone would be three teams independently running the check on two successive releases. No pilots or partnerships have been secured.

## What could sustain the work

Keep the replay engine, capture format and CLI open under MIT. Test an optional hosted service at **US$49 per monitored subnet per month** for scheduled archival captures, retention, release comparisons and team alerts. This is a pricing hypothesis. Measure archive request volume, retained bytes and support hours before offering a plan. Cache by subnet and finalized hash so that multiple subscribers can share a public capture. All analysis works locally today.

The next technical priority is a runtime-specific comparison of pre-step masks with the public post-step replay. Publish a fit history by runtime version and mark unsupported versions explicitly. Add mechanisms only after collecting independent test pairs. Users should always be able to audit a warning or leave the service with their captures and receipts.
