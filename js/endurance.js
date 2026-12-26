/* Endurance Mode: 10K to 50 mile plans. Separate from the track plans, which it
   never changes. It reuses the pace engine, heart-rate model and session layout
   in index.html, and fills the same PLAN shape so check-off, export, sync and
   Strava matching all work. "How it works" section 9 explains the rules.       */

const MI=1609.344;
const RACES={  // km · longest long run (mi, hours) · long run share of the week · taper weeks incl. race week · weeks and peak miles below which the plan warns
  '10k':{n:'10K',km:10,long:12,hrs:2,share:.4,taper:1,weeks:6,peak:20},
  '15k':{n:'15K',km:15,long:13,hrs:2,share:.4,taper:2,weeks:8,peak:22},
  half:{n:'Half marathon',km:21.0975,long:15,hrs:2.25,share:.4,taper:2,weeks:10,peak:25},
  marathon:{n:'Marathon',km:42.195,long:22,hrs:3.5,share:.5,taper:3,weeks:12,peak:35},
  '50k':{n:'50K',km:50,long:24,hrs:4.5,share:.5,taper:3,weeks:14,peak:40},
  '50mi':{n:'50 mile',km:80.467,long:26,hrs:5.5,share:.5,taper:3,weeks:16,peak:45}
};
const TUNEUPS=Object.assign({'5k':{n:'5K',km:5}},RACES);
const END_IDS=['eRace','eGoal','eSeedD','eSeedT','eVol','ePeak','eLong','eDpw','eDay','eStart'];
let races=[];      // planMode lives in index.html, next to S

/* ============ SETUP FORM ============ */
function setMode(m){
  planMode=m==='endurance'?m:'track';
  document.body.classList.toggle('endurance',planMode==='endurance');
  ['track','endurance'].forEach(k=>document.getElementById('mode-'+k).setAttribute('aria-pressed',String(k===planMode)));
  drawHR();
}
function drawRaces(){
  const opt=(v,l,on)=>`<option value="${v}"${v===on?' selected':''}>${l}</option>`;
  document.getElementById('races').innerHTML=races.map((m,i)=>`
   <div class="meetrow racerow">
    <div><label>Race name</label><input value="${esc(m.nm)}" oninput="races[${i}].nm=this.value"></div>
    <div><label>Date</label><input type="date" value="${esc(m.dt)}" onchange="races[${i}].dt=this.value"></div>
    ${i?`<div><label>Distance</label><select onchange="races[${i}].ds=this.value">${Object.entries(TUNEUPS).map(([k,r])=>opt(k,r.n,m.ds)).join('')}</select></div>
    <div><label>Effort</label><select onchange="races[${i}].ty=this.value">${opt('B','Race it',m.ty)}${opt('C','Training effort',m.ty)}</select></div>
    <button type="button" class="x" aria-label="Remove race" onclick="races.splice(${i},1);drawRaces()">×</button>`:'<div class="hint" style="align-self:center">Your goal race. The plan is built backward from this date.</div>'}
   </div>`).join('');
}
function addRace(){ races.push({nm:'Tune-up',dt:'',ds:'half',ty:'B'}); drawRaces(); }
const cleanRace=m=>({nm:m.nm,dt:m.dt,ds:TUNEUPS[m.ds]?m.ds:'half',ty:m.ty});

(function(){
  const collect=window.collectSettings, apply=window.applySettings;
  // a track season is saved exactly as before; these fields are added only in Endurance Mode
  window.collectSettings=function(){
    const d=collect(); if(planMode!=='endurance') return d;
    d.mode='endurance'; END_IDS.forEach(id=>{d[id]=document.getElementById(id).value;}); d.races=races;
    return d;
  };
  window.applySettings=function(d){
    if(d&&d.mode==='endurance'){
      END_IDS.forEach(id=>{ if(d[id]!==undefined) setField(document.getElementById(id),d[id]); });
      if(Array.isArray(d.races)&&d.races.length) races=d.races.map(cleanRace);
      drawRaces();
    }
    setMode(d&&d.mode); apply(d);
  };
  const t=new Date(), g=new Date(t); g.setDate(g.getDate()+16*7+(7-g.getDay())%7);
  const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  document.getElementById('eStart').value=iso(t);
  races=[{nm:'Goal race',dt:iso(g),ds:'marathon',ty:'A'}]; drawRaces();
  ['eSeedD','eSeedT'].forEach(id=>{const el=document.getElementById(id);['input','change'].forEach(e=>el.addEventListener(e,drawHR));});
})();

