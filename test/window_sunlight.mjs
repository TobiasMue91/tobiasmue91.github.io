#!/usr/bin/env node
// Test suite for tools/window_sunlight_calculator.html (when direct sun comes through a window).
//
// The page promises clock times and durations people plan a flat, a desk or a plant by, so the numbers are checked
// against sources that share no code with it. The logic is the page's DOM-free <script id="core">, run in Node's vm.
//   sun      1,500 positions from 1950 to 2100 against NREL's Solar Position Algorithm, and 48 sunrises and sunsets
//            against the US Naval Observatory (test/window_sunlight.vectors.json, made by
//            util/window_sunlight/make_vectors.py)
//   window   what gets past the wall and the overhang, and where it lands on floor and walls, against counting
//            straight rays one by one; cases that can be worked out by hand; the skyline
//   clock    days of 23, 24 and 25 hours, zones with odd offsets, clock times back to instants, polar day and night
//   year     the year view agrees with the day view on every day tried; the sentences about best, least and dark
//            seasons, over New Year too, in both hemispheres
//   place    names as people type them, coordinates and map links in many notations, what is refused and how
//   text     directions, durations, am/pm, dates
//   page     (Chromium, needs `npx http-server -p 8099`) the real page on a phone: example on arrival, live results,
//            errors by the field without moving the page, skyline and undo, reload, link, copy, no console errors,
//            no request that carries the place
//
//   npm run test:window-sunlight                  # or: node test/window_sunlight.mjs
//   node test/window_sunlight.mjs sun window      # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const ALL = ['sun', 'window', 'clock', 'year', 'place', 'text', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--')), suites = picked.length ? picked : ALL;
const arg = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'window_sunlight_calculator.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/window_sunlight_calculator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} +- ${tol}`);
const section = n => console.log(`\n=== ${n} ===`);

