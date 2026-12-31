/* ═════ THE PICTURE. Every vertex carries two colours, the street's and the child's, and the step of imagination at which it grows or goes.
   One front (a circle that spreads from where a great deed was done) decides which of the two is seen; plain eyes are the same front with step 0. ═════ */
const col = c => typeof c === 'number' ? [c >> 16 & 255, c >> 8 & 255, c & 255] : c;
const MAT = { flat: 0, brick: 1, grass: 2, road: 3, plank: 4, tile: 5, glass: 6, tin: 7, glow: 8, water: 9, knit: 10, card: 11, hedge: 12, bark: 13, soil: 14, plastic: 15, wall: 16 };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), M4 = () => new THREE.Matrix4();
class Build {
	constructor() { this.p = []; this.n = []; this.a = []; this.b = []; this.u = []; this.d = []; this.v = []; this.i = []; this.m = M4(); this.st = []; this.pen(0xffffff); }
	/* what the next shapes are made of: colour in the street, colour in the head, surface, and from/until which step they are there */
	pen(real, imag, mat = 'flat', o = {}) { this.c0 = col(real); this.c1 = col(imag ?? real); this.mt = MAT[mat] ?? 0; this.s0 = o.from || 0; this.s1 = o.to ?? 9; this.e = o.edge ?? 1; this.pv = o.grow || null; return this; }
	at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) { this.st.push(this.m.clone()); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')); this.m.multiply(M4().compose(V3(x, y, z), q, typeof s === 'number' ? V3(s, s, s) : V3(...s))); return this; }
	end() { this.m = this.st.pop(); return this; }
	face(q, uv, w, h, nn) { const b = this.p.length / 3, m = this.m, v = V3(), nm = new THREE.Matrix3().getNormalMatrix(m), pts = q.map(p => V3(...p).applyMatrix4(m)), piv = this.pv ? V3(...this.pv).applyMatrix4(m) : null;
		let N = nn; if (!N) { N = V3().crossVectors(V3().subVectors(pts[1], pts[0]), V3().subVectors(pts[2], pts[0])); if (N.lengthSq() < 1e-12 && pts[3]) N.crossVectors(V3().subVectors(pts[2], pts[0]), V3().subVectors(pts[3], pts[0])); N.normalize(); }
		pts.forEach((p, k) => { this.p.push(p.x, p.y, p.z); if (nn) v.set(...nn[k]).applyMatrix3(nm).normalize(); else v.copy(N); this.n.push(v.x, v.y, v.z); this.a.push(...this.c0, this.mt * 10); this.b.push(...this.c1, Math.round(this.e * 200)); this.u.push(uv[k][0], uv[k][1], w, h); this.d.push(piv ? piv.x : p.x, piv ? piv.y : p.y, piv ? piv.z : p.z); this.v.push(this.s0, this.s1, piv ? 1 : 0); });
		for (let k = 2; k < q.length; k++) this.i.push(b, b + k - 1, b + k); return this; }
	quad(a, b, c, d) { const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]); return this.face([a, b, c, d], [[0, 0], [w, 0], [w, h], [0, h]], w, h); }
	/* a box standing on y = 0; `t` tapers the top; `skip` leaves faces out ('b' bottom) */
	box(w, h, d, x = 0, y = 0, z = 0, t = 1, td = t, skip = 'b') { const a = w / 2, c = d / 2, A = a * t, C = c * td, Y = y + h, q = [[x - a, y, z + c], [x + a, y, z + c], [x + a, y, z - c], [x - a, y, z - c], [x - A, Y, z + C], [x + A, Y, z + C], [x + A, Y, z - C], [x - A, Y, z - C]], f = (a, b, c, d) => this.quad(q[a], q[b], q[c], q[d]);
		f(0, 1, 5, 4); f(1, 2, 6, 5); f(2, 3, 7, 6); f(3, 0, 4, 7); if (!skip.includes('t')) f(4, 5, 6, 7); if (!skip.includes('b')) f(3, 2, 1, 0); return this; }
	/* a turned shape round y: points [radius, height] from below */
	lathe(pts, n = 12, a0 = 0, a1 = TAU, smooth = true) { for (let k = 0; k + 1 < pts.length; k++) { const [r0, y0] = pts[k], [r1, y1] = pts[k + 1], L = Math.hypot(r1 - r0, y1 - y0) || .001; if (L < .0005) continue; const nr = (y1 - y0) / L, ny = -(r1 - r0) / L, R = Math.max(r0, r1);
		for (let j = 0; j < n; j++) { const a = a0 + (a1 - a0) * j / n, b = a0 + (a1 - a0) * (j + 1) / n, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), q = [[sa * r0, y0, ca * r0], [sb * r0, y0, cb * r0], [sb * r1, y1, cb * r1], [sa * r1, y1, ca * r1]], w = R * (a1 - a0);
			const u0 = w * j / n, u1 = w * (j + 1) / n, N = smooth ? [[sa * nr, ny, ca * nr], [sb * nr, ny, cb * nr], [sb * nr, ny, cb * nr], [sa * nr, ny, ca * nr]] : null;
			if (r0 < .0005) this.face([q[0], q[2], q[3]], [[u0, 0], [u1, L], [u0, L]], 99, L, N && [N[0], N[2], N[3]]); else if (r1 < .0005) this.face([q[0], q[1], q[2]], [[u0, 0], [u1, 0], [u0, L]], 99, L, N && [N[0], N[1], N[2]]); else this.face(q, [[u0, 0], [u1, 0], [u1, L], [u0, L]], 99, L, N); } } return this; }
	/* sprigs that stand out of a ball of leaves, so that its edge is never a line */
	sprigs(r, x, y, z, n, sy, rnd, s = .3) { for (let k = 0; k < n; k++) { const u = 1 - 2 * (k + .5) / n * .86, a = k * 2.39996 + rnd(), q = Math.sqrt(1 - u * u), d = [Math.cos(a) * q, u, Math.sin(a) * q], c = [x + d[0] * r * .9, y + d[1] * r * .9 * sy, z + d[2] * r * .9], t = rnd() * 6, up = V3(...d), e = V3(Math.cos(t), Math.sin(t), .3).cross(up).normalize().multiplyScalar(s * (.7 + rnd() * .6)), o = up.multiplyScalar(s * (.8 + rnd() * .7)), P = (i, j) => [c[0] + e.x * i + o.x * j, c[1] + e.y * i + o.y * j, c[2] + e.z * i + o.z * j], A = [P(-.6, 0), P(.6, 0), P(.45, .8), P(0, 1.25), P(-.45, .8)], uv = [[0, 0], [.4, 0], [.4, .4], [.2, .6], [0, .4]], N = [d, d, d, d, d]; this.face(A, uv, 99, 99, N); this.face(A.slice().reverse(), uv.slice().reverse(), 99, 99, N); } return this; }
	cyl(r, h, n = 12, y = 0, r2 = r) { return this.lathe([[0, y], [r, y], [r2, y + h], [0, y + h]], n); }
	ball(r, x = 0, y = 0, z = 0, n = 10, sy = 1) { const p = []; for (let k = 0; k <= n / 2; k++) { const a = -Math.PI / 2 + Math.PI * k / (n / 2); p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]); } this.at(x, y, z); this.e0 = this.e; this.e = 0; this.lathe(p, n); this.e = this.e0; return this.end(); }
	/* a tube along points; r may be a function of 0..1 */
	tube(P, r, n = 8, cap = true) { const R = typeof r === 'function' ? r : () => r, F = []; let up = V3(0, 1, 0), L = 0; const pts = P.map(p => p.isVector3 ? p : V3(...p));
		pts.forEach((p, k) => { const t = V3().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize(); if (Math.abs(t.dot(up)) > .95) up = Math.abs(t.x) < .9 ? V3(1, 0, 0) : V3(0, 0, 1); const s = V3().crossVectors(t, up).normalize(); up = V3().crossVectors(s, t).normalize(); if (k) L += p.distanceTo(pts[k - 1]); F.push([p, s, up.clone(), R(k / (pts.length - 1)), L, t]); });
		for (let k = 0; k + 1 < F.length; k++) for (let j = 0; j < n; j++) { const g = (f, j) => { const a = TAU * j / n, N = f[1].clone().multiplyScalar(Math.cos(a)).addScaledVector(f[2], Math.sin(a)); return [f[0].clone().addScaledVector(N, f[3]).toArray(), N.toArray()]; }, a = g(F[k], j), b = g(F[k], j + 1), c = g(F[k + 1], j + 1), d = g(F[k + 1], j), w = TAU * F[k][3] / n;
			this.face([a[0], b[0], c[0], d[0]], [[j * w, F[k][4]], [(j + 1) * w, F[k][4]], [(j + 1) * w, F[k + 1][4]], [j * w, F[k + 1][4]]], 99, 999, [a[1], b[1], c[1], d[1]]); }
		if (cap) for (const [f, s] of [[F[0], -1], [F[F.length - 1], 1]]) { const c = [], uv = []; for (let j = 0; j < n; j++) { const a = -s * TAU * j / n * -1 * 1, N = f[1].clone().multiplyScalar(Math.cos(a * 1)).addScaledVector(f[2], Math.sin(a)); c.push(f[0].clone().addScaledVector(N, f[3]).toArray()); uv.push([9, 9]); } if (s < 0) c.reverse(); this.face(c, uv, 99, 99); } return this; }
	/* a flat outline [x, y] (counter-clockwise) given a thickness; the edge may be another pen */
	slab(o, d, side) { const n = o.length, z = d / 2, tri = THREE.ShapeUtils.triangulateShape(o.map(p => new THREE.Vector2(...p)), []); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of o) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
		for (const t of tri) for (const s of [1, -1]) { const q = (s > 0 ? t : [t[2], t[1], t[0]]).map(k => o[k]); const A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (A * s < 0) q.reverse(); this.face(q.map(p => [p[0], p[1], z * s]), q.map(p => [p[0] + 50, p[1] + 50]), 200, 200); }
		const keep = [this.c0, this.c1, this.mt]; if (side) { this.c0 = col(side[0]); this.c1 = col(side[1] ?? side[0]); if (side[2]) this.mt = MAT[side[2]]; }
		for (let k = 0; k < n; k++) { const a = o[k], b = o[(k + 1) % n]; this.quad([a[0], a[1], z], [a[0], a[1], -z], [b[0], b[1], -z], [b[0], b[1], z]); const q = this.p.length / 3; } [this.c0, this.c1, this.mt] = keep; return this; }
	/* any triangle soup with normals (the mitten) */
	soup(P, N, I, uv) { const b = this.p.length / 3, v = V3(), nm = new THREE.Matrix3().getNormalMatrix(this.m); for (let k = 0; k < P.length; k++) { v.set(...P[k]).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z); this.d.push(v.x, v.y, v.z); v.set(...N[k]).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.a.push(...this.c0, this.mt * 10); this.b.push(...this.c1, 0); this.u.push(uv[k][0], uv[k][1], 99, 99); this.v.push(this.s0, this.s1, 0); } for (const i of I) this.i.push(b + i); return this; }
	/* clipped green is never quite even: corners that meet move together */
	ruffle() { const p = this.p, h = (a, b, c, k) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + k * 11.13) * 43758.5453; return s - Math.floor(s) - .5; }; for (let k = 0; k < p.length / 3; k++) if (Math.round(this.a[k * 4 + 3] / 10) === MAT.hedge) { const [x, y, z] = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]], q = [x, y, z].map(v => Math.round(v * 40) / 40); for (let j = 0; j < 3; j++) p[k * 3 + j] += h(...q, j) * .17; } }
	geo() { this.ruffle(); const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)), B = (n, a, s, z) => g.setAttribute(n, new THREE.BufferAttribute(new Uint8Array(a), s, z)); F('position', this.p, 3); F('normal', this.n, 3); B('c0', this.a, 4, true); B('c1', this.b, 4, true); F('uw', this.u, 4); F('pv', this.d, 3);
		const s = []; for (let k = 0; k < this.v.length; k += 3) s.push(this.v[k], this.v[k + 1], this.v[k + 2], 0); B('sv', s, 4, false); g.setIndex(this.i); g.computeBoundingSphere(); g.boundingSphere.radius += 2; return g; }
	mesh(mat) { const m = new THREE.Mesh(this.geo(), mat || U.mat); return m; }
}

