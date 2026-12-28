// The music and every noise, worked out note by note: electric piano, bass, brushes, a projector. No samples.
//   node sound.mjs <out.wav>
import { writeFileSync } from 'node:fs';
import { END, T } from './lines.mjs';

const RATE = 44100;
const N = Math.round(END * RATE);
const TAU = Math.PI * 2;
const band = () => [new Float32Array(N), new Float32Array(N)];
const music = band();
const things = band();
let seed = 11;
const noise = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 1073741823.5 - 1;
};
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
function put(on, from, long, loud, wave, pan = 0) {
  const a = Math.max(0, Math.round(from * RATE));
  const n = Math.min(Math.round(long * RATE), N - a);
  const [l, r] = [Math.cos((pan + 1) * (Math.PI / 4)), Math.sin((pan + 1) * (Math.PI / 4))];
  for (let i = 0; i < n; i++) {
    const v = wave(i / RATE) * loud * Math.min(1, (n - i) / 200);
    on[0][a + i] += v * l;
    on[1][a + i] += v * r;
  }
}
/** Noise that passes only near `f`. */
const near = (f, q = 1) => {
  let [low, mid] = [0, 0];
  const k = 2 * Math.sin((Math.PI * Math.min(f, 9000)) / RATE);
  return () => {
    low += k * mid;
    mid += k * (noise() - low - mid / q);
    return mid;
  };
};