const ctx = {module: {exports: {}}, Intl, console, decodeURIComponent};
vm.runInNewContext(readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
const V = JSON.parse(readFileSync(join(HERE, 'window_sunlight.vectors.json'), 'utf8'));
const RAD = Math.PI / 180, MIN = 60000, DAY = 864e5, utc = (y, m, d) => Date.UTC(y, m - 1, d);
const BERLIN = {lat: 52.52, lon: 13.40, tz: 'Europe/Berlin'};
const win = o => Object.assign(C.defaults(), o);
const hm = (d, t) => C.clock(C.wallMin(d, t));
let seed = 12345; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

if (suites.includes('sun')) {
  section('sun (NREL SPA, USNO)');
  let wa = 0, wz = 0;
  for (const [t, lat, lon, az, alt] of V.position) { const s = C.sunAt(t * 1000, lat, lon); wa = Math.max(wa, Math.abs(s.true - alt)); wz = Math.max(wz, Math.abs(C.side(s.az, az)) * Math.cos(alt * RAD)); }
  check(wa < 0.012, 'altitude within 0.012 degrees of SPA', wa); check(wz < 0.012, 'azimuth within 0.012 degrees of SPA on the sky', wz);
  console.log(`  worst of ${V.position.length}: altitude ${wa.toFixed(4)}, azimuth ${wz.toFixed(4)} degrees`);
  // the published worked example of the SPA report (table A5.1): azimuth 194.34024, topocentric zenith 50.11162 with refraction at 820 mbar
  const ex = C.sunAt(Date.UTC(2003, 9, 17, 19, 30, 30), 39.742476, -105.1786); near(ex.az, 194.34024, 0.01, 'SPA report example, azimuth'); near(90 - ex.true, 50.1279, 0.01, 'SPA report example, zenith without refraction');
  let worst = 0;
  for (const u of V.usno) {
    const t0 = Date.parse(u.day + 'T00:00:00Z') - u.tz * 60 * MIN, up = C.spans(t0, t0 + DAY, 5 * MIN, t => C.sunAt(t, u.lat, u.lon).alt > -C.SEMI), w = u.place + ' ' + u.day;
    const m = s => +s.slice(0, 2) * 60 + +s.slice(3), at = t => (t - t0) / MIN;
    if (!u.rise && !u.set) { check(!up.length || (up.length === 1 && at(up[0][0]) === 0 && at(up[0][1]) === 1440), w + ': no rise or set', JSON.stringify(up.map(p => p.map(at)))); continue; }
    const rise = up.map(p => p[0]).find(t => t > t0), set = up.map(p => p[1]).find(t => t < t0 + DAY);
    if (u.rise) { near(at(rise), m(u.rise), 1.01, w + ' rise'); worst = Math.max(worst, Math.abs(at(rise) - m(u.rise))); }
    if (u.set) { near(at(set), m(u.set), 1.01, w + ' set'); worst = Math.max(worst, Math.abs(at(set) - m(u.set))); }
  }
  console.log(`  ${V.usno.length} USNO days, worst ${worst.toFixed(2)} min (USNO prints whole minutes)`);
  near(C.refraction(-0.5667) * 60, 34, 0.6, 'refraction at the horizon is the standard 34 arc minutes');
  for (let h = -3; h < 90; h += 0.01) if (C.refraction(h) < 0 || Math.abs(C.refraction(h + 0.01) - C.refraction(h)) > 0.003) { check(false, 'refraction is smooth and positive', h); break; }
}

if (suites.includes('window')) {
  section('window (rays counted one by one)');
  const ROOM = {w: 4, h: 2.6, d: 5, x: 0.1};
  let worst = 0, off = 0, hits = 0;
  for (let n = 0; n < 160; n++) {
    const w = win({facing: rnd() * 360, w: 0.5 + rnd() * 2, h: 0.5 + rnd() * 1.5, sill: rnd() * 0.5, wall: 0.05 + rnd() * 0.5, over: n % 3 ? 0 : rnd() * 2, gap: rnd() * 0.6});
    const s = (rnd() - 0.5) * 178, alt = 0.5 + rnd() * 84, az = C.mod(w.facing + s, 360);
    const v = [Math.sin(s * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD), -Math.cos(s * RAD) * Math.cos(alt * RAD)];   // towards the sun
    const N = 90, x0 = ROOM.x - w.w / 2, P = C.patches(az, alt, w, ROOM); let through = 0;
    const inside = (pts, ax, q) => { let c = 0, sg = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], k = (b[ax[0]] - a[ax[0]]) * (q[ax[1]] - a[ax[1]]) - (b[ax[1]] - a[ax[1]]) * (q[ax[0]] - a[ax[0]]); if (Math.abs(k) < 1e-4) return true; if (!sg) sg = Math.sign(k); else if (Math.sign(k) !== sg) c++; } return !c; };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      // a point of the outer opening: is the sun visible from it past the overhang, does its ray leave the inner opening?
      const o = [x0 + (i + 0.5) / N * w.w, w.sill + (j + 0.5) / N * w.h, -w.wall];
      if (w.over) { const t = w.over / -v[2]; if (o[1] + v[1] * t > w.sill + w.h + w.gap) continue; }
      const t = w.wall / -v[2], q = [o[0] - v[0] * t, o[1] - v[1] * t, 0];
      if (q[0] < x0 || q[0] > x0 + w.w || q[1] < w.sill || q[1] > w.sill + w.h) continue;
      through++;
      if ((i + j) % 7) continue;
      // follow it to the first surface of the room
      const tf = q[1] / v[1], tw = v[0] > 0 ? (q[0] + 2) / v[0] : v[0] < 0 ? (q[0] - 2) / v[0] : 1e9, tb = 5 / -v[2], m = Math.min(tf, tw, tb), h = q.map((c, k) => c - v[k] * m);
      if (m === tb) continue;
      hits++; const wall = m === tf ? 'floor' : v[0] > 0 ? 'left' : 'right', p = P.find(p => p.wall === wall);
      if (!p || !inside(p.pts, wall === 'floor' ? [0, 2] : [1, 2], h)) off++;
    }
    worst = Math.max(worst, Math.abs(through / N / N - C.throughWindow(az, alt, w).frac));
  }
  check(worst < 0.025, 'share of the opening matches the count of rays', worst); check(off <= hits * 0.001, 'every ray lands inside a drawn patch', off + ' of ' + hits);
  console.log(`  160 windows, worst difference ${worst.toFixed(4)}, ${hits} rays followed into the room, ${off} outside the patches`);
  const S = win({facing: 180});                          // by hand: sun straight ahead at 45 degrees, 25 cm wall, window from 0.9 to 2.2 m
  const t = C.throughWindow(180, 45, S); near(t.frac, (1.3 - 0.25) / 1.3, 1e-9, '45 degrees straight on: the sill side of the wall takes 25 cm'); near(C.reach(180, 45, S), 1.95, 1e-9, 'and it reaches 1.95 m');
  const nt = Object.assign({}, S, {over: 1, gap: 0.2}); near(C.throughWindow(180, 45, nt).frac, (1.3 - 0.8 - 0.25) / 1.3, 1e-9, 'a balcony 1 m deep, 20 cm above, shades 80 cm of it');
  check(!C.sunIn(0, 45, S) && !C.sunIn(91, 0.1, win({facing: 180})), 'no sun from behind, nor along the wall'); check(C.sunIn(180, 10, S), 'sun from the front');
  const sky = new Array(19).fill(0); sky[9] = 30; near(C.skyline(sky, 5), 15, 1e-9, 'the skyline runs straight between handles'); eq([C.skyline(sky, -90), C.skyline(sky, 90), C.skyline(sky, 0)], [0, 0, 30], 'and holds at both ends');
  check(!C.sunIn(180, 25, win({facing: 180, sky})) && C.sunIn(180, 30.5, win({facing: 180, sky})), 'a house 30 degrees high hides the sun until its edge is over it');
  eq([C.whyNot(0, 30, S), C.whyNot(180, -5, S), C.whyNot(180, 20, win({facing: 180, sky})), C.whyNot(180, 60, win({facing: 180, over: 3})), C.whyNot(268, 5, S), C.whyNot(180, 30, S)], ['behind', 'night', 'blocked', 'overhang', 'grazing', ''], 'the reason named for no sun');
}