/* the grain of paper, wax and dirt: one tileable picture, four kinds */
function grainTexture() { const N = 256, r = rng(7), out = new Uint8Array(N * N * 4), c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true });
	x.fillStyle = '#777'; x.fillRect(0, 0, N, N); for (let k = 0; k < 900; k++) { const a = .72 + (r() - .5) * .22, l = 30 + r() * 80, px = r() * N, py = r() * N, v = r() < .5 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},${.1 + r() * .3})`; x.lineWidth = .7 + r() * 2.6; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { x.beginPath(); x.moveTo(px + ox, py + oy); x.quadraticCurveTo(px + ox + Math.cos(a) * l * .5 + 3, py + oy + Math.sin(a) * l * .5 - 3, px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l); x.stroke(); } }
	const S = x.getImageData(0, 0, N, N).data, lat = (n, s) => { const q = rng(s), g = Array.from({ length: n * n }, q); return (u, v) => { u *= n; v *= n; const i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h), G = (i, j) => g[(j % n) * n + i % n]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b; }; }, A = [4, 8, 16, 32].map((n, k) => lat(n, k + 1)), P = [64, 128].map((n, k) => lat(n, k + 9));
	for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N, v = j / N, o = (j * N + i) * 4; out[o] = 255 * (A[0](u, v) * .4 + A[1](u, v) * .3 + A[2](u, v) * .2 + A[3](u, v) * .1); out[o + 1] = S[o]; out[o + 2] = 255 * (P[0](u, v) * .5 + P[1](u, v) * .5); out[o + 3] = 255 * A[2](u, v); }
	const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }

const U = { shared: null, mat: null };
const VERT = `
attribute vec4 c0, c1, uw; attribute vec3 pv; attribute vec4 sv;
uniform vec4 uFront; uniform vec2 uLv; uniform float uTime, uBend, uObj; uniform vec3 uSquash; uniform vec4 uKn; uniform mat4 uS0, uS1;
varying vec4 vA, vB, vU; varying vec3 vN, vW; varying vec4 vI; varying vec3 vQ0, vQ1;
#ifdef INST
attribute vec4 iP, iQ, iC; attribute vec3 iS;
vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#endif
float wob(float t){ return t <= 0. ? 0. : t >= 1. ? 1. : 1. - pow(1. - t, 3.) * cos(t * 7.); }
void main(){
	vec3 p = position, n = normal; vec4 a = c0;
	#ifdef INST
	p = qrot(iQ, p * iS) + iP.xyz; n = qrot(iQ, n);
	#ifndef KEEP
	a.rgb = iC.rgb;
	#endif
	#endif
	#ifdef INST
	vec3 anc = iP.xyz;
	#else
	vec3 anc = uObj > .5 ? (modelMatrix * vec4(0., 0., 0., 1.)).xyz : (modelMatrix * vec4(pv, 1.)).xyz;
	#endif
	float dd = distance(anc.xz, uFront.xy), in1 = clamp((uFront.z - dd) / 3.5, 0., 1.);
	float k0 = step(sv.x, uLv.x) * step(uLv.x, sv.y), k1 = step(sv.x, uLv.y) * step(uLv.y, sv.y), k = k0 == k1 ? k0 : k1 > k0 ? wob(in1) : 1. - smoothstep(0., .8, in1);
	vec3 pivot = uObj > .5 ? vec3(0., 0., 0.) : pv;
	if (uObj > .5) p *= k > .001 ? 1. : 0.; else p = mix(pivot, p, sv.z > .5 ? k : step(.5, k));
	if (uBend != 0.) { float y = max(0., p.y - .12); p.x += uBend * y * y * 1.1; n.y -= uBend * y; }
	p *= uSquash;
	vec4 w = modelMatrix * vec4(p, 1.);
	if (uKn.w != 0.) { float q = distance(anc.xz, uKn.xy); if (q < uKn.z) { float y = clamp(w.y, 0., 5.); w.x += sin(uTime * 41. + w.y) * uKn.w * y * (1. - q / uKn.z); w.z += cos(uTime * 37.) * uKn.w * y * .6 * (1. - q / uKn.z); } }
	vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); vA = a; vB = c1; vU = uw; vI = vec4(mix(uLv.x, uLv.y, in1) , in1 * (1. - in1) * 4. * step(.5, abs(uLv.x - uLv.y)), 0., 0.);
	vQ0 = (uS0 * w).xyz * .5 + .5; vQ1 = (uS1 * w).xyz * .5 + .5;
	gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `
precision highp float; precision highp sampler2DShadow;
uniform sampler2D uGrain; uniform sampler2DShadow uD0, uD1; uniform vec3 uSun, uSunC, uSky, uGround, uFog, uFogI; uniform vec4 uHit; uniform vec3 uWarn; uniform float uTime, uVM, uFar, uShade;
varying vec4 vA, vB, vU; varying vec3 vN, vW; varying vec4 vI; varying vec3 vQ0, vQ1;
float tap(sampler2DShadow m, vec3 q, float e){ if (q.x < .002 || q.y < .002 || q.x > .998 || q.y > .998 || q.z > 1.) return 1.; return (texture(m, q + vec3(-e, -e, 0.)) + texture(m, q + vec3(e, -e, 0.)) + texture(m, q + vec3(-e, e, 0.)) + texture(m, q + vec3(e, e, 0.))) * .25; }
void main(){
	int mt = int(vA.a * 25.5 + .5); vec2 u = vU.xy, s = vU.zw; vec3 N = normalize(vN); float im = clamp(vI.x * .2, 0., 1.);
	vec2 gu = mt == 2 || mt == 3 || mt == 14 ? vW.xz : u; vec4 g = texture2D(uGrain, gu * .23), g2 = texture2D(uGrain, gu * 1.35 + 3.1); float px = length(fwidth(u)) + .0001;
	/* the street: pale, quiet, exact */
	vec3 r = vA.rgb; float shine = 0., em = 0.; float near = smoothstep(.09, .02, px);
	if (mt == 1) { vec2 b = u / vec2(.44, .15); b.x += .5 * floor(mod(b.y, 2.)); vec2 f = abs(fract(b) - .5); float j = max(smoothstep(.44, .49, f.x), smoothstep(.36, .46, f.y)); float h = fract(sin(dot(floor(b), vec2(12.9, 78.2))) * 437.5); r = mix(r * (.9 + h * .18), r * 1.18 + .06, j * near * .75); }
	else if (mt == 2) { r *= .8 + .34 * g.r + ((texture2D(uGrain, gu * 2.6).a - .5) * .34 + (g2.b - .5) * .3) * (.35 + .65 * near); }
	else if (mt == 3) { r *= .94 + .1 * g.r + (g2.b - .5) * .17 * near; }
	else if (mt == 4) { float b = u.x / .19, f = abs(fract(b) - .5); r *= .92 + .14 * fract(sin(floor(b) * 91.7) * 43.3) - .36 * smoothstep(.44, .49, f) * near + (texture2D(uGrain, u * vec2(3.2, .3)).g - .47) * .3; }
	else if (mt == 5) { vec2 b = u / vec2(.3, .34); b.x += .5 * floor(mod(b.y, 2.)); float f = fract(b.y); r *= .84 + .2 * f + .12 * fract(sin(dot(floor(b), vec2(7.1, 3.7))) * 91.) - .22 * smoothstep(.42, .5, abs(fract(b.x) - .5)) * near; }
	else if (mt == 6) { shine = 1.; r = mix(r, uSky * .9, .35 + .2 * g.r); }
	else if (mt == 7) { shine = .6; r *= .95 + .1 * g.r; }
	else if (mt == 8) { em = 1.; }
	else if (mt == 9) { shine = .9; r *= .9 + .2 * texture2D(uGrain, vW.xz * .3 + uTime * .02).r; }
	else if (mt == 10) { vec2 k = u * vec2(1., 1.); float a = fract(k.x) - .5, y = fract(k.y + abs(a) * 1.1); float st = smoothstep(.5, .16, abs(y - .5)) * smoothstep(.5, .34, abs(a)) * smoothstep(0., .1, abs(a)); r *= .62 + .5 * st; }
	else if (mt == 11) { r *= .95 + .1 * g.g + .05 * sin(u.x * 260.) * near; }
	else if (mt == 12) { r *= .7 + .55 * texture2D(uGrain, gu * .9).a + (g2.g - .5) * .45 * near; }
	else if (mt == 13) { r *= .75 + .5 * texture2D(uGrain, u * vec2(1.6, .25)).g; }
	else if (mt == 14) { r *= .8 + .4 * g.r + (g2.b - .5) * .3; }
	else if (mt == 15) { shine = .28; r *= .97 + .06 * g.r; }
	else if (mt == 16) { r *= .95 + .08 * g.r + (g2.b - .5) * .08 * near; }
	float l = dot(r, vec3(.33, .45, .22)); r = mix(vec3(l), r, uVM > .5 ? 1. : .84);
	/* the child's: wax on paper. Strokes lie in two directions, paper shows between them, edges are drawn by hand */
	vec3 c = vB.rgb; vec2 su = gu * (uVM > .5 ? 4.2 : .62); float k1 = texture2D(uGrain, su).g, k2 = texture2D(uGrain, su.yx * vec2(1.3, -1.1) + .4).g, wax = smoothstep(.3, .62, mix(k1, k2, .4) + (g2.b - .5) * .34);
	vec3 paper = vec3(.985, .955, .885); vec3 i = mix(mix(c, paper, .34), c * (.93 + .16 * g.r), mix(.72, wax, .85)); if (em > .5) i = c * 1.1;
	if (mt == 10) { vec2 k = u; float a = fract(k.x) - .5, y = fract(k.y + abs(a) * 1.1); i *= .74 + .36 * smoothstep(.5, .16, abs(y - .5)) * smoothstep(.5, .34, abs(a)) * smoothstep(0., .1, abs(a)); }
	float w1 = (g.a - .5) * .07, ln = 1.; if (vB.a > .01) { float th = (uVM > .5 ? .004 : .026) * vB.a * 1.28, dx = min(u.x, s.x - u.x) + w1 * (uVM > .5 ? .06 : .6), dy = min(u.y, s.y - u.y) + w1 * (uVM > .5 ? .06 : .6), d = min(dx, dy), aa = max(px * .9, th * .3); ln = mix(1., smoothstep(th - aa, th + aa, d), clamp(th * 2.2 / px, 0., 1.)); }
	vec3 ink = c * .22 + vec3(.03, .02, .05); i = mix(mix(i, ink, .88 * smoothstep(.75, .3, k1 * .5 + g2.b * .5)), i, ln);
	float q5 = im * 5., cov = q5 < 1. ? q5 * .16 : q5 < 2. ? mix(.16, .42, q5 - 1.) : q5 < 3. ? mix(.42, .72, q5 - 2.) : q5 < 4. ? mix(.72, .92, q5 - 3.) : mix(.92, 1.05, q5 - 4.), m = smoothstep(-.14, .14, cov - (.04 + .92 * mix(g.g, g.r, .45))); if (im > .97) m = 1.; if (im < .01) m = 0.;
	vec3 a = mix(r, i, m); if (mt == 12) { vec3 lf = texture2D(uGrain, gu * .8).rga - .5, l2 = texture2D(uGrain, gu * 2.3 + .3).gra - .5; N = normalize(N + (lf * 1.5 + l2 * 1.1) * (.35 + .65 * near)); }
	/* light */
	float nl = dot(N, uSun), q = 1.; if (uVM < .5) { vec3 z0 = vQ0, z1 = vQ1; z0.z -= .0005 + .0007 * (1. - max(nl, 0.)); z1.z -= .0009; q = min(tap(uD0, z0, .00026), tap(uD1, z1, .0007)); q = mix(q, 1., smoothstep(.96, 1., max(abs(vQ0.x - .5), abs(vQ0.y - .5)) * 2.)); }
	float dif = (mt == 12 ? smoothstep(-.55, .95, nl) * mix(.35, 1., q) : smoothstep(-.05, .85, nl) * q); vec3 amb = mix(uGround, uSky, N.y * .5 + .5); vec3 L = amb + uSunC * dif; vec3 Lc = mix(L, mix(vec3(.62, .6, .74), vec3(1.1, 1.07, .98), smoothstep(.12, .3, dif)), .6);
	vec3 o = a * mix(L, Lc, m) ; vec3 E = normalize(cameraPosition - vW); if (shine > 0.) { vec3 h = normalize(uSun + E); float sp = pow(max(dot(N, h), 0.), 60.) * q; o += (sp * .8 * uSunC + uSky * pow(1. - max(dot(N, E), 0.), 4.) * .5) * shine * (1. - .6 * m); }
	if (em > .5) o = a * 1.15;
	o = mix(o, vec3(1., .97, .86), vI.y * .75 * smoothstep(.35, .7, g.g + .1)); /* the front itself is a line of bare paper */
	o = mix(o, uHit.rgb, uHit.a); if (uWarn.x > 0.) { float rim = pow(1. - max(dot(N, E), 0.), 1.4), sc = smoothstep(.44, .6, texture2D(uGrain, su * 1.6 + floor(uTime * 9.) * .37).g); o = mix(o, mix(vec3(1., .2, .07), vec3(1., .95, .5), uWarn.y), clamp(uWarn.x * (.12 + rim * .95 + sc * .42), 0., .92)); }
	if (uVM < .5) { float d = length(vW - cameraPosition), f = 1. - exp(-pow(d / uFar, 2.)); o = mix(o, mix(uFog, uFogI, im), f * (.85 - .45 * im)); }
	gl_FragColor = vec4(o, 1.);
	#include <colorspace_fragment>
}`;
const DEPTH = 'void main(){ gl_FragColor = vec4(1.); }';
function gfxInit() {
	const S = U.shared = { uGrain: { value: grainTexture() }, uFront: { value: new THREE.Vector4(0, 0, 0, 0) }, uLv: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uSun: { value: V3(-.52, .66, .54).normalize() }, uSunC: { value: new THREE.Color(.86, .78, .62) }, uSky: { value: new THREE.Color(.62, .7, .78) }, uGround: { value: new THREE.Color(.4, .38, .36) }, uFog: { value: new THREE.Color(.8, .86, .9) }, uFogI: { value: new THREE.Color(1, .9, .86) }, uFar: { value: 150 }, uShade: { value: 1 }, uKn: { value: new THREE.Vector4(0, 0, 1, 0) }, uS0: { value: M4() }, uS1: { value: M4() }, uD0: { value: null }, uD1: { value: null } };
	U.make = (o = {}, defs) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: defs || {}, uniforms: Object.assign({}, S, { uHit: { value: new THREE.Vector4(1, 1, 1, 0) }, uWarn: { value: V3(0, 0, 0) }, uBend: { value: 0 }, uObj: { value: 0 }, uVM: { value: 0 }, uSquash: { value: V3(1, 1, 1) } }, o) });
	U.mat = U.make();
	const shadow = (n, w, h, far) => { const t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true }); t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.magFilter = t.depthTexture.minFilter = THREE.LinearFilter; const c = new THREE.OrthographicCamera(-w, w, h, -h, 1, far); return { t, c }; };
	U.s0 = shadow(2048, 78, 78, 260); U.s1 = shadow(512, 15, 15, 80); S.uD0.value = U.s0.t.depthTexture; S.uD1.value = U.s1.t.depthTexture; }
