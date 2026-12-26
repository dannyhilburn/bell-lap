/* Workout variety for Standard mode.
   The planner decides the purpose, pace and amount of each hard session. This file
   only changes how that amount is split up, so the same session does not come back
   week after week: miles one week, 1000s the next, then a ladder.

   What never changes: the pace, the kind of day, and the week's total miles.
   Limits: fast running stays within 10% under and 8% over the original, rest scales
   with rep length, and a session never runs past the runner's time limit.
   Taper weeks and time trials are left alone.                                       */
let mixWorkouts=true;                                  // tests turn this off to check the plan underneath

const LADDERS={
  long:[[1600,1200,800,400],[1600,1200,1200,800],[800,1200,1600,1200,800],[2000,1600,1200,800,400],[1600,1600,1200,1200,800],
    [2000,1600,1600,1200,800],[2000,2000,1600,1200,800,400],[2400,2000,1600,1200,800,800],[2400,2000,2000,1600,1200,400]],
  i:[[800,600,600,400],[800,1000,800,600],[1000,800,800,600,400],[600,800,1000,800,600],[1200,1000,800,600,400],
    [1200,1000,1000,800,400,400],[1200,1200,1000,1000,800,400],[1200,1200,1200,1000,1000,800]],
  r:[[200,300,400,300,200],[200,300,300,400,200,200],[200,400,600,400,200],[200,300,400,400,300,200,200],[200,400,600,600,400,200],
    [200,400,400,600,400,400,200,200],[400,400,600,600,400,400,200,200],[400,400,600,600,600,400,400,200],[400,400,600,600,600,600,400,400]]};

/* What each kind of session can turn into, in the order the weeks use them. */
const SPLITS={
  t:[1000,'ladder',2400,'nonstop',1200,3200,800], sub:[1000,'ladder',2000,1200,1600,3200], cv:[1000,'ladder',600,1200,800],
  short:[600,300,800], i:[600,'ladder',1000,400,1200,800], r:[300,'ladder',200,600,400],
  hill:[150,300,100,200], strides:[150,200,100], nonstop:[2400,'ladder',1600]};

function splitKind(r){
  if(/hill/.test(r.label)) return 'hill';
  if(r.tag==='r') return r.dist<=150?'strides':'r';
  if(r.tag==='i') return 'i';
  if(r.dist>2400&&!r.rest) return 'nonstop';
  if(r.dist<=400&&r.tag!=='cv') return 'short';
  return r.tag;
}
const setSecs=sets=>sets.reduce((a,r)=>a+r.n*(r.tgt+r.rest),0);
const setMetres=sets=>sets.reduce((a,r)=>a+r.n*r.dist,0);

/* One set, split another way. Returns null when it does not fit the limits. */
function splitSet(r,to){
  const kind=splitKind(r), total=r.n*r.dist, sec=d=>r.tgt*d/r.dist;
  const restFor=d=>kind==='nonstop'?(d>1600?45:30):Math.max(20,Math.round(r.rest*d/r.dist/5)*5);
  const fits=d=>!['i','r','hill'].includes(kind)||(d>=r.dist*.5&&d<=r.dist*1.5&&sec(d)<=(r.tag==='i'?300:120));
  const near=m=>m>=total*.9&&m<=total*1.08;
  const piece=(d,n)=>({...r,n,dist:d,tgt:sec(d),rest:restFor(d),prog:''});
  if(to==='nonstop') return r.n>1&&sec(total)>=900&&sec(total)<=1320?[{...piece(total,1),rest:0}]:null;
  if(to==='ladder'){
    const list=LADDERS[kind==='i'||kind==='r'?kind:'long'].filter(l=>near(l.reduce((a,b)=>a+b,0))&&l.every(fits));
    const off=l=>Math.abs(l.reduce((a,b)=>a+b,0)-total);
    return list.length?list.sort((a,b)=>off(a)-off(b))[0].map(d=>piece(d,1)):null;
  }
  const n=[Math.round(total/to),Math.floor(total/to)].find(n=>n>=2&&near(n*to));
  return n&&fits(to)?[piece(to,n)]:null;
}

const SPLIT_NAMES={t:'Threshold',sub:'Steady',cv:'Fast steady',i:'Hard',r:'Speed',hill:'Hill',short:'Short',nonstop:'Steady'};
function splitName(s,kind,to){
  if(s.sets.length>1||s.ampm||kind==='strides') return s.name;
  const what=to==='ladder'?'ladder':to===1600?'miles':to===3200?'2-mile reps':to+'s';
  if(/^Race/.test(s.name)) return `${s.name}, ${what}`;
  return to==='nonstop'?'Threshold run':`${kind==='short'?(s.tag==='sub'?'Short steady':'Short threshold'):SPLIT_NAMES[kind]} ${what}`;
}
function splitNote(to,from){
  return to==='ladder'?'The reps change length but the pace stays the same. Do not speed up on the short ones.'
    :to==='nonstop'?'One run with no breaks, at the same pace as your threshold reps. Start relaxed.'
    :to<from?'Shorter reps with shorter rest, at the same pace.':'Longer reps with longer rest, at the same pace.';
}

/* Every week's hard sessions, in order, each one split differently from the last of its kind. */
function mixWeeks(base){
  const used={}, last={};
  return base.map(({sess,taper,down,capSec})=>sess.map(s=>{
    const r=s.sets[0], kind=splitKind(r), group=kind+(s.sets.length>1?'+':'')+(s.ampm||'');
    if(taper||(r.n===1&&r.tag==='r')||s.name==='Time trial') return s;
    const limit=Math.max(capSec||Infinity,setSecs(s.sets));
    const options=[r.dist,...SPLITS[kind].filter(x=>x!==r.dist&&(s.sets.length===1||typeof x==='number'))];
    const turn=used[group]||0; used[group]=turn+1;
    for(let k=0;k<options.length;k++){
      const to=options[(turn+k)%options.length];
      if(to===last[group]) continue;
      if(to===r.dist){ last[group]=to; return s; }
      const first=splitSet(r,to); if(!first) continue;
      const sets=[...first,...s.sets.slice(1)];
      if(setSecs(sets)>limit||setSecs(sets)>setSecs(s.sets)*1.1) continue;
      if(down) sets[0].prog='easier week';
      last[group]=to;
      return {...s,sets,name:splitName(s,kind,to),ladder:to==='ladder',note:splitNote(to,r.dist)};
    }
    last[group]=r.dist; return s;
  }));
}