if (suites.includes('clock')) {
  section('clock');
  const len = (y, m, d, tz) => { const x = C.dayOf(utc(y, m, d), tz); return (x.t1 - x.t0) / 36e5; };
  eq([len(2026, 3, 29, 'Europe/Berlin'), len(2026, 10, 25, 'Europe/Berlin'), len(2026, 6, 1, 'Europe/Berlin'), len(2026, 3, 8, 'America/New_York'), len(2026, 4, 5, 'Australia/Lord_Howe'), len(2024, 2, 29, 'Asia/Kolkata')], [23, 25, 24, 23, 24.5, 24], 'length of the day');
  const s = C.dayOf(utc(2026, 3, 29), 'Europe/Berlin'); eq([hm(s, s.sw), hm(s, s.sw - 1000).slice(0, 2)], ['03:00', '02'], 'the clock jumps from 2 to 3');
  for (const tz of ['Europe/Berlin', 'America/St_Johns', 'Asia/Kathmandu', 'Pacific/Chatham', 'Pacific/Apia', 'America/Santiago', 'Africa/Casablanca']) for (let i = 0; i < 366; i += 3) {
    const d = C.dayOf(utc(2024, 1, 1 + i), tz), wall = new Intl.DateTimeFormat('sv', {timeZone: tz, dateStyle: 'short', timeStyle: 'short'}).format(d.t0), t = d.t0 + 13.5 * 36e5;
    if (!wall.startsWith(new Date(d.day).toISOString().slice(0, 10))) check(false, tz + ' day ' + i + ' starts on its own date', wall); else passes++;
    const back = C.fromWall(d, C.wallMin(d, t)); if (back !== t) check(false, tz + ' ' + i + ' clock time back to the same instant', back - t); else passes++;
  }
  const T = {lat: 69.65, lon: 18.96, tz: 'Europe/Oslo'};
  eq([C.dayAt(T, win(), utc(2026, 12, 21)).up.length, C.dayAt(T, win(), utc(2026, 12, 21)).minutes], [0, 0], 'polar night'); const p = C.dayAt(T, win({facing: 0}), utc(2026, 6, 21));
  eq(p.up.map(q => (q[1] - q[0]) / 36e5), [24], 'midnight sun'); check(p.sun.length === 2 && p.sun[0][0] === p.t0 && p.sun[1][1] === p.t1, 'a north window has the sun at midnight, before and after', JSON.stringify(p.sun.map(q => q.map(x => hm(p, x)))));
}

