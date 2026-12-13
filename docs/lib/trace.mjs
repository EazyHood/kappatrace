// KappaTrace. The browser and the CLI import this same dependency-free model.
export const VERSION = "1.0.0";
export const FACTORS = ["weights", "stake", "kappa"];
const DEN = 65535;
const sum = xs => xs.reduce((n, v) => n + v, 0);
const read = (o, k) => o.get(k) ?? 0;
const check = (yes, what) => { if (!yes) throw new Error(what); };
const whole = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const units = v => typeof v === "string" && /^(0|[1-9][0-9]{0,19})$/.test(v) && BigInt(v) <= 18446744073709551615n;

export function validate(g) {
  check(g && g.format === "kappatrace/1", "Expected a kappatrace/1 snapshot. Export it with tools/capture.py.");
  check(g.mode === "Yuma" && g.network === "finney", "This version supports single-mechanism Yuma on Finney.");
  check(whole(g.netuid, 1, DEN) && whole(g.block, 1, Number.MAX_SAFE_INTEGER), "Invalid netuid or block.");
  check(typeof g.hash === "string" && /^0x[0-9a-f]{64}$/.test(g.hash), "Invalid block hash.");
  check(typeof g.time === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(g.time)
    && Number.isFinite(Date.parse(g.time)), "Expected a UTC block time.");
  check(whole(g.runtime, 0, 2**32 - 1) && whole(g.tempo, 1, DEN), "Invalid runtime or tempo.");
  check(typeof g.commitReveal === "boolean" && whole(g.cutoff, 0, 2**32 - 1)
    && whole(g.kappa, 1, DEN) && units(g.threshold), "Invalid consensus parameters.");
  check(Array.isArray(g.rows) && whole(g.rows.length, 1, 4096), "Expected 1–4,096 UID rows.");
  const n = g.rows.length;
  check(g.owner === null || whole(g.owner, 0, n-1), "Invalid owner slot.");
  const keys = new Set();
  let edges = 0;
  for (const [i, r] of g.rows.entries()) {
    check(r && r.uid === i, "Rows must be ordered by UID, starting at zero.");
    check(typeof r.key === "string" && /^[0-9a-f]{24}$/.test(r.key) && !keys.has(r.key), "Invalid or duplicate identity digest.");
    keys.add(r.key);
    check(units(r.stake) && typeof r.permit === "boolean", "Invalid stake or validator permit at UID "+i+".");
    check(whole(r.registered, 0, g.block) && whole(r.updated, 0, g.block), "Invalid registration or update block at UID "+i+".");
    check(whole(r.observed, 0, DEN) && whole(r.consensus, 0, DEN), "Invalid recorded incentive or consensus at UID "+i+".");
    check(Array.isArray(r.weights) && r.weights.length <= n, "Invalid weight list at UID "+i+".");
    const destinations = new Set();
    for (const p of r.weights) {
      check(Array.isArray(p) && p.length === 2 && whole(p[0], 0, n-1) && whole(p[1], 1, DEN)
        && !destinations.has(p[0]), "Invalid or repeated weight destination at UID "+i+".");
      destinations.add(p[0]);
    }
    edges += destinations.size;
    check(edges <= 300000, "Snapshot exceeds the 300,000-edge limit.");
  }
  return g;
}

// Normalize each public row independently, including dormant validators. The
// eligibility mask is part of S, so an inactive row can still be held fixed
// when evaluating a counterfactual that changes only S.
function prepare(g) {
  const byKey = new Map(), stakes = new Map(), rows = new Map(), observed = new Map();
  const threshold = BigInt(g.threshold);
  let total = 0n, skipped = 0, masked = 0;
  const emitted = sum(g.rows.map(r => r.observed));
  for (const r of g.rows) {
    byKey.set(r.key, r);
    observed.set(r.key, emitted ? r.observed / emitted : 0);
    const units = BigInt(r.stake);
    const owner = r.uid === g.owner;
    const eligible = (owner || (r.permit && units >= threshold)) && r.updated + g.cutoff >= g.block;
    if (eligible && units > 0n) {
      stakes.set(r.key, units);
      total += units;
    } else if (r.weights.length) skipped++;
    if (!r.weights.length) continue;
    const weights = new Map();
    let norm = 0;
    for (const [j, w] of r.weights) {
      const recipient = g.rows[j];
      if ((!owner && j === r.uid) || r.updated <= recipient.registered) { masked++; continue; }
      weights.set(recipient.key, w);
      norm += w;
    }
    if (norm) {
      for (const [key,w] of weights) weights.set(key, w/norm);
      rows.set(r.key, weights);
    }
  }
  check(total > 0n, "No eligible stake in block "+g.block+". Check the permit and activity fields.");
  return {g, byKey, stakes, total, rows, observed, emitted, skipped, masked};
}

