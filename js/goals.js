/* Goal times. In Standard mode a goal is something to measure the plan against:
   it never changes a workout or a training pace. Endurance Mode has its own goal
   field and rules in js/endurance.js, and only borrows the live check below.   */
const evName=e=>e==='5000'?'5K':e+'m';
const goalOk=(ev,t)=>t>0&&+ev/t<8.2&&+ev/t>2;      // m/s: slower than a world record, faster than a walk

/* What the athlete could run today, from the Setup form. Same math as build(). */
function fitnessNow(ev){
  const g=id=>document.getElementById(id).value, t=parseT(g('seedT')); if(!t) return 0;
  const V=vdot(+g('seedD'),t), sp=parseT(g('spT'));
  if(ev==='800'&&sp){const v=vAt(V,1)/60, asr=+g('spD')/sp-v; if(asr>0) return 800/(v+.34*asr);}
  return equiv(+ev,V);
}
const gapText=s=>s<60?s.toFixed(1)+' s':fmt(s);

/* Live check while typing on Setup. */
function drawGoals(){
  const g=id=>document.getElementById(id).value;
  [['goal1','ev'],['goal2','ev2']].forEach(([id,evId])=>{
    const ev=g(evId), hint=document.getElementById(id+'Hint'), raw=g(id).trim(), t=parseT(raw);
    document.getElementById(id+'Label').textContent=ev?`Goal for the ${evName(ev)}`:'Second goal';
    document.getElementById(id).disabled=!ev;
    if(!ev) hint.textContent='Pick a second event above to set one.';
    else if(!raw) hint.textContent='Optional. The plan shows how close you are.';
    else if(!goalOk(ev,t)) hint.textContent='Enter a time like '+fmt(fitnessNow(ev)||300)+'.';
    else{
      const now=fitnessNow(ev);
      hint.textContent=`${fmt1(t/(+ev/400))} per 400. `+(!now?'':t>=now?'Your recent race says you can run this now.':`${gapText(now-t)} faster than your recent race suggests today (${fmt(now)}).`);
    }
  });
  const eh=document.getElementById('eGoalHint'), raw=g('eGoal').trim(), race=RACES[g('eRace')], seed=TUNEUPS[g('eSeedD')], t=parseT(raw), st=parseT(g('eSeedT'));
  const mi=race.km/1.609344;
  if(!raw) eh.textContent='Blank uses what your recent race supports.';
  else if(t/mi<210||t/mi>1500) eh.textContent='Enter a time like 48:30 or 3:45:00.';
  else{
    const est=st?raceTimes(race.km,vdot(seed.km*1000,st),seed.km):null;
    eh.textContent=`${fmt(t/mi)} per mile. `+(!est?'':t>=est.plan?'Your recent race supports this.':t>=est.best*.99?`Possible on a good day. ${fmt(est.plan)} is the safer plan.`:`Faster than your recent race supports (${fmt(est.best)} at best).`);
  }
}

/* Goals attached to the built season: [{ev, t, now, proj}] */
function planGoals(){
  if(!PLAN||S.mode==='endurance') return [];
  let i=PLAN.weeks.findIndex(w=>w.meet===PLAN.champ); if(i<0) i=PLAN.nw-1;
  return (S.goals||[]).map(g=>({ev:g.ev,t:g.t,now:weekGoal(g.ev,0).t,proj:weekGoal(g.ev,i).t}));
}
function goalVerdict(g){
  if(g.t>=g.now) return ['var(--t)','Ready now','You can run this today. Think about a faster goal.'];
  if(g.t>=g.proj) return ['var(--t)','On track',`The plan projects ${fmt(g.proj)} by your championship.`];
  if(g.t>=g.proj*.98) return ['var(--cv)','Stretch',`The plan projects ${fmt(g.proj)} by your championship, so this needs a great day.`];
  return ['var(--i)','Long-term',`The plan projects ${fmt(g.proj)} by your championship, ${gapText(g.proj-g.t)} short of this. Keep it as the big goal and aim for the projection first.`];
}
function drawGoalBox(){
  const el=document.getElementById('goalbox'), list=planGoals();
  el.innerHTML=list.length?`<div class="card" style="margin-bottom:16px"><h4 style="margin:0 0 4px;font-size:14px">Your goal${list.length>1?'s':''}</h4>${list.map(g=>{
    const [c,word,why]=goalVerdict(g);
    return `<div class="goal"><div><b class="mono">${fmt(g.t)}</b> <span>${evName(g.ev)} · ${fmt1(g.t/(+g.ev/400))} per 400</span></div><span class="chip" style="background:${c};color:#0c0a10">${word}</span><p class="hint">${why}</p></div>`;}).join('')}
    <p class="hint" style="margin:10px 0 0">Workouts stay at your current fitness, not goal pace. As your races get faster, update your race time and rebuild.</p></div>`:'';
}
/* On a race page, the laps the goal would take. The plan's own targets stay above it. */
function goalLaps(d){
  const g=d&&d.type==='race'&&planGoals().find(g=>g.ev===S.ev); if(!g) return '';
  const laps=+g.ev/400, full=Math.floor(laps), out=[]; for(let i=1;i<=full;i++) out.push(i*400); if(laps>full) out.push(+g.ev);
  return `<div class="seg" style="margin-top:14px"><h5>Your goal: ${fmt(g.t)} at even pace</h5>${out.map((m,i)=>`<div class="rep"><span class="n">${i+1}</span><span>At ${m}m</span><span class="tgt">${fmt(g.t*m/+g.ev)}</span><span class="rst"></span></div>`).join('')}</div>
    ${g.t<g.proj*.98?'<div class="note">This is well ahead of your projection. Use the lap targets above unless a recent race says otherwise.</div>':''}`;
}
['goal1','goal2','ev','ev2','seedD','seedT','spD','spT','eGoal','eRace','eSeedD','eSeedT'].forEach(id=>['input','change'].forEach(e=>document.getElementById(id).addEventListener(e,drawGoals)));
