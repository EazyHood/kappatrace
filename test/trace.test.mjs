import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {compare, receipt, replay, validate, resilience} from "../docs/lib/trace.mjs";

const near = (a,b,tol=3e-13)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const key=i=>i.toString(16).padStart(24,"0");
function fixture(block=200) {
  return {format:"kappatrace/1",network:"finney",mode:"Yuma",netuid:64,block,hash:"0x"+block.toString(16).padStart(64,"0"),
    runtime:502,tempo:99,commitReveal:false,time:"2026-12-13T21:28:24Z",kappa:32767,threshold:"5",cutoff:100,owner:null,
    rows:[0,1,2,3].map(i=>({uid:i,key:key(i),registered:31,updated:180,consensus:0,observed:i<2?0:30000,
      stake:["70","30","0","0"][i],permit:i<2,weights:i<2?[[2,i===0?8:2],[3,i===0?2:8]]:[]}))};
}

test("Weighted consensus clips each column before normalization",()=>{
  const p=replay(fixture());
  near(p.details.get(key(2)).cap,.8);
  near(p.details.get(key(3)).cap,.2);
  near(p.details.get(key(2)).raw,.62);
  near(p.normalizer,.82);
  near(p.shares.get(key(2)),.62/.82);
  near(p.shares.get(key(3)),.2/.82);
});
test("An absent vote is zero and still counts in the stake denominator",()=>{
  const g=fixture();g.rows[0].weights=[[2,1]];
  const p=replay(g);
  near(p.details.get(key(3)).cap,0);near(p.shares.get(key(2)),1);
});
test("The u16 boundary includes exactly sufficient support, even above 2^53",()=>{
  const g=fixture();
  g.rows[0].stake=(32767n*100000000000000n).toString();
  g.rows[1].stake=(32768n*100000000000000n).toString();
  near(replay(g).details.get(key(2)).cap,.8);
  g.rows[0].stake=(BigInt(g.rows[0].stake)-1n).toString();
  near(replay(g).details.get(key(2)).cap,.2);
});
test("Permit, activity, owner, threshold and self masks use distinct predicates",()=>{
  const g=fixture();
  g.rows[0].permit=false;
  near(replay(g).shares.get(key(2)),.2);
  g.rows[0].permit=true; g.rows[0].updated=99;
  near(replay(g).shares.get(key(2)),.2);
  g.rows[0].updated=100;
  near(replay(g).shares.get(key(2)),.62/.82);
  g.threshold="40";
  g.rows[0].weights.push([0,90]);
  near(replay(g).shares.get(key(2)),.8);
  g.rows[0].permit=false; g.owner=0;
  near(replay(g).shares.get(key(0)),.9);
  g.threshold="100";
  near(replay(g).shares.get(key(0)),.9);
});
test("A registration at the weight update invalidates the old edge",()=>{
  const g=fixture(); g.rows[2].registered=180;
  assert.equal(replay(g).shares.has(key(2)),false);
  near(replay(g).shares.get(key(3)),1);
});
test("Recycle detection follows identities and never silently merges a reused slot",()=>{
  const a=fixture(),b=fixture(201);
  b.rows[2].key=key(40);
  const c=compare(a,b);
  assert.equal(c.entrants,1); assert.equal(c.departures,1);
  assert.equal(c.rows.filter(r=>r.uid===2).length,2);
  near(c.tv,.62/.82);
});
test("A parameter override leaves recorded observations and the actual fit gap unchanged",()=>{
  const a=fixture(),b=fixture(201);
  const base=compare(a,b),scenario=compare(a,b,{kappa:59000});
  near(base.tv,0); near(base.after.fitTV,scenario.after.fitTV);
  near(scenario.tv,Math.abs(.62/.82-.5));
  assert.ok(scenario.scenario.overridden);
  for (const r of scenario.rows) { near(r.phi[0],0); near(r.phi[1],0); near(r.phi[2],r.delta); }
  assert.equal(b.kappa,32767);
});
test("No positive clipped support has an explicit unallocated mass",()=>{
  const a=fixture(),b=fixture(201);
  b.rows[0].weights=[];b.rows[1].weights=[];
  const x=compare(a,b);
  near(x.tv,1);assert.ok(x.warnings.some(m=>m.includes("unallocated")));
  assert.ok(x.residual<1e-12);
});
test("Six permutation paths reproduce all three Shapley effects on 100 interactions",()=>{
  let rnd=110354;
  function random(n){ rnd=(Math.imul(rnd,1664525)+1013904223)>>>0;return 1+(rnd%n); }
  for(let z=0;z<100;z++){
    const a=fixture(), b=fixture(201);
    for(const g of [a,b]){
      g.kappa=random(65535);
      for(const v of g.rows.slice(0,2)) { v.stake=String(random(1000)+5);v.weights=[[2,random(100)],[3,random(100)]]; }
    }
    const c=compare(a,b);
    for(const r of c.rows.filter(r=>r.uid>=2)){
      const effect=[0,0,0];
      for(const order of ["012","021","102","120","201","210"]){
        const h=structuredClone(a);
        let x=r.a;
        for(const f of order){
          if(f==="2")h.kappa=b.kappa;
          else for(let j=0;j<2;j++){
            const prop=f==="0"?"weights":"stake";h.rows[j][prop]=b.rows[j][prop];
          }
          const y=replay(h).shares.get(r.key);
          effect[Number(f)]+=(y-x)/6;x=y;
        }
      }
      effect.forEach((v,i)=>near(v,r.phi[i]));
    }
    near(c.residual,0);
  }
});
test("Invalid rows, timestamps, negative inputs and cross-network comparisons fail closed",()=>{
  for (const change of [
    g=>g.rows[1].weights.push([2,1]),g=>g.rows[0].weights.push([5,100]),g=>g.rows[2].key=g.rows[0].key,
    g=>g.rows[2].stake="-1",g=>g.rows[2].stake=9007199254740992,g=>g.rows[1].stake="18446744073709551616",
    g=>g.rows[0].observed=NaN,g=>g.kappa=0,g=>g.rows[2].uid=1,g=>g.time="bad",g=>g.network="unknown",
    g=>g.rows[1].updated=201,g=>g.rows[1].weights=[[3,1.5]]
  ]){ const h=fixture();change(h);assert.throws(()=>validate(h)); }
  assert.throws(()=>compare(fixture(),fixture()));
  assert.throws(()=>compare(fixture(201),fixture(199)));
  assert.throws(()=>compare(fixture(),{...fixture(201),netuid:19}));
  assert.throws(()=>replay({...fixture(),threshold:"1000"}));
});

