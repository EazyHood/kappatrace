import {compare, replay, resilience} from "./lib/trace.mjs";

import {sample} from "./lib/examples.mjs";
const $=id=>document.getElementById(id);
const pct=(n,d=2)=>(n*100).toFixed(d)+"%";
const bp=(n,d=2)=>(n*10000).toFixed(d);
const cases=[[19,9701729,9708929],[5,9715782,9716142],[64,9715003,9715363]];
const load=async (sn,block)=>{
  return JSON.parse(sample(sn,block).json);
};
const label=(a,b)=>'<div class="figure-title"><span>'+a+'</span><span>'+b+"</span></div>";
const svg=(inner,h,desc)=>'<svg class="art opening" style="position:static" role="img" aria-label="'+desc+'" viewBox="0 0 580 '+h+'">'+inner+"</svg>";
const val=x=>x.toLocaleString("en-US");
let current=1,sets,results;
const query=new URLSearchParams(location.search);

function rank(d){
  const left=d.rows.slice().sort((x,y)=>y.a-x.a).slice(0,6);
  const right=left.slice().sort((x,y)=>y.b-x.b);
  const dots=[0,1,2,3,4].map(n=>'<line class="grid" x1="'+(120+85*n)+'" x2="'+(120+85*n)+'" y1="0" y2="340"/>').join("");
  let body=dots;
  for(const r of left.slice().reverse()){
    const n=left.indexOf(r),j=right.indexOf(r);
    const y=28+56*n,z=28+56*j,a=r.a*108,b=r.b*108;
    const tone=n===0?"var(--flag)":n===1?"var(--accent)":"var(--muted)";
    const part="M119 "+(y-a)+" C247 "+(y-a)+" 333 "+(z-b)+" 461 "+(z-b)+" V"+(z+b)+" C333 "+(z+b)+" 247 "+(y+a)+" 119 "+(y+a)+"Z";
    body+='<g fill="'+tone+'"><path d="'+part+'" stroke="var(--paper)" stroke-width="2" opacity="'+(n<=1?1:.52)+'"/><text x="0" y="'+(y+5)+'">#'+r.aUid+'</text><text x="108" text-anchor="end" y="'+(y+5)+'">'+pct(r.a,1)+'</text><text x="472" y="'+(z+5)+'">'+pct(r.b,1)+'</text><text x="580" text-anchor="end" y="'+(z+5)+'">#'+r.bUid+"</text></g>";
  }
  $("figure").innerHTML=label("#"+val(d.before.block),"#"+val(d.after.block))+svg(body,345,"Six miners ranked at each block. UID 178 overtakes UID 129.")+'<div class="chipline"><span>UID 129 · incentive share</span><strong>−'+bp(-d.rows[0].delta)+" bp</strong></div>";
}

function explain(d){
  const votes=d.rows[0].last.votes.slice().sort((a,b)=>b.stake-a.stake);
  const r=resilience(sets[0][1]);
  const markup=votes.map(v=>{
    const uid=d.voters.find(a=>a.key===v.v).bUid;
    return '<div class="line"><span>UID '+uid+'</span><i><b style="width:'+Math.max(0,v.weight*500)+'%"></b></i><span>'+pct(v.weight,3)+'</span></div>';
  }).join("");
  $("figure").innerHTML=label("Validator","Weight on UID 129 · 0–20%")+'<div class="ballots">'+markup+'</div><div class="chipline"><span>Distinct normalized profiles</span><strong>'+r.profiles.length+' of '+votes.length+"</strong></div>";
}
function simulate(pair,d){
  $("figure").innerHTML=label("SN5 · modeled TV","κ sensitivity")+'<div class="shock"><strong id="measure"></strong><span>redistributed</span></div><div id="spark"></div><div class="slider"><label for="trial">Support κ</label><input type="range" min="1" max="100" step="1" value="96" id="trial"><output for="trial" id="reading"></output></div>';
  const baseline=replay(pair[0]).shares;
  const series=[];
  for(let p=1;p<=100;p++){
    const k=Math.round(65535*p/100),projected=replay(pair[1],k);
    const ids=new Set([...baseline.keys(),...projected.shares.keys()]);
    let sum=0;
    for(const id of ids)sum+=Math.abs((baseline.get(id)??0)-(projected.shares.get(id)??0));
    series.push(sum/2);
  }
  const max=Math.max(...series)*1.09;
  const x=i=>8+i/99*562;
  const y=v=>175-166*v/max;
  const path=series.map((v,i)=>(i?"H"+x(i)+" V":"M"+x(i)+" ")+y(v)).join(" ");
  $("spark").innerHTML=svg('<line class="grid" x1="8" y1="175" x2="570" y2="175"/><path fill="none" stroke="var(--accent)" stroke-width="3.5" d="'+path+'"/><path stroke="var(--muted)" stroke-dasharray="5 5" d="M8 '+y(d.observedTV)+' H570"/><text x="10" y="135" fill="var(--muted)">Recorded '+pct(d.observedTV,4)+'</text><line stroke="var(--flag)" stroke-width="2" id="pin" y1="0" y2="175"/><circle id="dot" r="8" fill="var(--flag)"/><text x="8" y="202" fill="var(--muted)">1%</text><text x="570" text-anchor="end" y="202" fill="var(--muted)">100%</text>',210,"Redistribution depends on the support threshold. Use the slider to inspect each point.");
  $("trial").oninput=()=>{
    const level=Number($("trial").value),i=level-1,t=series[i];
    $("dot").setAttribute("cx",x(i));$("dot").setAttribute("cy",y(t));
    $("pin").setAttribute("x1",x(i));$("pin").setAttribute("x2",x(i));
    $("reading").textContent=level+"%";
    $("measure").textContent=pct(t,4);
    $("body").textContent="SN5 recorded "+pct(d.observedTV,4)+" redistribution. At "+level+"% support the model gives "+pct(t,4)+". Move κ to see which changes survive a higher threshold. Public weights only.";
    $("investigate").href="./?sn=5&k="+Math.round(level*65535/100);
  };
  $("trial").oninput();
}

