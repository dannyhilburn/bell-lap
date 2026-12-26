// Makes the app icons and the pictures in guide.html. Run: node tests/make-images.mjs
import path from 'node:path';
import { serve, launch, open, buildSeason, PHONE, ROOT } from './helpers.mjs';
const s = await serve(), b = await launch(), out = f => path.join(ROOT, f);
for (const n of [180, 192, 512]) {
  const p = await (await b.newContext({ viewport: { width: n, height: n } })).newPage();
  await p.setContent(`<body style="margin:0;background:#17131e;display:grid;place-items:center;height:100vh"><div style="width:50vw;height:32vw;border:6.5vw solid #8b3ce0;border-radius:99vw;box-sizing:border-box"></div>`);
  await p.screenshot({ path: out(`icons/icon-${n}.png`) }); await p.context().close();
}
const snap = async (p, f, y = 0) => { await p.evaluate(y => { document.getElementById('toast').classList.add('hide'); window.scrollTo(0, y); }, y); await p.screenshot({ path: out(`guide/${f}.jpg`), type: 'jpeg', quality: 80 }); };
const p = await open(b, s.url, { viewport: PHONE });
await buildSeason(p); await p.evaluate(() => ['2027-01-04', '2027-01-05'].forEach(d => toggleDone(d)));
await snap(p, 'season', 0); await p.evaluate(() => openWeek(0)); await snap(p, 'week');
await p.evaluate(() => { setMode('endurance'); document.getElementById('eStart').value = '2027-01-04'; races = [{ nm: 'Spring Marathon', dt: '2027-05-02', ds: 'marathon', ty: 'A' }]; build(); });
await snap(p, 'endurance-season', 210);
await p.evaluate(() => { const x = seasonDays().find(x => x.day.title === 'Long run, fast finish'); openWeek(x.wi); openWorkout(x.j); }); await snap(p, 'endurance-long');
await b.close(); await s.close();