const sample=n=>fileURLToPath(new URL("../docs/snapshots/"+n+".json",import.meta.url));
const aPath=sample("sn64-9715003"), bPath=sample("sn64-9715363");
const load=path=>JSON.parse(readFileSync(path));
test("Finney SN64 regression agrees with both recorded distributions within 0.35 bp",()=>{
  const d=compare(load(aPath),load(bPath));
  assert.equal(d.rows[0].uid,82);
  near(d.tv*10000,69.5,.01);
  near(d.observedTV*10000,69.28,.01);
  assert.ok(Math.max(d.before.fitTV,d.after.fitTV)*10000<.35);
  assert.ok(d.residual<1e-14);assert.equal(receipt(d).rows.length,d.rows.length);
});
test("Finney SN19 has a large change and low absolute replay error",()=>{
  const d=compare(load(sample("sn19-9701729")),load(sample("sn19-9708929")));
  near(d.tv*10000,759.19,.01);
  assert.equal(d.rows[0].uid,129);
  assert.ok(Math.max(d.before.fitTV,d.after.fitTV)*10000<1.5);
});
test("Deleting one vote reruns the nonlinear consensus instead of subtracting a bar",()=>{
  const g=fixture(),x=resilience(g);
  assert.equal(x.profiles.length,2); near(x.hhi,.58);
  near(x.leaveOneOut[0].tv,.62/.82-.2);
  assert.equal(x.leaveOneOut[0].uid,0);
  g.rows[1].weights=[[3,4],[2,16]];
  const y=resilience(g);
  assert.equal(y.profiles.length,1);near(y.hhi,1);near(y.leaveOneOut[0].tv,0);
  g.rows[0].permit=false;
  assert.equal(resilience(g).leaveOneOut,null);
});
test("SN5 sensitivity differs from chain observations and exposes masking caveats",()=>{
  const a=load(sample('sn5-9715782')),b=load(sample('sn5-9716142'));
  const standard=compare(a,b),stress=compare(a,b,{kappa:62914});
  near(stress.tv*1e4,118.87,.01);near(stress.observedTV*1e4,200.96,.01);
  near(stress.observedTV,standard.observedTV);
  assert.ok(stress.warnings.some(w=>w.includes('Commit')));
  assert.ok(resilience(b).profiles.length>1);
});
test("Stationary SN56 captures do not trigger a drift alert",()=>{
  const d=compare(load(sample('sn56-9715011')),load(sample('sn56-9716091')));
  assert.ok(d.tv*10000 < .0001); near(d.observedTV,0);
});
const cli=fileURLToPath(new URL("../bin/kappa.mjs",import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[cli,"diff",aPath,bPath,...args],{encoding:"utf8"});
test("CLI has distinct success, input, drift and fit codes plus input digests",()=>{
  assert.equal(run().status,0);
  assert.equal(run("--kappa","abc").status,1);
  assert.equal(run("--top","0").status,1);
  assert.equal(run("--fail-over-bp","60").status,2);
  assert.equal(run("--fit-over-bp","0.01","--fail-over-bp","10").status,3);
  const row=run("--fail-over-bp","70","--json");
  assert.equal(row.status,0);
  const data=JSON.parse(row.stdout);
  assert.match(data.inputSHA256[0],/^76ae8d9d/);assert.match(data.inputSHA256[1],/^71469610/);
  assert.equal(data.decision.driftFail,false);
});
