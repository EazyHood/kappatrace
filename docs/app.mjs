import {compare,receipt,validate,resilience} from "./lib/trace.mjs";
import {sample} from "./lib/examples.mjs";
const $=id=>document.getElementById(id);
const cases={5:[9715782,9716142],19:[9701729,9708929],64:[9715003,9715363],56:[9715011,9716091]};
const params=new URLSearchParams(location.search);
let active="19",frames,inputs,report,audit,selected,page=0,revision=0,originalTV=0;
const perPage=12;
const text=(id,v)=>{$(id).textContent=v;};
const percent=(x,d=2)=>x==null?"—":(x*100).toFixed(d)+"%";
const bp=(n,d=2)=>n==null?"—":(n*10000).toFixed(d);
const signed=n=>Math.abs(n)<.0000005?"0.00":(n>0?"+":"−")+bp(Math.abs(n));
const dir=n=>Math.abs(n)<.0000005?"neutral":n>0?"gain":"loss";
const variable=(n,fill=false)=>"var(--"+dir(n)+(fill&&dir(n)!=="neutral"?"-fill":"")+")";
const num=x=>new Intl.NumberFormat("en-US").format(x);
const titleDate=s=>new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(new Date(s));
const label=r=>r.change==="left"?"UID "+r.uid+" · left":r.change==="moved"?"UID "+r.aUid+" → "+r.bUid:"UID "+r.uid;
const fmtBlock=n=>"#"+num(n);
const arrow='<svg aria-hidden="true"><use href="#arrow"/></svg>';
const changeTheme=mode=>{
  document.documentElement.dataset.theme=mode;
  $("theme").setAttribute("aria-label","Switch to "+(mode==="dark"?"light":"dark")+" theme");
  $("theme").querySelector("use").setAttribute("href",mode==="dark"?"#sun":"#moon");
};
let preferred="light";
try{preferred=localStorage.getItem("kt.theme")??(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");}catch{}
changeTheme(preferred==="dark"?"dark":"light");
$("theme").onclick=()=>{
  const mode=document.documentElement.dataset.theme==="light"?"dark":"light";
  changeTheme(mode);
  try{localStorage.setItem("kt.theme",mode);}catch{}
};

function syncURL(){
  const q=new URLSearchParams();
  if(active!=="local"){
    q.set("sn",active);
    if(selected)q.set("miner",selected);
    if(report?.scenario.overridden)q.set("k",String(report.scenario.kappa));
    if($("find").value)q.set("uid",$("find").value);
    if($("order").value!=="move")q.set("sort",$("order").value);
    if(page)q.set("p",String(page+1));
  }
  const value=q.toString();
  try{history.replaceState(null,"",location.pathname+(value?"?"+value:"")+location.hash);}catch{}
}

const bytesHex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
async function unpack(buffer){
  if(buffer.byteLength>16*1024*1024)throw Error("The file exceeds the 16 MiB limit.");
  let data;
  try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer));}
  catch{throw Error("This file does not contain valid UTF-8 JSON.");}
  validate(data);
  const sha=crypto.subtle?bytesHex(await crypto.subtle.digest("SHA-256",buffer)):null;
  return {data,buffer,sha};
}
async function bundled(id,n){
  const example=sample(id,n);
  const z=await unpack(new TextEncoder().encode(example.json).buffer);
  if(z.sha && z.sha!==example.hash)throw Error("Sample digest mismatch. Reload or choose a local capture.");
  z.sha=example.hash;
  if(z.data.netuid!==Number(id)||z.data.block!==n)throw Error("The example metadata does not match its file.");
  return z;
}
function download(body,name){
  const a=document.createElement("a");
  const url=URL.createObjectURL(new Blob([body],{type:"application/json"}));
  a.download=name;a.href=url;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function busy(value){
  $("case").disabled=value;
  $("export").disabled=value||!report;
  $("report").setAttribute("aria-busy",String(value));
  $("pending").hidden=!value;
  $("content").hidden=value||!report;
}
function start(pair,source,restore=false){
  const [a,b]=pair.map(item=>item.data);
  let override=Number(params.get("k"));
  if(!restore||!Number.isInteger(override)||override<1||override>65535)override=b.kappa;
  const computed=compare(a,b,{kappa:override});
  audit=resilience(b);
  inputs=pair;frames=[a,b];active=source;report=computed;
  originalTV=override===b.kappa?report.tv:compare(a,b).tv;
  $("case").querySelector("option[value=local]").hidden=active!=="local";
  $("case").value=active;
  $("kappa").value=String(override);
  selected=restore&&report.rows.some(r=>r.key===params.get("miner"))?params.get("miner"):report.rows[0].key;
  $("find").value=restore&&/^\d{1,5}$/.test(params.get("uid"))?params.get("uid"):"";
  $("order").value=restore&&["final","uid"].includes(params.get("sort"))?params.get("sort"):"move";
  page=restore&&/^\d{1,4}$/.test(params.get("p"))?Math.max(0,Number(params.get("p"))-1):0;
  $("problem").hidden=true;
  text("period","Finney · SN"+a.netuid+"  /  "+titleDate(a.time)+" – "+titleDate(b.time)+" UTC");
  busy(false);renderAudit();render();
  text("status","SN"+a.netuid+" loaded. Comparing "+report.rows.length+" identities.");
}
async function loadSample(source,restore=false){
  const id=++revision;
  busy(true);$("problem").hidden=true;
  try{
    const pair=await Promise.all(cases[source].map(n=>bundled(source,n)));
    if(revision===id)start(pair,source,restore);
  }catch(e){
    if(revision!==id)return;
    $("problem").hidden=false;
    $("problem").querySelector("span").textContent=e.message==="Failed to fetch"?"Could not read the example. Use the hosted version or open two local captures.":e.message;
    $("case").value=active;
    $("retry").onclick=()=>loadSample(source,restore);
    busy(false);
  }
}
$("case").onchange=()=>loadSample($("case").value);
$("files").onsubmit=async e=>{
  e.preventDefault();
  const submit=$("load");
  if(submit.disabled)return;
  submit.disabled=true;submit.setAttribute("aria-busy","true");submit.textContent="Reading files…";
  $("file-error").hidden=true;
  const pair=[];
  let field;
  try{
    for(const id of ["first","second"]){
      field=$(id);field.removeAttribute("aria-invalid");
      const file=field.files[0];
      if(!file||file.size>16*1024*1024)throw Error("Choose a JSON capture of at most 16 MiB.");
      pair.push(await unpack(await file.arrayBuffer()));
    }
    ++revision;
    start(pair,"local");$("importer").close();$("files").reset();
  }catch(err){
    $("file-error").hidden=false;text("file-error",err.message);
    field?.setAttribute("aria-invalid","true");field?.focus();
  }finally{submit.disabled=false;submit.removeAttribute("aria-busy");submit.textContent="Compare captures";}
};

function renderAudit(){
  const group=audit.profiles[0],count=audit.profiles.length;
  text("agreement",report.after.validators+" active validators · "+count+" distinct weight "+(count===1?"profile":"profiles")+" in the later block.");
  const share=percent(group.stake,2);
  text("influence",count===1?"All active stake used the same weight profile.":"The largest matching group held "+share+" of active stake.");
  $("profilebar").innerHTML=audit.profiles.map((p,i)=>'<span style="flex:'+p.stake+';opacity:'+(i===0?1:.4+.4*(i%2))+'"></span>').join("");
  const limit="The browser checks up to 128 active validators and three million edge visits.";
  const why=report.after.validators===1?"Only one validator has active stake.":limit;
  text("sensitivity-note",audit.leaveOneOut?"At block "+fmtBlock(audit.block)+", remove one validator at a time and redistribute its stake proportionally among the others. Compare with the original replay using the recorded κ.":why);
  $("omitted").innerHTML=audit.leaveOneOut?audit.leaveOneOut.map(r=>"<tr><td>"+r.uid+"</td><td>"+percent(r.stake,3)+"</td><td>"+bp(r.tv,3)+" bp"+(r.unallocated?" · no support":"")+"</td></tr>").join(""):'<tr><td colspan="3" class="empty">Single omissions unavailable for this capture.</td></tr>';
}
function renderChart(){
  const box=$("ribbons");
  const all=report.rows.filter(r=>r.a||r.b);
  const picked=report.rows.find(r=>r.key===selected);
  const top=all.sort((x,y)=>Math.max(y.a,y.b)-Math.max(x.a,x.b)||x.uid-y.uid).slice(0,8);
  if(picked&&!top.includes(picked)){
    if(top.length===8)top.pop();
    top.push(picked);
  }
  if(!top.length){box.replaceChildren();text("chartcaption","No supported miners in these blocks.");return;}
  const N=top.length;
  const lhs=top.slice().sort((a,b)=>b.a-a.a||a.uid-b.uid);
  const rhs=top.slice().sort((a,b)=>b.b-a.b||a.uid-b.uid);
  const peak=Math.max(1e-10,...top.map(r=>Math.max(r.a,r.b)));
  const elems=[];
  const groups=[];
  const rows=top.slice().sort((x,y)=>Number(x.key===selected)-Number(y.key===selected));
  for(const r of rows){
    const old=lhs.indexOf(r),now=rhs.indexOf(r),on=r.key===selected;
    const s=old*48+24,t=now*48+24;
    const w1=r.a?Math.max(2.7,16.8*r.a/peak):1, w2=r.b?Math.max(2.7,16.8*r.b/peak):1;
    const path="M0 "+(s-w1)+" C430 "+(s-w1)+" 570 "+(t-w2)+" 1000 "+(t-w2)+" V"+(t+w2)+" C570 "+(t+w2)+" 430 "+(s+w1)+" 0 "+(s+w1)+" Z";
    groups.push('<g data-key="'+r.key+'" class="'+(on?"selected":"")+'" style="--strand:'+variable(r.delta,true)+'"><path class="ribbon" d="'+path+'"/><path class="hit" d="M0 '+s+" C430 "+s+" 570 "+t+" 1000 "+t+'"/></g>');
  }
  function button(r,i,right){
    const uid=right?r.bUid:r.aUid,val=right?r.b:r.a,btn=document.createElement("button");
    btn.type="button";btn.dataset.key=r.key;
    btn.className=(right?"right":"left")+(r.key===selected?" selected":"");
    btn.setAttribute("aria-pressed",String(r.key===selected));
    btn.setAttribute("aria-label",label(r)+(right?" after ":" before ")+percent(val)+", change "+signed(r.delta)+" basis points");
    btn.style.top=(100*i/N)+"%";btn.style.setProperty("--tone",variable(r.delta));
    btn.innerHTML="<span>"+(uid===null?"—":"#"+uid)+"</span>"+percent(val);
    elems.push(btn);
  }
  lhs.forEach((r,i)=>button(r,i,false));
  rhs.forEach((r,i)=>button(r,i,true));
  box.style.setProperty("--count",String(N));
  box.innerHTML='<svg class="art" viewBox="0 0 1000 '+(N*48)+'" aria-hidden="true" preserveAspectRatio="none">'+groups.join("")+"</svg>";
  box.append(...elems);
  text("chartcaption",N+" of "+report.rows.length+" identities · Width shows share");
}
function hover(key){
  for(const el of $("ribbons").querySelectorAll("[data-key]"))el.classList.toggle("highlight",key===el.dataset.key);
}
$("ribbons").addEventListener("pointerover",e=>hover(e.target.closest("[data-key]")?.dataset.key));
$("ribbons").addEventListener("pointerleave",()=>hover(null));
$("ribbons").addEventListener("click",e=>{
  const el=e.target.closest("[data-key]");
  if(!el)return;
  const keyboard=e.detail===0;
  const side=el.classList.contains("right")?"right":"left";
  pick(el.dataset.key);
  if(keyboard)$("ribbons").querySelector("button."+side+'[data-key="'+selected+'"]')?.focus({preventScroll:true});
  if(matchMedia("(max-width: 940px)").matches&&!keyboard)$("selected").scrollIntoView({block:"center"});
});
const nameList=["Weight rows","Active stake","Threshold κ"];
function renderInspector(){
  const r=report.rows.find(row=>row.key===selected);
  text("selected",label(r));
  text("selectedtag",r.change==="same"?"Miner":r.change==="moved"?"New UID":r.change==="new"?"New hotkey":"Previous miner");
  $("change").className="total "+dir(r.delta);
  $("change").innerHTML=signed(r.delta)+" <small>bp</small>";
  $("pair").innerHTML=percent(r.a,3)+arrow+percent(r.b,3);
  const max=Math.max(1e-10,...r.phi.map(Math.abs));
  $("factors").innerHTML=r.phi.map((v,i)=>{
    const width=Math.abs(v)/max*50;
    return '<div class="factor"><div>'+nameList[i]+'</div><i aria-hidden="true"><b style="--tone:'+variable(v)+';left:'+(v>=0?50:50-width)+'%;width:'+width+'%"></b></i><span class="'+dir(v)+'">'+signed(v)+'</span></div>';
  }).join("");
  const precise=v=>percent(v,3);
  const lead=r.phi.map(Math.abs).indexOf(max);
  const equal=r.last.votes.length===report.after.validators&&r.last.votes.length>1&&r.last.votes.every(v=>Math.abs(v.weight-r.last.votes[0].weight)<1e-10);
  let msg=lead<0?"There is no change in the modeled share.":(["Validator weights explain the largest part of this move.","The active stake distribution accounts for the largest effect.","Changing κ has the largest effect on this miner."][lead]);
  if(r.aUid===null||r.bUid===null)msg="This hotkey is present at only one boundary. Its missing share is treated as zero.";
  else if(Math.abs(r.first.cap-r.last.cap)>.000005)msg+=" The clipping cap moved from "+precise(r.first.cap)+" to "+precise(r.last.cap)+".";
  else if(r.last.votes.length)msg+=" The clipping cap held near "+precise(r.last.cap)+".";
  if(equal && r.aUid!==null && r.bUid!==null && r.a && r.b)msg='All '+r.last.votes.length+' active validators assigned '+precise(r.last.votes[0].weight)+' to this miner in the second block. Changing κ alone leaves this cap intact.';
  text("explain",msg);
}
function pick(key){
  selected=key;renderChart();renderInspector();renderTable();syncURL();
  text("status",label(report.rows.find(r=>r.key===key))+" selected.");
}
function renderTable(){
  const search=$("find").value.trim();
  const rows=report.rows.filter(r=>!search||[r.aUid,r.bUid].some(u=>u!==null&&String(u).startsWith(search)));
  if($("order").value==="final")rows.sort((a,b)=>b.b-a.b||a.uid-b.uid);
  if($("order").value==="uid")rows.sort((a,b)=>a.uid-b.uid);
  page=Math.min(page,Math.max(0,Math.ceil(rows.length/perPage)-1));
  const start=page*perPage;
  const html=rows.slice(start,start+perPage).map(r=>'<tr class="'+(selected===r.key?"current":"")+'"><td><button data-key="'+r.key+'">'+label(r)+'</button>'+(r.change==="new"?"<small>New</small>":"")+"</td><td>"+percent(r.a,3)+"</td><td>"+percent(r.b,3)+'</td><td class="'+dir(r.delta)+'">'+signed(r.delta)+"</td>"+r.phi.map(v=>"<td>"+signed(v)+"</td>").join("")+"<td>"+(report.observedTV===null?"—":signed(r.observedB-r.observedA))+"</td></tr>").join("");
  $("miners").innerHTML=html||'<tr><td class="empty" colspan="8">No matching UID. <button id="clear">Clear search</button></td></tr>';
  text("pages",rows.length?(start+1)+"–"+Math.min(rows.length,start+perPage)+" of "+rows.length:"0 identities");
  $("prev").disabled=page<=0;
  $("next").disabled=start+perPage>=rows.length;
  if($("clear"))$("clear").onclick=()=>{$("find").value="";$("find").oninput();$("find").focus();};
}
$("miners").onclick=e=>{
  const el=e.target.closest("button[data-key]");if(!el)return;
  pick(el.dataset.key);const panel=document.querySelector(".inspector");
  panel.focus({preventScroll:true});panel.scrollIntoView({block:"center"});
};
$("order").onchange=$("find").oninput=()=>{page=0;renderTable();syncURL();};
$("prev").onclick=()=>{page--;renderTable();syncURL();};
$("next").onclick=()=>{page++;renderTable();syncURL();};

function showVotes(){
  const r=report.rows.find(x=>x.key===selected);
  text("votes-title",label(r)+" · Validator weights");
  text("vote-note","At the later block the cap is "+percent(r.last.cap,4)+". "+r.last.votes.length+" eligible validators assigned a positive weight.");
  const voted=(detail,key)=>detail.votes.find(x=>x.v===key);
  const html=report.voters.slice().sort((x,y)=>y.b-x.b).map(x=>{
    const a=voted(r.first,x.key),b=voted(r.last,x.key);
    return "<tr><td>"+(x.bUid??(x.aUid+" left"))+"</td><td>"+percent(x.b,2)+"</td><td>"+percent(a?.weight||0,3)+"</td><td>"+percent(b?.weight||0,3)+"</td><td>"+percent(b?.clipped||0,3)+"</td><td>"+percent(b?.contribution||0,3)+"</td></tr>";
  }).join("");
  $("voters").innerHTML=html;
}

function showSources(){
  const div=$("provenance");div.replaceChildren();
  for(const [i,info] of [report.before,report.after].entries()){
    const group=document.createElement("div");
    group.innerHTML="<h3>"+(i?"Later":"Earlier")+" · "+fmtBlock(info.block)+"</h3><p>"+titleDate(info.time)+" UTC · Runtime "+info.runtime+" · "+info.validators+" active validators<br>κ "+info.kappa+"/65535 · Replay gap "+bp(info.fitTV,3)+" bp</p><b>Block hash</b><span class=hash>"+info.hash+"</span><b>File SHA-256</b><span class=hash>"+(inputs[i].sha??"Unavailable in this browser")+"</span>";
    const btn=document.createElement("button");btn.className="inline";btn.textContent="Download capture "+(i?"B":"A");
    btn.onclick=()=>download(inputs[i].buffer,"sn"+info.netuid+"-"+info.block+".json");group.append(btn);div.append(group);
  }
  const p=document.createElement("p");
  p.textContent="Identities matched by hotkey digest. "+report.entrants+" entered, "+report.departures+" left. Largest attribution residual "+report.residual.toExponential(2)+" of total share. Verify the block hashes independently using the archive capture tool.";
  div.append(p);
}

function render(){
  const {before:a,after:b,scenario:s}=report;
  text("comparison-label",s.overridden?"Scenario redistribution":"Modeled redistribution");
  text("tv",percent(report.tv,4));text("observed",percent(report.observedTV,4));
  $("fit").innerHTML=(a.fitTV===null||b.fitTV===null?"—":bp(Math.max(a.fitTV,b.fitTV)))+" <small>bp</small>";
  text("vcount",a.validators===b.validators?String(b.validators):a.validators+" → "+b.validators);
  text("blockA","Before  "+fmtBlock(a.block));
  text("blockB",(s.overridden?"Scenario  ":"After  ")+fmtBlock(b.block));
  $("warnings").hidden=!report.warnings.length;text("warnings",report.warnings.join(" "));
  $("reset").disabled=!s.overridden;
  text("kout",percent(s.kappa/65535,2));
  $("kappa").setAttribute("aria-valuetext",percent(s.kappa/65535,3)+" support");
  document.querySelector(".experiment").classList.toggle("active",s.overridden);
  const change=report.tv-originalTV;
  text("scenario-text",s.overridden?"Hypothetical κ = "+s.kappa+" / 65535. "+(Math.abs(change)<.0000005?"Redistribution is unchanged at this threshold.":"Redistribution changes by "+signed(change)+" bp. Recorded values stay fixed."):"Adjust κ for the second block. The recorded distribution stays fixed.");
  $("stress").hidden=active==="local"||active==="5"&&s.kappa===62914;
  const gate=Math.ceil(report.tv*10000/25)*25;
  text("commandnote","The CLI exits with code 2 above "+gate+" bp of redistribution. A replay gap above 2 bp takes priority and exits with code 3.");
  const inputNames=[a,b].map(x=>(active==="local"?"":"docs/snapshots/")+"sn"+x.netuid+"-"+x.block+".json").join(" ");
  text("command","node bin/kappa.mjs diff "+inputNames+(s.overridden?" --kappa "+s.kappa:"")+" --fit-over-bp 2 --fail-over-bp "+gate);
  text("copy","Copy command");
  renderChart();renderInspector();renderTable();syncURL();
}
let timer;
function adjust(){
  if(!report)return;
  cancelAnimationFrame(timer);
  timer=requestAnimationFrame(()=>{
    report=compare(frames[0],frames[1],{kappa:Number($("kappa").value)});
    render();
  });
}
$("kappa").oninput=adjust;
$("stress").onclick=async()=>{
  if(active!=="5")await loadSample("5");
  if(active!=="5")return;
  $("kappa").value=62914;
  report=compare(frames[0],frames[1],{kappa:62914});
  selected=report.rows[0].key;
  render();
  $("selected").scrollIntoView({block:"center"});
  document.querySelector(".inspector").focus({preventScroll:true});
};
$("reset").onclick=()=>{$("kappa").value=frames[1].kappa;adjust();$("kappa").focus();};
$("export").onclick=()=>{
  const body=JSON.stringify({...receipt(report),resilience:audit,inputSHA256:inputs.map(z=>z.sha)},null,2)+"\n";
  download(body,"kappatrace-sn"+report.before.netuid+"-"+report.before.block+"-"+report.after.block+".json");
  text("status","Comparison exported as JSON.");
};
$("copy").onclick=async()=>{
  try{await navigator.clipboard.writeText($("command").textContent);text("copy","Copied");}
  catch{
    const r=document.createRange();r.selectNodeContents($("command"));
    const selection=getSelection();selection.removeAllRanges();selection.addRange(r);text("copy","Selected for copying");
  }
};
for(const btn of document.querySelectorAll("[data-dialog]"))btn.onclick=()=>{
  const id=btn.dataset.dialog;
  if(id==="votes")showVotes();
  if(id==="sources")showSources();
  $(id).showModal();
};
for(const btn of document.querySelectorAll(".dismiss"))btn.onclick=()=>btn.closest("dialog").close();
loadSample(Object.hasOwn(cases,params.get("sn"))?params.get("sn"):"19",true);
