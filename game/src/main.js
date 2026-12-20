"use strict";
/* Lagoon Courier — an original sunset seaplane flight game.
   Fly the mail plane through 8 numbered lighthouse gates over a bright
   archipelago, then splash down gently on the buoy-marked water runway.
   Chase and cockpit views, live altitude / speed / heading HUD,
   keyboard + mouse, synthesized sound, no network requests. */

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const W = 1280, H = 800, CX = W / 2;
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot") || "";
const TEST = params.get("test") === "1";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

/* ---------- course ---------- */
const GATES = [
  { x: 0,    z: 950,  y: 330 },
  { x: -300, z: 2000, y: 390 },
  { x: 260,  z: 3050, y: 300 },
  { x: -220, z: 4100, y: 430 },
  { x: 330,  z: 5150, y: 340 },
  { x: -340, z: 6200, y: 410 },
  { x: 140,  z: 7250, y: 310 },
  { x: 0,    z: 8250, y: 360 },
];
const GATE_R = 150;
const RUNWAY = { x: 0, z0: 9050, z1: 10250, half: 135 };
const ISLANDS = [
  { x: -620, z: 700,  r: 330, palms: 7, houses: 3, light: true,  name: "Palm Cay" },
  { x: 640,  z: 1250, r: 300, palms: 6, houses: 4, light: false, name: "Shell Isle" },
  { x: -780, z: 2350, r: 380, palms: 9, houses: 5, light: true,  name: "Coral Town" },
  { x: 760,  z: 2850, r: 320, palms: 7, houses: 3, light: false, name: "Turtle Rock" },
  { x: -700, z: 3650, r: 350, palms: 8, houses: 4, light: false, name: "Mango Key" },
  { x: 820,  z: 4500, r: 390, palms: 9, houses: 6, light: true,  name: "Harbour Isle" },
  { x: -840, z: 5400, r: 340, palms: 7, houses: 3, light: false, name: "Frangipani" },
  { x: 720,  z: 6400, r: 330, palms: 8, houses: 4, light: true,  name: "Beacon Cay" },
  { x: -760, z: 7300, r: 370, palms: 8, houses: 5, light: false, name: "Lagoon Town" },
  { x: 800,  z: 8100, r: 310, palms: 6, houses: 3, light: false, name: "Sunset Rock" },
  { x: -900, z: 9300, r: 420, palms: 9, houses: 6, light: true,  name: "Home Harbour" },
  { x: 920,  z: 9900, r: 360, palms: 7, houses: 4, light: false, name: "Post Office Isle" },
];
const BOATS = [
  { x: -420, z: 1600, hue: "#e4572e" }, { x: 480, z: 3400, hue: "#2a9d8f" },
  { x: -520, z: 4800, hue: "#f4a259" }, { x: 540, z: 6900, hue: "#bc4b51" },
  { x: -460, z: 8600, hue: "#5b8e7d" },
];

/* ---------- state ---------- */
let state, keys = new Set(), mouse = { x: CX, y: H / 2, movedAt: -9, inside: false };
let audio = null, muted = false;
function freshState() {
  return {
    mode: "title",            // title | flying | crashed | win
    x: 0, z: -250, alt: 350, heading: 0, speed: 96, throttle: 0.62,
    bank: 0, pitch: 0, vs: 0, gate: 0, hit: 0, missed: 0,
    score: 0, time: 0, camera: "chase", assist: false, paused: false,
    help: false, banner: "", bannerT: 0, crashT: 0, splash: 0,
    lastGateScore: 0, landingScore: 0, timeBonus: 0, grade: "",
    stall: false, message: "", msgT: 0, t: 0, shake: 0,
  };
}
state = freshState();
function startRun() {
  const cam = state.camera;
  state = freshState();
  state.mode = "flying"; state.camera = cam;
  say("Gate 1 ahead — follow the gold arrow!");
}
function say(text) { state.banner = text; state.bannerT = 3.2; }
function headingDeg() {
  let d = Math.round(state.heading * 180 / Math.PI) % 360;
  return (d + 360) % 360;
}
function targetPoint() {
  if (state.gate < GATES.length) return GATES[state.gate];
  return { x: RUNWAY.x, z: 9650, y: 10 };
}
function distToTarget() {
  const g = targetPoint();
  return Math.hypot(g.x - state.x, g.z - state.z);
}

/* ---------- input ---------- */
canvas.addEventListener("mousemove", (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width;
  mouse.y = (e.clientY - r.top) * H / r.height;
  mouse.movedAt = state.t; mouse.inside = true;
});
canvas.addEventListener("mouseleave", () => { mouse.inside = false; });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  state.throttle = clamp(state.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
  ensureAudio();
}, { passive: false });
canvas.addEventListener("click", () => {
  ensureAudio();
  if (state.mode === "title" || state.mode === "win") startRun();
});
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  keys.add(k); ensureAudio();
  if (k === "enter" && (state.mode === "title" || state.mode === "win")) startRun();
  if (k === "r" && state.mode !== "title") startRun();
  if (k === "c") state.camera = state.camera === "chase" ? "cockpit" : "chase";
  if (k === "p" && state.mode === "flying") state.paused = !state.paused;
  if (k === "f") { state.assist = !state.assist; say(state.assist ? "Flight-assist ON — any steering key overrides" : "Flight-assist OFF"); }
  if (k === "m") muted = !muted;
  if (k === "h") state.help = !state.help;
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

function manualInput() {
  let bank = 0, pitch = 0, active = false;
  if (keys.has("arrowleft") || keys.has("a")) { bank -= 0.85; active = true; }
  if (keys.has("arrowright") || keys.has("d")) { bank += 0.85; active = true; }
  if (keys.has("arrowup") || keys.has("w")) { pitch += 0.55; active = true; }
  if (keys.has("arrowdown") || keys.has("s")) { pitch -= 0.55; active = true; }
  if (!active && mouse.inside && state.t - mouse.movedAt < 4 && state.mode === "flying") {
    bank = clamp((mouse.x - CX) / (CX * 0.85), -1, 1) * 0.85;
    pitch = clamp((H * 0.46 - mouse.y) / (H * 0.42), -1, 1) * 0.55;
    if (Math.abs(bank) > 0.08 || Math.abs(pitch) > 0.08) active = true;
  }
  if (keys.has("shift")) state.throttle = clamp(state.throttle + 0.012, 0, 1);
  if (keys.has("control")) state.throttle = clamp(state.throttle - 0.012, 0, 1);
  return { bank, pitch, active };
}
function assistInput() {
  const g = targetPoint();
  const landing = state.gate >= GATES.length;
  const aimZ = landing ? Math.max(g.z, state.z + 500) : g.z;
  const want = Math.atan2(g.x - state.x, aimZ - state.z);
  const err = angDiff(want, state.heading);
  const bank = clamp(err * 1.5, -0.8, 0.8);
  let wantAlt = g.y;
  if (landing) {
    const d = Math.max(0, 9620 - state.z);
    wantAlt = clamp(d * 0.21, 6, 340);
    state.throttle = lerp(state.throttle, state.speed > 86 ? 0.18 : 0.34, 0.04);
  } else {
    state.throttle = lerp(state.throttle, 0.66, 0.03);
  }
  const pitch = landing
    ? clamp((wantAlt - state.alt) / 110, -0.78, 0.45)
    : clamp((wantAlt - state.alt) / 260, -0.5, 0.5);
  return { bank, pitch, active: true };
}

