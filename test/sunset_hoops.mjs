// npm run test:sunset_hoops – exercise the page's actual rules without a browser.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const html = readFileSync(
  new URL("../games/sunset_hoops.html", import.meta.url),
  "utf8",
);
const { rack, aim, position, floor, impact, rebound } = Function(
  html.split('<script id="rules">')[1].split("</script>")[0] + ";return Hoops",
)();
const a = rack(91),
  b = rack(91);
for (let i = 0; i < 1000; i++) {
  const x = a() * 260;
  assert.equal(x, b() * 260);
  assert.ok(Math.abs(x) <= 260);
  const shot = aim(x, -x / 1.35, 174);
  assert.equal(shot.points, 3);
  assert.deepEqual(position(shot, 0), [x, 641, 59]);
  assert.ok(Math.abs(position(shot, 1)[0]) < 1e-8);
  assert.equal(position(shot, 1)[1], 313);
  assert.ok(position(shot, 1.2)[1] > 390);
}
for (const side of [-1, 1]) {
  for (const [distance, points, rim] of [
    [15, 3, false],
    [16, 2, true],
    [29, 2, true],
    [30, 0, true],
    [68, 0, true],
    [69, 0, false],
  ]) {
    const shot = aim(side * distance, 0, 174);
    assert.equal(shot.points, points);
    assert.equal(shot.rim, rim);
    if (rim && !points) assert.ok(position(shot, 1.1)[1] < 313);
  }
}
assert.equal(aim(0, 0, 75).label, "Short");
assert.equal(aim(0, 0, 320).label, "Long");

// A swish, a rim bounce and a short miss have different depths at contact.
// At every aim the return must begin exactly where the free flight ends.
for (const up of [30, 50, 75, 110, 140, 150, 174, 190, 205, 245, 340]) {
  for (const dx of [-180, -48, -20, 0, 20, 48, 180]) {
    const shot = aim(0, dx, up);
    const t = impact(shot);
    const [x, y, r] = position(shot, t);
    assert.ok(t > 1 && t < 2);
    assert.ok(Math.abs(y + r - floor(r)) < 0.001);
    const landing = { x, r, angle: -300 * t };
    const first = rebound(landing, 100, 0);
    assert.ok(Math.hypot(x - first[0], y - first[1], r - first[2]) < 0.001);
    assert.deepEqual(rebound(landing, 100, 1).slice(0, 3), [100, 641, 59]);
    const [, height, size] = rebound(landing, 100, 0.5);
    assert.ok(height + size < floor(size));
  }
}
assert.equal(aim(0, 0, 120).rim, false);
assert.equal(aim(0, 0, 225).rim, false);