U.depthOf = m => { if (!m.depthTwin) { m.depthTwin = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DEPTH, uniforms: m.uniforms, defines: m.defines, colorWrite: false, side: THREE.DoubleSide }); } return m.depthTwin; };
/* draws a scene into one of the two shadow maps: the still world once, whatever moves every frame */
U.shade = (gl, sh, scene, x, z, mark, hide = []) => { const hv = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; }); const c = sh.c, d = U.shared.uSun.value, D = c.far * .5; c.layers.enable(1); c.position.set(x + d.x * D, d.y * D, z + d.z * D); c.lookAt(x, 0, z); c.updateMatrixWorld(); c.updateProjectionMatrix(); mark.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const swap = [], hid = []; scene.traverse(o => { if (!o.isMesh) return; if (o.material.uniforms && o.material.uniforms.uObj && !o.noShadow) { swap.push([o, o.material]); o.material = U.depthOf(o.material); } else if (o.visible) { hid.push(o); o.visible = false; } }); const keep = [U.shared.uD0.value, U.shared.uD1.value]; U.shared.uD0.value = U.shared.uD1.value = null; gl.setRenderTarget(sh.t); gl.clear(); gl.render(scene, c); gl.setRenderTarget(null); [U.shared.uD0.value, U.shared.uD1.value] = keep; for (const [o, m] of swap) o.material = m; for (const o of hid) o.visible = true; hide.forEach((o, k) => { o.visible = hv[k]; }); };