// Missing weights are zero and still count in total stake. Compare cumulative
// raw stake to the exact rational threshold before converting shares to floats.
function project(W, S, kappa) {
  const columns = new Map();
  for (const [v, stake] of S.stakes) {
    const row = W.rows.get(v);
    if (!row) continue;
    for (const [j, w] of row) {
      if (!columns.has(j)) columns.set(j, []);
      columns.get(j).push({v, stake, w});
    }
  }
  const target = S.total * BigInt(kappa);
  const shares = new Map(), details = new Map();
  let normalizer = 0;
  for (const [j, voters] of columns) {
    voters.sort((a,b) => b.w-a.w || (a.v < b.v ? -1 : a.v > b.v ? 1 : 0));
    let cumulative = 0n, cap = 0;
    for (const {stake, w} of voters) {
      cumulative += stake;
      if (cumulative*65535n >= target) { cap = w; break; }
    }
    let rank = 0, raw = 0, support = 0, supportAtCap = 0;
    const votes = [];
    for (const {v, w, stake} of voters) {
      const s = Number(stake)/Number(S.total);
      const clipped = Math.min(cap, w);
      raw += s*w;
      rank += s*clipped;
      support += s;
      if (w >= cap) supportAtCap += s;
      votes.push({v, stake:s, weight:w, clipped, contribution:s*clipped});
    }
    normalizer += rank;
    details.set(j, {cap, rank, raw, support, supportAtCap:cap ? supportAtCap : 1, votes});
  }
  if (normalizer > 0) for (const [j, d] of details) shares.set(j, d.rank/normalizer);
  return {shares, details, normalizer};
}

export function replay(snapshot, override) {
  const s = prepare(validate(snapshot));
  const k = override ?? s.g.kappa;
  check(whole(k,1,DEN), "κ must be an integer from 1 to 65,535.");
  return project(s,s,k);
}

// Empty projections leave the entire unit of mass unallocated. The extra
// dimension makes TV defined even for disjoint counterfactual validator sets.
function tv(keys, lhs, rhs) {
  let delta = 0, unallocated = 0;
  for (const k of keys) {
    const d = read(lhs,k)-read(rhs,k);
    delta += Math.abs(d);
    unallocated += d;
  }
  return Math.min(1, (delta + Math.abs(unallocated)) / 2);
}
const blank = {cap:0, rank:0, raw:0, support:0, supportAtCap:1, votes:[]};

function descriptor(state,p,fit) {
  const {g} = state;
  return {network:g.network,netuid:g.netuid,block:g.block,hash:g.hash,time:g.time,runtime:g.runtime,
    kappa:g.kappa,validators:state.stakes.size,uidCount:g.rows.length,threshold:g.threshold,
    maskedEdges:state.masked,skippedRows:state.skipped,commitReveal:g.commitReveal,
    normalizer:p.normalizer,fitTV:fit};
}