/* ============ RACE TIMES ============
   VDOT equivalents hold up well to the half marathon. For the marathon they were
   about 10 minutes too fast for the median recreational runner (Vickers & Vertosick
   2016), so a marathon planned from a shorter race gets 5% added. Ultras extend the
   marathon time by distance^1.15, which is a loose, flat-course guess.            */
function raceTimes(km,V,seedKm){
  const best=equiv(km*1000,V); if(km<=21.1||(km<=42.2&&seedKm>=42)) return {best,plan:best};
  const m=equiv(42195,V), mp=seedKm>=42?m:m*1.05;
  if(km<=42.2) return {best:m,plan:mp};
  const f=Math.pow(km/42.195,1.15); return {best:m*f,plan:mp*f};
}

/* ============ PLAN ============ */
function endurancePhases(nw,race){
  const taper=Math.min(race.taper,Math.max(1,Math.floor(nw/3))), rem=nw-taper;
  const spec=Math.max(1,Math.min(8,Math.round(rem*.35))), bld=Math.max(0,Math.min(6,Math.round(rem*.3),rem-spec)), base=Math.max(0,rem-spec-bld);
  const L=[['Base','#4ba3f5'],['Build','#2ec27e'],['Race specific','#ff8a3d'],['Taper · rest up','#ff4d6d']], out=[];
  [base,bld,spec,taper].forEach((n,ph)=>{for(let j=0;j<n;j++) out.push({ph,name:L[ph][0],c:L[ph][1],step:j,of:n});});
  return out;
}
/* Quality sessions for a week, most important first. */
function enduranceSessions(ph,race,V,gp,mi){
  const v=k=>vAt(V,PCT[k]), km=race.km;
  const strides=mk('Easy run with strides','r',[reps(6,100,v('R'),60,'a fast, relaxed pace','r')],'Strides are short runs that build to fast, then ease off. Think smooth, not all-out.');
  const thr=(n,d,rest)=>mk('Threshold','t',[reps(n,d,v('T'),rest,'threshold pace','t')],'Comfortably hard. You should finish feeling you could do one more.');
  const cv=mk('Fast steady 1000s','cv',[reps(5,1000,v('CV'),90,'fast steady pace','cv')],'Builds fitness without the strain of all-out intervals.');
  const rp=(n,d,rest)=>mk('Race pace','i',[reps(n,d,gp,rest,'race pace','t')],'Learn exactly what goal pace feels like.');
  let list, cap={r:9,t:Math.max(3,mi*.1),cv:Math.max(2.5,mi*.08),i:Math.max(2.5,mi*.1)};
  if(ph===0) list=[mk('Threshold miles','t',[reps(3,1600,v('T'),60,'threshold pace','t')],'Controlled. This is the start of the ladder.'),strides];
  else if(ph===1) list=[thr(4,1600,60),km<22?mk('Hard intervals','i',[reps(5,1000,v('I'),150,'hard interval pace','i')],'Hard but even. The last rep should match the first.'):cv];
  else if(ph===2) list=km<=15?[rp(6,1000,90),thr(4,1600,60)]:km<22?[rp(3,3200,120),cv]:km<43?[thr(3,3200,120),cv]:[thr(4,1600,60)];
  else list=km>43?[strides]:[rp(km<=15?4:3,km<=15?800:1600,90)];
  // keep hard running to a sensible slice of the week
  return list.map(s=>Object.assign({},s,{cap:cap[s.tag]}));
}
const trimTo=(sets,capMi)=>sets.map(r=>{let n=r.n; while(n>2&&n*r.dist/MI>capMi) n--; return n===r.n?r:Object.assign({},r,{n,prog:'trimmed to suit weekly miles'});});

