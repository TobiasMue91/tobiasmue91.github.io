/* ═════ THE RULES. No DOM, no three.js: test/cul_de_slash.mjs runs this very block in Node.
   Metres and seconds. Forward is (-sin yaw, -cos yaw), as three.js cameras look. A strike has a direction: L and R travel to that side,
   D comes from above, T is a thrust. A foe with guard 'L' stops strikes that travel left (it holds its shield on your right). ═════ */
const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
const hyp = Math.hypot, turnTo = (a, b, m) => a + clamp(wrap(b - a), -m, m), yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const WEAPONS = {
	sword: { dmg: 1, t: .40, at: .42, reach: 2.2, arc: 1.7, max: 2, push: 1.2, mat: 'card' },
};
const PARRY = .24, PARRY_REC = .3, STEP_T = .24, STEP_V = 10.5, STEP_CD = .5, SPEED = 4.5, HEART = 6;

const KIND = {};
KIND.bin = { hp: 5, r: .42, h: 1.1, mat: 'plastic', wind: .72, reach: 2.0, dmg: 1, speed: 1.7, bits: [['lid', .85], ['wheel', .45]], scrap: 1,
	take(g, f, h) { if (!f.lost.lid && h.front && h.dir !== 'D' && f.st !== 'stun' && !h.brk) { f.cool = Math.min(f.cool, .3); return 0; } return 1; },
	think(g, f, dt) { const d = g.dist(f); g.face(f, 2.6 * dt); if (d > 1.7) g.walk(f, f.lost.wheel ? .8 : KIND.bin.speed, dt); if (d < 2.3 && g.ask(f)) g.wind(f); },
	act(g, f, dt) { g.shove(f, f.dx * 5.5 * dt, f.dz * 5.5 * dt); g.touch(f, KIND.bin.dmg, 1.0); return f.t > .3; } };
KIND.hose = { hp: 5, r: .4, h: 1.5, mat: 'rubber', wind: .62, reach: 5.2, dmg: 1, speed: 1.1, bits: [['nozzle', .4]], scrap: 1, guards: 1, rec: .95,
	take(g, f, h) { return f.st === 'rec' || f.st === 'stun' ? 1.6 : 1; },
	think(g, f, dt) { const d = g.dist(f); g.face(f, 4 * dt); if (d > 4.2) g.walk(f, 1.2, dt); else if (d < 2.4) g.walk(f, -1, dt); if (d < 5.2 && g.ask(f)) g.wind(f); },
	act(g, f, dt) { f.ext = Math.min(1, f.t / .13); const l = f.ext * 5.4, px = g.p.x - f.x, pz = g.p.z - f.z, a = px * f.dx + pz * f.dz, b = Math.abs(px * f.dz - pz * f.dx);
		if (!f.hitP && a > 0 && a < l + .3 && b < .62) { f.hitP = 1; g.hurt(f.lost.nozzle ? .5 : 1, f); } return f.t > .22; } };
KIND.mower = { hp: 7, r: .55, h: .9, mat: 'tin', wind: .85, reach: 11, dmg: 1.5, speed: 2, bits: [['box', .66], ['cover', .33]], scrap: 2, rec: .7,
	take(g, f, h) { return f.st === 'stun' ? 1.5 : h.front ? .25 : 2; },
	think(g, f, dt) { const d = g.dist(f); g.face(f, 1.5 * dt); if (d < 3.4) g.walk(f, -1.7, dt); else if (d > 9) g.walk(f, 2, dt); if (d < 10 && d > 2.2 && Math.abs(g.off(f)) < .25 && g.ask(f)) g.wind(f); },
	act(g, f, dt) { const v = Math.min(10.5, 3 + f.t * 26), moved = g.shove(f, f.dx * v * dt, f.dz * v * dt); g.touch(f, f.lost.cover ? .5 : 1.5, .95); g.ram(f, 2.5);
		if (moved < v * dt * .5) { g.stun(f, 1.9, 'wall'); return false; } return f.t > 1.25; } };

