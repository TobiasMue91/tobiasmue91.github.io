const clamp = Hoops.clamp;
const ease = (t) => t * t * (3 - 2 * t);
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hand = (s) => [s.x, 2.05, s.depth];
const rack = Hoops.rack(6);
const course = Array.from({ length: 6 }, (_, i) => rack(i, i < 4 ? 0 : 1));
const tabs = Array.from(document.querySelectorAll("nav button"));
const records = tabs.map(() => ({ count: 0, made: 0, index: 0 }));
const lessons = [
  ["Wisch zügig Richtung Korb.", "Tempo bestimmt die Kraft."],
  ["Zieh nach unten und lass los.", "Nach rechts ziehen wirft nach links."],
  [
    "Halten. Am höchsten Punkt loslassen.",
    "Lass los, wenn sich die Kreise treffen.",
  ],
];
let render = makeCourt($("court"));
let mode = 0,
  phase,
  spot,
  body,
  ball,
  carry,
  elapsed,
  spin,
  netAt,
  prior,
  from,
  drag,
  dirty,
  hold = false;
let last = performance.now(),
  message = "",
  jumpError = 0;
const height = () => court.clientHeight;
const width = () => court.clientWidth;
const origin = () => {
  const { ball: b } = Hoops.view(spot);
  return [width() / 2 + b.x * height(), height() * (0.5 + b.y)];
};
function tell(msg = "", hit = false) {
  $("result").textContent = msg;
  $("result").classList.toggle("hit", hit);
}
function updateLabels() {
  tabs.forEach((tab, i) => {
    tab.setAttribute("aria-pressed", String(i === mode));
    const r = records[i];
    tab.querySelector("small").textContent = r.made + " / " + r.count;
  });
  const index = records[mode].index;
  const wind =
    spot.wind === 0
      ? "ruhig"
      : (spot.wind < 0 ? "← " : "→ ") +
        Math.round(Math.abs(spot.wind) * Hoops.T ** 2 * 50) +
        " cm";
  $("where").innerHTML =
    `${index + 1}/6 · ${Math.hypot(spot.x, spot.depth).toFixed(1).replace(".", ",")} m · <span>${wind}</span>`;
  $("hint").textContent = lessons[mode][0];
  $("detail").textContent = lessons[mode][1];
  $("repeat").setAttribute("aria-pressed", String(hold));
}
function reset(i, delta = 0) {
  if (hold && mode !== i) records[i].index = records[mode].index;
  mode = i;
  const r = records[i];
  r.index = (r.index + delta + course.length) % course.length;
  spot = course[r.index];
  drag = null;
  body = null;
  phase = "ready";
  carry = elapsed = 0;
  spin = 0.35;
  netAt = -10;
  ball = hand(spot);
  dirty = true;
  message = "";
  $("trace").replaceChildren();
  tell();
  updateLabels();
  if (!render) tell("Bitte WebGL im Browser aktivieren");
}
tabs.forEach((tab, i) => (tab.onclick = () => reset(i)));
$("back").onclick = () => reset(mode, -1);
$("next").onclick = () => reset(mode, 1);
$("repeat").onclick = () => {
  hold = !hold;
  updateLabels();
};
$("sound").setAttribute("aria-label", "Ton");
document.addEventListener("keydown", (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (["1", "2", "3"].includes(e.key)) reset(Number(e.key) - 1);
  if (e.key === "Escape") reset(mode);
});
// A: use travel per second and the direction of the stroke, not its endpoint.
// Ignore the initial wait before motion. Cap outliers from coalesced events.
function flick(s, dx, up, seconds) {
  const { rim, ball } = Hoops.view(s);
  const slope = (rim.x - ball.x) / (ball.y - rim.y);
  const speed = up / Math.max(0.038, seconds);
  const target = 1.38 * Math.sqrt(s.depth / 4);
  const boost = clamp(
    0.19 * Math.log(Math.max(0.01, speed) / target),
    -0.38,
    0.34,
  );
  const aim = -s.x + clamp((dx / up - slope) * 1.12, -2, 2);
  return Hoops.launch(s, aim, s.center + boost);
}
// B: the pull vector controls spring tension. Simulate a separate probe to
// show the descending arc and its crossing of the hoop plane, including wind.
function sling(s, dx, down) {
  const aim = -s.x * 0.66 - clamp(dx * 7, -2, 2);
  const force = clamp(
    (down - 0.105) * 2.65 - 0.035 * (s.depth - 4),
    -0.34,
    0.38,
  );
  const b = Hoops.launch(s, aim, s.center + force);
  const x = clamp(dx, -0.2, 0.2) * 0.44,
    drop = Math.min(0.12, down) * 0.85;
  b.x += x;
  b.y -= drop;
  b.vx -= x / Hoops.T;
  b.vy += drop / Hoops.T;
  return b;
}
function preview(b) {
  const { eye, target } = Hoops.view(spot);
  const yaw = Math.atan2(eye[0] - target[0], eye[2]);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let svg = "";
  for (let i = 0; i < 420; i++) {
    // Continue the free arc through the hoop plane for a depth cue.
    // The real shot will still collide with the rim and backboard.
    b.vx += b.wind * Hoops.step;
    b.vy -= 9.81 * Hoops.step;
    b.x += b.vx * Hoops.step;
    b.y += b.vy * Hoops.step;
    b.z += b.vz * Hoops.step;
    if (b.vy >= 0) continue;
    const x = b.x - eye[0],
      z = b.z - eye[2];
    const scale = (0.84 * height()) / (-x * s - z * c);
    const px = width() / 2 + (x * c - z * s) * scale,
      py = height() / 2 + (eye[1] - b.y) * scale;
    if (b.z <= 0 || b.y < 1.6) {
      svg += `<circle cx="${px}" cy="${py}" r="${clamp(0.07 * scale, 5, 14)}" stroke="#ffe081" stroke-width="2.5"/>`;
      break;
    }
    if (i % 8 === 0 && py > height() * 0.25)
      svg += `<circle cx="${px}" cy="${py}" r="2.7" fill="#fff3cd"/>`;
  }
  return svg;
}
// C: a single jump, with lift transferred to the release. The aiming assist
// accounts for the sideways drift. Release before or after the apex to miss.
function apex(s) {
  return 0.51 + (s.depth - 4) * 0.085;
}
function rise(t) {
  return 0.43 * Math.sin((Math.PI / 2) * clamp(t, 0, 2)) ** 2;
}
function jump(s, t) {
  const error = t - 1;
  const b = Hoops.launch(s, -s.x - (s.wind * Hoops.T ** 2) / 2, s.center);
  const lift = rise(t);
  b.y += lift;
  b.vy += -lift / Hoops.T - error * 1.14;
  b.vz += error * 0.5;
  return b;
}
function jumpPose(t) {
  const [x, y] = origin();
  const lift = rise(t);
  ball = hand(spot);
  ball[1] += lift;
  const scale = Hoops.view(spot).ball.scale * height();
  const cy = y - scale * lift,
    r = scale * Hoops.R + 6;
  const near = Math.abs(t - 1) < 0.115;
  const radius = r + Math.abs(t - 1) * height() * 0.1;
  $("trace").innerHTML =
    `<circle cx="${x}" cy="${cy}" r="${r}" stroke-width="2" opacity=".8"/><circle cx="${x}" cy="${cy}" r="${radius}" stroke="${near ? "#7bffbf" : "#ffce65"}" stroke-width="4"/>`;
  $("hint").textContent = near
    ? "Jetzt loslassen!"
    : t < 1
      ? "Der Ball steigt …"
      : "Der Ball sinkt …";
  dirty = true;
}
function clearGesture() {
  drag = null;
  $("trace").replaceChildren();
}
function gesture(e) {
  if (!drag || drag.id !== e.pointerId || mode === 2) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  const h = drag.h;
  if (Math.hypot(dx, dy) < h * 0.012) drag.start = e.timeStamp;
  drag.dx = dx / h;
  drag.dy = dy / h;
  const stroke = `<path d="M${drag.x} ${drag.y}L${e.clientX} ${e.clientY}" stroke-width="3"/><circle cx="${e.clientX}" cy="${e.clientY}" r="7" stroke-width="2"/>`;
  if (mode === 0) {
    $("trace").innerHTML = stroke;
  } else {
    const down = Math.max(0, drag.dy);
    const valid = down > 0.03;
    $("trace").innerHTML =
      stroke + (valid ? preview(sling(spot, drag.dx, down)) : "");
    $("hint").textContent = valid
      ? "Zum Werfen loslassen"
      : "Nach unten spannen";
    const pulled = sling(spot, drag.dx, down);
    ball = [pulled.x, pulled.y, pulled.z];
    $("detail").textContent = valid
      ? "Mit der Zuglänge dosierst du die Kraft."
      : lessons[1][1];
    dirty = true;
  }
}
court.onpointerdown = (e) => {
  if (
    !render ||
    drag ||
    phase !== "ready" ||
    e.button !== 0 ||
    e.target.closest("button")
  )
    return;
  enable();
  court.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    h: height(),
    start: e.timeStamp,
  };
  tell();
  if (mode === 2) jumpPose(0);
  else gesture(e);
};
court.onpointermove = gesture;
court.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) reset(mode);
};
court.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return;
  gesture(e);
  const seconds = Math.max(0, (e.timeStamp - drag.start) / 1000);
  const { dx, dy } = drag;
  if (mode === 0) {
    if (-dy < 0.045) {
      reset(mode);
      tell("Weiter nach oben wischen");
      return;
    }
    body = flick(spot, dx, -dy, seconds);
  } else if (mode === 1) {
    if (dy <= 0.03) {
      reset(mode);
      tell("Etwas weiter runterziehen");
      return;
    }
    body = sling(spot, dx, dy);
  } else {
    const t = Math.min(2, seconds / apex(spot));
    jumpError = t - 1;
    body = jump(spot, t);
  }
  clearGesture();
  phase = "flight";
  carry = 0;
  netAt = -10;
  last = performance.now();
  $("hint").textContent = "";
  $("detail").textContent = "";
  tone(155, 0.11);
};
function settle(label, hit) {
  if (message) return;
  message = label;
  const r = records[mode];
  r.count++;
  if (hit) r.made++;
  updateLabels();
  $("hint").textContent = hold ? "Gleiche Position" : "Nächste Position …";
  $("detail").textContent = "";
  tell(label, hit);
}
function shotStep() {
  const b = body,
    event = Hoops.tick(b);
  spin -= b.spin * Hoops.step;
  ball = [b.x, b.y, b.z];
  if (event === "iron") tone(649, 0.18);
  if (event === "board") tone(202, 0.23);
  if (event === "net") {
    netAt = b.time;
    tone(0, 0.27, true);
    tone(815, 0.14);
    settle(
      { Bank: "Über Brett!", Swish: "Sauber!", "Rim in": "Drin!" }[b.kind],
      true,
    );
  }
  if (!message && b.vy < 0 && b.y < 3.05 && !b.made && !b.miss) {
    b.miss =
      Math.abs(b.x) > 0.19
        ? b.x < 0
          ? "Zu weit links"
          : "Zu weit rechts"
        : b.z > 0
          ? "Zu kurz"
          : "Zu weit";
  }
  if (!message && b.y < 2.48 && b.vy < 0) {
    settle(
      mode === 2
        ? jumpError < 0
          ? "Zu früh"
          : "Zu spät"
        : b.iron
          ? "Ringkante"
          : b.board
            ? "Am Brett"
            : b.miss,
      false,
    );
  }
  if (b.ground || b.time >= 6) {
    if (!message) settle("Knapp vorbei", false);
    tone(105, 0.18);
    const view = scene();
    prior = view.eye;
    from = { ball, target: view.target, spin };
    const r = records[mode];
    if (!hold) r.index = (r.index + 1) % course.length;
    spot = course[r.index];
    phase = "return";
    elapsed = 0;
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.2);
  last = now;
  if (!render || document.hidden) return;
  if (phase === "flight") {
    carry += dt;
    while (carry >= Hoops.step && phase === "flight") {
      carry -= Hoops.step;
      shotStep();
    }
    dirty = true;
  } else if (phase === "return") {
    elapsed += Math.min(0.1, dt);
    const t = clamp(elapsed / 0.6, 0, 1);
    ball = blend(from.ball, hand(spot), ease(t));
    if (!reduced.matches) ball[1] += 0.78 * Math.sin(t * Math.PI);
    spin = from.spin - 3.2 * ease(t);
    dirty = true;
    if (t === 1) {
      phase = "ready";
      message = "";
      tell();
      updateLabels();
    }
  } else if (mode === 2 && drag) {
    const t = Math.max(0, (now - drag.start) / 1000 / apex(spot));
    if (t > 2) {
      reset(mode);
      tell("Sprung vorbei · Noch einmal");
    } else jumpPose(t);
  }
  if (dirty) {
    scene();
    dirty = false;
  }
}
window.onresize = () => {
  if (drag) reset(mode);
  dirty = true;
};
document.onvisibilitychange = () => {
  if (drag) reset(mode);
  last = performance.now();
};
$("court").onwebglcontextlost = (e) => {
  e.preventDefault();
  render = null;
  reset(mode);
};
$("court").onwebglcontextrestored = () => {
  render = makeCourt($("court"));
  reset(mode);
};
reset(0);
requestAnimationFrame(frame);