/* A woollen mitten, closed round a stick that stands in y. Its shape is a distance; the skin is drawn round it with surface nets, so palm, fingers and thumb are one piece. */
function mitten() { const cap = (x, y, z, a, b, r, r2 = r) => { const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (r + (r2 - r) * h); }, mix = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
	/* the back of the hand looks to +x and up the arm is +z; fingers go round the front (-z) and close on -x */
	const F = (x, y, z) => { const q = y * 1; let d = cap(x, q, z, [.034, -.028, .012], [.030, .032, .006], .036, .034); d = mix(d, cap(x, q, z, [.028, -.026, -.026], [.026, .030, -.030], .030, .029), .03); d = mix(d, cap(x, q, z, [-.004, -.026, -.047], [-.004, .028, -.050], .026, .025), .03); d = mix(d, cap(x, q, z, [-.034, -.022, -.030], [-.034, .024, -.032], .023, .022), .026);
		d = mix(d, cap(x, q, z, [.012, .030, .034], [-.034, .046, .012], .024, .021), .018); d = mix(d, cap(x, q, z, [-.034, .046, .012], [-.044, .044, -.012], .021, .019), .012); d = mix(d, cap(x, q, z, [.036, -.004, .03], [.040, -.022, .085], .035, .034), .035); return d; };
	const n = [44, 44, 52], o = [-.075, -.075, -.09], h = .0036, val = new Float32Array(n[0] * n[1] * n[2]), id = (i, j, k) => (k * n[1] + j) * n[0] + i; for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[id(i, j, k)] = F(o[0] + i * h, o[1] + j * h, o[2] + k * h);
	const P = [], N = [], I = [], uv = [], cell = new Map(); for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) { let c = 0, x = 0, y = 0, z = 0; const v = q => val[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; for (const [a, b] of EDGE12) { const A = v(a), B = v(b); if (A < 0 === B < 0) continue; const t = A / (A - B); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++; } if (!c) continue; const X = o[0] + (i + x / c) * h, Y = o[1] + (j + y / c) * h, Z = o[2] + (k + z / c) * h, e = .002, g = V3(F(X + e, Y, Z) - F(X - e, Y, Z), F(X, Y + e, Z) - F(X, Y - e, Z), F(X, Y, Z + e) - F(X, Y, Z - e)).normalize(); cell.set(id(i, j, k), P.length); P.push([X, Y, Z]); N.push([g.x, g.y, g.z]); uv.push([Math.atan2(X, -Z + .01) * 5.6 + 40, Y * 105 + 40]); }
	for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const a = val[id(i, j, k)] < 0; for (const [b, q] of [[id(i + 1, j, k), [id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)]], [id(i, j + 1, k), [id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)]], [id(i, j, k + 1), [id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k)]]]) { if (a === val[b] < 0) continue; const c = q.map(e => cell.get(e)); if (c.includes(undefined)) continue; if (a) I.push(c[0], c[1], c[2], c[0], c[2], c[3]); else I.push(c[0], c[2], c[1], c[0], c[3], c[2]); } }
	return { P, N, I, uv }; }
