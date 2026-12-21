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
  return simulate(H.launch(spot, aim, power, side));
}
function simulate(b) {
  const events = [];
  while (!b.ground && b.time < 6) {
    const event = H.tick(b);
    if (event) events.push(event);
    if (["board", "iron", "floor"].includes(event)) assert.ok(b.impact > 0);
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

function flick(s, offset, pace, bend = 0) {
  const { rim, ball } = H.view(s),
    up = 0.26,
    dx = up * ((rim.x - ball.x) / (ball.y - rim.y) + offset);
  const held = H.held(s, dx, -up);
  const b = H.flick(
    s,
    dx,
    up,
    up / (1.38 * Math.sqrt(s.depth / 4) * pace),
    held,
    bend,
  );
  assert.deepEqual([b.x, b.y, b.z], held);
  return b;
}
assert.equal(flick(s, 0, 1, 0.01).side, 0);
assert.ok(flick(s, 0, 1, -0.055).side < 0);
assert.ok(flick(s, 0, 1, 0.055).side > 0);
assert.equal(simulate(flick(s, 0, 0.4)).made, false);
assert.equal(simulate(H.sling(s, 0, 0.04)).made, false);
assert.equal(simulate(H.jump(s, 1.8)).made, false);
const counts = [];
for (let stage = 0; stage < 3; stage++) {
  const next = H.rack(43),
    same = H.rack(43),
    r = H.random(71);
  const hits = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 360; i++) {
    const spot = next(i, stage);
    assert.deepEqual(spot, same(i, stage));

    const { ball, rim } = H.view(spot);
    const wind = 0.5 * spot.wind * H.T ** 2;
    const offset = -wind / 1.12;
    const dx = r() + r() + r() - 1.5,
      dy = r() + r() + r() - 1.5;
    const attempts = [
      flick(spot, (ball.x - rim.x) / (ball.y - rim.y), 1),
      flick(spot, offset + 0.38 * dx, 1 + 0.5 * dy),
      flick(spot, offset + 0.14 * dx, 1 + 0.2 * dy),
      flick(spot, offset, 1),
      flick(spot, offset, Math.exp(0.18 / 0.19)),
      H.sling(
        spot,
        (spot.x * 0.34 + wind) / 7,
        0.105 + (0.035 * (spot.depth - 4)) / 2.65,
      ),
      H.jump(spot, 1),
    ];
    attempts.forEach((shot, k) => {
      const b = simulate(shot);
      if (b.made) hits[k]++;
      if ([3, 5, 6].includes(k)) assert.equal(b.kind, "Swish");
    });
  }
  assert.ok(hits[1] > 40 && hits[2] > hits[1] + 50 && hits[2] > hits[0] + 50);
  assert.ok(hits[4] >= 300);
  counts.push(hits);
}

console.log(
  "Makes per 360 [straight, loose, precise, flick, hard flick, sling, jump]",
  counts,
);
const clips = JSON.parse(html.split('id="samples">')[1].split("</script>")[0]);
for (const id of ["grab", "throw", "floor", "rim", "board", "net"]) {
  const bytes = Buffer.from(clips[id], "base64");
  assert.ok(bytes.length > 4000);
  assert.equal(bytes.subarray(0, 3).toString(), "ID3");
}
