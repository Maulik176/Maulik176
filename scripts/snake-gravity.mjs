// Snake eats your contribution graph, then drops the squares from its tail
// so they fall under gravity and pile up into pixel text below.
// No dependencies. Usage:
//   GITHUB_TOKEN=... USERNAME=Maulik176 TEXT=MAULIK node snake-gravity.mjs out.svg
//   node snake-gravity.mjs out.svg --mock   (sample data, for previews)
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const OUT = process.argv[2] || "snake-gravity.svg";
const MOCK = process.argv.includes("--mock");
const USERNAME = process.env.USERNAME || "Maulik176";
const TEXT = (process.env.TEXT || "MAULIK").toUpperCase();

// ---------- look ----------
const CELL = 10, GAP = 2, P = CELL + GAP;           // grid pitch
const PAD = 16;
const EMPTY = "#161b22";
const LEVEL = { NONE: EMPTY, FIRST_QUARTILE: "#0e4429", SECOND_QUARTILE: "#006d32", THIRD_QUARTILE: "#26a641", FOURTH_QUARTILE: "#62D84E" };
const SNAKE = "#62D84E";
const SNAKE_LEN = 6;          // body segments
const STEP = 0.07;            // seconds per grid step
const DIGEST = 4;             // steps between eating and dropping
const FALL_G = 900;           // px/s^2
const HOLD = 4;               // seconds to admire the text
const FADE = 0.8;             // reset fade