/* ---------- flight model ---------- */
function respawn() {
  const g = state.gate > 0 ? GATES[state.gate - 1] : { x: 0, z: -250, y: 350 };
  state.x = g.x; state.z = g.z - 350; state.alt = Math.max(340, g.y);
  state.heading = 0; state.speed = 96; state.throttle = 0.62;
  state.bank = 0; state.pitch = 0; state.mode = "flying"; state.splash = 0;
  say("Back in the air — mail still dry!");
}
function crash(reason) {
  if (state.mode !== "flying") return;
  state.mode = "crashed"; state.crashT = 1.7; state.splash = 1;
  state.score = Math.max(0, state.score - 150);
  state.banner = reason; state.bannerT = 3;
  playSplash();
}
function winRun() {
  state.mode = "win"; state.alt = 8; state.splash = 0.6;
  state.timeBonus = Math.max(0, Math.round(2600 - state.time * 11));
  state.landingScore = Math.round(clamp(900 - Math.max(0, state.speed - 62) * 14, 250, 900));
  state.score += state.timeBonus + state.landingScore;
  state.grade = state.score >= 7600 ? "S" : state.score >= 6400 ? "A" :
    state.score >= 5200 ? "B" : state.score >= 4000 ? "C" : "D";
  playFanfare();
}
function step(dt) {
  state.t += dt;
  if (state.bannerT > 0) state.bannerT -= dt;
  if (state.mode === "crashed") {
    state.crashT -= dt; state.speed = Math.max(0, state.speed - 60 * dt);
    if (state.crashT <= 0) respawn();
    return;
  }
  if (state.mode !== "flying" || state.paused) return;
  state.time += dt;
  const man = manualInput();
  const inp = state.assist && !man.active ? assistInput() : man;
  state.bank = lerp(state.bank, inp.bank, clamp(dt * 3.2, 0, 1));
  state.pitch = lerp(state.pitch, inp.pitch, clamp(dt * 2.6, 0, 1));
  state.stall = state.speed < 58;
  if (state.stall) state.pitch = lerp(state.pitch, -0.45, dt * 2);
  const brake = keys.has("b") ? 26 : 0;
  const targetSpeed = 52 + state.throttle * 88 - state.pitch * 22 - brake;
  state.speed += (targetSpeed - state.speed) * clamp(dt * 0.65, 0, 1);
  state.speed = clamp(state.speed, 34, 152);
  state.heading += state.bank * dt * 0.62 * clamp(105 / Math.max(58, state.speed), 0.7, 1.5);
  state.vs = state.pitch * state.speed * 3.1 - (state.stall ? 420 : 0);
  state.alt += state.vs * dt / 5.5;
  state.alt = Math.min(state.alt, 1500);
  const v = state.speed * 1.55;
  state.x += Math.sin(state.heading) * v * dt;
  state.z += Math.cos(state.heading) * v * dt;
  state.x = clamp(state.x, -2800, 2800);
  state.z = Math.max(state.z, -700);
  state.shake = state.stall ? 2.2 : state.speed > 138 ? 1.1 : 0;

  /* gates */
  if (state.gate < GATES.length) {
    const g = GATES[state.gate];
    const d3 = Math.hypot(g.x - state.x, g.z - state.z, (g.y - state.alt) * 1.15);
    if (d3 < GATE_R) {
      const centre = clamp(1 - d3 / GATE_R, 0, 1);
      state.lastGateScore = Math.round(600 + centre * 400);
      state.score += state.lastGateScore; state.hit += 1; state.gate += 1;
      say(state.gate >= GATES.length
        ? "All 8 gates! Splash down between the orange buoys"
        : "Gate " + state.gate + " delivered! +" + state.lastGateScore + " — next gate ahead");
      playChime(state.gate);
    } else if (state.z > g.z + 520) {
      state.missed += 1; state.gate += 1;
      say(state.gate >= GATES.length
        ? "Gate missed — head for the water runway"
        : "Gate missed — the mail route moves on");
    }
  }
  /* water / islands */
  const inRunway = Math.abs(state.x - RUNWAY.x) < RUNWAY.half &&
    state.z > RUNWAY.z0 && state.z < RUNWAY.z1;
  if (state.alt <= 14) {
    const gentle = state.speed < 110 && Math.abs(angDiff(state.heading, 0)) < 0.55;
    if (state.gate >= GATES.length && inRunway && gentle) { winRun(); return; }
    if (state.gate >= GATES.length && inRunway && !gentle) { crash("Too fast or crooked — big splash!"); return; }
    if (state.alt <= 7) { crash(inRunway ? "Finish the 8 gates first!" : "Splashdown in open water!"); return; }
  }
  for (const isl of ISLANDS) {
    if (state.alt < 85 && Math.hypot(isl.x - state.x, isl.z - state.z) < isl.r * 0.72) {
      crash("Clipped the palms on " + isl.name + "!"); return;
    }
  }
  if (state.z > RUNWAY.z1 + 700 && state.gate >= GATES.length && state.alt < 500) {
    say("Missed approach — turn back for the buoys");
  }
  updateEngine();
}

