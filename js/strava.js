/* Strava sync. Does nothing unless BELLLAP_CONFIG.strava.enabled is true.
   The page holds only an encrypted session it cannot read. The secret and all
   calls to Strava live in strava-worker/worker.js.                          */

/* Which planned days do these runs complete? Pure, so it is easy to test.
   A day counts when the runs on that date add up to at least half its planned
   miles. A race counts with any run. A day the athlete un-ticked stays un-ticked. */
function matchRuns(days,runs,checkOf){
  const miles={}; runs.forEach(r=>{miles[r.date]=(miles[r.date]||0)+r.metres/1609.344;});
  const done=[],short=[];
  days.filter(isPlanned).forEach(x=>{
    const ran=miles[x.date]; if(!ran||checkOf(x.date)) return;
    if(x.day.type==='race'||ran>=(x.day.mi||0)*0.5) done.push(x.date);
    else short.push({date:x.date,ran,planned:x.day.mi});
  });
  return {done,short};
}

(function(){
  const cfg=(window.BELLLAP_CONFIG||{}).strava||{};
  if(!cfg.enabled||!cfg.clientId||!cfg.functionUrl) return;
  const KEY='bellLap.v1.strava', STATE='bellLap.stravaState';
  let link=null, short=[], busy=false;
  try{link=JSON.parse(localStorage.getItem(KEY));}catch(e){}
  if(link&&link.owner!==BLStore.owner) link=null;
  const keep=l=>{link=l; try{l?localStorage.setItem(KEY,JSON.stringify(l)):localStorage.removeItem(KEY);}catch(e){}};
  // the connection follows the athlete into their account and is dropped at sign-out
  BLStore.onOwner((was,now)=>{ if(link) keep(was==='anon'?Object.assign(link,{owner:now}):null); short=[]; draw(); });

  async function call(path,body){
    const r=await fetch(cfg.functionUrl.replace(/\/$/,'')+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||'failed'); return d;
  }
  function draw(){
    const el=document.getElementById('strava');
    el.innerHTML=link?`<div class="acts"><button type="button" class="btn ghost" id="stSync">Check Strava now</button><button type="button" class="btn ghost" id="stOff">Disconnect Strava</button></div>
        ${short.length?`<p class="hint">Shorter than half the plan, so not ticked: ${short.map(s=>`${niceDay(s.date)} (${s.ran.toFixed(1)} of ${s.planned} mi)`).join(', ')}. Tick them yourself if they count.</p>`:''}`
      :`<div class="acts"><button type="button" class="btn ghost" id="stOn">Connect with Strava</button></div><p class="hint">Ticks off sessions from your runs. Bell Lap reads run dates and distances only.</p>`;
    const on=(id,f)=>{const b=document.getElementById(id); if(b) b.onclick=f;};
    on('stOn',connect); on('stSync',()=>sync(true)); on('stOff',disconnect);
  }
  function connect(){
    const state=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
    sessionStorage.setItem(STATE,state);
    location.href='https://www.strava.com/oauth/authorize?'+new URLSearchParams({client_id:cfg.clientId,redirect_uri:location.origin+location.pathname,response_type:'code',approval_prompt:'auto',scope:'activity:read',state});
  }
  async function sync(tell){
    if(!link||busy||!PLAN) return; busy=true;
    const mine=link, day=86400, now=Math.floor(Date.now()/1000)+day;      // a day of slack for time zones
    const from=Math.max(Math.floor(PLAN.weeks[0].ws/1000)-2*day,now-60*day);
    try{
      if(from>=now){ if(tell) say('Your season has not started yet.'); return; }
      const r=await call('/runs',{session:mine.session,after:from,before:now});
      if(link!==mine) return;                                              // signed out or disconnected meanwhile
      keep({owner:mine.owner,session:r.session,at:Date.now()});
      const m=matchRuns(seasonDays(),r.runs,d=>BLStore.state.checks[checkKey(d)]);
      short=m.short; m.done.forEach(d=>BLStore.setCheck(checkKey(d),true,'strava'));
      refreshProgress(); draw();
      if(tell||m.done.length) say(m.done.length?`Strava: ${m.done.length} session${m.done.length===1?'':'s'} ticked off.`:'Strava: nothing new to tick off.');
    }catch(e){
      if(e.message==='reconnect'&&link===mine){keep(null);draw();say('Strava needs you to connect again.');}
      else if(tell) say(e.message==='busy'?'Strava is busy. Try again in 15 minutes.':'Could not reach Strava. Try again later.');
    }finally{busy=false;}
  }
  async function disconnect(){
    const s=link&&link.session; keep(null); short=[]; draw();
    try{await call('/disconnect',{session:s}); say('Strava disconnected.');}
    catch(e){say('Disconnected here. To finish, remove Bell Lap under Settings, My Apps on strava.com.');}
  }
  async function finishConnect(){
    const q=new URLSearchParams(location.search); if(!q.get('state')||!(q.get('code')||q.get('error'))) return false;
    history.replaceState(null,'',location.pathname);                       // the one-time code does not stay in the address bar
    const want=sessionStorage.getItem(STATE); sessionStorage.removeItem(STATE);
    if(q.get('error')||!want||q.get('state')!==want){say('Strava was not connected.');return true;}
    if(!(q.get('scope')||'').includes('activity:read')){say('Strava was not connected. Leave the "view activities" box ticked and try again.');return true;}
    try{const r=await call('/exchange',{code:q.get('code')}); keep({owner:BLStore.owner,session:r.session}); draw(); if(PLAN) go(2); await sync(true);}
    catch(e){say('Strava was not connected. Try again later.');}
    return true;
  }
  draw();
  finishConnect().then(did=>{ if(!did&&link&&Date.now()-(link.at||0)>3600e3) sync(false); });
})();