function buildEndurance(opts){
  const quiet=!!(opts&&opts.quiet), stop=m=>{if(!quiet)alert(m);return false;};
  const g=id=>document.getElementById(id).value, race=RACES[g('eRace')];
  races[0].ds=g('eRace'); races[0].ty='A';
  const seed=TUNEUPS[g('eSeedD')], seedT=parseT(g('eSeedT')), perMile=(t,km)=>t/(km/1.609344);
  const sane=(t,km)=>perMile(t,km)>210&&perMile(t,km)<1500;
  if(!sane(seedT,seed.km)) return stop('Enter your recent race time like 48:30 or 1:45:00');
  const goalT=g('eGoal').trim()?parseT(g('eGoal')):0;
  if(goalT&&!sane(goalT,race.km)) return stop('Enter your goal time like 48:30 or 3:45:00, or leave it blank');
  const vol0=+g('eVol'), peak=Math.max(+g('ePeak'),vol0), long0=Math.max(3,+g('eLong')||0), dpw=+g('eDpw'), longDay=+g('eDay');
  if(!(vol0>=8&&peak<=150)) return stop('Enter the miles you run in a normal week now (8 or more)');
  if(!g('eStart')||!races[0].dt) return stop('Pick a start date and a goal race date');
  const start=fromIso(g('eStart')), goal=fromIso(races[0].dt);
  const d0=new Date(start); d0.setDate(d0.getDate()-(d0.getDay()+6)%7);
  const nw=Math.floor(Math.round((goal-d0)/864e5)/7)+1;
  if(nw<4||nw>60) return stop('Your goal race needs to be between 4 weeks and a year from your start date');

  S={mode:'endurance',ev:race.n,dpw,vol:vol0,peak,start:g('eStart'),maxSess:0,adj:{},prs:{}};
  const V=vdot(seed.km*1000,seedT), hr=hrModel(+g('lthr'),+g('hrmax'),+g('hrrest'),+g('hrcap'),V);
  const easy=hr?[hr.vFast,hr.vSlow]:[vAt(V,.70),vAt(V,.62)], eMid=(easy[0]+easy[1])/2, band=`${perMi(easy[0])}–${perMi(easy[1])}/mi`;
  const est=raceTimes(race.km,V,seed.km), target=goalT||est.plan;
  // race-pace training never runs faster than a recent race supports
  const gp=race.km*1000/(Math.max(target,est.best)/60);
  const mEst=raceTimes(42.195,V,seed.km), mp=race.km>43?42195/(mEst.plan/60):gp;

  const phases=endurancePhases(nw,race), nTaper=phases.filter(p=>p.ph===3).length;
  const cuts={1:[.5],2:[.65,.45],3:[.75,.55,.4]}[nTaper], shrink={1:[0],2:[.55,0],3:[.6,.4,0]}[nTaper];
  const timeCap=race.hrs*3600/(MI/eMid*60), half=x=>Math.floor(x*2)/2;
  const tune=races.slice(1).filter(m=>m.dt&&m.dt>=g('eStart')&&m.dt<races[0].dt);
  const weeks=[], hist=[long0]; let v=vol0, top=0, topLong=long0, raced=false, atCeil=0, specN=0, fewer=false;

  for(let i=0;i<nw;i++){
    const p=phases[i], ws=new Date(d0); ws.setDate(ws.getDate()+i*7); const we=new Date(ws); we.setDate(we.getDate()+6);
    const taper=p.ph===3, down=!taper&&i>0&&(i+1)%4===0&&i<nw-nTaper-1, last=i===nw-1;
    if(!taper&&i>0&&p.ph<2) v=Math.min(peak,v*1.08);
    if(!taper&&!down){ atCeil=v>=peak-.5&&p.ph<2?atCeil+1:0; if(atCeil>3){v=peak*.93;atCeil=0;} }
    let mi=taper?top*cuts[p.step]:down?v*.8:v; if(!taper) top=Math.max(top,v);
    // long run: at most 10% beyond the longest of the past four weeks (Frandsen 2025)
    const recent=Math.max(...hist.slice(-4)), hard=p.ph===2&&!down&&specN++%3!==1;
    // full length waits for the race-specific weeks, unless the runner is already there
    const cap=Math.max(race.long*[.75,.9,1,1][p.ph],Math.min(long0,race.long));
    let long=taper?half(topLong*shrink[p.step]):half(Math.min(cap,timeCap,recent*1.1,mi*race.share));
    if(down) long=half(Math.min(long,recent*.75)); else if(hard&&race.km>16) long=half(long*.88);
    long=taper&&!long?0:Math.max(3,long); if(!taper) topLong=Math.max(topLong===long0?0:topLong,long);

    // which days run: rest falls after the long run first, then two days before it
    const at=o=>(longDay+o)%7, rest={7:[],6:[1],5:[1,5],4:[1,3,5]}[dpw].map(at);
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,j)=>({d,type:rest.includes(j)?'rest':'easy'}));
    if(long) days[longDay]={d:days[longDay].d,type:'long',mi:long};
    let q=enduranceSessions(p.ph,race,V,gp,mi).map(s=>Object.assign({},s,{sets:trimTo(taper?s.sets:progressSets(s.sets,p.step,down,false),s.cap)}));
    const nQ=mi<30||dpw===4||down||taper||raced||(hard&&race.km>40)?1:2;
    q.slice(0,nQ).forEach((s,k)=>{ const j=at([2,4][k]); if(days[j].type==='easy') days[j]={d:days[j].d,type:'q',tag:s.tag,title:s.name,sess:s}; });
    const b2b=race.km>43&&hard&&days[at(6)].type==='easy'; if(b2b) days[at(6)].mi=Math.max(4,Math.round(long*(race.km>60?.6:.45)));
    raced=false;

    // races sit on their real dates and push hard work out of the days around them
    const here=j=>{const x=new Date(ws);x.setDate(x.getDate()+j);return isoDay(x);}, warn=[];
    tune.filter(m=>m.dt>=here(0)&&m.dt<=here(6)).forEach(m=>{
      const j=days.findIndex((_,k)=>here(k)===m.dt), t=TUNEUPS[m.ds], rmi=t.km/1.609344, ease=k=>{if(days[k]&&days[k].type!=='rest'&&days[k].type!=='race') days[k]={d:days[k].d,type:'easy'};};
      if(j<0||days[j].type==='race') return;
      days[j]={d:days[j].d,type:'race',meet:m,mi:Math.round(rmi*10)/10};
      [j-2,j-1,j+1].forEach(ease); if(rmi>=9||Math.abs(j-longDay)<=2) ease(longDay);
      const second=days[at(4)]; if(second.type==='q') ease(at(4));
      if(m.ty==='B'&&rmi>=13) raced=true;
      long=Math.max(days[longDay].type==='long'?long:0,rmi);
      warn.push(m.ty==='C'?`<b>${esc(m.nm||t.n)} at training effort.</b> It replaces other work this week. Do not race it.`:`<b>Tune-up race week.</b> ${esc(m.nm||t.n)} replaces ${rmi>=9?'the long run':'a workout'}.`);
      if(rmi>recent*1.1) warn.push(`This race is more than 10% longer than anything in the past month. Treat the second half as optional.`);
    });
    if(last){
      const j=days.findIndex((_,k)=>here(k)===races[0].dt);
      days.forEach((d,k)=>{ if(k>j||k===j-2) days[k]={d:d.d,type:'rest'}; else if(k===j-1||d.type==='long') days[k]={d:d.d,type:'easy',mi:k===j-1?3:undefined}; });
      if(j>=0&&j<4) days.forEach((d,k)=>{ if(d.type==='q'&&k>=j-2) days[k]={d:d.d,type:k===j-2?'rest':'easy',mi:3}; });
      days[j]={d:days[j].d,type:'race',goal:true,meet:races[0],mi:Math.round(race.km/1.609344*10)/10};
      warn.push('<b>Race week.</b> Nothing you do now adds fitness. Sleep, eat, and keep the easy runs easy.');
    }
    if(i===nw-2){                                    // a Monday or Tuesday race still gets two light days before it
      const near=new Date(goal); near.setDate(near.getDate()-2);
      days.forEach((d,k)=>{ if(here(k)>=isoDay(near)&&(d.type==='q'||d.type==='long')) days[k]={d:d.d,type:'easy',mi:3}; });
    }
    days.forEach((d,k)=>{ if(here(k)<g('eStart')) days[k]={d:d.d,type:'rest'}; });
    if(down) warn.push('<b>Down week.</b> Miles drop about 20% so the last three weeks can sink in. Do not add anything back.');
    if(taper&&!last&&p.step===0) warn.push('<b>Taper starts.</b> Miles come down, pace stays. Feeling flat for a few days is normal.');
    if(b2b&&days[at(6)].type==='easy'&&days[longDay].type==='long') warn.push('<b>Back-to-back weekend.</b> Two longer runs in a row teach tired legs with less risk than one huge day.');

    // share out the miles; drop the second workout before squeezing easy days under 3 miles
    const wu=wuMiles(mi), sum=()=>days.reduce((a,d)=>a+(d.goal||d.type==='rest'?0:d.type==='q'?Math.max(3,Math.round(sessMiles(d.sess,wu))):d.mi||0),0);
    let open=()=>days.filter(d=>d.type==='easy'&&!d.mi);
    while(open().length&&(mi-sum())/open().length<3){ const k=days.map(d=>d.type).lastIndexOf('q'); if(k<0||days.filter(d=>d.type==='q').length<2) break; days[k]={d:days[k].d,type:'easy'}; }
    const n=open().length, each=n?(mi-sum())/n:0, lim=last?5:Math.max(5,Math.min(11,topLong*.6)); let carry=0;
    open().forEach(d=>{ const want=each+carry; d.mi=Math.max(3,Math.min(Math.round(lim),Math.round(want))); carry=want-d.mi; });
    days.forEach(d=>{ if(d.type==='q') d.mi=Math.max(3,Math.round(sessMiles(d.sess,wu))); });

    // rounding must not push a week past the runner's own ceiling
    // take from the biggest easy day first, then turn 3-mile easy days into rest
    if(!last) for(let over=Math.round(days.reduce((a,d)=>a+(d.mi||0),0)-Math.max(peak,mi));over>0;){
      const e=days.map((d,k)=>[d,k]).filter(x=>x[0].type==='easy').sort((a,b)=>b[0].mi-a[0].mi)[0]; if(!e) break;
      if(e[0].mi>3){e[0].mi--;over--;} else {days[e[1]]={d:e[0].d,type:'rest'};over-=3;fewer=true;}
    }

    // words for the cards, print view, calendar and workout page
    const hrTxt=hr?`${hr.floor}–${hr.cap} bpm`:'Easy enough to talk';
    days.forEach((d,k)=>{
      if(d.type==='easy'){ const ml=b2b&&k===at(6)&&d.mi>=4; Object.assign(d,{title:ml?'Medium-long run':'Easy run',sub:band,detail:hrTxt}); }
      if(d.type==='q'){ Object.assign(d,{sub:d.sess.sets.map(r=>`${r.n}×${r.dist%1600===0?r.dist/1600+'mi':r.dist+'m'}`).join(' + '),detail:`${perMi(d.sess.sets[0].dist/(d.sess.sets[0].tgt/60))}/mi`}); }
      if(d.type==='long') describeLong(d,{hard,race,mp,easy,eMid,band,hrTxt,step:p.step,of:p.of});
      if(d.type==='race') describeRace(d,{V,seed,mp,target,easy,hr,race});
    });
    hist.push(long||0);
    weeks.push({i,ws,we,phase:p,step:p.step,V,hr,warn,days,meet:last?races[0]:undefined,vol:{mi:Math.round(days.reduce((a,d)=>a+(d.mi||0),0)),down,taper}});
  }

  const notes=[];
  if(goalT&&goalT<est.best*.99) notes.push(`<b>Your goal is ahead of your current fitness.</b> A ${fmt(seedT)} ${seed.n} points to ${fmt(est.best)} at best${est.plan>est.best?`, and ${fmt(est.plan)} is the safer plan`:''}. Race-pace work is set at ${perMi(gp)}/mi until a new race result supports faster.`);
  if(nw<race.weeks) notes.push(`<b>Short runway.</b> ${nw} weeks is less than the ${race.weeks} this distance usually needs, so the long run may not reach full length.`);
  const longest=Math.max(...weeks.flatMap(w=>w.days.filter(d=>d.type==='long').map(d=>d.mi)));
  if(peak<race.peak) notes.push(`<b>Low peak miles for this distance.</b> ${peak} a week holds the long run to ${longest} miles. ${race.peak} or more is a safer floor.`);
  if(fewer) notes.push('<b>Some weeks have extra rest days.</b> Your weekly ceiling does not stretch to that many runs of 3 miles or more.');
  const lost=races.slice(1).filter(m=>m.dt&&!tune.includes(m));
  if(lost.length) notes.push(`${lost.map(m=>esc(m.nm||'A race')).join(', ')} falls outside this plan's dates, so it is not included.`);
  PLAN={mode:'endurance',V0:V,V,Vend:V,weeks,champ:races[0],nw,race,seed,seedT,est,target,goalT,gp,mp,easy,band,hr,notes,longest,peakMi:Math.max(...weeks.slice(0,-1).map(w=>w.vol.mi))};
  renderEndurance(); if(!quiet) go(2);
  if(window.__onSeasonBuilt) window.__onSeasonBuilt(quiet);
  return true;
}

