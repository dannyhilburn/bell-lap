/* Workout check-off, season progress and the Today card. Saved in this browser,
   so it works signed out. Cloud sync (bottom of index.html) plugs into
   BLStore.onChange and never has to be present. */

/* ============ STORE ============ */
const BLStore=(function(){
  const PRE='bellLap.v1.', ACTIVE='bellLap.v1.active';
  let owner='anon', state=BLData.empty(), works=true;
  const listeners=[], ownerListeners=[];
  const get=k=>{try{return localStorage.getItem(k);}catch(e){works=false;return null;}};
  const put=(k,v)=>{try{localStorage.setItem(k,v);return true;}catch(e){works=false;return false;}};
  const drop=k=>{try{localStorage.removeItem(k);}catch(e){}};
  const read=o=>{
    const raw=get(PRE+o); if(!raw) return BLData.empty();
    try{return BLData.cleanState(JSON.parse(raw));}
    catch(e){put(PRE+o+'.unreadable',raw);return BLData.empty();}      // keep a damaged copy instead of overwriting it
  };
  const save=()=>{                                                      // merge first: another tab may have saved since
    state=BLData.mergeSame(state,read(owner)); return put(PRE+owner,JSON.stringify(state));
  };
  const changed=()=>{const ok=save(); listeners.forEach(f=>f()); return ok;};
  const stamp=prev=>Math.max(Date.now(),(prev||0)+1);                   // a later action always wins, even if the clock moved back
  owner=get(ACTIVE)||'anon'; state=read(owner);
  return {
    get state(){return state;}, get owner(){return owner;}, get works(){return works;},
    onChange(f){listeners.push(f);}, onOwner(f){ownerListeners.push(f);},
    read,
    reload(){state=BLData.mergeSame(state,read(owner));},
    use(o){const was=owner; owner=o; state=read(o); o==='anon'?drop(ACTIVE):put(ACTIVE,o); if(was!==o) ownerListeners.forEach(f=>f(was,o));},
    absorb(other){state=BLData.mergeSame(state,other); save();},        // from the cloud: no change event, so no echo
    absorbSignedOut(){
      const anon=read('anon'); if(owner==='anon'||!BLData.hasData(anon)) return false;
      state=BLData.mergeSignedOut(state,anon); if(!save()) return false;
      drop(PRE+'anon'); return true;
    },
    forget(o){drop(PRE+o);},
    setSeason(settings){
      const s=BLData.cleanSettings(settings);
      if(!s||(state.season&&BLData.same(state.season.settings,s))) return true;
      state.season={t:stamp(state.season&&state.season.t),settings:s}; return changed();
    },
    setCheck(key,done,src){
      const c={d:done?1:0,t:stamp(state.checks[key]&&state.checks[key].t)}; if(done&&src) c.s=src;
      state.checks[key]=c; return changed();
    },
    switchTo(season){
      const old=state.season;
      state.season={t:stamp(old&&old.t),settings:season.settings};
      if(old) state=BLData.mergeSame(state,Object.assign(BLData.empty(),{others:[old]}));
      return changed();
    },
    // make this browser match `target` exactly, as new actions, so the result also wins when it syncs
    replaceWith(target){
      const now=Date.now(), next=BLData.cleanState(target);
      Object.keys(state.checks).forEach(k=>{ if(!next.checks[k]) next.checks[k]={d:0,t:0}; });
      Object.keys(next.checks).forEach(k=>{ next.checks[k].t=Math.max(now,(state.checks[k]?state.checks[k].t:0)+1); });
      if(next.season) next.season.t=Math.max(now,(state.season?state.season.t:0)+1);
      state=next; return changed();
    }
  };
})();

/* ============ DATES ============ */
const isoDay=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fromIso=s=>new Date(s+'T12:00');
const niceDay=(iso,o)=>fromIso(iso).toLocaleDateString('en-US',o||{weekday:'short',month:'short',day:'numeric'});

/* Every day of the season with its calendar date. Weeks run from the season start
   date, while days are labelled Mon to Sun, so each label maps to the one matching
   date inside its week. A race takes its real meet date; if the plan drew it on
   another day, the two days trade dates.                                          */