const EDGE12 = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
let MITT = null;
/* mitten, ribbed cuff and the sleeve of a striped jumper, going back along the arm */
function arm(b, y = 0, left = false) { MITT ||= mitten(); const s = left ? -1 : 1; b.at(0, y, 0, 0, 0, 0, [s, 1, 1]); b.pen(0xb8392f, 0xe0402c, 'knit'); if (left) { const I = []; for (let k = 0; k < MITT.I.length; k += 3) I.push(MITT.I[k], MITT.I[k + 2], MITT.I[k + 1]); b.soup(MITT.P, MITT.N, I, MITT.uv); } else b.soup(MITT.P, MITT.N, MITT.I, MITT.uv); b.end(); return b; }
/* along +y from the wrist; it is a mesh of its own and always points at the elbow, however the weapon turns */
function sleeve(b) { b.e = 0; b.pen(0xe9dfc8, 0xfff0c9, 'knit', { edge: 0 }); b.lathe([[.030, -.012], [.043, -.006], [.045, .006], [.043, .018], [.044, .03], [.040, .036], [.03, .036]], 20);
	const st = [[0x3f5f86, 0x2f6fd0], [0xe9dfc8, 0xfff3d6]]; for (let k = 0; k < 20; k++) { const y0 = .03 + k * .042, r = k => .041 + Math.min(k, 11) * .0032; b.pen(...st[k % 2], 'knit', { edge: 0 }); b.lathe([[r(k), y0], [r(k) + .003, y0 + .021], [r(k + 1), y0 + .042]], 18); } return b; }