/* ---------- projection ---------- */
function horizonY() { return H * 0.455 + state.pitch * 150; }
function project(x, y, z) {
  const dx = x - state.x, dz = z - state.z;
  const s = Math.sin(state.heading), c = Math.cos(state.heading);
  const fwd = dx * s + dz * c;
  const right = dx * c - dz * s;
  if (fwd < 24) return null;
  const scale = 780 / fwd;
  return { x: CX + right * scale, y: horizonY() - (y - state.alt) * scale, scale, fwd };
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(x, y, w, h, fill) {
  rr(x, y, w, h, 14); ctx.fillStyle = fill || "rgba(7,38,56,.82)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 800) + " " + size + "px 'Trebuchet MS', Verdana, sans-serif";
  ctx.textAlign = align || "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

/* ---------- scenery ---------- */
function drawSky() {
  const hy = horizonY();
  const g = ctx.createLinearGradient(0, 0, 0, hy + 40);
  g.addColorStop(0, "#7fd4e8"); g.addColorStop(0.45, "#bfeef2");
  g.addColorStop(0.78, "#ffe6b8"); g.addColorStop(1, "#ffb877");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, hy + 2);
  /* sun, low over the lagoon, parallax with heading */
  const sunX = CX - Math.sin(state.heading) * 260;
  const sunY = hy - 118;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, "rgba(255,244,190,.95)");
  glow.addColorStop(0.35, "rgba(255,205,120,.55)");
  glow.addColorStop(1, "rgba(255,180,110,0)");
  ctx.fillStyle = glow; ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.beginPath(); ctx.arc(sunX, sunY, 46, 0, TAU);
  ctx.fillStyle = "#fff3c4"; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 38, 0, TAU);
  ctx.fillStyle = "#ffe08a"; ctx.fill();
  /* clouds */
  for (let i = 0; i < 14; i++) {
    const cx0 = ((hash(i * 3 + 1) * 1800 - state.heading * 320 - state.z * 0.012) % 1600 + 1600) % 1600 - 160;
    const cy0 = 42 + hash(i * 7 + 2) * 210;
    const s = 0.55 + hash(i * 5 + 3) * 0.9;
    ctx.fillStyle = i % 3 ? "rgba(255,255,255,.88)" : "rgba(255,214,190,.9)";
    for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [12, -14, 24]]) {
      ctx.beginPath(); ctx.ellipse(cx0 + ox * s, cy0 + oy * s, r * s * 1.5, r * s * 0.62, 0, 0, TAU); ctx.fill();
    }
  }
  /* distant island silhouettes on the horizon */
  ctx.fillStyle = "rgba(46,116,128,.55)";
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 330 - state.heading * 480) % 1700 + 1700) % 1700 - 220;
    const bw = 190 + hash(i * 11) * 180, bh = 26 + hash(i * 13) * 34;
    ctx.beginPath(); ctx.ellipse(bx, hy + 3, bw / 2, bh, 0, Math.PI, TAU); ctx.fill();
  }
  /* birds */
  ctx.strokeStyle = "rgba(30,70,90,.75)"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const bx = ((hash(i * 17) * 1500 + state.t * (14 + i * 3)) % 1500) - 110;
    const by = 90 + hash(i * 19) * 150 + Math.sin(state.t * 2 + i) * 5;
    const flap = Math.sin(state.t * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap); ctx.stroke();
  }
}
function drawSea() {
  const hy = horizonY();
  const g = ctx.createLinearGradient(0, hy, 0, H);
  g.addColorStop(0, "#37b6c4"); g.addColorStop(0.35, "#1d93ad");
  g.addColorStop(1, "#0d6e8c");
  ctx.fillStyle = g; ctx.fillRect(0, hy, W, H - hy);
  /* sun glitter path */
  const sunX = CX - Math.sin(state.heading) * 260;
  ctx.fillStyle = "rgba(255,220,150,.17)";
  ctx.beginPath();
  ctx.moveTo(sunX - 26, hy); ctx.lineTo(sunX + 26, hy);
  ctx.lineTo(sunX + 105, H); ctx.lineTo(sunX - 105, H); ctx.closePath(); ctx.fill();
  /* wave sparkles on a world grid */
  ctx.lineCap = "round";
  const stepG = 240;
  const zStart = Math.floor((state.z - 200) / stepG) * stepG;
  for (let gz = zStart; gz < state.z + 5200; gz += stepG) {
    for (let gx = -2400; gx <= 2400; gx += stepG) {
      const jx = gx + hash(gx * 0.01 + gz) * 150, jz = gz + hash(gz * 0.01 + gx) * 150;
      const p = project(jx, 0, jz);
      if (!p || p.x < -60 || p.x > W + 60 || p.y < hy || p.y > H + 20) continue;
      const len = clamp(46 * p.scale, 3, 60);
      const tw = 0.35 + 0.4 * Math.abs(Math.sin(state.t * 1.6 + gx + gz));
      ctx.strokeStyle = "rgba(255,255,255," + (tw * clamp(p.scale * 1.6, 0.15, 0.85)).toFixed(3) + ")";
      ctx.lineWidth = clamp(3.2 * p.scale, 1, 4);
      ctx.beginPath(); ctx.moveTo(p.x - len / 2, p.y); ctx.lineTo(p.x + len / 2, p.y); ctx.stroke();
    }
  }
}
function drawIsland(isl) {
  const p = project(isl.x, 0, isl.z);
  if (!p || p.fwd > 6500) return;
  const rx = isl.r * p.scale, ry = rx * 0.30;
  if (p.x + rx < -80 || p.x - rx > W + 80) return;
  /* sand then green top */
  ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = "#f6d99a"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(p.x, p.y - ry * 0.22, rx * 0.82, ry * 0.80, 0, 0, TAU);
  ctx.fillStyle = "#3fae6a"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(p.x - rx * 0.18, p.y - ry * 0.42, rx * 0.5, ry * 0.52, 0, 0, TAU);
  ctx.fillStyle = "#57c47e"; ctx.fill();
  const u = p.scale; // world->px unit
  /* houses */
  for (let i = 0; i < isl.houses; i++) {
    const hx = p.x + (hash(isl.z + i * 31) - 0.5) * rx * 1.15;
    const hy2 = p.y - ry * 0.35 - hash(isl.z + i * 47) * ry * 0.5;
    const hw = clamp(52 * u, 2, 64), hh = hw * 0.72;
    if (hw < 4) continue;
    ctx.fillStyle = ["#fff7e8", "#ffe3c2", "#e8f6ff"][i % 3];
    ctx.fillRect(hx - hw / 2, hy2 - hh, hw, hh);
    ctx.fillStyle = ["#d95d39", "#bc4b51", "#e07a3f"][i % 3];
    ctx.beginPath();
    ctx.moveTo(hx - hw * 0.62, hy2 - hh); ctx.lineTo(hx, hy2 - hh * 1.65);
    ctx.lineTo(hx + hw * 0.62, hy2 - hh); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.fillRect(hx - hw * 0.14, hy2 - hh * 0.62, hw * 0.28, hh * 0.34);
  }
  /* palms */
  for (let i = 0; i < isl.palms; i++) {
    const px = p.x + (hash(isl.x + i * 53) - 0.5) * rx * 1.5;
    const py = p.y - ry * 0.25 - hash(isl.x + i * 71) * ry * 0.65;
    const ph = clamp(88 * u, 3, 92);
    if (ph < 6) continue;
    ctx.strokeStyle = "#8a5a33"; ctx.lineWidth = clamp(7 * u, 1, 7); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + ph * 0.16, py - ph * 0.6, px + ph * 0.3, py - ph); ctx.stroke();
    ctx.strokeStyle = "#2e9e5b"; ctx.lineWidth = clamp(6 * u, 1, 6);
    for (let f = 0; f < 5; f++) {
      const a = -0.4 - f * 0.55;
      ctx.beginPath(); ctx.moveTo(px + ph * 0.3, py - ph);
      ctx.quadraticCurveTo(px + ph * 0.3 + Math.cos(a) * ph * 0.4, py - ph + Math.sin(a) * ph * 0.4 - ph * 0.14,
        px + ph * 0.3 + Math.cos(a) * ph * 0.62, py - ph + Math.sin(a) * ph * 0.4 + ph * 0.12);
      ctx.stroke();
    }
  }
  /* lighthouse */
  if (isl.light) {
    const lx = p.x + rx * 0.42, ly = p.y - ry * 0.5;
    const lh = clamp(215 * u, 6, 215), lw = lh * 0.20;
    if (lh > 14) {
      for (let sIdx = 0; sIdx < 4; sIdx++) {
        ctx.fillStyle = sIdx % 2 ? "#ffffff" : "#e4572e";
        const sy = ly - lh * (sIdx + 1) / 4, sw = lw * (1 - sIdx * 0.1);
        ctx.fillRect(lx - sw / 2, sy, sw, lh / 4 + 1);
      }
      ctx.fillStyle = "#173f52"; ctx.fillRect(lx - lw * 0.42, ly - lh - lh * 0.13, lw * 0.84, lh * 0.13);
      const beam = 0.5 + 0.5 * Math.sin(state.t * 1.4 + isl.z);
      ctx.fillStyle = "rgba(255,240,170," + (0.25 + beam * 0.4).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(lx, ly - lh - lh * 0.06, lw * 0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,240,170,.16)";
      ctx.beginPath();
      ctx.moveTo(lx, ly - lh);
      ctx.lineTo(lx + lh * 1.5, ly - lh - lh * 0.34);
      ctx.lineTo(lx + lh * 1.5, ly - lh + lh * 0.2);
      ctx.closePath(); ctx.fill();
    }
  }
  if (p.fwd < 2600 && rx > 90) {
    text(isl.name.toUpperCase(), p.x, p.y + ry + 20, clamp(15 * u * 2.2, 11, 19),
      "rgba(255,255,255,.92)", "center", 800);
  }
}
function drawBoat(b) {
  const p = project(b.x, 0, b.z);
  if (!p || p.fwd > 4200) return;
  const s = clamp(p.scale, 0.02, 1.6), w = 120 * s, h = 34 * s;
  if (w < 8) return;
  ctx.fillStyle = "rgba(255,255,255,.55)";
  ctx.beginPath(); ctx.ellipse(p.x, p.y + h * 0.5, w * 0.85, h * 0.32, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = b.hue;
  ctx.beginPath();
  ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x + w / 2, p.y);
  ctx.lineTo(p.x + w * 0.34, p.y + h); ctx.lineTo(p.x - w * 0.34, p.y + h);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(p.x - w * 0.16, p.y - h * 0.85, w * 0.34, h * 0.85);
  ctx.strokeStyle = "#7a4a26"; ctx.lineWidth = Math.max(1.5, 4 * s);
  ctx.beginPath(); ctx.moveTo(p.x + w * 0.3, p.y); ctx.lineTo(p.x + w * 0.3, p.y - h * 2.1); ctx.stroke();
  ctx.fillStyle = "rgba(255,251,235,.96)";
  ctx.beginPath();
  ctx.moveTo(p.x + w * 0.3, p.y - h * 2.1); ctx.lineTo(p.x + w * 0.3, p.y - h * 0.15);
  ctx.lineTo(p.x + w * 0.72, p.y - h * 0.15); ctx.closePath(); ctx.fill();
}
function drawGate(g, idx) {
  const p = project(g.x, g.y, g.z);
  if (!p || p.fwd > 2700) return;
  const r = GATE_R * p.scale;
  if (r < 5) return;
  const isNext = idx === state.gate && state.mode !== "win";
  const done = idx < state.gate;
  const pulse = isNext ? 1 + Math.sin(state.t * 4) * 0.035 : 1;
  /* support balloons */
  for (const side of r > 30 ? [-1, 1] : []) {
    const bx = p.x + side * r * 1.02, by = p.y - r * 0.92;
    ctx.strokeStyle = "rgba(20,60,80,.55)"; ctx.lineWidth = Math.max(1, 2.4 * p.scale);
    ctx.beginPath(); ctx.moveTo(bx, by + r * 0.24); ctx.lineTo(p.x + side * r * 0.72, p.y - r * 0.68); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(bx, by, r * 0.20, r * 0.26, 0, 0, TAU);
    ctx.fillStyle = isNext ? "#ffcf4d" : done ? "#9fd8c9" : "#ffd9a0"; ctx.fill();
    ctx.strokeStyle = "#c96a1e"; ctx.lineWidth = Math.max(1, 3 * p.scale); ctx.stroke();
  }
  /* ring */
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, TAU);
  ctx.strokeStyle = done ? "rgba(120,220,190,.75)" : isNext ? "#ffb703" : "rgba(255,214,140,.9)";
  ctx.lineWidth = clamp(17 * p.scale, 2, 26); ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, TAU);
  ctx.strokeStyle = "rgba(255,255,255,.85)";
  ctx.lineWidth = clamp(5 * p.scale, 1, 8); ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.92 * pulse, 0, TAU);
  ctx.fillStyle = isNext ? "rgba(255,190,60,.13)" : "rgba(255,255,255,.06)"; ctx.fill();
  /* number pennant */
  const pw = clamp(74 * p.scale, 16, 96), ph = pw * 0.62;
  if (r <= 36) { if (isNext) text("NEXT", p.x, p.y - r - 16, 15, "#fff3c4"); return; }
  const px = p.x - pw / 2, py = p.y - r * pulse - ph - clamp(10 * p.scale, 2, 14);
  panel(px, py, pw, ph, isNext ? "rgba(190,90,10,.94)" : "rgba(7,38,56,.85)");
  text(String(idx + 1), p.x, py + ph / 2 + 1, ph * 0.72, "#ffffff");
}
function drawRunway() {
  /* buoy lines + centre dashes */
  for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 150) {
    for (const side of [-1, 1]) {
      const p = project(RUNWAY.x + side * RUNWAY.half, 0, z);
      if (!p || p.fwd > 6500) continue;
      const s = clamp(30 * p.scale, 2, 42);
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 0.4, s * 0.5, 0, TAU);
      ctx.fillStyle = "#ff7b1c"; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1, s * 0.14); ctx.stroke();
      ctx.fillStyle = "rgba(255,240,170,.9)";
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.05, s * 0.16, 0, TAU); ctx.fill();
    }
    const c = project(RUNWAY.x, 0, z + 60);
    if (c && c.fwd < 6500) {
      const w = clamp(46 * c.scale, 2, 60);
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.beginPath(); ctx.ellipse(c.x, c.y, w / 2, w * 0.16, 0, 0, TAU); ctx.fill();
    }
  }
  if (state.gate >= GATES.length && state.mode === "flying") {
    const p = project(RUNWAY.x, 120, RUNWAY.z0 + 250);
    if (p) {
      const w = clamp(330 * p.scale, 90, 340);
      panel(p.x - w / 2, p.y - 24, w, 48, "rgba(160,60,8,.92)");
      text("WATER RUNWAY — LAND HERE", p.x, p.y + 1, clamp(w * 0.085, 13, 27), "#ffffff");
    }
  }
}

