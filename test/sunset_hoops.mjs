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
function throwBall(spot, aim, power) {
  const b = H.launch(spot, aim, power);
  const events = [];
  while (!b.ground && b.time < 4) {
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
assert.equal(H.charge(s, s.period * 1.5), 0.5);
const counts = [];
for (let stage = 0; stage < 3; stage++) {
  const next = H.rack(43),
    same = H.rack(43),
    r = H.random(71);
  const hits = [0, 0, 0, 0];
  for (let i = 1; i <= 360; i++) {
    const spot = next(i, stage);
    assert.deepEqual(spot, same(i, stage));
    const aim = -spot.x - 0.5 * spot.wind * H.T ** 2;
    const dx = r() + r() + r() - 1.5,
      dt = r() + r() + r() - 1.5;
    const attempts = [
      [0, 0.55],
      [aim + 0.18 * dx, spot.center + (0.12 * dt) / spot.period],
      [aim + 0.09 * dx, spot.center + (0.06 * dt) / spot.period],
      [aim, spot.center],
    ];
    attempts.forEach(([dir, power], k) => {
      if (throwBall(spot, dir, power).made) hits[k]++;
    });
  }
  assert.ok(hits[0] < 20 && hits[1] > 40 && hits[2] > hits[1] + 50);
  assert.equal(hits[3], 360);
  counts.push(hits);
}
console.log("Makes per 360 shots [fixed, loose, precise, exact]", counts);