// ---------- 5x7 font ----------
const FONT = {
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  E: ["11111","10000","10000","11110","10000","10000","11111"],
  I: ["01110","00100","00100","00100","00100","00100","01110"],
  K: ["10001","10010","10100","11000","10100","10010","10001"],
  L: ["10000","10000","10000","10000","10000","10000","11111"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  N: ["10001","11001","10101","10011","10001","10001","10001"],
  O: ["01110","10001","10001","10001","10001","10001","01110"],
  R: ["11110","10001","10001","11110","10100","10010","10001"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  U: ["10001","10001","10001","10001","10001","10001","01110"],
  V: ["10001","10001","10001","10001","10001","01010","00100"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

// ---------- data ----------
async function fetchWeeks() {
  if (MOCK) {
    const weeks = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let w = 0; w < 53; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const busy = w > 38 ? 0.55 : w < 6 ? 0.12 : 0.04;
        const r = rnd();
        const lvl = r < busy ? ["FIRST_QUARTILE","SECOND_QUARTILE","THIRD_QUARTILE","FOURTH_QUARTILE"][Math.floor(rnd() * 4)] : "NONE";
        days.push({ contributionLevel: lvl, weekday: d });
      }
      weeks.push({ contributionDays: days });
    }
    return weeks;
  }
  const q = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{weeks{contributionDays{contributionLevel weekday}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json", "User-Agent": "snake-gravity" },
    body: JSON.stringify({ query: q, variables: { login: USERNAME } }),
  });
  const j = await res.json();
  if (!j.data) throw new Error("GraphQL error: " + JSON.stringify(j.errors || j));
  return j.data.user.contributionsCollection.contributionCalendar.weeks;
}

// ---------- build ----------
const weeks = await fetchWeeks();
const COLS = weeks.length, ROWS = 7;
const gridW = COLS * P - GAP;
const W = gridW + PAD * 2;
const gx = (c) => PAD + c * P, gy = (r) => PAD + r * P;

const cells = [];
weeks.forEach((w, c) => w.contributionDays.forEach((d) => cells.push({ c, r: d.weekday, level: d.contributionLevel })));
const food = cells.filter((x) => x.level !== "NONE");

// text bitmap
const glyphs = [...TEXT].map((ch) => FONT[ch] || FONT[" "]);
const textCols = glyphs.length * 6 - 1;
const TEXT_TOP = PAD + ROWS * P + 70;
const textX0 = PAD + Math.round((gridW - (textCols * P - GAP)) / 2);
const pixels = [];
glyphs.forEach((g, gi) => g.forEach((row, r) => [...row].forEach((bit, x) => {
  if (bit === "1") pixels.push({ x: textX0 + (gi * 6 + x) * P, y: TEXT_TOP + r * P });
})));
// fill order: left to right, bottom up (like stacking)
pixels.sort((a, b) => a.x - b.x || b.y - a.y);
const H = TEXT_TOP + 7 * P + PAD;

// snake path: start off-grid left, greedy nearest food (Manhattan), exit right
const path = [{ c: -1, r: 0 }];
const left = new Set(food.map((_, i) => i));
let cur = { c: -1, r: 0 };
const eatStep = new Map();
const stepTo = (t) => {
  while (cur.c !== t.c || cur.r !== t.r) {
    if (cur.c !== t.c) cur = { c: cur.c + Math.sign(t.c - cur.c), r: cur.r };
    else cur = { c: cur.c, r: cur.r + Math.sign(t.r - cur.r) };
    path.push(cur);
  }
};
while (left.size) {
  let best = -1, bd = Infinity;
  for (const i of left) {
    const d = Math.abs(food[i].c - cur.c) * 1.0 + Math.abs(food[i].r - cur.r) * 1.05;
    if (d < bd) { bd = d; best = i; }
  }
  stepTo(food[best]);
  eatStep.set(best, path.length - 1);
  left.delete(best);
}
stepTo({ c: COLS + SNAKE_LEN + 1, r: cur.r });
const steps = path.length;

// timing
const T0 = 0.6;
const tStep = (k) => T0 + k * STEP;
const snakeEnd = tStep(steps + SNAKE_LEN);
const eaten = [...eatStep.entries()].sort((a, b) => a[1] - b[1]);
let lastLand = snakeEnd;
const nDrops = eaten.length ? Math.max(eaten.length, pixels.length) : 0;
// if there are fewer squares than text pixels, each square splits into a few drops
const dropList = Array.from({ length: nDrops }, (_, n) => {
  const e = eaten[Math.floor((n * eaten.length) / nDrops)];
  const dup = n - Math.ceil((eaten.indexOf(e) * nDrops) / eaten.length);
  return [e[0], e[1], dup];
});
const drops = dropList.map(([fi, k, dup], n) => {
  const kTail = Math.min(steps - 1, k + DIGEST);
  const tailIdx = Math.max(0, kTail - (SNAKE_LEN - 1));
  const from = path[tailIdx];
  const tEmerge = tStep(kTail) + dup * 0.12;
  const target = pixels.length ? pixels[n % pixels.length] : { x: gx(food[fi].c), y: H };
  const sx = gx(from.c), sy = gy(from.r);
  const fall = Math.sqrt((2 * Math.max(10, target.y - sy)) / FALL_G);
  lastLand = Math.max(lastLand, tEmerge + fall + 0.25);
  return { fi, sx, sy, tx: target.x, ty: target.y, tEmerge, fall, color: LEVEL[food[fi].level] };
});
const TOTAL = +(lastLand + HOLD + FADE + 0.4).toFixed(2);
const pct = (t) => +((Math.min(Math.max(t, 0), TOTAL) / TOTAL) * 100).toFixed(3);

// ---------- svg ----------
let css = "";
let body = "";
const kf = (name, frames) => {
  css += `@keyframes ${name}{${frames.map(([p, s]) => `${p}%{${s}}`).join("")}}`;
};

// static empty grid + ghost text
for (const cl of cells) body += `<rect x="${gx(cl.c)}" y="${gy(cl.r)}" width="${CELL}" height="${CELL}" rx="2" fill="${EMPTY}"/>`;
for (const px of pixels) body += `<rect x="${px.x}" y="${px.y}" width="${CELL}" height="${CELL}" rx="2" fill="${SNAKE}" opacity=".07"/>`;

// food cells disappear when eaten, come back on reset
const fadeStart = pct(TOTAL - FADE - 0.4), fadeEnd = pct(TOTAL - 0.4);
food.forEach((f, i) => {
  const k = eatStep.get(i);
  const te = pct(tStep(k));
  kf(`f${i}`, [[0, "opacity:1"], [Math.max(0, te - 0.01), "opacity:1"], [te, "opacity:0"], [fadeStart, "opacity:0"], [fadeEnd, "opacity:1"], [100, "opacity:1"]]);
  body += `<rect class="f${i}" x="${gx(f.c)}" y="${gy(f.r)}" width="${CELL}" height="${CELL}" rx="2" fill="${LEVEL[f.level]}"/>`;
  css += `.f${i}{animation:f${i} ${TOTAL}s linear infinite}`;
});

// snake segments: compress straight runs into keyframes
const segFrames = (j) => {
  const pts = [];
  for (let k = 0; k < steps + SNAKE_LEN; k++) {
    const idx = Math.min(Math.max(k - j, 0), steps - 1);
    pts.push({ t: tStep(k), c: path[idx].c, r: path[idx].r });
  }
  const keep = pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const a = pts[i - 1], b = pts[i + 1];
    return (p.c - a.c) !== (b.c - p.c) || (p.r - a.r) !== (b.r - p.r);
  });
  const fr = [[0, `transform:translate(${gx(path[0].c)}px,${gy(path[0].r)}px);opacity:0`]];
  fr.push([pct(T0 - 0.01), `transform:translate(${gx(path[0].c)}px,${gy(path[0].r)}px);opacity:0`]);
  keep.forEach((p, i) => fr.push([pct(p.t), `transform:translate(${gx(p.c)}px,${gy(p.r)}px);opacity:1`]));
  const last = keep[keep.length - 1];
  fr.push([pct(last.t + 0.01), `transform:translate(${gx(last.c)}px,${gy(last.r)}px);opacity:0`]);
  fr.push([100, `transform:translate(${gx(last.c)}px,${gy(last.r)}px);opacity:0`]);
  return fr;
};
for (let j = SNAKE_LEN - 1; j >= 0; j--) {
  const shrink = j === 0 ? 0 : Math.min(2, j * 0.35);
  const s = CELL - shrink * 2;
  kf(`s${j}`, segFrames(j));
  css += `.s${j}{animation:s${j} ${TOTAL}s linear infinite}`;
  const eye = j === 0 ? `<rect x="${shrink + 6}" y="${shrink + 2}" width="2" height="2" fill="#0d1117"/>` : "";
  body += `<g class="s${j}"><rect x="${shrink}" y="${shrink}" width="${s}" height="${s}" rx="${j === 0 ? 3 : 2.5}" fill="${SNAKE}" opacity="${(1 - j * 0.1).toFixed(2)}"/>${eye}</g>`;
}