/* ---------- the seaplane ---------- */
function drawPlaneChase() {
  const bob = Math.sin(state.t * 2.1) * 4;
  const px = CX, py = H * 0.665 + bob + state.pitch * -26;
  /* shadow / wake on the water */
  const shY = Math.min(H - 46, py + 150 + state.alt * 0.12);
  const shScale = clamp(1.25 - state.alt / 1400, 0.35, 1.2);
  ctx.fillStyle = "rgba(4,50,70,.30)";
  ctx.beginPath(); ctx.ellipse(px, shY, 190 * shScale, 30 * shScale, 0, 0, TAU); ctx.fill();
  if ((state.alt < 90 && state.speed > 42) || (state.splash > 0 && state.speed > 42)) {
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 4; ctx.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      const wx = px + (i - 3) * 44, wl = 40 + hash(i * 7 + Math.floor(state.t * 6)) * 70;
      ctx.beginPath(); ctx.moveTo(wx, py + 108); ctx.lineTo(wx + (i - 3) * 16, py + 108 + wl); ctx.stroke();
    }
  }
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.bank * 0.62);
  const S = 1.18; ctx.scale(S, S);
  /* main wing */
  const wingGrad = ctx.createLinearGradient(-260, 0, 260, 0);
  wingGrad.addColorStop(0, "#0f7d8c"); wingGrad.addColorStop(0.5, "#22b8c4");
  wingGrad.addColorStop(1, "#0f7d8c");
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-258, 14); ctx.quadraticCurveTo(-264, -30, -226, -36);
  ctx.lineTo(226, -36); ctx.quadraticCurveTo(264, -30, 258, 14);
  ctx.quadraticCurveTo(120, 30, 0, 27); ctx.quadraticCurveTo(-120, 30, -258, 14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(-256, -16, 46, 17); ctx.fillRect(210, -16, 46, 17);
  /* aileron hints + nav lights */
  ctx.strokeStyle = "rgba(6,60,80,.45)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-210, 2); ctx.lineTo(-120, 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(210, 2); ctx.lineTo(120, 8); ctx.stroke();
  const blink = Math.sin(state.t * 6) > 0;
  ctx.fillStyle = blink ? "#ff3b30" : "#8c1d18";
  ctx.beginPath(); ctx.arc(-252, -4, 8, 0, TAU); ctx.fill();
  ctx.fillStyle = blink ? "#35e065" : "#176b32";
  ctx.beginPath(); ctx.arc(252, -4, 8, 0, TAU); ctx.fill();
  /* floats + struts */
  ctx.strokeStyle = "#31556b"; ctx.lineWidth = 7; ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 52, 34); ctx.lineTo(side * 92, 86); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 150, 8); ctx.lineTo(side * 96, 84); ctx.stroke();
    const fg = ctx.createLinearGradient(0, 78, 0, 112);
    fg.addColorStop(0, "#ffffff"); fg.addColorStop(1, "#f2a65a");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(side * 40, 92);
    ctx.quadraticCurveTo(side * 96, 74, side * 168, 88);
    ctx.quadraticCurveTo(side * 176, 104, side * 150, 110);
    ctx.lineTo(side * 58, 112);
    ctx.quadraticCurveTo(side * 36, 106, side * 40, 92);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#c96a1e"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = "#31556b"; ctx.lineWidth = 7;
  }
  ctx.fillStyle = "#1593a3";
  ctx.beginPath();
  ctx.moveTo(-118, -64); ctx.quadraticCurveTo(0, -80, 118, -64);
  ctx.quadraticCurveTo(112, -44, 0, -50); ctx.quadraticCurveTo(-112, -44, -118, -64);
  ctx.closePath(); ctx.fill();
  /* fuselage (rear three-quarter) */
  const body = ctx.createLinearGradient(-70, 0, 70, 0);
  body.addColorStop(0, "#d94f30"); body.addColorStop(0.42, "#ff8c42");
  body.addColorStop(0.62, "#ffb25e"); body.addColorStop(1, "#d94f30");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-58, 74);
  ctx.quadraticCurveTo(-72, -6, -44, -66);
  ctx.quadraticCurveTo(-20, -104, 0, -106);
  ctx.quadraticCurveTo(20, -104, 44, -66);
  ctx.quadraticCurveTo(72, -6, 58, 74);
  ctx.quadraticCurveTo(30, 96, 0, 96);
  ctx.quadraticCurveTo(-30, 96, -58, 74);
  ctx.closePath(); ctx.fill();
  /* cream cheatline */
  ctx.fillStyle = "#fff3d6";
  ctx.beginPath();
  ctx.moveTo(-62, 30); ctx.quadraticCurveTo(0, 48, 62, 30);
  ctx.lineTo(58, 56); ctx.quadraticCurveTo(0, 74, -58, 56);
  ctx.closePath(); ctx.fill();
  /* canopy glass with sun glint */
  const glass = ctx.createLinearGradient(-40, -100, 40, -30);
  glass.addColorStop(0, "#bff3ff"); glass.addColorStop(0.55, "#3d9db8");
  glass.addColorStop(1, "#175d78");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-40, -38);
  ctx.quadraticCurveTo(-42, -88, 0, -98);
  ctx.quadraticCurveTo(42, -88, 40, -38);
  ctx.quadraticCurveTo(0, -24, -40, -38);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-24, -86); ctx.quadraticCurveTo(-30, -58, -22, -42); ctx.stroke();
  /* tail fin + stabiliser */
  ctx.fillStyle = "#0f7d8c";
  ctx.beginPath();
  ctx.moveTo(-13, -88); ctx.quadraticCurveTo(-8, -152, 10, -162);
  ctx.quadraticCurveTo(26, -140, 22, -90); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath(); ctx.arc(5, -128, 13, 0, TAU); ctx.fill();
  text("✉", 5, -127, 16, "#8a4b08");
  /* mail sacks */
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#f7e3b0";
    ctx.beginPath(); ctx.ellipse(side * 84, 46, 19, 25, side * 0.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#b98a3e"; ctx.lineWidth = 2.5; ctx.stroke();
    text("✉", side * 84, 47, 20, "#8a4b08");
  }
  ctx.restore();
}
function gauge(cx, cy, r, frac, label, value, color) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = "#0b2c3f"; ctx.fill();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = i % 5 ? 2 : 3.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9); ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, TAU); ctx.fillStyle = "#ffffff"; ctx.fill();
  text(label, cx, cy + r * 0.52, 15, "#ffd166");
  text(value, cx, cy - r * 0.42, 21, "#ffffff");
}
function drawCockpit() {
  /* nose + spinning prop */
  ctx.fillStyle = "#e86a33";
  ctx.beginPath();
  ctx.moveTo(CX - 130, H); ctx.quadraticCurveTo(CX - 96, H - 190, CX, H - 205);
  ctx.quadraticCurveTo(CX + 96, H - 190, CX + 130, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff3d6"; ctx.fillRect(CX - 118, H - 92, 236, 20);
  const propA = state.t * 42;
  ctx.save(); ctx.translate(CX, H - 218);
  ctx.fillStyle = "rgba(240,250,255,.34)";
  ctx.beginPath(); ctx.ellipse(0, 0, 158, 158, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(40,50,60,.75)"; ctx.lineWidth = 13; ctx.lineCap = "round";
  for (const off of [0, Math.PI]) {
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(propA + off) * 152, Math.sin(propA + off) * 152); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fillStyle = "#173f52"; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fillStyle = "#ffd166"; ctx.fill();
  ctx.restore();
  /* windshield pillars */
  ctx.fillStyle = "#123c50";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(86, 0); ctx.lineTo(205, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 86, 0); ctx.lineTo(W - 205, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,209,102,.9)"; ctx.fillRect(83, 0, 6, H); ctx.fillRect(W - 89, 0, 6, H);
  /* dashboard */
  const dashY = H - 266;
  const dg = ctx.createLinearGradient(0, dashY, 0, H);
  dg.addColorStop(0, "#1d4b63"); dg.addColorStop(1, "#0a2a3d");
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.moveTo(310, H); ctx.lineTo(345, dashY + 40);
  ctx.quadraticCurveTo(CX, dashY - 30, W - 345, dashY + 40);
  ctx.lineTo(W - 310, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.stroke();
  gauge(CX - 272, dashY + 102, 74, state.speed / 160, "SPEED kt", String(Math.round(state.speed)), "#7bf1a8");
  /* artificial horizon */
  const hx = CX, hy2 = dashY + 102, hr = 80;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy2, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, hy2); ctx.rotate(-state.bank * 0.8);
  ctx.fillStyle = "#54b9d6"; ctx.fillRect(-hr, -hr + state.pitch * 70, hr * 2, hr);
  ctx.fillStyle = "#c98a4b"; ctx.fillRect(-hr, state.pitch * 70, hr * 2, hr);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(-hr, state.pitch * 70 - 2, hr * 2, 4);
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, hy2, hr, 0, TAU);
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = "#ffe45e"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(hx - 52, hy2); ctx.lineTo(hx - 16, hy2);
  ctx.lineTo(hx, hy2 + 13); ctx.lineTo(hx + 16, hy2); ctx.lineTo(hx + 52, hy2); ctx.stroke();
  text("HORIZON", hx, hy2 + hr * 0.58, 15, "#ffd166");
  gauge(CX + 272, dashY + 102, 74, state.alt / 1500, "ALTITUDE ft", String(Math.round(state.alt)), "#8ecbff");
  /* yoke */
  ctx.save(); ctx.translate(CX, H - 38); ctx.rotate(state.bank * 0.7);
  ctx.strokeStyle = "#0b2233"; ctx.lineWidth = 17; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-118, -34); ctx.quadraticCurveTo(0, 26, 118, -34); ctx.stroke();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-118, -34); ctx.quadraticCurveTo(0, 26, 118, -34); ctx.stroke();
  ctx.restore();
  /* lit switch row */
  for (let i = 0; i < 8; i++) {
    ctx.beginPath(); ctx.arc(CX - 175 + i * 30, dashY + 22, 7, 0, TAU);
    ctx.fillStyle = ["#7bf1a8", "#ffd166", "#ff8c42", "#8ecbff"][i % 4]; ctx.fill();
  }
  text("LAGOON COURIER ✉", CX + 215, dashY + 24, 16, "#ffe9b8");
}

