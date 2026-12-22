// The hand that pops the planet: goes to where the most wrap is left within reach, but keeps off the side the film
// comes in on until it is filmed. Read into the page by shots.mjs; What turns away next goes first, and the
// last piece waits for frame `last`. __hand(k, live, zone, speed, last) -> [x, y, button] for this frame.
window.__hand = (k, live, zone, speed, last = 1e9) => {
    const f = BBUI.finale, h = window.__h || (window.__h = {x: 640, y: 340, vx: 0, vy: 0, to: null}), R = f.R, step = R / 13, rho = f.reach();
    const wrapped = (lat, lon) => { const v = Math.min(f.MH - 1, Math.max(0, Math.floor((lat / Math.PI + .5) * f.MH))), u = ((Math.floor(lon / (2 * Math.PI) * f.MW) % f.MW) + f.MW) % f.MW; return !f.popped[v * f.MW + u]; };
    const off = lon => { let d = (lon - zone) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
    if (k % 5 === 0 || !h.to) {
        let best = -1e9; const pts = [];
        for (let y = -R; y <= R; y += step) for (let x = -R; x <= R; x += step) { const g = f.toGeo(f.cx + x, f.cy + y); if (g && wrapped(g[0], g[1]) && (live || (off(g[1]) > (window.__keep || 2.0) && Math.abs(g[0]) < 1.2) || Math.abs(g[0]) > 1.05)) pts.push([f.cx + x, f.cy + y]); }
        const near = rho * R * .9; h.to = null;
        for (const p of pts) { let n = 0; for (const q of pts) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < near) n++; const s = n - Math.hypot(p[0] - h.x, p[1] - h.y) / (R * .09) + (live ? (f.cx - p[0]) / R * 9 : 0); if (s > best) { best = s; h.to = p; } }
    }
    const to = h.to || [h.x, h.y], dx = to[0] - h.x, dy = to[1] - h.y, d = Math.hypot(dx, dy) || 1, v = Math.min(speed, d * .3);
    h.vx += (dx / d * v - h.vx) * .3; h.vy += (dy / d * v - h.vy) * .3; h.x += h.vx; h.y += h.vy;
    // with nothing to pop in sight the button is up
    return [h.x, h.y, h.to && !(f.frac() > .977 && k < last) ? 1 : 0];
};