// drops: pop out at the tail, fall with gravity, tiny bounce, hold, fade
drops.forEach((d, n) => {
  const t1 = d.tEmerge, t2 = t1 + d.fall, t3 = t2 + 0.1, t4 = t3 + 0.12;
  const tr = (x, y) => `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  kf(`d${n}x`, [
    [0, `${tr(d.sx, d.sy)};opacity:0`], [pct(t1 - 0.01), `${tr(d.sx, d.sy)};opacity:0`],
    [pct(t1), `${tr(d.sx, d.sy)};opacity:1;animation-timing-function:linear`],
    [pct(t2), `${tr(d.tx, 0)};opacity:1`], [fadeStart, `${tr(d.tx, 0)};opacity:1`], [fadeEnd, `${tr(d.tx, 0)};opacity:0`], [100, `${tr(d.tx, 0)};opacity:0`],
  ].map(([p, s]) => [p, s.replace(/translate\(([-\d.]+)px,[-\d.]+px\)/, "translateX($1px)")]));
  kf(`d${n}y`, [
    [0, `transform:translateY(${d.sy}px)`], [pct(t1), `transform:translateY(${d.sy}px);animation-timing-function:cubic-bezier(.45,0,1,.6)`],
    [pct(t2), `transform:translateY(${d.ty}px);animation-timing-function:ease-out`], [pct(t3), `transform:translateY(${d.ty - 5}px);animation-timing-function:ease-in`],
    [pct(t4), `transform:translateY(${d.ty}px)`], [100, `transform:translateY(${d.ty}px)`],
  ]);
  css += `.d${n}x{animation:d${n}x ${TOTAL}s linear infinite}.d${n}y{animation:d${n}y ${TOTAL}s linear infinite}`;
  body += `<g class="d${n}x"><g class="d${n}y"><rect width="${CELL}" height="${CELL}" rx="2" fill="${d.color}"/></g></g>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><style>${css}</style>${body}</svg>`;
mkdirSync(dirname(OUT) || ".", { recursive: true });
writeFileSync(OUT, svg);
console.log(`wrote ${OUT}: ${(svg.length / 1024).toFixed(1)} KB, ${food.length} eaten, ${pixels.length} text pixels, loop ${TOTAL}s`);