/* ---------- HUD ---------- */
function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ":" + String(ss).padStart(2, "0");
}
function drawHUD() {
  if (state.mode === "title" || state.mode === "win") return;
  /* altitude / speed / heading — big lit panels */
  const panels = [
    ["ALTITUDE", Math.round(state.alt) + " ft", "#8ecbff"],
    ["SPEED", Math.round(state.speed) + " kt", "#7bf1a8"],
    ["HEADING", String(headingDeg()).padStart(3, "0") + "°", "#ffd166"],
  ];
  panels.forEach(([label, value, color], i) => {
    const x = 22 + i * 176, y = 20;
    panel(x, y, 162, 78);
    text(label, x + 81, y + 20, 16, color);
    text(value, x + 81, y + 52, 34, "#ffffff");
  });
  /* compass strip */
  const compY = 112;
  panel(22, compY, 514, 36, "rgba(7,38,56,.66)");
  const hd = headingDeg();
  const base = Math.round(hd / 30) * 30;
  for (let d = -60; d <= 60; d += 30) {
    const deg = ((base + d) % 360 + 360) % 360;
    const x = 279 + (base + d - hd) * 3.85;
    if (x < 46 || x > 512) continue;
    const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W" : String(deg / 10);
    text(label, x, compY + 18, deg % 90 === 0 ? 19 : 14,
      deg === 0 ? "#ffd166" : "rgba(255,255,255,.85)");
  }
  ctx.fillStyle = "#ffb703";
  ctx.beginPath(); ctx.moveTo(279, compY + 36); ctx.lineTo(270, compY + 48);
  ctx.lineTo(288, compY + 48); ctx.closePath(); ctx.fill();
  /* score + clock */
  panel(W - 356, 20, 334, 78);
  text("SCORE", W - 272, 40, 16, "#ffd166");
  text(state.score.toLocaleString("en-US"), W - 272, 72, 34, "#ffffff");
  text("TIME", W - 96, 40, 16, "#8ecbff");
  text(fmtTime(state.time), W - 96, 72, 30, "#ffffff");
  /* gate pips */
  const pipY = H - 46, pipCX = CX;
  panel(CX - 238, H - 104, 476, 82, "rgba(7,38,56,.82)");
  for (let i = 0; i < GATES.length; i++) {
    const x = pipCX - (GATES.length - 1) * 24 + i * 48;
    ctx.beginPath(); ctx.arc(x, pipY, 21, 0, TAU);
    ctx.fillStyle = i < state.gate ? "#2fbf71" : i === state.gate ? "#ffb703" : "rgba(7,38,56,.75)";
    ctx.fill(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5; ctx.stroke();
    text(i < state.gate ? "✓" : String(i + 1), x, pipY + 1, 20, "#ffffff");
  }
  text(state.gate >= GATES.length ? "LAND ON THE WATER RUNWAY" :
    "GATE " + (state.gate + 1) + " OF 8", pipCX, H - 86, 19, "#ffd166");
  /* throttle + vertical speed (chase view; cockpit has gauges) */
  if (state.camera !== "cockpit") {
  panel(22, H - 112, 300, 88);
  text("THROTTLE", 92, H - 88, 15, "#ffd166", "left");
  rr(36, H - 72, 200, 20, 9); ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fill();
  rr(36, H - 72, 200 * state.throttle, 20, 9); ctx.fillStyle = "#ffb703"; ctx.fill();
  text(Math.round(state.throttle * 100) + "%", 262, H - 61, 20, "#ffffff");
  text("VERT SPEED " + (state.vs >= 0 ? "+" : "") + Math.round(state.vs) + " ft/min",
    36, H - 36, 16, state.vs >= 0 ? "#7bf1a8" : "#ffb3a0", "left");
  /* next-gate arrow */
  const g = targetPoint();
  const want = Math.atan2(g.x - state.x, g.z - state.z);
  const rel = angDiff(want, state.heading);
  panel(W - 330, H - 112, 308, 88);
  ctx.save(); ctx.translate(W - 262, H - 68); ctx.rotate(rel);
  ctx.fillStyle = "#ffb703";
  ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(17, 14); ctx.lineTo(0, 4);
  ctx.lineTo(-17, 14); ctx.closePath(); ctx.fill(); ctx.restore();
  text(state.gate >= GATES.length ? "WATER RUNWAY" : "NEXT GATE " + (state.gate + 1),
    W - 128, H - 88, 17, "#ffd166");
  text(Math.round(distToTarget()) + " m", W - 128, H - 56, 27, "#ffffff");
  }
  /* assist / camera / mute flags */
  const flags = [];
  if (state.assist) flags.push("ASSIST F");
  flags.push(state.camera.toUpperCase() + " C");
  if (muted) flags.push("MUTED M");
  panel(CX - 52, 20, 212, 38, "rgba(7,38,56,.72)");
  text(flags.join("  ·  "), CX + 54, 40, 17, "#ffe9b8");
  /* banner + stall */
  if (state.bannerT > 0 && state.banner) {
    ctx.font = "800 27px 'Trebuchet MS', Verdana, sans-serif";
    const bw = Math.min(920, ctx.measureText(state.banner).width + 64);
    panel(CX - bw / 2, 212, bw, 56, "rgba(146,64,8,.92)");
    text(state.banner, CX, 241, 27, "#ffffff");
  }
  if (state.stall && state.mode === "flying" && Math.sin(state.t * 8) > -0.2) {
    panel(CX - 190, 268, 380, 54, "rgba(178,34,34,.94)");
    text("⚠ STALL — NOSE DOWN, ADD POWER", CX, 296, 23, "#ffffff");
  }
  if (state.paused) {
    panel(CX - 220, 320, 440, 110);
    text("PAUSED", CX, 356, 42, "#ffffff");
    text("Press P to keep flying", CX, 398, 20, "#ffe9b8");
  }
  if (state.help) drawHelp();
}
function drawHelp() {
  panel(CX - 360, 210, 720, 360, "rgba(6,34,50,.96)");
  text("HOW TO FLY THE MAIL RUN", CX, 252, 32, "#ffd166");
  const lines = [
    "Mouse steers · wheel is throttle · click starts",
    "← → / A D bank and turn    ↑ ↓ / W S climb and dive",
    "Shift / Ctrl power    B air brake    C chase / cockpit camera",
    "F flight-assist    P pause    R restart    M mute    H help",
    "",
    "Thread the 8 numbered gold gates in order — centre hits score more.",
    "A missed gate moves the route on, so a run can never stick.",
    "Then slow below 110 kt and splash down between the orange buoys.",
  ];
  lines.forEach((line, i) => text(line, CX, 300 + i * 33, 21, "#eaf7ff", "center", 700));
}
function drawTitle() {
  panel(CX - 470, 92, 940, 560, "rgba(6,38,56,.88)");
  text("✉  LAGOON COURIER  ✉", CX, 168, 72, "#ffd166");
  text("8 lighthouse gates · seaplane water landing · live HUD", CX, 226, 28, "#bff3ff", "center", 700);
  const lines = [
    "Fly the sunset mail run over Palm Cay, Coral Town and Harbour Isle.",
    "Thread every numbered gold gate, then splash down between the buoys.",
  ];
  lines.forEach((line, i) => text(line, CX, 282 + i * 36, 24, "#ffffff", "center", 700));
  panel(CX - 390, 372, 780, 128, "rgba(255,255,255,.10)");
  text("MOUSE steer · WHEEL throttle", CX, 404, 25, "#ffe9b8");
  text("Arrows / WASD fly · Shift power · B brake · C camera · F assist", CX, 442, 21, "#eaf7ff", "center", 700);
  text("HUD shows altitude, speed and heading at all times", CX, 476, 20, "#bff3ff", "center", 700);
  const pulse = 1 + Math.sin(state.t * 4) * 0.02;
  ctx.save(); ctx.translate(CX, 574); ctx.scale(pulse, pulse);
  rr(-290, -40, 580, 80, 40); ctx.fillStyle = "#ffb703"; ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4; ctx.stroke();
  text("▶  TAKE OFF — CLICK OR ENTER", 0, 2, 28, "#5c3203");
  ctx.restore();
}
function drawWin() {
  panel(CX - 430, 120, 860, 520, "rgba(6,38,56,.90)");
  text("MAIL DELIVERED! ✉", CX, 192, 60, "#ffd166");
  text("Splashdown on the water runway — every island got its post.", CX, 242, 24, "#ffffff", "center", 700);
  ctx.beginPath(); ctx.arc(CX - 250, 380, 92, 0, TAU);
  ctx.fillStyle = "#ffb703"; ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 5; ctx.stroke();
  text(state.grade, CX - 250, 372, 96, "#5c3203");
  text("GRADE", CX - 250, 438, 20, "#5c3203");
  const rows = [
    ["Gates threaded", state.hit + " / 8" + (state.missed ? "  (" + state.missed + " missed)" : "")],
    ["Flight time", fmtTime(state.time)],
    ["Time bonus", "+" + state.timeBonus.toLocaleString("en-US")],
    ["Smooth landing", "+" + state.landingScore.toLocaleString("en-US")],
    ["FINAL SCORE", state.score.toLocaleString("en-US")],
  ];
  rows.forEach(([label, value], i) => {
    const y = 312 + i * 52;
    text(label, CX - 90, y, 24, "#bff3ff", "left", 700);
    text(value, CX + 360, y, i === rows.length - 1 ? 34 : 26,
      i === rows.length - 1 ? "#ffd166" : "#ffffff", "right");
  });
  rr(CX - 250, 548, 500, 66, 33); ctx.fillStyle = "#ffb703"; ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3.5; ctx.stroke();
  text("FLY AGAIN — CLICK OR R", CX, 582, 27, "#5c3203");
}
function render() {
  ctx.save();
  if (state.shake) ctx.translate((hash(Math.floor(state.t * 30)) - 0.5) * state.shake * 2,
    (hash(Math.floor(state.t * 30) + 9) - 0.5) * state.shake * 2);
  drawSky(); drawSea();
  const far = [...ISLANDS].sort((a, b) =>
    Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
  for (const isl of far) drawIsland(isl);
  for (const b of BOATS) drawBoat(b);
  drawRunway();
  const gateOrder = GATES.map((g, i) => [g, i]).sort((a, b) =>
    Math.hypot(b[0].x - state.x, b[0].z - state.z) - Math.hypot(a[0].x - state.x, a[0].z - state.z));
  for (const [g, i] of gateOrder) drawGate(g, i);
  if (state.camera === "cockpit" && state.mode !== "title") drawCockpit();
  else drawPlaneChase();
  ctx.restore();
  drawHUD();
  if (state.mode === "title") drawTitle();
  if (state.mode === "win") drawWin();
}

/* ---------- synthesized sound ---------- */
function ensureAudio() {
  if (audio || SHOT || TEST) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = "sawtooth"; osc.frequency.value = 72; gain.gain.value = 0;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = 420;
    osc.connect(filter); filter.connect(gain); gain.connect(ac.destination);
    osc.start();
    audio = { ac, osc, gain };
  } catch (err) { audio = null; }
}
function updateEngine() {
  if (!audio) return;
  const on = state.mode === "flying" && !muted && !state.paused;
  audio.osc.frequency.value = 58 + state.throttle * 74 + state.speed * 0.22;
  audio.gain.gain.value = on ? 0.028 + state.throttle * 0.03 : 0;
}
function tone(freq, at, dur, vol, type) {
  if (!audio || muted) return;
  const o = audio.ac.createOscillator(), g = audio.ac.createGain();
  o.type = type || "sine"; o.frequency.value = freq;
  const t0 = audio.ac.currentTime + at;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(audio.ac.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function playChime(n) { tone(660 + n * 55, 0, 0.35, 0.16); tone(990 + n * 55, 0.09, 0.4, 0.13); }
function playSplash() { tone(180, 0, 0.5, 0.2, "triangle"); tone(90, 0.05, 0.7, 0.18, "sine"); }
function playFanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.55, 0.16, "triangle")); }