class Game {
	constructor(seed = 1) { this.rnd = rng(seed); this.t = 0; this.ev = []; this.foes = []; this.shots = []; this.solids = []; this.props = []; this.ids = 1; this.last = -9; this.count = {}; this.bounds = [-60, 60, -110, 40];
		this.p = { x: 0, z: 0, yaw: 0, hp: HEART, max: HEART, vx: 0, vz: 0, sw: null, buf: null, par: -9, parT: -9, step: -9, sx: 0, sz: 0, inv: -9, combo: 0, flip: 'L', w: 'sword', stagger: 0, crit: 0, critT: -9 }; }
	say(k, o) { this.ev.push(Object.assign({ k }, o)); }
	tally(cause, n = 1) { this.count[cause] = (this.count[cause] || 0) + n; }
	has() { return false; }
	add(k, x, z, o) { const K = KIND[k], f = Object.assign({ id: this.ids++, k, x, z, yaw: 0, hp: K.hp, max: K.hp, st: 'idle', t: 0, cool: .6 + this.rnd() * 1.2, lost: {}, guard: K.guards ? 'L' : null, gn: 0, ext: 0, dx: 0, dz: 0, awake: true }, o); this.foes.push(f); return f; }
	dist(f) { return hyp(f.x - this.p.x, f.z - this.p.z); }
	off(f) { return wrap(yawTo(this.p.x - f.x, this.p.z - f.z) - f.yaw); }
	face(f, m) { f.yaw = turnTo(f.yaw, yawTo(this.p.x - f.x, this.p.z - f.z), m); }
	walk(f, v, dt) { const a = yawTo(this.p.x - f.x, this.p.z - f.z); this.shove(f, -Math.sin(a) * v * dt, -Math.cos(a) * v * dt); f.moving = v; }
	ask(f) { if (f.cool > 0 || this.t - this.last < this.gap()) return false; for (const o of this.foes) if (o !== f && o.st === 'wind') return false; this.last = this.t; return true; }
	gap() { return .85; }
	wind(f) { f.st = 'wind'; f.t = 0; f.hitP = 0; f.dur = KIND[f.k].wind; this.say('wind', { f }); }
	stun(f, s, why) { f.st = 'stun'; f.t = 0; f.dur = s; f.ext = 0; this.say('stun', { f, why }); }
	/* moves a round thing, stops it at solids; returns how far it really went */
	shove(o, dx, dz) { const r = o === this.p ? .38 : KIND[o.k].r, x0 = o.x, z0 = o.z, n = Math.ceil(hyp(dx, dz) / .25) || 1;
		for (let i = 0; i < n; i++) { o.x += dx / n; o.z += dz / n; this.keep(o, r); } return hyp(o.x - x0, o.z - z0); }
	keep(o, r) { const B = this.bounds; o.x = clamp(o.x, B[0] + r, B[1] - r); o.z = clamp(o.z, B[2] + r, B[3] - r);
		for (const s of this.near(o.x, o.z)) { if (s.off) continue;
			if (s.r) { const dx = o.x - s.x, dz = o.z - s.z, d = hyp(dx, dz), m = s.r + r; if (d < m) { const q = d > .001 ? m / d : 1; o.x = s.x + dx * q + (d > .001 ? 0 : m); o.z = s.z + dz * q; } continue; }
			const hx = s.w / 2, hz = s.d / 2, cx = clamp(o.x, s.x - hx, s.x + hx), cz = clamp(o.z, s.z - hz, s.z + hz), dx = o.x - cx, dz = o.z - cz, d = hyp(dx, dz);
			if (d >= r) continue; if (d > .0001) { o.x = cx + dx / d * r; o.z = cz + dz / d * r; } else { const a = o.x - s.x + hx, b = s.x + hx - o.x, c = o.z - s.z + hz, e = s.z + hz - o.z, m = Math.min(a, b, c, e); if (m === a) o.x = s.x - hx - r; else if (m === b) o.x = s.x + hx + r; else if (m === c) o.z = s.z - hz - r; else o.z = s.z + hz + r; } } }
	near() { return this.solids; }
	touch(f, dmg, reach) { if (!f.hitP && this.dist(f) < reach + .3) { f.hitP = 1; this.hurt(dmg, f); } }
	ram(f, dmg) { for (const o of this.foes) if (o !== f && o.st !== 'down' && hyp(o.x - f.x, o.z - f.z) < KIND[o.k].r + KIND[f.k].r + .1 && !(o.rammed > this.t - 1)) { o.rammed = this.t; this.harm(o, dmg, 'eachother', {}); if (o.hp > 0) this.stun(o, 1.2, 'rammed'); } }