let seasonCache={plan:null,days:[]};
function seasonDays(){
  if(!PLAN) return [];
  if(seasonCache.plan===PLAN) return seasonCache.days;
  const all=[];
  PLAN.weeks.forEach((w,wi)=>{
    const first=(w.ws.getDay()+6)%7;
    const list=buildWeek(wi).map((d,j)=>{
      const x=new Date(w.ws); x.setDate(x.getDate()+(j-first+7)%7);
      return {wi,j,day:d,date:isoDay(x)};
    });
    const race=list.find(x=>x.day.type==='race');
    if(race&&w.meet&&w.meet.dt!==race.date){
      const swap=list.find(x=>x.date===w.meet.dt);
      if(swap){swap.date=race.date; race.date=w.meet.dt; race.moved=swap.moved=true;}
    }
    list.sort((a,b)=>a.date<b.date?-1:1).forEach(x=>all.push(x));
  });
  seasonCache={plan:PLAN,days:all};
  return all;
}
const checkKey=date=>(S.mode==='endurance'?'E':'')+date;
const isDone=date=>!!(BLStore.state.checks[checkKey(date)]||{}).d;
const isPlanned=x=>x.day.type!=='rest';
function progressOf(list){
  const plan=list.filter(isPlanned), done=plan.filter(x=>isDone(x.date));
  const mi=a=>Math.round(a.reduce((s,x)=>s+(x.day.mi||0),0));
  return {total:plan.length,done:done.length,mi:mi(done),miTotal:mi(plan),
    pct:plan.length?Math.min(done.length<plan.length?99:100,Math.round(done.length/plan.length*100)):0};
}

/* ============ MESSAGES ============ */
let sayTimer=null;
function say(text,action){
  const el=document.getElementById('toast'); el.textContent=text;
  if(action){const b=document.createElement('button');b.type='button';b.textContent=action.label;b.onclick=()=>{el.classList.add('hide');action.run();};el.appendChild(b);}
  el.classList.remove('hide'); clearTimeout(sayTimer); sayTimer=setTimeout(()=>el.classList.add('hide'),action?12000:5000);
}

/* ============ CHECK-OFF ============ */
function toggleDone(date,ev){
  if(ev) ev.stopPropagation();
  if(!BLStore.state.season) BLStore.setSeason(currentSeasonSettings);    // e.g. just after signing out
  const done=!isDone(date);
  if(!BLStore.setCheck(checkKey(date),done)) say('This browser is blocking storage, so progress will be lost when you close the page.');
  refreshProgress();
}
function doneButton(date,cls){
  const on=isDone(date), auto=on&&BLStore.state.checks[checkKey(date)].s==='strava';
  return `<button type="button" class="btn ghost ck ${on?'on':''} ${cls||''}" aria-pressed="${on}" onclick="toggleDone('${date}',event)">${on?(auto?'✓ Done · Strava':'✓ Done'):'Mark done'}</button>`;
}

function decorateWeek(){
  if(!PLAN) return;
  const list=seasonDays().filter(x=>x.wi===curWeek), cards=document.querySelectorAll('#days .day');
  list.forEach(x=>{
    const c=cards[x.j]; if(!c) return;
    c.querySelectorAll('.ckrow').forEach(e=>e.remove());
    const row=document.createElement('div'); row.className='ckrow';
    row.innerHTML=`<div class="dt">${niceDay(x.date,x.moved?undefined:{month:'short',day:'numeric'})}${x.date===isoDay(new Date())?' · today':''}</div>${isPlanned(x)?doneButton(x.date):''}`;
    c.appendChild(row); c.classList.toggle('done',isPlanned(x)&&isDone(x.date));
  });
}
function decorateWorkout(){
  const x=PLAN&&seasonDays().find(x=>x.wi===curWeek&&x.j===curDay);
  document.getElementById('wgoal').innerHTML=x?goalLaps(x.day):'';
  document.getElementById('wdone').innerHTML=x&&isPlanned(x)?`${doneButton(x.date)}<span class="hint">${niceDay(x.date,{weekday:'long',month:'long',day:'numeric'})}</span>`:'';
}
function decorateSeason(){
  if(!PLAN) return;
  const all=seasonDays(), p=progressOf(all), today=isoDay(new Date());
  const due=progressOf(all.filter(x=>x.date<today||(x.date===today&&isDone(x.date))));
  document.getElementById('progress').innerHTML=`
    <div class="prow"><h4>Season progress</h4><b class="mono" id="seasonPct">${p.pct}%</b></div>
    <div class="ptrack" role="progressbar" aria-label="Season progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}"><div style="width:${p.pct}%"></div></div>
    <p class="hint" style="margin:0">${p.done} of ${p.total} sessions done · about ${p.mi} of ${p.miTotal} planned miles${due.total?` · ${due.done} of ${due.total} due so far`:''}</p>`;
  document.querySelectorAll('#weeks tr').forEach((tr,i)=>{
    tr.querySelectorAll('.wkdone').forEach(e=>e.remove());
    const w=progressOf(all.filter(x=>x.wi===i)); if(!w.done) return;
    const m=document.createElement('div'); m.className='wkdone'; m.textContent=`${w.done}/${w.total} ✓`; tr.cells[1].appendChild(m);
  });
}

