/* Season export: print or PDF, calendar file, JSON backup and restore, and a
   week as plain text. Everything is made in the browser. Nothing is uploaded. */

/* A day's workout as short plain lines, shared by print, calendar and text. */
function dayLines(x){
  const d=x.day, w=PLAN.weeks[x.wi];
  if(d.lines) return d.lines;
  const dist=r=>r.dist>=1600&&r.dist%1600===0?(r.dist/1600)+' mi':r.dist+'m';
  const sets=s=>s.sets.map(r=>`${r.n>1?r.n+' x ':''}${dist(r)} in ${fmt1(r.tgt)}${r.dist>400?` (${fmt1(r.tgt/(r.dist/400))} per 400)`:''}${r.rest?`, ${r.rest>=60?fmt(r.rest):r.rest+'s'} rest`:''}`);
  if(d.type==='q'){
    const wu=wuMiles(w.vol.mi), ends=`${wu.toFixed(1)} mi warm-up and cool-down, 8 min drills, 4 strides`;
    return d.sess.double?['Morning: '+sets(d.sess.am).join(' + '),'Evening: '+sets(d.sess.pm).join(' + '),ends+' each time']:sets(d.sess).concat(ends);
  }
  return [d.sub,d.detail].filter(Boolean);
}

/* ---------- files ---------- */
function saveFile(name,type,text){
  const url=URL.createObjectURL(new Blob([text],{type})), a=document.createElement('a');
  a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/* ---------- calendar (.ics, RFC 5545) ---------- */
function icsText(now){
  const e=s=>String(s).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
  const fold=line=>{                              // max 75 bytes a line, never splitting a character
    const enc=new TextEncoder(); let out='',cur='',n=0;
    for(const ch of line){const b=enc.encode(ch).length; if(n+b>74){out+=cur+'\r\n ';cur='';n=1;} cur+=ch;n+=b;}
    return out+cur;
  };
  const day=iso=>iso.replace(/-/g,''), stamp=now.toISOString().replace(/[-:]|\.\d+/g,''), seq=Math.floor(now/60000);
  const L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bell Lap//Season//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Bell Lap'];
  seasonDays().filter(isPlanned).forEach(x=>{
    const end=fromIso(x.date); end.setDate(end.getDate()+1);
    L.push('BEGIN:VEVENT',`UID:${checkKey(x.date)}@bell-lap`,`DTSTAMP:${stamp}`,`SEQUENCE:${seq}`,`DTSTART;VALUE=DATE:${day(x.date)}`,`DTEND;VALUE=DATE:${day(isoDay(end))}`,
      `SUMMARY:${e(x.day.title+(x.day.mi?` (${x.day.mi} mi)`:''))}`,`DESCRIPTION:${e(dayLines(x).concat(`Week ${x.wi+1}, ${PLAN.weeks[x.wi].phase.name}`).join('\n'))}`,'TRANSP:TRANSPARENT','END:VEVENT');
  });
  return L.concat('END:VCALENDAR','').map(fold).join('\r\n');
}
function exportCalendar(){
  saveFile(`bell-lap-${isoDay(new Date())}.ics`,'text/calendar;charset=utf-8',icsText(new Date()));
  say('Calendar file saved. Open it to add the season to your calendar.');
}

/* ---------- print / PDF ---------- */
function printSeason(){
  const all=seasonDays(), p=progressOf(all);
  document.getElementById('printView').innerHTML=`<h1>Bell Lap: ${esc(document.getElementById('s2h').textContent)}</h1>
    <p>${esc(document.getElementById('s2sub').textContent)} · ${p.done} of ${p.total} sessions done${planGoals().map(g=>` · ${evName(g.ev)} goal ${fmt(g.t)}`).join('')}</p>
    ${PLAN.weeks.map((w,i)=>`<section><h2>Week ${i+1} · ${esc(w.phase.name)} · ${w.vol.mi} mi</h2><table><tbody>${all.filter(x=>x.wi===i).map(x=>`<tr class="${isPlanned(x)?'':'r'}">
      <td class="b">${isPlanned(x)?(isDone(x.date)?'☑':'☐'):''}</td><td class="a">${niceDay(x.date)}</td><td class="n">${isPlanned(x)?esc(x.day.title):'Rest'}</td>
      <td>${isPlanned(x)?dayLines(x).map(esc).join('<br>'):''}</td><td class="mm">${x.day.mi?x.day.mi+' mi':''}</td></tr>`).join('')}</tbody></table></section>`).join('')}
    <p>If you have a coach, their workouts win. If something hurts in a way that changes how you run, stop and tell someone.</p>`;
  document.body.classList.add('printing');
  window.print();
}
window.addEventListener('afterprint',()=>document.body.classList.remove('printing'));

/* ---------- one week as text ---------- */
function weekText(wi){
  const w=PLAN.weeks[wi];
  return [`Bell Lap week ${wi+1}: ${w.phase.name}, ${w.vol.mi} mi`].concat(seasonDays().filter(x=>x.wi===wi).map(x=>isPlanned(x)
    ?`${isDone(x.date)?'✓ ':''}${niceDay(x.date)}: ${x.day.title}, ${x.day.mi||0} mi. ${dayLines(x)[0]||''}`:`${niceDay(x.date)}: Rest`)).join('\n');
}
async function shareWeek(){
  const text=weekText(curWeek);
  if(navigator.share&&matchMedia('(pointer:coarse)').matches){
    try{await navigator.share({title:'Bell Lap week '+(curWeek+1),text});return;}
    catch(e){if(e.name==='AbortError')return;}
  }
  try{await navigator.clipboard.writeText(text); say('Week copied. Paste it into a message.');}
  catch(e){say('This browser would not let the page copy text.');}
}

/* ---------- backup and restore ---------- */
function exportBackup(){
  const s=BLStore.state;
  saveFile(`bell-lap-backup-${isoDay(new Date())}.json`,'application/json',JSON.stringify({app:'bell-lap',kind:'backup',version:1,savedAt:new Date().toISOString(),
    season:s.season||{t:Date.now(),settings:currentSeasonSettings},others:s.others,checks:s.checks},null,1));
  say('Backup saved. It holds your setup, heart rate numbers, meets and check-offs, so share it with care.');
}
function restoreText(text){
  let x; try{x=JSON.parse(text);}catch(e){say('That file is not a Bell Lap backup.');return false;}
  const next=BLData.cleanState(x);
  if(!x||x.app!=='bell-lap'||x.kind!=='backup'||!next.season){say('That file is not a Bell Lap backup.');return false;}
  if(x.version>1){say('That backup was made by a newer version of Bell Lap. Refresh the page and try again.');return false;}
  const before=JSON.parse(JSON.stringify(BLStore.state)), n=Object.values(next.checks).filter(c=>c.d).length;
  if(before.season&&!confirm(`Replace the season and check-offs here with this backup (${n} check-off${n===1?'':'s'})?`)) return false;
  BLStore.replaceWith(next);
  if(!showSavedSeason()){
    if(before.season){BLStore.replaceWith(before);showSavedSeason();}
    say('That backup is missing something the plan needs, so nothing was changed.'); return false;
  }
  go(2);
  say('Backup restored.',before.season?{label:'Undo',run(){BLStore.replaceWith(before);showSavedSeason();go(2);say('Put back the way it was.');}}:null);
  return true;
}
async function restoreFile(input){
  const f=input.files[0]; input.value=''; if(!f) return;
  if(f.size>2e6){say('That file is not a Bell Lap backup.');return;}
  restoreText(await f.text());
}
