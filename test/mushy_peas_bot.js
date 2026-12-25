// The player the suites of games/mushy_peas.html play with (test/mushy_peas.mjs, test/mushy_peas_browser.mjs).
/* A player of middling skill: turns its head at human speed with a shaky hand, needs a moment to choose, buys when it notices. */
/* casual: walks, looks round after each thing, watches it fall, is not sure what to go for */
function Bot(g, seed = 1, skill = 1, casual = false) {
  if (casual) skill = .6;
  const R = PEAS.rng(seed), W = g.W, p = g.pl; let tgt = null, piece = -1, think = 0, shop = 3, yaw = p.yaw, pitch = p.pitch, side = 1, tT = 0, swept = 0, stuck = 0, retarget = 0, wob = 0, slow = 0;
  const I = { mx: 0, mz: 0, yaw, pitch, use: false, jump: false, run: !casual };
  const T = this; T.inp = I; T.idle = 0; T.no = {}; T.a0 = 0;
  const cen = s => { let x = 0, y = 0, z = 0, n = 0; for (let i = s.a; i < s.b; i++) if (W.state[i] === 0) { x += W.x[i]; z += W.z[i]; y += W.y[i]; n++; } return n ? { x: x / n, y: y / n, z: z / n, n } : null; };
  const hardest = { hammer: [16, 14], knife: [60, 30], cannon: [90, 60], cooker: [250, 90], masher: [400, 60], microwave: [1500, 200], pin: [5000, 999] };
  function choose(t) {
    let best = null, bs = -1e9; const far = { hammer: 1.1, knife: 1, cannon: .55, cooker: .6, masher: .35, microwave: .12, pin: .1, fork: .45, whisk: .3, plug: .1 }[t]; const dmgOf = { hammer: g.num('h.dmg') * 1.8, knife: g.num('k.dps'), cannon: g.num('c.dmg') / g.num('c.T'), cooker: g.num('b.p') * 3, masher: g.num('m.dmg') * 1.5, microwave: g.num('w.dps') * 3, pin: 1e9, fork: 4000, whisk: g.num('s.dps') * 6, plug: 1e9 }[t];
    for (const s of W.structs) { if (!s.alive || (T.no[s.id] || 0) > T.tm) continue; const d = Math.hypot(s.x - p.x, s.z - p.z) - Math.min(s.r, 8); let v = 0, h = 0, m = 0; for (let i = s.a; i < s.b; i++) if (W.state[i] === 0) { v += W.val[i]; if (W.y0[i] < 1.5) { h += W.hp[i] / (t === 'hammer' || t === 'knife' || t === 'cannon' ? (g.hard(W.mat[i]) ? .07 : 1) : 1); m++; } } if (!m) { h = 50; m = 1; } const tt = Math.max(0, d) / 6 + h / dmgOf * (t === 'hammer' ? .5 : .35) + 1.2; if (tt > 60) v *= .02; const q = Math.log(v / Math.pow(tt, far + .25)) + R() * (casual ? 2 : .5); if (q > bs) { bs = q; best = s; } } return best;
  }
  T.dbg = () => tgt ? tgt.name + tgt.id + ' ' + tgt.alive + '/' + tgt.n + (piece >= 0 ? ' pc ' + PEAS.MATS[W.mat[piece]].id + ' hp' + (W.hp[piece] | 0) + ' y' + W.y[piece].toFixed(1) + ' D' + Math.hypot(W.x[piece] - p.x, W.z[piece] - p.z).toFixed(1) : '') + ' use' + I.use : '';
  T.step = dt => {
    const t = g.S.tool; T.tm = (T.tm || 0) + dt; shop -= dt; if (shop <= 0) { shop = casual ? 5 + R() * 9 : 2 + R() * 4; const l = PEAS.ORDERS.filter(o => g.open(o.id)).map(o => o.id), next = PEAS.ORDERS.find(o => o.tool && !g.lv(o.id)); const tl = next && g.open(next.id) ? next.id : null; const rail = g.rail();
      if (tl && g.S.money >= g.cost(tl)) g.buy(tl); else { const c = rail.filter(id => !PEAS.ORDER[id].tool && g.S.money >= g.cost(id) && (!tl || g.cost(id) < g.cost(tl) * .34 || g.S.money - g.cost(id) > g.cost(tl) * .75)); if (c.length) g.buy(c[Math.floor(R() * c.length)]); } }
    if (g.left() < .012 && t === 'pin' && !g.pin.on && g.S.shell < 0 && (!tgt || !tgt.alive || tgt.alive < 120)) g.pick('microwave'); else if (t === 'microwave' && g.lv('pin') && tgt && tgt.alive > 200) g.pick('pin');
    I.jump = false; let lx, ly, lz, go = 0; tT += dt; think -= dt; wob += dt; retarget -= dt;
    if (g.S.shell >= 0) { const h = g.head; lx = h.x; ly = h.y; lz = h.z; const D = Math.hypot(lx - p.x, lz - p.z), r = PEAS.SHELLS[g.S.shell]; const want = { fork: 9, whisk: 9, plug: 9, pin: 40, microwave: 30, masher: r + 9, cooker: r + 10, cannon: r + 10, knife: r + 2, hammer: r + 1.6, '': 2 }[t]; go = D > want ? 1 : D < want * .5 ? -.6 : 0; I.use = true; }
    else {
      if (!tgt || !tgt.alive || tT > { hammer: 40, knife: 30, cannon: 24, cooker: 20, masher: 16, microwave: 22, pin: 26, fork: 16, whisk: 20, plug: 14 }[t]) { if (tgt && tgt.alive && T.a0 - tgt.alive < tgt.n * .1) T.no[tgt.id] = T.tm + 150; tgt = choose(t); if (!tgt) { T.no = {}; tgt = choose(t); } T.a0 = tgt ? tgt.alive : 0; tT = 0; piece = -1; think = casual ? 1.5 + R() * 3.5 : .25 + R() * .5; swept = 0; side = R() < .5 ? 1 : -1; if (!tgt) { I.use = false; I.mx = I.mz = 0; g.step(dt, I); return; } }
      const s = tgt, c = cen(s); if (!c) { tgt = null; g.step(dt, I); return; }
      if (piece < 0 || W.state[piece] !== 0 || retarget <= 0) { retarget = 1.2; let b = 1e9; piece = -1; for (let i = s.a; i < s.b; i++) if (W.state[i] === 0) { const lowcut = t === 'knife' && W.y0[i] < 1 && W.y[i] + W.hy[i] > .9 && !W.nog[i] ? -40 : 0; const y = W.y[i]; const d = Math.hypot(W.x[i] - p.x, W.z[i] - p.z) + Math.abs(y - 1) * (t === 'hammer' ? 1.6 : .5) + R() * 1.2 + (t === 'hammer' ? W.hp[i] / (g.hard(W.mat[i]) ? .07 : 1) / g.num('h.dmg') * .15 : 0) + lowcut; if (d < b) { b = d; piece = i; } } }
      lx = W.x[piece]; ly = W.y[piece]; lz = W.z[piece]; const D = Math.hypot(lx - p.x, lz - p.z); let w = 0;
      if (t === 'hammer') { w = g.num('reach') * .7 + Math.min(W.hx[piece], W.hz[piece]); I.use = D < g.num('reach') + 1.5 + W.rad[piece]; if (ly > 3.2 && D < 1.6 && R() < .02) I.jump = true; }
      else if (t === 'knife') { w = g.num('k.len') * .55 + Math.min(1, W.rad[piece] * .3); ly = W.y0[piece] < 1 ? clamp(ly, .5, 1.1) : ly; swept += dt * side * 1.5; if (Math.abs(swept) > .55) side = -side; I.use = D < g.num('k.len') + 1.5; }
      else if (t === 'cannon') { w = 17; I.use = D < 60; }
      else if (t === 'cooker') { w = 15; I.use = D < 38; }
      else if (t === 'masher') { w = 5; I.use = D < 13 + g.num('m.r'); }
      else if (t === 'microwave') { w = 60; I.use = true; lx = c.x; lz = c.z; ly = Math.min(c.y, 8); }
      else if (t === 'fork') { w = g.num('f.len') * .6; const L = g.line; T.hold = L ? (T.hold || 0) + dt : 0; I.use = D < g.num('f.len') * .95 && !(L && L.loose && T.hold > 2.6); if (L && L.loose) { const o = W.structs.filter(q => q.alive && q !== s && Math.hypot(q.x - p.x, q.z - p.z) < 45)[0]; if (o) { lx = o.x; ly = 6; lz = o.z; } } }
      else if (t === 'whisk') { w = 38; T.hold = (T.hold || 0) + dt; I.use = D < 80 && T.hold % 7 < 6; if (T.hold % 7 > 5.2) { const o = W.structs.filter(q => q.alive && q !== s && Math.hypot(q.x - p.x, q.z - p.z) < 70)[0]; if (o) { lx = o.x; ly = 8; lz = o.z; } } }
      else if (t === 'plug') { w = 55; I.use = true; lx = c.x; lz = c.z; ly = 0; }
      else { w = 14; I.use = true; lx = c.x; lz = c.z; ly = 2; if (g.pin.on && g.pin.h === 0 && D < 30 && R() < .03) I.jump = true; }
      go = D > w ? 1 : D < w * .45 ? -.7 : 0;
    }
    const ex = p.x, ey = p.y + p.eye, ez = p.z; let wy = Math.atan2(-(lx - ex), -(lz - ez)), wp = Math.atan2(ly - ey, Math.hypot(lx - ex, lz - ez)); wy += Math.sin(wob * 1.7) * .02 / skill + (t === 'knife' && g.S.shell < 0 ? swept : 0); wp += Math.sin(wob * 2.3) * .015 / skill;
    let dy = Math.atan2(Math.sin(wy - yaw), Math.cos(wy - yaw)); const sp = 3.6 * skill; yaw += clamp(dy * Math.min(1, dt * 9), -sp * dt, sp * dt); pitch += clamp((wp - pitch) * Math.min(1, dt * 9), -2.4 * dt, 2.4 * dt); if (think > 0 && g.S.shell < 0) { I.use = false; go *= casual ? 0 : .4; } else if (Math.abs(dy) > .5) I.use = I.use && t !== 'cannon' && t !== 'cooker';
    if (!(T.pp && Math.hypot(p.x - T.pp[0], p.z - T.pp[1]) < 2.2)) { T.pp = [p.x, p.z]; slow = 0; } if (go > 0) { slow += dt; if (slow > 1.6) { slow = 0; T.pp = null; const L = Math.hypot(lx - ex, lz - ez) || 1; let h = null; for (const hh of [1, 2.2, .5]) { h = W.ray(ex, p.y + hh, ez, (lx - ex) / L, 0, (lz - ez) / L, 6, { still: true }); if (h && h.i >= 0) break; } if (h && h.i >= 0 && W.structs[W.st[h.i]] !== tgt) { tgt = W.structs[W.st[h.i]]; T.a0 = tgt.alive; piece = h.i; retarget = 2; tT = 0; } } }
    I.yaw = yaw; I.pitch = pitch; I.mz = go * Math.max(.2, Math.cos(dy)); I.mx = 0; if (p.stuck > .4) I.mx = side; if (p.stuck > 1.2 && t !== 'masher') I.jump = true; if (g.S.tool !== t) tT = 99;
    if (go === 0 && t !== 'hammer') I.mx = side * .35;
    g.step(dt, I);
  };
  const clamp = PEAS.clamp;
}
if (typeof module !== 'undefined') module.exports = Bot;
