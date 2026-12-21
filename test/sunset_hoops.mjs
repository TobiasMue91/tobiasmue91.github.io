// npm run test:sunset_hoops — run the actual fixed-step court without WebGL.
// Lock down physical contacts, scoring, reproducibility and skill separation.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const html = readFileSync(
  new URL("../games/sunset_hoops.html", import.meta.url),
  "utf8",
);
const H = Function(
  html.split('<script id="rules">')[1].split("</script>")[0] + ";return Hoops",
)();
const s = H.rack(6)(0, 0);
function throwBall(spot, aim, power, side = 0) {
  const b = H.launch(spot, aim, power, side);
  const events = [];
  while (!b.ground && b.time < 6) {
    const event = H.tick(b);
    if (event) events.push(event);
  }
  assert.ok(b.ground);
  assert.equal(b.y, H.R);
  assert.ok(Number.isFinite(b.x + b.z + b.vx + b.vy + b.vz));
  assert.equal(events.filter((e) => e === "net").length, Number(b.made));
  return b;
}
assert.equal(throwBall(s, -s.x, s.center).kind, "Swish");
assert.equal(throwBall(s, -s.x, s.center + 0.04).kind, "Rim in");
const bank = throwBall(s, -s.x, s.center + 0.18);
assert.equal(bank.kind, "Bank");
assert.ok(bank.board > 0);
const bounce = throwBall(s, -s.x, s.center - 0.07);
assert.ok(bounce.iron > 0 && !bounce.made);
assert.equal(throwBall(s, 0, s.center).made, false);
assert.equal(throwBall(s, -s.x, 0).made, false);
assert.equal(H.reward("Bank", 1, 0), 4);
assert.equal(H.reward("Swish", 3, 2), 5);
assert.equal(H.reward("Rim in", 2, 1), 2);
function swipe(s, x, y, bend = 0) {
  const shot = H.swipe(s, x, y, bend);
  return throwBall(s, shot.aim, shot.power, shot.side);
}
const view = H.view(s);
assert.equal(swipe(s, view.rim.x, view.rim.y).kind, "Swish");
assert.equal(swipe(s, view.glass.x, view.glass.y).kind, "Bank");
assert.equal(swipe(s, view.rim.x, view.rim.y + 0.1).made, false);
assert.equal(H.swipe(s, 0, 0, 0.01).side, 0);
assert.ok(H.swipe(s, 0, 0, -0.055).side < 0);
assert.ok(H.swipe(s, 0, 0, 0.055).side > 0);
const counts = [];
for (let stage = 0; stage < 3; stage++) {
  const next = H.rack(43),
    same = H.rack(43),
    r = H.random(71);
  const hits = [0, 0, 0, 0, 0];
  for (let i = 0; i < 360; i++) {
    const spot = next(i, stage);
    assert.deepEqual(spot, same(i, stage));
    const { ball, rim, glass, cos } = H.view(spot);
    const shift = -0.5 * spot.wind * H.T ** 2 * rim.scale * cos;
    const dx = r() + r() + r() - 1.5,
      dy = r() + r() + r() - 1.5;
    const attempts = [
      [ball.x, ball.y - 0.36],
      [rim.x + shift + 0.06 * dx, rim.y + 0.06 * dy],
      [rim.x + shift + 0.024 * dx, rim.y + 0.024 * dy],
      [rim.x + shift, rim.y],
      [glass.x + shift, glass.y],
    ];
    attempts.forEach(([x, y], k) => {
      const b = swipe(spot, x, y);
      if (b.made) hits[k]++;
      if (k === 3) assert.equal(b.kind, "Swish");
      if (k === 4) assert.equal(b.kind, "Bank");
    });
  }
  assert.ok(hits[0] < 20 && hits[1] > 40 && hits[2] > hits[1] + 50);
  counts.push(hits);
}
console.log(
  "Makes per 360 shots [straight, loose, precise, rim, glass]",
  counts,
);