	/* a blow arrives at the child. Returns true when it hurt */
	hurt(n, f, shot) { const p = this.p, src = f || shot, a = wrap(yawTo(src.x - p.x, src.z - p.z) - p.yaw);
		if (this.t < p.inv) { if (this.t - (p.dodge || -9) > .3) { p.dodge = this.t; p.crit = Math.max(p.crit, 1); p.critT = this.t; this.tally('dodge'); this.say('dodge', { f }); } if (f) f.missed = 1; return false; }
		if (this.t - p.par < PARRY && Math.abs(a) < 1.35) { p.parOk = this.t; p.par = -9; p.parT = -9; p.crit = 2; p.critT = this.t; this.tally('parry'); this.say('parry', { f, shot, x: src.x, z: src.z }); if (f) this.stun(f, 1.7, 'parry'); return false; }
		p.hp = Math.max(0, p.hp - n); p.combo = 0; p.hurtT = this.t; p.sw = null; this.tally('hurt', n); this.tally('hurt by ' + (f ? f.k : shot.k), n);
		const d = hyp(p.x - src.x, p.z - src.z) || 1; p.vx = (p.x - src.x) / d * 6; p.vz = (p.z - src.z) / d * 6; p.inv = this.t + .5; this.say('hurt', { n, f, a }); if (p.hp <= 0) this.say('beaten', {}); return true; }

	strike(dir) { const p = this.p; if (p.hp <= 0) return; if (p.sw || this.t < (p.busy || 0)) { p.buf = { dir, t: this.t }; return; }
		const W = this.weapon(); p.sw = { dir, t: 0, dur: W.t, hit: false }; p.par = -9; p.lastDir = dir; this.tally('strikes'); this.say('swing', { dir, dur: W.t, at: W.at }); }
	weapon() { return WEAPONS[this.p.w]; }
	/* who stands in the way of this swing, nearest first */
	inReach(reach, arc) { const p = this.p, l = []; for (const f of this.foes) { if (f.st === 'down') continue; let fx = f.x, fz = f.z, r = KIND[f.k].r; if (f.ext > 0 || f.lie) { const e = (f.lie || f.ext) * 5, a = clamp((p.x - f.x) * f.dx + (p.z - f.z) * f.dz, 0, e); fx += f.dx * a; fz += f.dz * a; }
			const d = hyp(fx - p.x, fz - p.z) - r; if (d > reach) continue; if (d > .25 && Math.abs(wrap(yawTo(fx - p.x, fz - p.z) - p.yaw)) > arc / 2) continue; l.push([d, f, fx, fz]); } return l.sort((a, b) => a[0] - b[0]); }
	land() { const p = this.p, W = this.weapon(), s = p.sw, l = this.inReach(W.reach, s.dir === 'L' || s.dir === 'R' ? W.arc : W.arc * .62).slice(0, s.dir === 'L' || s.dir === 'R' ? W.max : 1);
		let m = 1; if (p.crit && this.t - p.critT < 1.3) { m = p.crit === 2 ? 1.8 : 1.4; } p.crit = 0;
		if (!l.length) { this.tally('air'); this.say('air', {}); p.combo = 0; return; }
		for (const [, f, x, z] of l) this.blow(f, { dir: s.dir, dmg: W.dmg * m, brk: W.brk, x, z, push: W.push, heavy: m > 1.5 || W.heavy }); }
	blow(f, h) { const K = KIND[f.k]; h.front = Math.abs(this.off(f)) < 1.2; let q = K.take(this, f, h); h.guarded = false;
		if (q > 0 && f.guard && h.dir === f.guard && f.st !== 'stun' && f.st !== 'rec' && !h.brk) { q *= .3; h.guarded = true; }
		if (q <= .3) { this.tally(q ? 'glance' : 'clank'); this.say('clank', { f, h }); if (!q) { this.p.combo = 0; this.p.busy = this.t + .28; return; } } else { this.tally('clean'); this.p.combo++; if (f.guard && ++f.gn > 1) { f.gn = 0; f.guard = f.guard === 'L' ? 'R' : 'L'; this.say('guard', { f }); } }
		this.harm(f, h.dmg * q, 'strike ' + h.dir, h);
		if (f.hp > 0 && q > .3) { const d = this.dist(f) || 1; if (f.st !== 'stun' && f.st !== 'act' && K.speed) this.shove(f, (f.x - this.p.x) / d * h.push * .16, (f.z - this.p.z) / d * h.push * .16); if (f.st === 'idle') f.cool = Math.max(f.cool, .3); if (h.heavy && f.st === 'wind') this.stun(f, .8, 'heavy'); } }
	harm(f, n, cause, h) { if (f.st === 'down') return; const K = KIND[f.k]; f.hp -= n; this.tally('dmg ' + cause, n); this.say('hit', { f, n, h, cause });
		for (const [b, at] of K.bits) if (!f.lost[b] && f.hp <= f.max * at) { f.lost[b] = 1; this.say('bit', { f, b, h }); }
		if (f.hp <= .001) { f.hp = 0; f.st = 'down'; f.t = 0; f.ext = 0; this.tally('felled ' + f.k); this.say('fell', { f, h, cause }); } }