export function compare(before, after, options={}) {
  validate(before); validate(after);
  check(before.netuid === after.netuid, "Choose two captures from the same subnet.");
  check(before.block < after.block && before.hash !== after.hash, "The second capture must be from a later block.");
  const A = prepare(before), B = prepare(after);
  const k = options.kappa ?? after.kappa;
  check(whole(k,1,DEN), "κ must be an integer from 1 to 65,535.");
  const keys = [...new Set([...A.byKey.keys(), ...B.byKey.keys()])];
  const projections = [];
  const cache = new Map();
  // A three-factor Shapley value is the average marginal change over six orders.
  // Reuse identical corners when the original and hypothetical κ agree.
  for (let mask=0; mask<8; mask++) {
    const threshold = (mask&4) ? k : before.kappa;
    const cacheKey = (mask&3)+"/"+threshold;
    if (!cache.has(cacheKey)) cache.set(cacheKey, project((mask&1)?B:A, (mask&2)?B:A, threshold));
    projections.push(cache.get(cacheKey));
  }
  const p = projections[0], q = projections[7];
  const current = k===after.kappa ? q : project(B,B,after.kappa);
  const fitA = A.emitted ? tv(keys,p.shares,A.observed) : null;
  const fitB = B.emitted ? tv(keys,current.shares,B.observed) : null;
  let residual = 0;
  const rows = keys.map(key => {
    const a=A.byKey.get(key), b=B.byKey.get(key);
    const y = projections.map(d=>read(d.shares,key));
    const phi = [0,0,0];
    for (let f=0; f<3; f++) {
      const bit = 1<<f;
      for (let z=0; z<8; z++) if (!(z&bit)) {
        const mass = (z===0 || (z|bit)===7) ? 1/3 : 1/6;
        phi[f] += mass*(y[z|bit]-y[z]);
      }
    }
    const d = y[7]-y[0];
    residual = Math.max(residual,Math.abs(d-sum(phi)));
    return {key,uid:b?.uid ?? a.uid,aUid:a?.uid ?? null,bUid:b?.uid ?? null,
      change: !a ? "new" : !b ? "left" : a.uid !== b.uid ? "moved" : "same",
      a:y[0],b:y[7],delta:d,phi,observedA:read(A.observed,key),observedB:read(B.observed,key),
      first:p.details.get(key)??blank,last:q.details.get(key)??blank};
  });
  rows.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta) || b.b-a.b || a.uid-b.uid);
  const warnings=[];
  if (before.commitReveal || after.commitReveal) warnings.push("Commit–reveal is enabled. Only public rows are available. Pending commit masks are not modeled.");
  if (before.runtime!==after.runtime) warnings.push("Runtime versions differ. Both blocks use the same replay model.");
  if (projections.some(x=>!x.normalizer)) warnings.push("A factor combination has no clipped support. Its incentive mass is treated as unallocated.");
  if (fitA===null || fitB===null) warnings.push("At least one capture has no recorded incentive distribution.");
  if (fitA>.001 || fitB>.001) warnings.push("Recorded and modeled shares differ by more than 10 bp of total variation. Check the replay before drawing conclusions.");
  const entrants = rows.filter(r=>r.change==="new").length, departures=rows.filter(r=>r.change==="left").length;
  const voters = [...new Set([...A.stakes.keys(),...B.stakes.keys()])].map(key=>({
    key,aUid:A.byKey.get(key)?.uid??null,bUid:B.byKey.get(key)?.uid??null,
    a:Number(A.stakes.get(key)??0n)/Number(A.total),b:Number(B.stakes.get(key)??0n)/Number(B.total)}));
  const effect = FACTORS.map((_,i)=>sum(rows.map(r=>Math.abs(r.phi[i])))/2);
  return {version:VERSION, before:descriptor(A,p,fitA),after:descriptor(B,current,fitB),
    scenario:{kappa:k,overridden:k!==after.kappa,normalizer:q.normalizer},tv:tv(keys,p.shares,q.shares),
    observedTV:A.emitted && B.emitted ? tv(keys,A.observed,B.observed) : null,
    effect, residual,entrants,departures,rows,voters,warnings};
}

// This diagnostic always uses the observed settings at the second block.
// A coincident ballot can reflect the published scoring rule. It is not
// evidence of common control. Group proportional rows after normalization.
export function resilience(snapshot) {
  const s=prepare(validate(snapshot));
  const keys=[...s.byKey.keys()];
  const groups=new Map();
  let edges=0;
  for(const [key,stake] of s.stakes){
    const row=s.rows.get(key)??new Map();
    const signature=JSON.stringify([...row].sort(([a],[b])=>a<b?-1:1));
    if(!groups.has(signature)) groups.set(signature,{uids:[],stake:0,empty:!row.size});
    const group=groups.get(signature);
    group.uids.push(s.byKey.get(key).uid);
    group.stake+=Number(stake)/Number(s.total);
    edges+=row.size;
  }
  const profiles=[...groups.values()].sort((a,b)=>b.stake-a.stake);
  const hhi=sum(profiles.map(x=>x.stake*x.stake));
  const base=project(s,s,s.g.kappa);
  let leaveOneOut=null;
  if(s.stakes.size>1 && s.stakes.size<=128 && s.stakes.size*edges<=3000000){
    leaveOneOut=[];
    for(const [key,stake] of s.stakes){
      const stakes=new Map(s.stakes);
      stakes.delete(key);
      const alternative=project(s,{stakes,total:s.total-stake},s.g.kappa);
      leaveOneOut.push({uid:s.byKey.get(key).uid,stake:Number(stake)/Number(s.total),
        tv:tv(keys,base.shares,alternative.shares),unallocated:!alternative.normalizer});
    }
    leaveOneOut.sort((a,b)=>b.tv-a.tv||b.stake-a.stake||a.uid-b.uid);
  }
  return {block:s.g.block,profiles,hhi,leaveOneOut};
}

export function receipt(result) {
  const {rows,voters,...rest}=result;
  return {...rest, factors:FACTORS, units:"share of 1", rows:rows.map(({first,last,...r})=>({
    ...r,capA:first.cap,capB:last.cap,rawA:first.raw,rawB:last.raw,rankA:first.rank,rankB:last.rank
  })),voters};
}