if (suites.includes('year')) {
  section('year');
  const DARK = new Array(19).fill(0).map((v, i) => 12 + (i * 7) % 18), YEARS = [[BERLIN, 2026], [{lat: -33.87, lon: 151.21, tz: 'Australia/Sydney'}, 2028], [{lat: 69.65, lon: 18.96, tz: 'Europe/Oslo'}, 2026], [{lat: 1.35, lon: 103.82, tz: 'Asia/Singapore'}, 2026], [{lat: 90, lon: 0, tz: 'UTC'}, 2026]];
  for (const [p, y] of YEARS) {
    const ys = C.yearSky(p, y); eq(ys.days.length, y % 4 ? 365 : 366, y + ' has all its days');
    check(ys.days.every((d, i) => !i || d.t0 === ys.days[i - 1].t1), 'days join without a gap in ' + p.tz);
    // the year samples every five minutes, so it may miss a gap between houses shorter than that
    for (const w of [win({facing: 180}), win({facing: 20}), win({facing: 250, sky: DARK, over: 1})]) { const yr = C.yearAt(ys, w); let worst = 0; for (let i = 0; i < ys.days.length; i += 23) worst = Math.max(worst, Math.abs(yr.minutes[i] - C.dayAt(p, w, ys.days[i].day).minutes)); check(worst <= 5, `${p.tz} facing ${w.facing}: year and day views agree`, worst + ' min'); }
  }
  const ys = C.yearSky(BERLIN, 2026), say = (w, us) => C.yearText(C.yearFacts(C.yearAt(ys, win(w)).minutes), ys.days, us);
  const n = say({facing: 0}); check(/^Sun only from \d+ Apr to \d+ Sep, at most 5 h \d+ min around [12]\d Jun\.$/.test(n), 'a north window in Berlin has a dark season over New Year', n);
check(/from Apr \d+ to Sep \d+/.test(say({facing: 0}, true)), 'US dates put the month first', say({facing: 0}, true));
  check(/Least: /.test(say({facing: 180})), 'a south window has sun every day', say({facing: 180}));
  eq(say({facing: 0, sky: new Array(19).fill(70)}), 'No direct sun comes in on any day of the year.', 'no sun at all');
  const f = m => { const a = new Array(365).fill(60); m.forEach(([i, v]) => { a[i] = v; }); return C.yearFacts(a); };
  eq(f([[0, 0], [1, 0], [364, 0]]).none.map(r => [...r]), [[364, 1]], 'a run over New Year is one run'); eq(f([[5, 0], [6, 4], [7, 0]]).none.map(r => [[...r], !!r.few]), [[[5, 7], true]], 'a day of four minutes does not split a dark run');
  eq(f([[4, 6], [5, 0], [6, 0], [7, 3]]).none.map(r => [[...r], !!r.few]), [[[5, 6], false]], 'faint days at its edge stay outside a run called none'); eq(f([]).none.length, 0, 'no dark run in an even year');
  const m = C.bestMoment(BERLIN, win({facing: 180}), C.dayAt(BERLIN, win({facing: 180}), utc(2026, 6, 21)), {w: 4, h: 2.6, d: 5, x: 0}); check(m > 0, 'a moment to show'); eq(C.bestMoment(BERLIN, win(), {sun: []}, {w: 4, h: 2.6, d: 5, x: 0}), null, 'none on a day without sun');
}

