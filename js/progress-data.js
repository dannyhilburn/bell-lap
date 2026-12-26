/* Saved-progress data: its shape, how untrusted copies are cleaned, and how two
   copies are merged. No page or network code, so it is easy to test.

   state = {
     v: 1,
     season: { t, settings } | null,      the season in use (t = time it was built)
     others: [ { t, settings } ],         seasons set aside by a merge, newest first
     checks: { key: { d, t, s? } }        d: 1 done, 0 un-ticked. s: 'strava' if matched
   }
   key is the calendar date, "2027-01-06", with an "E" in front for Endurance Mode.
   Keying by date means a rebuilt plan keeps the ticks already earned.          */
(function(root){
  const KEY_RE=/^E?\d{4}-\d{2}-\d{2}$/, DATE_RE=/^20\d{2}-\d{2}-\d{2}$/;
  const MAX_OTHERS=5, MAX_CHECKS=3000, MAX_MEETS=60;
  const empty=()=>({v:1,season:null,others:[],checks:{}});
  const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const time=t=>Number.isFinite(t)&&t>0?Math.floor(t):0;

  function cleanSettings(x){
    if(!isObj(x)) return null;
    const out={};
    Object.keys(x).slice(0,80).forEach(k=>{
      if(k!=='meets'&&k!=='races'&&/^[A-Za-z][A-Za-z0-9]{0,20}$/.test(k)&&(typeof x[k]==='string'||typeof x[k]==='number')) out[k]=String(x[k]).slice(0,40);
    });
    if(!out.start||!DATE_RE.test(out.start)) return null;
    out.meets=(Array.isArray(x.meets)?x.meets:[]).slice(0,MAX_MEETS).filter(isObj).map(m=>({
      nm:String(m.nm==null?'':m.nm).slice(0,80), dt:DATE_RE.test(m.dt)?m.dt:'', ty:['A','B','C'].includes(m.ty)?m.ty:'B'}));
    if(out.mode==='endurance'){
      if(!DATE_RE.test(out.eStart||'')) return null;
      out.races=(Array.isArray(x.races)?x.races:[]).slice(0,MAX_MEETS).filter(isObj).map(m=>({
        nm:String(m.nm==null?'':m.nm).slice(0,80), dt:DATE_RE.test(m.dt)?m.dt:'', ds:String(m.ds).slice(0,10), ty:['A','B','C'].includes(m.ty)?m.ty:'B'}));
    } else delete out.mode;
    return out;
  }
  function cleanSeason(x){
    const settings=isObj(x)?cleanSettings(x.settings):null;
    return settings?{t:time(x.t),settings}:null;
  }
  function cleanState(x){
    const out=empty(); if(!isObj(x)) return out;
    out.season=cleanSeason(x.season);
    out.others=(Array.isArray(x.others)?x.others:[]).map(cleanSeason).filter(Boolean).slice(0,MAX_OTHERS);
    if(isObj(x.checks)) Object.keys(x.checks).filter(k=>KEY_RE.test(k)&&isObj(x.checks[k])).sort().slice(-MAX_CHECKS).forEach(k=>{
      const c=x.checks[k]; out.checks[k]={d:c.d?1:0,t:time(c.t)}; if(c.s==='strava') out.checks[k].s='strava';
    });
    return out;
  }

  // key order differs between Firestore and the browser, so compare in sorted order
  const canon=v=>Array.isArray(v)?v.map(canon):isObj(v)?Object.keys(v).sort().reduce((o,k)=>(o[k]=canon(v[k]),o),{}):v;
  const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
  const sameSeason=(a,b)=>!!a&&!!b&&same(a.settings,b.settings);

  function mergeOthers(a,b){
    const out=[];
    a.concat(b).sort((x,y)=>y.t-x.t).forEach(s=>{ if(!out.some(o=>sameSeason(o,s))) out.push(s); });
    return out.slice(0,MAX_OTHERS);
  }
  // Two copies belonging to the same person: the latest action wins, item by item.
  function mergeSame(a,b){
    const out=empty();
    out.season=!a.season?b.season:!b.season?a.season:(b.season.t>a.season.t?b.season:a.season);
    out.others=mergeOthers(a.others,b.others);
    new Set(Object.keys(a.checks).concat(Object.keys(b.checks))).forEach(k=>{
      const x=a.checks[k], y=b.checks[k];
      out.checks[k]=!x?y:!y?x:(y.t>x.t||(y.t===x.t&&y.d>x.d)?y:x);
    });
    return out;
  }
  // Signed-out progress joining an account. Nothing is dropped: a tick on either
  // side stays ticked, the account's season stays in use, and a different
  // signed-out season is set aside where the athlete can switch to it.
  function mergeSignedOut(account,anon){
    const out=mergeSame(account,Object.assign(empty(),{others:anon.others}));
    if(anon.season){
      if(!out.season) out.season=anon.season;
      else if(!sameSeason(out.season,anon.season)) out.others=mergeOthers(out.others,[anon.season]);
    }
    Object.keys(anon.checks).forEach(k=>{
      const x=out.checks[k], y=anon.checks[k];
      if(y.d&&!(x&&x.d)) out.checks[k]=Object.assign({},y,{t:Math.max(y.t,x?x.t+1:0)});
    });
    return out;
  }
  const hasData=s=>!!s.season||s.others.length>0||Object.keys(s.checks).length>0;

  root.BLData={empty,cleanSettings,cleanState,same,sameSeason,mergeSame,mergeSignedOut,hasData};
})(typeof window!=='undefined'?window:globalThis);
