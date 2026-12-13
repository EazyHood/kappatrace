#!/usr/bin/env node
import { readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { compare, receipt, resilience, VERSION } from "../docs/lib/trace.mjs";

const help = `KappaTrace ${VERSION}
  node bin/kappa.mjs diff BEFORE.json AFTER.json [options]

  --json             Print a replay receipt, including SHA-256 for each input
  --fail-over-bp n   Exit 2 when modeled incentive TV exceeds n basis points
  --fit-over-bp n    Exit 3 when recorded/model TV exceeds n bp or is missing
  --kappa n          Set a hypothetical second κ, an integer from 1 to 65535
  --top n            Show n identities, default 8

  One basis point is 0.01 percentage point of incentive share.
  The fit gate always uses the actual second κ. Input errors exit 1.`;

function numberArg(value, min, max, label, integer=false) {
  if (value===undefined) return undefined;
  const n = Number(value);
  if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(n) || n<min || n>max || (integer&&!Number.isInteger(n)))
    throw new Error("Invalid "+label+". Expected "+(integer?"an integer ":"")+"between "+min+" and "+max+".");
  return n;
}

function read(name) {
  const st=statSync(name);
  if (!st.isFile() || st.size>16*1024*1024) throw new Error("Choose a regular JSON file of at most 16 MiB.");
  const data=readFileSync(name);
  let input;
  try { input=JSON.parse(data.toString("utf8")); } catch { throw new Error("Invalid JSON in snapshot."); }
  return {input,sha256:createHash("sha256").update(data).digest("hex")};
}
const bp = n => n==null?"missing":(n*10000).toFixed(3);
const signed = n => (Math.abs(n)<.00000005?"0.000":(n>0?"+":"")+bp(n)).padStart(10);

function run() {
  const {values:v,positionals:p}=parseArgs({allowPositionals:true,options:{
    json:{type:"boolean"},help:{type:"boolean",short:"h"},kappa:{type:"string"},
    top:{type:"string"},"fail-over-bp":{type:"string"},"fit-over-bp":{type:"string"}
  }});
  if (v.help || !p.length) { console.log(help); return v.help?0:1; }
  if (p.length!==3 || p[0]!=="diff") throw new Error("Expected diff BEFORE.json AFTER.json. Run with --help.");
  const gate=numberArg(v["fail-over-bp"],0,10000,"drift limit");
  const fit=numberArg(v["fit-over-bp"],0,10000,"fit limit");
  const kappa=numberArg(v.kappa,1,65535,"κ",true);
  const top=numberArg(v.top,1,8192,"row limit",true)??8;
  const a=read(p[1]), b=read(p[2]);
  const result=compare(a.input,b.input,{kappa});
  const audit=resilience(b.input);
  const fitFail=fit!==undefined && [result.before,result.after].some(x=>x.fitTV==null || x.fitTV*10000>fit);
  const driftFail=gate!==undefined && result.tv*10000>gate;
  const decision={driftLimitBP:gate??null,fitLimitBP:fit??null,fitFail,driftFail,exitCode:fitFail?3:driftFail?2:0};
  if (v.json) {
    console.log(JSON.stringify({...receipt(result),resilience:audit,inputSHA256:[a.sha256,b.sha256],decision},null,2));
  } else {
    console.log(`KappaTrace  SN${result.before.netuid}  #${result.before.block} → #${result.after.block}`);
    if (result.scenario.overridden) console.log("SCENARIO   second κ = "+kappa+"/65535. Recorded values are unchanged.");
    console.log("Modeled TV  "+bp(result.tv)+" bp   Recorded TV  "+bp(result.observedTV)+" bp");
    console.log("Replay gap  "+bp(result.before.fitTV)+" / "+bp(result.after.fitTV)+" bp");
    console.log("Active row profiles  "+audit.profiles.length+"   Largest group  "+(audit.profiles[0].stake*100).toFixed(2)+"% of stake");
    if(audit.leaveOneOut) console.log("Largest single omission  "+bp(audit.leaveOneOut[0].tv)+" bp at validator UID "+audit.leaveOneOut[0].uid);
    console.log("\nUID A → B        Δ bp    Weights     Stake         κ");
    for (const r of result.rows.slice(0,top)) {
      console.log((String(r.aUid??"—")+" → "+String(r.bUid??"—")).padEnd(11)+signed(r.delta)+r.phi.map(signed).join(""));
    }
    for (const msg of result.warnings) console.error("Note: "+msg);
    if (fit!==undefined) console.log("Fit gate   "+(fitFail?"CHECK":"PASS")+"   limit "+fit+" bp");
    if (gate!==undefined) console.log("Drift gate "+(driftFail?"CHECK":"PASS")+"   limit "+gate+" bp");
  }
  return decision.exitCode;
}

try { process.exitCode=run(); }
catch (e) { console.error("KappaTrace: "+e.message); process.exitCode=1; }