if (suites.includes('place')) {
  section('place');
  const db = C.loadCities(readFileSync(join(ROOT, 'data', 'window_sunlight', 'cities.txt'), 'utf8')), first = q => { const c = C.searchCities(db, q, 6)[0]; return c ? c.name + ' ' + c.cc : null; };
  check(db.rows.length > 40000, 'the list is there', db.rows.length); check(db.rows.every(r => Math.abs(r[3]) <= 9000 && Math.abs(r[4]) <= 18000 && db.zones[r[5]]), 'every place has coordinates and a clock');
  let bad = []; for (const z of db.zones) { try { C.dayOf(utc(2026, 6, 1), z); if (!Number.isFinite(C.offset(0, z))) bad.push(z); } catch (e) { bad.push(z); } } eq(bad, [], 'every clock works');
  for (const [q, w] of [['berl', 'Berlin DE'], ['  BERLIN ', 'Berlin DE'], ['münchen', 'München DE'], ['munchen', 'München DE'], ['munich', 'Munich DE'], ['wien', 'Wien AT'], ['springfield, il', 'Springfield US'], ['cambridge uk', 'Cambridge GB'], ['Cambridge, MA', 'Cambridge US'], ['new york', 'New York City US'], ['10115 Berlin', 'Berlin DE'], ['Hauptstr. 5, 50667 Köln', 'Köln DE'], ['Baker Street 221b, London', 'London GB'], ['frankfurt am main', 'Frankfurt am Main DE'], ['st gallen', 'St. Gallen CH'], ['portland or', 'Portland US'], ['paris france', 'Paris FR'], ['são paulo', 'São Paulo BR'], ['sao paulo', 'São Paulo BR'], ['qwertz', null], ['', null], ['   ', null], ['12345', null], ['|', null], ['\\', null], ['(', null]]) eq(first(q), w, `"${q}"`);
  eq(C.closeCities(db, 'Brelin', 1)[0].name, 'Berlin', 'a slip is answered with a suggestion'); eq(C.closeCities(db, 'Hambrug', 1)[0].name, 'Hamburg', 'swapped letters'); eq(C.closeCities(db, 'xq', 3).length, 0, 'not for two letters');
  const t = Date.now(); C.searchCities(db, 'x'.repeat(1e5), 6); C.closeCities(db, 'y'.repeat(1e5), 3); C.parseCoords('9'.repeat(1e5)); check(Date.now() - t < 1500, 'a pasted book does not hang it', Date.now() - t + ' ms');
  const at = (q, a, b) => { const c = C.parseCoords(q); check(c && !c.error && Math.abs(c.lat - a) < 1e-3 && Math.abs(c.lon - b) < 1e-3, `"${q}"`, JSON.stringify(c)); };
  for (const q of ['48.137, 11.575', '48.137 11.575', '48,137 11,575', '48,137; 11,575', '48,137, 11,575', '48.137N 11.575E', 'N 48.137, E 11.575', '48.137° N, 11.575° E', '(48.137, 11.575)', 'geo:48.137,11.575', 'lat 48.137 lon 11.575', 'https://www.google.com/maps/place/M/@48.137,11.575,17z', 'https://maps.google.com/?q=48.137,11.575', 'https://www.openstreetmap.org/#map=15/48.137/11.575', 'https://www.google.com/maps?ll=48.137%2C11.575']) at(q, 48.137, 11.575);
  at(`48°08'13.2"N 11°34'30"E`, 48.137, 11.575); at('48° 8.22′ N, 11° 34.5′ O', 48.137, 11.575); at('-33.86, 151.21', -33.86, 151.21); at('33.86 S 151.21 E', -33.86, 151.21); at('40.71N 74.01W', 40.71, -74.01); at('−33.86, 151.21', -33.86, 151.21); at('0, 0', 0, 0);
  for (const q of ['berlin', '10115', '12', '48,137', 'Paris 15', '']) eq(C.parseCoords(q), null, `"${q}" is not coordinates`);
  for (const q of ['91, 5', '48, 181', 'https://maps.app.goo.gl/abc']) check((C.parseCoords(q) || {}).error, `"${q}" is refused with a reason`);
  const nc = C.nearestCity(db, 47.56, 7.6); eq([nc.tz, nc.km < 3], ['Europe/Zurich', true], 'the clock of the nearest town'); eq(C.nearestCity(db, -17.8, 179.99).tz, 'Pacific/Fiji', 'across the date line');
}

if (suites.includes('place')) {
  let worst = 0; for (const [la, lo, t, d] of V.declination) worst = Math.max(worst, Math.abs(C.mod(C.declination(la, lo, Date.UTC(2025, 0, 1) + (t - 2025) * 365.25 * DAY) - d + 180, 360) - 180)); check(worst < 0.01, 'compass correction is that of the World Magnetic Model 2025', worst); check(V.declination.length >= 300, 'at 300 places');
  check([[90, 0], [-90, 0], [0, 180], [0, -180]].every(([a, b]) => Number.isFinite(C.declination(a, b, Date.UTC(2040, 0, 1)))), 'and a number at the poles and past the end of the model');
}

if (suites.includes('text')) {
  section('text');
  for (const [q, w] of [['225', 225], ['225°', 225], [' 0 ', 0], ['360', 0], ['-45', 315], ['112,5', 112.5], ['SSW', 202.5], ['south-west', 225], ['South West', 225], ['n', 0], ['north facing', 0], ['400', null], ['abc', null], ['', null]]) eq(C.parseFacing(q), w, `facing "${q}"`);
  eq([0, 45, 60, 202.5, 359].map(C.pointName), ['N', 'NE', 'ENE', 'SSW', 'N'], 'compass points'); eq([0, 1, 59.6, 60, 217].map(C.duration), ['0 min', '1 min', '1 h', '1 h', '3 h 37 min'], 'durations');
  eq([C.clock(0), C.clock(725), C.clock(0, true), C.clock(720, true), C.clock(785, true), C.clock(1439.9)], ['00:00', '12:05', '12:00 am', '12:00 pm', '1:05 pm', '24:00'], 'clock faces');
  const d = C.dayAt(BERLIN, win(), utc(2026, 9, 30)); eq(d.sun.reduce((a, p) => a + (p[1] - p[0]) / MIN, 0), d.minutes, 'the times shown add up to the total shown'); check(d.sun.every(p => p.every(t => t % MIN === 0)), 'whole minutes');
}