function verify(d){
  const gap=Math.max(d.before.fitTV,d.after.fitTV);
  $("figure").innerHTML=label("Local check","Node 20+")+'<div class="terminal"><pre class="comment"># Repo root · SN64</pre><pre class="commandline">$ npm run sample</pre><div class="rule"></div><pre>Modeled TV    '+bp(d.tv,3)+' bp\nRecorded TV   '+bp(d.observedTV,3)+' bp\nReplay gap    '+bp(gap,3)+' bp</pre><div class="rule"></div><pre>Fit gate      '+(gap<=.0002?"PASS":"CHECK")+'   limit 2 bp\nDrift gate    '+(d.tv<=.0075?"PASS":"CHECK")+'   limit 75 bp</pre></div>';
}
function show(id){
  if(!sets)return;
  current=id;
  document.body.classList.toggle("shade",id===1||id===3);
  const [d19,d5,d64]=results;
  const pages=[
    ["SN19   /   Compare two epochs","Why did miner 129 lose the lead?","Its modeled incentive share fell from "+pct(d19.rows[0].a,3)+" to "+pct(d19.rows[0].b,3)+". KappaTrace follows the same miner across two public Bittensor blocks.",19],
    ["SN19   /   Trace the change","Eight votes. One profile.","The eight active validators submitted the same normalized row. Changing their stake mix alone leaves the allocation unchanged. The weight rows explain the "+bp(-d19.rows[0].delta)+" bp drop.",19],
    ["SN5   /   Test a scenario","How much support is enough?","",5],
    ["SN64   /   Check the replay","Put a limit on drift.","The model is within "+(Math.ceil(Math.max(d64.before.fitTV,d64.after.fitTV)*1e6)/100).toFixed(2)+" bp of the recorded shares at both blocks. Set a separate limit on redistribution, then save the input hashes and verdict as JSON.",64],
  ];
  const [step,title,prose,sn]=pages[id-1];
  $("eyebrow").textContent=step;$("title").textContent=title;$("body").textContent=prose;
  $("investigate").hidden=false;
  $("investigate").href="./?sn="+sn;
  if(id===1)rank(d19);
  if(id===2)explain(d19);
  if(id===3)simulate(sets[1],d5);
  if(id===4)verify(d64);
  $("page").textContent="0"+id+" / 04";
  $("advance").innerHTML=(id===4?"Open tool":"Next step")+' <span aria-hidden="true">→</span>';
  for(const b of document.querySelectorAll("[data-step]")){
    if(Number(b.dataset.step)===id)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");
  }
  try{history.replaceState(null,"","?step="+id);}catch{}
  document.querySelector(".copy").classList.add("start");$("figure").classList.add("start");
  if(scrollY>0)scrollTo(0,0);
}
$("advance").onclick=()=>{if(current<4)show(current+1);else location.href="./?sn=64";};
for(const item of document.querySelectorAll("[data-step]"))item.onclick=()=>show(Number(item.dataset.step));
document.addEventListener("keydown",e=>{
  if(e.target.tagName==="INPUT"||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==="ArrowLeft")show(Math.max(1,current-1));
  if(e.key==="ArrowRight")show(Math.min(4,current+1));
});
try{
  sets=await Promise.all(cases.map(([n,a,b])=>Promise.all([load(n,a),load(n,b)])));
  results=sets.map(([a,b])=>compare(a,b));
  show(["1","2","3","4"].includes(query.get("step"))?Number(query.get("step")):1);
}catch{
  $("title").textContent="The captures could not load.";
  $("body").textContent="Check your connection or use Open replay to select a pair of local files.";
  $("advance").textContent="Retry";$("advance").onclick=()=>location.reload();
  for(const item of document.querySelectorAll("[data-step]"))item.disabled=true;
}