// The band.
const piano = (at, n, long, loud, pan = 0) => {
  const f = hz(n);
  put(music, at, long + 0.25, loud, (t) => {
    const e = Math.exp(-t * (1.1 + n / 60)) * Math.min(1, t * 500) * (t > long ? Math.exp(-(t - long) * 22) : 1);
    const bell = Math.exp(-t * 9) * 1.6;
    return e * (Math.sin(TAU * f * t + (0.9 * Math.exp(-t * 3) + 0.2) * Math.sin(TAU * f * t)) + 0.3 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 2.4) + 0.12 * Math.sin(TAU * 4 * f * t) * Math.exp(-t * 5) + 0.2 * Math.sin(TAU * f * 14 * t) * bell * Math.exp(-t * 14)) * (1 + 0.16 * Math.sin(TAU * 5.1 * t));
  }, pan);
};
const bass = (at, n, long, loud) => {
  const f = hz(n);
  put(music, at, long + 0.1, loud, (t) => Math.min(1, t * 160) * Math.exp(-t * 1.9) * (t > long ? Math.exp(-(t - long) * 40) : 1) * (Math.sin(TAU * f * t) + 0.42 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 5) + 0.12 * Math.sin(TAU * 3 * f * t) * Math.exp(-t * 9)));
};
const chime = (on, at, n, loud, pan = 0, long = 1.4) => {
  const f = hz(n);
  put(on, at, long, loud, (t) => Math.exp(-t * 4.2) * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 9) + 0.12 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 20)), pan);
};
const flute = (at, n, long, loud) => {
  const f = hz(n);
  const air = near(f * 2, 4);
  put(music, at, long + 0.12, loud, (t) => Math.min(1, t * 22) * (t > long ? Math.exp(-(t - long) * 30) : 1) * (Math.sin(TAU * f * t + 0.35 * Math.min(1, t * 2) * Math.sin(TAU * 5.3 * t)) + 0.14 * Math.sin(TAU * 2 * f * t) + 0.05 * air()), 0.25);
};
const hat = (at, loud, long = 60) => {
  let was = 0;
  put(music, at, 0.09, loud, (t) => {
    const n = noise();
    const v = n - was;
    was = n;
    return v * Math.exp(-t * long);
  }, 0.3);
};
const kick = (at, loud) => put(music, at, 0.22, loud, (t) => Math.sin(TAU * (52 * t + 1.6 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 17));
const brush = (at, loud) => {
  const b = near(1900, 0.8);
  put(music, at, 0.2, loud, (t) => b() * Math.min(1, t * 90) * Math.exp(-t * 20), -0.15);
};

const BEAT = 60 / 104;
const BAR = BEAT * 4;
const SWING = BEAT * 0.09;
// [bass, chord], four bars each.
const SUNNY = [[43, [59, 62, 66, 69]], [40, [55, 59, 62, 66]], [45, [55, 60, 64, 67]], [38, [54, 60, 64, 69]]];
const WALK = [[36, [55, 59, 64, 67]], [38, [54, 60, 64, 69]], [47, [57, 62, 66, 69]], [40, [55, 59, 62, 66]]];
const SLY = [[40, [55, 59, 62, 66]], [45, [55, 60, 61, 67]], [40, [55, 59, 62, 66]], [47, [57, 60, 63, 66]]];
const DREAM = [[36, [59, 64, 67, 71]], [43, [59, 62, 66, 71]], [36, [59, 64, 67, 71]], [38, [57, 60, 64, 69]]];
// From this moment: which chords, and how much of the band: 0 a chord a bar, 1 bass too, 2 brushes, 3 everybody.
const PLAN = [
  [0, SUNNY, 3],
  [T.have.from - 0.4, SUNNY, 2],
  [T.seven.from - 0.1, SUNNY, 3],
  [T.wrote.from - 0.4, SLY, 2],
  [T.four.from + 0.2, SLY, 1],
  [T.forty.from, SLY, 2],
  [T.bake.from - 0.2, WALK, 3],
  [T.cook.from - 0.3, DREAM, 0],
  [T.name.from - 0.4, SUNNY, 2],
  [T.watched.from, SUNNY, 3],
  [T.stands.from - 0.3, WALK, 2],
  [T.crumb.from - 0.3, WALK, 1],
  [T.trail.from - 0.3, DREAM, 1],
  [T.practise.from - 0.3, WALK, 2],
  [T.times.from - 0.2, WALK, 3],
  [T.why.from - 0.3, SLY, 1],
  [T.crumbs.from - 0.1, WALK, 2],
  [T.same.from - 0.3, DREAM, 1],
  [T.show.from - 0.3, DREAM, 1],
  [T.lines.from, SUNNY, 2],
  [T.nothing.from - 0.1, SLY, 0],
  [T.burn.from - 0.5, SLY, 2],
  [T.back.from, SUNNY, 2],
  [T.first.from - 0.3, SLY, 1],
  [T.pies.from - 0.1, SUNNY, 3],
  [T.luck.from - 0.3, WALK, 2],
  [T.always.from - 0.3, SLY, 1],
  [T.both.from - 0.3, SUNNY, 3],
  [T.real.from - 0.2, SUNNY, 2],
  [T.apart.from - 0.2, SLY, 1],
  [T.small.from - 0.3, DREAM, 1],
  [T.yours.from - 0.3, SUNNY, 3],
];
const TUNE = [[0, 74, 0.7], [1, 78, 0.4], [1.5, 81, 0.9], [3, 79, 0.6], [4, 78, 0.4], [4.5, 76, 0.4], [5, 74, 1.2], [8, 76, 0.7], [9, 79, 0.4], [9.5, 84, 0.9], [11, 83, 0.6], [12, 81, 0.5], [13, 78, 0.5], [14, 74, 1.4]];
const stop = END - 2.7;
const now = (t) => PLAN.findLast((p) => p[0] <= t + 0.02);
for (let bar = 0; bar * BAR < stop; bar++) {
  const t0 = bar * BAR;
  for (let b = 0; b < 4; b++) {
    const t = t0 + b * BEAT;
    if (t >= stop) break;
    const [, chords, how] = now(t);
    const [root, chord] = chords[bar % 4];
    const strike = (when, loud, long) => chord.forEach((n, i) => piano(when + i * 0.007, n, long, loud, (i - 1.5) * 0.2));
    if (how === 0) {
      if (b === 0) chord.forEach((n, i) => piano(t + i * 0.11, n, BAR - 0.3, 0.1, (i - 1.5) * 0.25));
    } else {
      if (b === 0) strike(t, 0.088, BEAT * 1.1);
      if (b === 1) strike(t + BEAT / 2 + SWING, 0.07, BEAT * 0.4);
      if (b === 3 && how > 1) strike(t, 0.074, BEAT * 0.35);
      if (b === 0) bass(t, root, BEAT * 1.3, 0.125);
      if (b === 2) bass(t, root + 7, BEAT * 0.8, 0.105);
      if (b === 3 && how > 1) bass(t + BEAT / 2 + SWING, root + (bar % 2 ? 2 : 11), BEAT * 0.35, 0.09);
    }
    if (how > 1) {
      hat(t, 0.045);
      hat(t + BEAT / 2 + SWING, 0.075, 45);
      if (b % 2 === 0) kick(t, 0.13);
      else brush(t, 0.17);
    }
  }
  if (now(t0 + 0.1)[2] === 3 && now(t0 + BAR * 0.9)[2] === 3)
    for (const [b, n, long] of TUNE) if (Math.floor(b / 4) === bar % 4) flute(t0 + (b % 4) * BEAT + (b % 1 ? SWING : 0), n, long * BEAT, 0.085);
}
// The last chord, spread by hand.
[31, 43, 55, 59, 62, 66, 69, 74].forEach((n, i) => piano(stop + i * 0.05, n, 2.4, 0.075, (i - 3.5) * 0.12));
[78, 81, 86].forEach((n, i) => chime(music, stop + 0.45 + i * 0.09, n, 0.03, 0.3 * i));

// What moves on the table.
const pluck = (at, n = 79, loud = 0.085, pan = 0) => {
  put(things, at, 0.12, loud * 1.4, (t) => Math.sin(TAU * (hz(n - 12) * t + 1.4 * (1 - Math.exp(-t * 55)))) * Math.exp(-t * 36), pan);
};
const slap = (at, loud = 0.16, pan = 0) => {
  const b = near(1200, 0.7);
  put(things, at, 0.1, loud, (t) => b() * Math.exp(-t * 60) + 0.5 * Math.sin(TAU * 130 * t) * Math.exp(-t * 48), pan);
};
const slide = (at, long = 0.42, loud = 0.05) => {
  const b = near(2600, 0.9);
  put(things, at, long, loud, (t) => b() * Math.sin((Math.PI * t) / long) ** 1.5);
};
const tick = (at, loud = 0.06, f = 3200, pan = 0) => {
  const b = near(f, 2);
  put(things, at, 0.03, loud, (t) => b() * Math.exp(-t * 190), pan);
};
const ding = (at, loud = 0.12) => {
  chime(things, at, 96, loud, 0.2, 2.2);
  chime(things, at, 103, loud * 0.4, 0.2, 1.6);
};
const thud = (at, loud = 0.3) => put(things, at, 0.3, loud, (t) => Math.sin(TAU * (74 * t + 0.9 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 13));

for (const id of ['have', 'wrote', 'wrong', 'bake', 'cook', 'name', 'stands', 'crumb', 'trail', 'practise', 'why', 'same', 'show', 'burn', 'first', 'luck', 'always', 'trick', 'both', 'real', 'small', 'yours']) slide(T[id].from - 0.4);
pluck(0.4, 67, 0.12);
[0, 1, 2].forEach((i) => pluck(T.have.from + 0.12 + i * 0.22, 74 + i * 2, 0.1, i * 0.3 - 0.3));
[0, 1, 2, 3, 4].forEach((i) => pluck(T.have.from + 1.32 + i * 0.13, 79 + i, 0.07, i * 0.2 - 0.4));
[0, 1, 2].forEach((i) => slap(T.makes.from + 0.55 + i * 0.32, 0.2, i * 0.3 - 0.3));
slide(T.pairs.from - 0.25, 0.6, 0.06);
ding(T.pairs.from + 1.05, 0.07);
for (let i = 1; i < 7; i++) pluck(T.seven.from + 0.04 + i * 0.075, 72 + i * 2, 0.09, i * 0.15 - 0.5);
ding(T.seven.from + 0.55, 0.1);
for (let i = 0; i < 28; i++) tick(T.wrote.from + 0.6 + (i / 28) * 1.5, 0.11 + 0.03 * noise(), 2600 + 500 * noise(), i * 0.02 - 0.3);
[0, 1, 2, 3].forEach((i) => pluck(T.four.from + 0.37 + i * 0.1, 70 - i * 2, 0.09, i * 0.2 - 0.4));
thud(T.four.from + 0.4, 0.3);
for (let i = 0; i < 40; i++) tick(T.forty.from + 0.12 + i * 0.042, 0.07, 1700 + (i % 8) * 180, (i % 8) * 0.12 - 0.42);
chime(things, T.one.from + 0.5, 86, 0.08);
for (let i = 0; i < 40; i++) {
  tick(T.bake.from + 0.1 + (i / 40) * 3.1, 0.06, 1500, 0.1);
  if (i % 4 === 0) thud(T.bake.from + 0.6 + (i / 40) * 3.1, 0.12);
}
ding(T.bake.from + 3.45, 0.14);
[0, 1, 2].forEach((i) => pluck(T.imagine.from + 1.05 + i * 0.12, 74 + i * 5, 0.07, 0.3));
thud(T.name.from + 0.5, 0.2);
pluck(T.name.from + 0.52, 67, 0.12);
{
  // Programs going past: a wheel that turns faster and faster.
  let t = T.watched.from;
  let gap = 0.3;
  while (t < T.watched.to + 0.2) {
    tick(t, 0.09, 2100);
    t += gap;
    gap = Math.max(0.045, gap * 0.92);
  }
}
[1.33, 1.71, 2.33, 2.87].forEach((d, i) => slap(T.stands.from + d, 0.2, i * 0.1 - 0.2));
for (let i = 0; i < 46; i++) tick(T.crumb.from - 0.2 + i * 0.026, 0.045, 3000 + 900 * noise(), noise() * 0.7);
slide(T.crumb.from + 1.95, 0.5, 0.1);
thud(T.crumb.from + 2.15, 0.24);
for (let i = 0; i < 9; i++) pluck(T.trail.from + 0.42 + i * 0.32, 72 + [0, 2, 4, 7, 9, 12, 14, 16, 19][i], 0.07, i * 0.12 - 0.5);
for (let i = 0; i < 24; i++) put(things, T.gist.from + 0.6 + i * 0.16 + 0.05 * noise(), 0.09, 0.05, (t) => Math.sin(TAU * (190 + (i % 5) * 50 + 900 * t) * t) * Math.sin((Math.PI * t) / 0.09), noise() * 0.3 - 0.3);
for (let i = 0; i < 32; i++) tick(T.gist.from + 2.05 + (i / 32) * 1.15, 0.05, 2400 + (i % 8) * 150, 0.35);
[0.1, 1.5].forEach((d) => pluck(T.guess.from + d + 0.03, 72, 0.09, -0.4));
[0, 1, 2, 3].forEach((i) => chime(things, T.guess.from + 3.1 + i * 0.09, 79 + i * 3, 0.03, 0.4));
ding(T.check.from + 0.5, 0.08);
[0, 1].forEach((i) => tick(T.check.from + 2.6 + i * 0.16, 0.14, 900));
for (let i = 0; i < 30; i++) tick(T.times.from + (i / 30) * 1.5, 0.06, 2000 + i * 50);
slap(T.times.from + 2.23, 0.18, 0.2);
thud(T.why.from - 0.08, 0.3);
for (let i = 0; i < 60; i++) tick(T.crumbs.from + 0.3 + i * 0.045 + 0.02 * noise(), 0.045, 3400 + 900 * noise(), noise() * 0.7);
thud(T.crumbs.from + 1.05, 0.34);
pluck(T.same.from + 0.83, 74, 0.08, 0.3);
pluck(T.same.from + 1.48, 72, 0.09, -0.3);
slide(T.closest.from + 0.2, 0.7, 0.05);
chime(things, T.closest.from + 3.1, 86, 0.08, 0.2);
pluck(T.show.from + 0.43, 72, 0.1, -0.4);
[0, 1, 2, 3, 4].forEach((i) => chime(things, T.pictures.from + 0.12 + i * 0.24, 74 + i * 2, 0.035, 0.3));
slide(T.lines.from + 0.5, 0.8, 0.07);
[0, 1, 2, 3, 4].forEach((i) => pluck(T.lines.from + 0.97 + i * 0.1, 84 - i * 2, 0.08, 0.45));
slap(T.nothing.from + 0.37, 0.18);
{
  // A kitchen on fire, kept small.
  const b = near(520, 0.7);
  const long = T.back.to + 0.6 - T.burn.from;
  put(things, T.burn.from + 0.4, long, 0.05, (t) => b() * Math.min(1, t * 1.6, (long - t) * 2) * (0.7 + 0.3 * Math.sin(TAU * 7 * t + Math.sin(t * 9))));
  for (let i = 0; i < 40; i++) tick(T.burn.from + 0.5 + Math.abs(noise()) * (long - 0.8), 0.09 * Math.abs(noise()), 1400 + 700 * noise(), noise() * 0.6);
}
slide(T.back.from + 0.05, 1.1, 0.09);
pluck(T.first.from + 0.08, 72, 0.1);
pluck(T.first.from + 0.98, 74, 0.1);
[0, 1].forEach((i) => put(things, T.first.from + 2.07 + i * 0.17, 0.17, 0.1, (t) => Math.sign(Math.sin(TAU * (146 - i * 22) * t)) * 0.5 * Math.sin((Math.PI * t) / 0.17)));
pluck(T.second.from - 0.02, 74, 0.1);
tick(T.second.from + 1.42, 0.2, 1500);
for (let i = 0; i < 7; i++) chime(things, T.pies.from + 0.08 + i * 0.07, 79 + [0, 2, 4, 7, 9, 12, 16][i], 0.05, i * 0.15 - 0.45);
ding(T.pies.from + 0.62, 0.12);
for (let i = 0; i < 20; i++) tick(T.luck.from + 0.12 + (i / 20) * 1.9, 0.09, 1300 + (i % 7) * 120, (i % 7) * 0.12 - 0.5);
for (let i = 0; i < 24; i++) tick(T.always.from - 0.15 + i * 0.03, 0.04, 2200);
thud(T.always.from + 1.6, 0.24);
pluck(T.always.from + 1.75, 79, 0.08, 0.3);
slap(T.trick.from + 2.4, 0.2);
pluck(T.trick.from + 3.02, 74, 0.1, 0.3);
chime(things, T.both.from + 0.65, 83, 0.07);
chime(things, T.both.from + 0.75, 90, 0.05, 0.3);
for (let i = 0; i < 53; i++) pluck(T.real.from + 5.6 + (i / 53) * 1.4, 67 + Math.round(i / 4), 0.035, (i % 10) * 0.1 - 0.6);
pluck(T.alone.from + 0.93, 65, 0.11, 0.3);
for (let i = 0; i < 15; i++) slap(T.apart.from + 0.5 + i * 0.08, 0.08, noise() * 0.6 - 0.2);
thud(T.taste.from + 0.35, 0.2);
pluck(T.yours.from + 0.25, 74, 0.09, -0.3);
pluck(T.yours.from + 0.4, 79, 0.09, 0.2);
ding(T.browser.from + 0.02, 0.09);

// The band was recorded on tape, and the tape never ran quite evenly. It loses its top, too.
const taped = band();
for (const c of [0, 1]) {
  let [a, b] = [0, 0];
  for (let i = 0; i < N; i++) {
    const s = i / RATE;
    const p = i - 260 - 74 * Math.sin(TAU * 0.62 * s) - 9 * Math.sin(TAU * 6.4 * s) - 30 * Math.sin(TAU * 0.23 * s + 1);
    const k = Math.floor(p);
    const v = k > 0 && k < N - 1 ? music[c][k] + (music[c][k + 1] - music[c][k]) * (p - k) : 0;
    a += (v - a) * 0.66;
    b += (a - b) * 0.74;
    taped[c][i] = Math.tanh(b * 1.9) / 1.6;
  }
}
// A small room.
const room = (x, d) => {
  const y = new Float32Array(N);
  for (const [ms, g] of d) {
    const n = Math.round((ms * RATE) / 1000);
    const loop = new Float32Array(n);
    let low = 0;
    for (let i = 0, p = 0; i < N; i++, p = (p + 1) % n) {
      const o = loop[p];
      low += (o - low) * 0.35;
      loop[p] = x[i] + low * g;
      y[i] += o * 0.25;
    }
  }
  return y;
};
const D = [[[29.7, 0.66], [37.1, 0.64], [41.1, 0.62], [43.7, 0.6]], [[31.3, 0.66], [36.1, 0.64], [40.3, 0.62], [45.1, 0.6]]];
const out = [0, 1].map((c) => {
  const wet = room(things[c].map((v, i) => v + taped[c][i] * 0.5), D[c]);
  return taped[c].map((v, i) => v + things[c][i] + wet[i] * 0.22);
});
// The projector: a lamp fan, a claw that pulls a frame twenty-four times a second, and dust on the sound track.
const [fan, claw, dust] = [near(300, 0.6), near(1700, 1.4), near(4200, 2)];
let crack = 0;
let peak = 0;
for (let i = 0; i < N; i++) {
  const s = i / RATE;
  if (noise() > 0.99996) crack = 0.5 + 0.5 * Math.abs(noise());
  crack *= 0.994;
  const p = (s * 24) % 1;
  const v = 0.0035 * fan() + 0.0085 * claw() * Math.exp(-p * 13) + 0.0011 * Math.sin(TAU * 60 * s) + 0.05 * crack * dust();
  const rise = Math.min(1, s / 0.25);
  for (const c of out) {
    c[i] = Math.tanh(c[i] * 1.35) + v * rise;
    peak = Math.max(peak, Math.abs(c[i]));
  }
}
const wav = Buffer.alloc(44 + N * 4);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + N * 4, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++)
  for (const c of [0, 1]) wav.writeInt16LE(Math.round(((out[c][i] * 0.86) / peak) * Math.min(1, (N - i) / (0.5 * RATE)) * 32767), 44 + i * 4 + c * 2);
writeFileSync(process.argv[2] ?? 'sound.wav', wav);
console.log(`sound ${END.toFixed(1)} s, peak before ${peak.toFixed(2)}`);