/* ---------- deterministic screenshot scenes ---------- */
function setupShot(name) {
  state = freshState();
  state.t = 12.4;
  if (name === "title") {
    state.mode = "title"; state.z = -420; state.alt = 390; state.speed = 102;
  } else if (name === "cover") {
    const g = GATES[2];
    state.mode = "flying"; state.gate = 2; state.hit = 2;
    state.x = g.x - 70; state.z = g.z - 640; state.alt = g.y - 14;
    state.heading = Math.atan2(g.x - state.x, g.z - state.z);
    state.speed = 104; state.throttle = 0.72; state.bank = 0.16;
    state.score = 1680; state.time = 47;
    state.banner = "Gate 3 ahead — deliver the mail!"; state.bannerT = 9;
  } else if (name === "cockpit") {
    const g = GATES[4];
    state.mode = "flying"; state.camera = "cockpit"; state.gate = 4; state.hit = 4;
    state.x = g.x + 60; state.z = g.z - 700; state.alt = g.y + 8;
    state.heading = Math.atan2(g.x - state.x, g.z - state.z);
    state.speed = 108; state.throttle = 0.74; state.bank = -0.12;
    state.score = 3520; state.time = 96;
    state.banner = "Cockpit instruments lit — gate 5 ahead"; state.bannerT = 9;
  } else if (name === "win") {
    state.mode = "win"; state.gate = 8; state.hit = 8;
    state.x = 0; state.z = 9680; state.alt = 10; state.speed = 64;
    state.throttle = 0.08; state.time = 148; state.splash = 0.7;
    state.timeBonus = 972; state.landingScore = 872;
    state.score = 7824; state.grade = "S";
  }
  render();
}