/* ============ LONG RUNS AND RACES ============ */
const fuelLine=sec=>sec<75*60?'':sec<150*60?'Fuel: 30 to 60 g of carbs an hour, starting in the first 30 minutes':'Fuel: 60 to 90 g of carbs an hour, starting in the first 30 minutes. Practise with race-day products';
function describeLong(d,o){
  const km=o.race.km, slow=perMi(o.easy[1]), sec=MI/o.eMid*60*d.mi;
  let fast=0; if(o.hard&&km>16&&km<43) fast=km<22?Math.min(6,3+Math.floor(o.step/2)):Math.min(14,Math.round(d.mi*(.3+.25*(o.of>1?o.step/(o.of-1):1))));
  fast=Math.min(fast,Math.floor(d.mi*.65));
  const pace=perMi(o.mp), nm='race pace', fuel=fuelLine(sec);
  Object.assign(d,{title:fast?'Long run, fast finish':'Long run',sub:fast?`${d.mi} mi · last ${fast} at ${pace}/mi`:`${d.mi} mi · ${o.band}`,detail:fast?`Start at ${slow}/mi`:o.hrTxt});
  d.steps=[{t:fast?`${d.mi-fast} mi easy`:`${d.mi} mi easy`,tgt:o.band,rst:''}].concat(fast?[{t:`${fast} mi at ${nm}`,tgt:pace+'/mi',rst:''}]:[]);
  d.lines=[fast?`${d.mi-fast} mi easy at ${o.band}, then ${fast} mi at ${pace}/mi`:`${d.mi} mi easy at ${o.band}`].concat(fuel||[]);
  d.notes=[fast?`<b>Purpose.</b> Running ${nm} on tired legs is the closest training gets to the end of the race. If the pace costs more than it should, go back to easy and call it a long run.`:'<b>Purpose.</b> Time on your feet. Hold the effort and let the pace drift if it is hot or late in the run.'].concat(fuel?`<b>${fuel.split(':')[0]}.</b>${fuel.split(':')[1]}.`:[]);
  d.time=sec;
}
function describeRace(d,o){
  const r=d.goal?o.race:TUNEUPS[d.meet.ds], mi=r.km/1.609344, train=!d.goal&&d.meet.ty==='C', ultra=r.km>43;
  const t=d.goal?o.target:train?mi/(o.mp/MI)*60:raceTimes(r.km,o.V,o.seed.km).plan, pace=t/mi;
  Object.assign(d,{title:`${d.meet.nm||'Race'} · ${r.n}`,sub:d.goal?'Goal race':train?'Training effort':'Tune-up race',detail:`${train?'About':'Target'} ${fmt(t)} (${fmt(pace)}/mi)`,time:t});
  // even splits after a slightly held-back start; ultras go by effort
  const seg=mi<7?1:mi<14?2:mi<30?5:10, first=1.02, rest=(mi-seg*first)/(mi-seg); let cum=0; d.steps=[];
  for(let a=0;a<mi-.05;a+=seg){ const len=Math.min(seg,mi-a), s=len*pace*(a===0?first:rest); cum+=s; d.steps.push({t:`${a?`Miles ${+a.toFixed(1)} to ${+(a+len).toFixed(1)}`:`First ${len} mile${len===1?'':'s'}`}`,tgt:fmt(s/len)+'/mi',rst:fmt(cum)}); }
  const fuel=fuelLine(t);
  d.lines=[d.detail].concat(fuel||[]);
  d.notes=[train?'<b>How to run it.</b> This is a supported workout. Lock into the pace and let people go.'
    :ultra?`<b>How to run it.</b> Go by effort, not these splits. Hills, heat and trail change everything. Stay ${o.hr?`at or under ${o.hr.cap} bpm`:'conversational'} for the first half, walk the steep climbs early, and eat before you are hungry.`
    :'<b>How to run it.</b> The first segment is held back on purpose. Settle, stay even, and spend what is left in the last quarter.'].concat(fuel?`<b>${fuel.split(':')[0]}.</b>${fuel.split(':')[1]}.`:[]);
}