/* Seasons set aside when signed-out work met an account that already had one. */
function otherSeasons(){const s=BLStore.state; return s.others.filter(o=>!BLData.sameSeason(o,s.season));}
function drawOthers(){
  document.getElementById('others').innerHTML=otherSeasons().map((o,i)=>`<div class="note" style="margin-top:12px">You also have a saved ${esc(o.settings.mode==='endurance'?(RACES[o.settings.eRace]||{n:'Endurance'}).n:o.settings.ev+'m')} season starting ${niceDay(o.settings.mode==='endurance'?o.settings.eStart:o.settings.start)}.
    <button type="button" class="btn ghost" style="margin-left:8px" onclick="useOther(${i})">Switch to it</button></div>`).join('');
}
function useOther(i){
  BLStore.switchTo(otherSeasons()[i]); showSavedSeason(); go(2);
  say('Switched. Your other season is still saved here.');
}

/* ============ TODAY ============ */
function openDay(date){
  const x=seasonDays().find(x=>x.date===date); if(!x) return;
  openWeek(x.wi); if(x.day.type==='q'||x.day.type==='race'||x.day.steps) openWorkout(x.j);
}
function dayLine(x){
  const d=x.day; return `<b>${esc(d.title)}</b><span class="dd">${[d.sub,d.mi?d.mi+' mi':''].filter(Boolean).map(esc).join(' · ')}</span>`;
}
function drawToday(){
  const el=document.getElementById('today'), all=seasonDays();
  if(!all.length){el.innerHTML='';return;}
  const now=isoDay(new Date()), x=all.find(x=>x.date===now), next=all.find(x=>x.date>now&&isPlanned(x));
  const go2=(date,label)=>`<button type="button" class="btn ghost" onclick="openDay('${date}')">${label}</button>`;
  let body;
  if(now<all[0].date) body=`<div class="tl"><b>Your season starts ${niceDay(all[0].date)}</b></div><div class="tb">${go2(next.date,'See the first session')}</div>`;
  else if(!x) body=`<div class="tl"><b>Season complete</b><span class="dd">${progressOf(all).pct}% of sessions done</span></div>`;
  else if(isPlanned(x)) body=`<div class="tl">${dayLine(x)}</div><div class="tb">${doneButton(now)}${go2(now,'Open')}</div>`;
  else body=`<div class="tl"><b>Rest day</b>${next?`<span class="dd">Next, ${niceDay(next.date)}: ${esc(next.day.title)}</span>`:''}</div>${next?`<div class="tb">${go2(next.date,'See next')}</div>`:''}`;
  el.innerHTML=`<div class="card tcard"><div class="k">Today · ${niceDay(now)}</div>${body}</div>`;
}
function refreshProgress(){ if(!PLAN) return; decorateSeason(); drawGoalBox(); drawOthers(); decorateWeek(); decorateWorkout(); drawToday(); }

/* ============ SAVE AND RESTORE THE SEASON ============ */
let currentSeasonSettings=null;
window.__onSeasonBuilt=function(quiet){
  currentSeasonSettings=JSON.parse(JSON.stringify(window.collectSettings()));
  if(!quiet&&!BLStore.setSeason(currentSeasonSettings)) say('This browser is blocking storage, so your season will be lost when you close the page.');
  refreshProgress();
};
/* Rebuild a saved season without moving the athlete to another screen. */
function showSavedSeason(){
  const s=BLStore.state.season;
  if(!s){refreshProgress();return false;}
  if(PLAN&&currentSeasonSettings&&BLData.same(BLData.cleanSettings(currentSeasonSettings),s.settings)){refreshProgress();return true;}
  window.applySettings(JSON.parse(JSON.stringify(s.settings)));
  const ok=build({quiet:true});
  if(ok&&(!document.getElementById('s3').classList.contains('hide')||!document.getElementById('s4').classList.contains('hide'))) go(2);
  return ok;
}
window.addEventListener('storage',e=>{ if(e.key==='bellLap.v1.'+BLStore.owner&&e.newValue){BLStore.reload(); showSavedSeason();} });
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) refreshProgress(); });   // the date may have moved on
showSavedSeason();
drawGoals();