/* ---------- self-test (?test=1) ---------- */
function runTests() {
  const out = [];
  const check = (name, ok) => out.push((ok ? "PASS " : "FAIL ") + name);
  /* full autopilot run through the real physics */
  state = freshState(); state.mode = "flying"; state.assist = true;
  let steps = 0;
  while (state.mode === "flying" && steps < 30 * 300) { step(1 / 30); steps += 1; }
  check("autopilot full run wins (8 gates + water landing)", state.mode === "win");
  check("all 8 gates threaded by assist", state.hit === 8);
  check("grade awarded", "SABCD".includes(state.grade));
  out.push("INFO autopilot seconds=" + state.time.toFixed(1) +
    " score=" + state.score + " grade=" + state.grade +
    " mode=" + state.mode + " x=" + Math.round(state.x) + " z=" + Math.round(state.z) +
    " alt=" + Math.round(state.alt) + " spd=" + Math.round(state.speed) +
    " hdg=" + headingDeg() + " gate=" + state.gate);
  /* keyboard bank turns the plane */
  state = freshState(); state.mode = "flying";
  keys.add("arrowright");
  for (let i = 0; i < 60; i++) step(1 / 30);
  keys.clear();
  check("keyboard right bank turns heading east", state.heading > 0.25);
  /* keyboard climb gains altitude */
  state = freshState(); state.mode = "flying"; state.speed = 118;
  const alt0 = state.alt; keys.add("arrowup");
  for (let i = 0; i < 90; i++) step(1 / 30);
  keys.clear();
  check("keyboard climb gains altitude", state.alt > alt0 + 25);
  /* mouse steering banks toward the pointer */
  state = freshState(); state.mode = "flying";
  mouse.inside = true; mouse.x = CX + 420; mouse.y = H * 0.46; mouse.movedAt = state.t;
  for (let i = 0; i < 45; i++) { mouse.movedAt = state.t; step(1 / 30); }
  check("mouse steer banks right", state.bank > 0.3);
  mouse.inside = false;
  /* wheel throttle */
  state = freshState(); state.mode = "flying";
  const th0 = state.throttle;
  canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -120, cancelable: true }));
  check("wheel raises throttle", state.throttle > th0);
  /* camera, pause, help, assist toggles */
  state = freshState(); state.mode = "flying";
  dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
  check("C switches to cockpit", state.camera === "cockpit");
  dispatchEvent(new KeyboardEvent("keydown", { key: "p" }));
  const zFrozen = state.z; step(1 / 30);
  check("P pauses flight", state.paused && state.z === zFrozen);
  dispatchEvent(new KeyboardEvent("keydown", { key: "p" }));
  dispatchEvent(new KeyboardEvent("keydown", { key: "f" }));
  check("F toggles flight-assist", state.assist === true);
  keys.clear();
  /* missed gate advances the route (never stuck) */
  state = freshState(); state.mode = "flying";
  state.z = GATES[0].z + 600; state.x = 900; step(1 / 30);
  check("missed gate advances to next", state.gate === 1 && state.missed === 1);
  /* crash then respawn */
  state = freshState(); state.mode = "flying";
  state.alt = 5; state.x = 900; state.z = 3000; step(1 / 30);
  check("open-water splashdown crashes", state.mode === "crashed");
  for (let i = 0; i < 90; i++) step(1 / 30);
  check("respawn returns to flying", state.mode === "flying" && state.alt > 300);
  /* stall warning state */
  state = freshState(); state.mode = "flying"; state.speed = 50; state.throttle = 0;
  step(1 / 30);
  check("stall flagged below 58 kt", state.stall === true);
  /* restart */
  state = freshState(); state.mode = "flying"; state.score = 999; state.gate = 5;
  dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
  check("R restarts a fresh run", state.score === 0 && state.gate === 0 && state.mode === "flying");
  keys.clear();
  /* HUD values sane */
  state = freshState(); state.mode = "flying"; state.heading = Math.PI / 2;
  check("heading reads 090 east", headingDeg() === 90);
  const fails = out.filter((l) => l.startsWith("FAIL")).length;
  const el = document.getElementById("test-result");
  el.hidden = false;
  el.textContent = out.join("\n") + "\n" + (fails ? "RESULT FAIL " + fails : "RESULT ALL PASS " + out.length);
  document.title = fails ? "TEST FAIL" : "TEST PASS";
  setupShot("cover");
  el.hidden = false;
}

/* ---------- boot ---------- */
if (SHOT) {
  setupShot(SHOT);
} else if (TEST) {
  runTests();
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (state.mode === "title" || state.mode === "win") state.t += dt;
    else step(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