/* ============ SCREENS ============ */
function renderEndurance(){
  const P=PLAN, kpi=(l,v)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`, id=x=>document.getElementById(x);
  id('s2h').textContent=`${P.nw}-week plan → ${P.champ.nm||P.race.n}`;
  id('s2sub').textContent=`Endurance Mode · ${P.race.n} · ${S.dpw} days/week · peak ${P.peakMi} mi`;
  id('kpis').innerHTML=[['Race',P.race.n],[P.goalT?'Your goal':'Planned time',fmt(P.target)],['Goal pace',fmt(P.target/(P.race.km/1.609344))+'/mi'],['Weeks',P.nw],['Peak week',P.peakMi+' mi'],['Longest run',P.longest+' mi']].map(x=>kpi(...x)).join('');
  id('vdotline').innerHTML=`From your ${P.seed.n} in ${fmt(P.seedT)}. ${P.est.plan>P.est.best*1.001?`Calculators would say ${fmt(P.est.best)} for this race. Most runners end up slower, so the plan uses ${fmt(P.est.plan)}${P.race.km>43?', which is a loose guess for a flat course':''}.`:`That points to about ${fmt(P.est.plan)}.`} Paces stay at today's fitness. Race again, update the time and rebuild.`;
  const card=(c,n,v,d)=>`<div class="p" style="border-left-color:${c}"><div class="k" style="color:${c}">${n}</div><div class="v" style="font-size:15px">${v}</div><div class="d">${d}</div></div>`;
  id('paces').innerHTML=[['var(--e)','Easy',perMi((P.easy[0]+P.easy[1])/2)+'/mi',`Middle of ${P.band}. Most of your miles, and every long run.`],['var(--accent2)',P.race.km>43?'Marathon pace':'Race-pace work',perMi(P.mp)+'/mi',P.race.km>43?'Used for tune-up races run at training effort.':'Used in fast-finish long runs and race-pace work.'],
    ['var(--t)','Threshold',perMi(vAt(P.V,PCT.T))+'/mi','Comfortably hard. You could race it for an hour.'],['var(--cv)','Fast steady',perMi(vAt(P.V,PCT.CV))+'/mi','Between threshold and hard intervals.'],['var(--i)','Hard interval',perMi(vAt(P.V,PCT.I))+'/mi','About 3K to 5K effort.']].map(x=>card(...x)).join('');
  id('hrbox').innerHTML=(P.hr?`<div class="note" style="border-left-color:var(--e)"><b>Easy band ${P.band} at <span class="mono">${P.hr.floor}–${P.hr.cap} bpm</span></b> (cap from ${P.hr.source}). If you know your own easy ceiling, enter it in Setup and it wins.</div>`
    :`<div class="warn"><b>No heart rate set.</b> Easy pace is an estimate with nothing checking it. Add your threshold heart rate in Setup.</div>`)+P.notes.map(n=>`<div class="warn" style="margin-top:9px">${n}</div>`).join('');
  id('asrbox').innerHTML=''; id('paceadj').innerHTML='';
  const groups=[]; P.weeks.forEach(w=>{const g=groups[groups.length-1]; if(g&&g.ph===w.phase.ph)g.n++; else groups.push({ph:w.phase.ph,name:w.phase.name,c:w.phase.c,n:1});});
  id('phasebar').innerHTML=groups.map(g=>`<div style="flex:${g.n};background:${g.c}" title="${g.name}">${g.n>2?g.name:g.n}</div>`).join('');
  const foci=['Easy miles and gentle threshold','Threshold and harder workouts','Race pace and the longest runs','Fresh legs, same pace'], mx=Math.max(...P.weeks.map(w=>w.vol.mi));
  seasonHead('Key work','Long run');
  id('weeks').innerHTML=P.weeks.map((w,i)=>{
    const lr=w.days.find(d=>d.type==='long'), rc=w.days.filter(d=>d.type==='race'), q=w.days.filter(d=>d.type==='q').map(d=>esc(d.title)).join('<br>');
    return `<tr class="wk ${rc.length?'meetwk':''}" onclick="openWeek(${i})"><td class="mono">${i+1}</td>
      <td class="mono" style="color:var(--dim);font-size:12px">${w.ws.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</td>
      <td><span class="chip" style="background:${w.phase.c};color:#0c0a10">${w.phase.name}</span></td>
      <td style="color:var(--dim);font-size:12.5px">${foci[w.phase.ph]}${w.vol.down?'<br><span style="color:var(--accent2);font-size:11px">down week</span>':''}</td>
      <td style="font-size:12px;color:var(--dim)">${q||'—'}</td>
      <td class="mono" style="font-size:12px">${lr?lr.mi+' mi'+(lr.steps.length>1?'<br><span style="color:var(--accent2);font-size:10px">fast finish</span>':''):'—'}</td>
      <td><div style="display:flex;align-items:center;gap:8px"><div class="bar" style="width:${w.vol.mi/mx*60}px"></div><span class="mono" style="font-size:12px">${w.vol.mi}</span></div></td>
      <td style="font-size:11.5px;color:var(--dim)">${rc.map(d=>esc(d.meet.nm||d.title)).join('<br>')}</td></tr>`;}).join('');
  ['n2','n3','n4'].forEach(x=>{id(x).disabled=false;});
}
function seasonHead(a,b){ document.getElementById('thA').textContent=a; document.getElementById('thB').textContent=b; }

/* Page for a long run or race. Track sessions and workouts use openWorkout's own layout. */
function openSteps(d,w){
  const id=x=>document.getElementById(x), kpi=(l,v)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`;
  id('s4sub').textContent=`Week ${w.i+1} · ${d.d} · ${w.phase.name}`;
  id('wkpis').innerHTML=kpi('Distance',d.mi+' mi')+kpi(d.type==='race'?'Target':'About',fmt(d.time));
  id('wbody').innerHTML=`<div class="seg"><h5>${d.type==='race'?'Pacing':'The run'}</h5>${d.steps.map((s,i)=>`<div class="rep steps"><span class="n">${i+1}</span><span>${s.t}</span><span class="tgt">${s.tgt}</span><span class="rst">${s.rst}</span></div>`).join('')}</div>
    ${d.notes.map(n=>`<div class="note" style="margin-top:11px">${n}</div>`).join('')}`;
  decorateWorkout(); go(4);
}