if (suites.includes('page')) {
  section('page');
  let chromium = null; try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { /* not installed */ }
  let up = false; try { up = (await fetch(URL_BASE)).ok; } catch (e) { /* no server */ }
  if (!chromium || !up) console.log(`  skipped: ${!chromium ? 'Playwright not found' : 'no server at ' + URL_BASE + ' (npx http-server -p 8099)'}`); else await pageSuite(chromium);
}
async function pageSuite(chromium) {
  const b = await chromium.launch(), errors = [], asked = [];
  const open = async (o, hash, page) => { const c = await b.newContext(Object.assign({viewport: {width: 390, height: 760}, isMobile: true, hasTouch: true, timezoneId: 'Europe/Berlin', locale: 'en-GB', permissions: ['clipboard-read', 'clipboard-write']}, o)); const p = await c.newPage(); p.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errors.push(m.text()); }); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => asked.push(r.url())); if (page) await page(p, c); await p.goto(URL_BASE + (hash || '')); await p.waitForFunction(() => document.getElementById('big').textContent); return p; };
  const T = (p, s) => p.textContent(s), H = '#at=52.52,13.4&n=Berlin&tz=Europe/Berlin&f=180&d=2026-09-30';
  const basics = async () => {
    const p = await open(); eq(await p.inputValue('#place'), 'Berlin', 'the example is the visitor’s own time zone'); check(/example/i.test(await T(p, '#placeMsg')), 'and says it is one');
    check(await p.evaluate(() => document.getElementById('t').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth), 'answer, room and time fit the first screen of a phone');
    const y = () => p.evaluate(() => document.getElementById('big').getBoundingClientRect().top), y0 = await y();
    await p.fill('#place', 'Qwertzuiop'); await p.press('#place', 'Enter'); await p.waitForSelector('#place[aria-invalid=true]'); check(/No town/.test(await T(p, '#placeMsg')), 'an unknown town is refused by the field', await T(p, '#placeMsg')); eq(await y(), y0, 'and nothing moves'); eq(await p.inputValue('#place'), 'Qwertzuiop', 'and nothing typed is lost');
    await p.fill('#place', 'Brelin'); await p.waitForSelector('#sug [role=option]'); check(/Berlin/.test(await T(p, '#sug')), 'a slip gets a suggestion');
    await p.fill('#place', 'sydney'); await p.waitForFunction(() => /Sydney/.test(document.getElementById('sug').textContent)); await p.tap('#sug [role=option]'); check(/Sydney/.test(await T(p, '#when')), 'a tapped town is used', await T(p, '#when')); eq(await y(), y0, 'and nothing moves');
    await p.tap('#dirs button:nth-child(1)'); const n = await T(p, '#sum'); await p.reload(); await p.waitForFunction(() => document.getElementById('big').textContent); eq([await p.inputValue('#place'), await T(p, '#sum')], ['Sydney', n], 'the window is still here after a reload');
    await p.fill('#deg', '999'); check(/0 to 360/.test(await T(p, '#degMsg')), 'a direction that is none is refused by its field'); await p.fill('#deg', 'ssw'); eq(await T(p, '.dirs [aria-pressed=true]').catch(() => ''), '', 'ssw is between the buttons');
    p.on('dialog', d => d.accept()); await p.tap('#forget'); await p.waitForFunction(() => document.getElementById('place').value === 'Berlin'); eq(await p.evaluate(() => Object.keys(localStorage).filter(k => k !== 'homescreen.v1').length), 0, 'Forget it forgets it');
  };
  const link = async () => {
    const p = await open({}, H); const s0 = await T(p, '#big'); check(/^\d\d:\d\d – \d\d:\d\d$/.test(s0), 'a link opens its window', s0);
    await p.tap('#pre button:nth-child(4)'); const s1 = await T(p, '#big'); check(s1 !== s0, 'a tall block takes sun away', s1); await p.click('text=Undo'); eq(await T(p, '#big'), s0, 'Undo brings it back');
    await p.focus('#view'); for (let i = 0; i < 9; i++) await p.keyboard.press('ArrowUp'); check(/45°/.test(await p.getAttribute('#view', 'aria-valuetext')), 'the skyline works from the keyboard', await p.getAttribute('#view', 'aria-valuetext')); const s2 = await T(p, '#big');
    await p.tap('#link'); await p.waitForFunction(() => /Copied/.test(document.getElementById('link').textContent)); const u = await p.evaluate(() => navigator.clipboard.readText()), q = await open({}, u.slice(u.indexOf('#'))); eq(await T(q, '#big'), s2, 'a copied link gives the same answer, skyline included');
    await p.tap('#copy'); const c = await p.evaluate(() => navigator.clipboard.readText()); check(c.includes('30 September') && /\d\d:\d\d – \d\d:\d\d/.test(c) && c.includes('2026: Most sun'), 'the copied result stands alone', c);
    await p.focus('#chart'); await p.keyboard.press('ArrowRight'); check(/1 October/.test(await T(p, '#when')), 'the year works from the keyboard', await T(p, '#when'));
    await p.click('#dt summary'); const f = p.locator('#dims input').nth(0); await f.fill('140'); check(/write 140 cm/.test(await T(p, '#dimMsg')), 'centimetres are recognised', await T(p, '#dimMsg')); await f.fill('90 cm'); eq(await f.getAttribute('aria-invalid'), 'false', 'and read'); await f.fill('1,2'); eq(await f.getAttribute('aria-invalid'), 'false', 'a decimal comma is read');
    await p.focus('#date'); await p.keyboard.type('07042027', {delay: 15}); check(/2027/.test(await T(p, '#when')) && /April|July/.test(await T(p, '#when')), 'a date typed fast arrives whole', await T(p, '#when'));
    const n = await open({}, H.replace('f=180', 'f=0').replace('2026-09-30', '2026-12-21')); check(/Sun again from \d+ Apr/.test(await T(n, '#sum')), 'a day without sun says when it comes back', await T(n, '#sum')); await n.tap('#sum button'); check(await n.evaluate(() => { const s = document.querySelectorAll('#big span'); return s.length === 2 && getComputedStyle(s[0]).fontSize === getComputedStyle(s[0].parentNode).fontSize; }), 'two spells are set in one size'); check(/June/.test(await T(n, '#when')) && /5 h/.test(await T(n, '#sum')), 'and shows the best day', await T(n, '#sum'));
    const low = await open({}, H.replace('f=180', 'f=225').replace('2026-09-30', '2026-12-21') + '&t=945'); check(!/0\.0/.test(await T(low, '#now')), 'a sun at the horizon is not said to reach 0.0 m', await T(low, '#now'));
    await open({}, '#at=abc&f=x'); await open({}, '#at=200,1'); passes++;
  };
  const other = async () => {
    const us = await open({locale: 'en-US', timezoneId: 'America/Chicago', viewport: {width: 1280, height: 800}, isMobile: false}); check(/[ap]m/.test(await T(us, '#now')) && / ft/.test(await T(us, '#dims') + await us.evaluate(() => [...document.querySelectorAll('.u')].map(u => ' ' + u.dataset.u).join(''))), 'a US visitor gets am/pm and feet', await T(us, '#now'));
    const flat = await open({}, H, p => p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; })); check(await flat.evaluate(() => { const c = document.getElementById('gl'); return c.width > 100 && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] === 255; }), 'without WebGL the room is still drawn');
    const off = await open({}, '', (p, c) => c.route('**/cities.txt', r => r.abort())); await off.fill('#place', 'par'); await off.waitForSelector('#sug [role=option]'); check(/Paris/.test(await T(off, '#sug')), 'without the list the big cities still work'); errors.splice(0, errors.length, ...errors.filter(e => !/ERR_FAILED/.test(e)));
  };
  await Promise.all([basics(), link(), other()]);
  eq(errors, [], 'no console errors'); const host = new URL(URL_BASE).host; eq([...new Set(asked.filter(u => !/^(data|blob):/.test(u) && new URL(u).host !== host))], [], 'nothing leaves the site'); eq([...new Set(asked.map(u => new URL(u)).filter(u => u.search || /Sydney|52\.52/i.test(u.pathname)).map(String))], [], 'and no request carries the place');
  await b.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