	parry() { const p = this.p; if (p.hp <= 0 || this.t - p.parT < PARRY + PARRY_REC || this.t < (p.busy || 0)) return; if (p.sw && p.sw.hit === false && p.sw.t > p.sw.dur * W_AT) return; p.sw = null; p.par = p.parT = this.t; this.say('guardup', {}); }
	stepAside(mx, mz) { const p = this.p; if (p.hp <= 0 || this.t - p.step < STEP_CD) return; const l = hyp(mx, mz); if (l < .2) { mx = -Math.cos(p.yaw) * (p.flip === 'L' ? 1 : -1); mz = Math.sin(p.yaw) * (p.flip === 'L' ? 1 : -1); } else { mx /= l; mz /= l; } p.step = this.t; p.sx = mx; p.sz = mz; p.inv = Math.max(p.inv, this.t + .26); if (p.sw && !p.sw.hit) p.sw = null; this.tally('steps'); this.say('step', { mx, mz }); }

	step(dt, i) { this.t += dt; const p = this.p; if (i.yaw !== undefined) p.yaw = i.yaw;
		const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), mx = (i.mx || 0) * -fz + (i.my || 0) * fx, mz = (i.mx || 0) * fx + (i.my || 0) * fz;
		if (i.strike) this.strike(i.strike); if (i.parry) this.parry(); if (i.step) this.stepAside(mx, mz);
		if (p.hp > 0) { const st = this.t - p.step < STEP_T, sp = st ? STEP_V : SPEED * (p.sw ? .62 : 1); this.shove(p, ((st ? p.sx : mx) * sp + p.vx) * dt, ((st ? p.sz : mz) * sp + p.vz) * dt); const k = Math.exp(-dt * 9); p.vx *= k; p.vz *= k; }
		if (p.sw) { const s = p.sw; s.t += dt; const at = this.weapon().at; if (!s.hit && s.t >= s.dur * at) { s.hit = true; this.land(); } if (s.t >= s.dur) p.sw = null; }
		if (!p.sw && p.buf && this.t >= (p.busy || 0)) { const b = p.buf; p.buf = null; if (this.t - b.t < .35) this.strike(b.dir); }
		for (const f of this.foes) this.foe(f, dt); this.apart(); }
	foe(f, dt) { const K = KIND[f.k]; f.t += dt; f.cool -= dt; f.moving = 0; if (f.st === 'down' || !f.awake) return;
		if (f.st === 'idle') { if (this.p.hp > 0) K.think(this, f, dt); }
		else if (f.st === 'wind') { if (f.t < f.dur * .72) this.face(f, 5 * dt); if (f.t >= f.dur) { f.st = 'act'; f.t = 0; f.dx = -Math.sin(f.yaw); f.dz = -Math.cos(f.yaw); f.hitP = 0; this.say('act', { f }); } }
		else if (f.st === 'act') { if (K.act(this, f, dt)) { f.st = 'rec'; f.t = 0; f.dur = K.rec || .5; } }
		else if (f.t >= f.dur) { f.st = 'idle'; f.ext = 0; f.cool = 1 + this.rnd() * 1.1; } }
	apart() { const L = this.foes; for (let a = 0; a < L.length; a++) { const f = L[a]; if (f.st === 'down') continue; for (let b = a + 1; b < L.length; b++) { const o = L[b]; if (o.st === 'down') continue; this.part(f, o, .5, .5); } if (f.st !== 'act') { const m = KIND[f.k].r + .5, dx = f.x - this.p.x, dz = f.z - this.p.z, d = hyp(dx, dz); if (d < m && d > .001) { this.shove(f, dx / d * (m - d) * .6, dz / d * (m - d) * .6); this.shove(this.p, -dx / d * (m - d) * .4, -dz / d * (m - d) * .4); } } } }
	part(f, o) { const m = KIND[f.k].r + KIND[o.k].r + .12, dx = f.x - o.x, dz = f.z - o.z, d = hyp(dx, dz); if (d < m && d > .001) { const q = (m - d) / 2 / d; this.shove(f, dx * q, dz * q); this.shove(o, -dx * q, -dz * q); } }
}
const W_AT = .42;
