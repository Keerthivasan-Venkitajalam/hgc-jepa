// Things cut from coloured paper.
import { at, C, disc, hash, line, paint, rect, TYPE, write } from './art.mjs';

const P = (d) => new Path2D(d);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, k) => a + (b - a) * k;
/** 0 before `from`, 1 after `long` seconds, slowing down at the end. */
export const ease = (t, from, long = 0.5) => 1 - (1 - clamp((t - from) / long)) ** 3;
/** Like `ease`, but shoots past the end and comes back, the way a hand puts paper down. */
export const pop = (t, from, long = 0.42) => {
  const k = clamp((t - from) / long);
  return k === 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
};
/** Paper never lies quite still. */
export const sway = (t, n = 0, by = 1) => (hash(Math.floor(t * 4) + n * 31.7) - 0.5) * 0.03 * by;

const APPLE = P('M0 -58C28 -96 104 -84 104 -8C104 56 58 104 26 96C10 91 -10 91 -26 96C-58 104 -104 56 -104 -8C-104 -84 -28 -96 0 -58Z');
const SHADE = P('M36 -80C100 -80 104 -30 104 -8C104 56 58 104 26 96C10 91 -4 91 -14 93C60 70 84 -10 36 -80Z');
const LEAF = P('M6 -84C20 -128 64 -132 84 -118C74 -90 40 -74 6 -84Z');
export function apple(x, y, s = 1, turn = 0) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    line(P('M0 -56C-2 -80 2 -96 10 -112'), 11, C.brown);
    paint(LEAF, C.green);
    paint(APPLE, C.red);
    paint(SHADE, [0, 0, 0, 0.22], { over: true });
    at(-56, -26, 0.5, 1, () => paint(rect(-12, -28, 24, 52, 12), C.cream));
  });
}
const SKIN = P('M-104 -26C-92 74 92 74 104 -26C98 -36 88 -34 80 -28C48 2 -48 2 -80 -28C-88 -34 -98 -36 -104 -26Z');
const FLESH = P('M-88 -24C-72 54 72 54 88 -24C50 12 -50 12 -88 -24Z');
export function slice(x, y, s = 1, turn = 0) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    paint(SKIN, C.red);
    paint(FLESH, C.flesh);
    at(0, 14, 0.2, 1, () => paint(P('M-13 0C-6 -9 8 -8 13 0C8 8 -6 9 -13 0Z'), C.brown));
  });
}
const DISH = P('M-112 16L112 16L88 62C40 72 -40 72 -88 62Z');
const CRUST = P('M-122 18C-112 -62 112 -62 122 18Z');
export function pie(x, y, s = 1, turn = 0, { steam = -1, burnt = false } = {}) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    paint(DISH, C.teal);
    paint(P('M-112 16L112 16L106 28L-106 28Z'), [0, 0, 0, 0.35], { over: true });
    paint(CRUST, burnt ? C.ash : C.crust);
    for (let i = 0; i < 9; i++) paint(disc(-112 + i * 28, 16, 17), burnt ? C.brown : C.mustard);
    for (const [a, b] of [
      [-52, -8],
      [0, -20],
      [52, -8],
    ])
      at(a, b, a / 130, 1, () => paint(P('M-7 -13C2 -8 4 6 0 15C-9 8 -10 -4 -7 -13Z'), burnt ? C.night : C.jam));
    if (steam >= 0)
      for (const i of [-1, 0, 1]) {
        const w = Math.sin(steam * 5 + i) * 9;
        line(P(`M${i * 44} -62C${i * 44 + w + 12} -84 ${i * 44 - w - 12} -100 ${i * 44 + w} -124`), 7, C.grey);
      }
  });
}
/** A card out of a recipe box, with one line of a program on it. `mark` paints one piece of it red. */
export function card(x, y, w, h, words, { turn = 0, s = 1, size = 30, mark = '', face = C.cream, ink = C.brown, burning = -1, stripe = C.red } = {}) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    paint(rect(-w / 2 + 5, -h / 2 + 7, w, h, 7), [0, 0, 0, 0.3], { over: true });
    paint(rect(-w / 2, -h / 2, w, h, 7), face);
    paint(rect(-w / 2, -h / 2 + h * 0.2, w, Math.max(2, h * 0.02)), stripe);
    if (words) {
      const wide = words.length * size * 0.6;
      const y0 = h * 0.12 + size * 0.3;
      const i = mark ? words.lastIndexOf(mark) : -1;
      write(words, -wide / 2, y0, size, ink, { face: TYPE, weight: 700, align: 'left' });
      if (i >= 0) {
        const mx = -wide / 2 + (i + mark.length / 2) * size * 0.6;
        paint(rect(mx - mark.length * size * 0.3 - size * 0.16, y0 - size * 0.84, mark.length * size * 0.6 + size * 0.32, size * 1.16, 6), C.mustard);
        write(mark, mx, y0, size, C.brown, { face: TYPE, weight: 700 });
      }
    }
    if (burning >= 0) flame(0, -h / 2 + 4, Math.min(w, h) / 120, burning);
  });
}
export function flame(x, y, s, t) {
  const n = Math.floor(t * 8);
  at(x, y, 0, s, () => {
    for (const [i, d, big] of [
      [0, 0, 1],
      [1, -38, 0.7],
      [2, 38, 0.76],
    ]) {
      const w = (hash(n + i * 9) - 0.5) * 26;
      at(d, 6, 0, big * (0.9 + hash(n * 3 + i) * 0.22), () => {
        paint(P(`M-34 0C-50 -44 ${w - 16} -56 ${w} -112C${w + 18} -66 50 -48 34 0Z`), C.red);
        paint(P(`M-18 0C-26 -26 ${w * 0.5 - 8} -34 ${w * 0.5} -62C${w * 0.5 + 10} -38 28 -26 18 0Z`), C.mustard);
      });
    }
  });
}
const HAT = P('M-66 0L-72 -62C-126 -76 -112 -146 -62 -136C-44 -182 44 -182 62 -136C112 -146 126 -76 72 -62L66 0C30 10 -30 10 -66 0Z');
export function hat(x, y, s = 1, turn = 0) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    paint(HAT, C.paper);
    paint(P('M-68 -22L68 -22L66 0C30 10 -30 10 -66 0Z'), C.red);
    for (const i of [-26, 8, 40]) line(P(`M${i} -44L${i * 1.12} -84`), 5, C.grey);
  });
}
/** The network: three columns of paper dots and string. The top two of the middle look back. */
const NODES = [
  [-108, -56],
  [-108, 56],
  [-34, -92],
  [34, -92],
  [-36, 0],
  [36, 0],
  [-34, 92],
  [34, 92],
  [108, -56],
  [108, 56],
];
const STRINGS = [
  [0, 2],
  [0, 4],
  [0, 6],
  [1, 2],
  [1, 4],
  [1, 6],
  [2, 5],
  [3, 4],
  [4, 7],
  [5, 6],
  [4, 5],
  [3, 8],
  [5, 8],
  [7, 8],
  [3, 9],
  [5, 9],
  [7, 9],
];
export function network(x, y, s = 1, { t = 0, look = [0, 0], turn = 0, dress = 1, thinking = 0, string = C.brown, body = C.mustard, spark = C.red } = {}) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    for (const [a, b] of STRINGS) line(P(`M${NODES[a]}L${NODES[b]}`), 6, string);
    NODES.forEach(([nx, ny], i) => {
      const eye = i === 2 || i === 3;
      const lit = thinking && hash(Math.floor(t * 6) + i * 5.3) > 0.55;
      paint(disc(nx, ny, eye ? 33 : 23), eye ? C.paper : lit ? spark : body);
      if (eye) {
        const shut = hash(Math.floor(t * 8) * 1.7) > 0.965;
        if (shut) line(P(`M${nx - 20} ${ny}L${nx + 20} ${ny}`), 7, C.brown);
        else paint(disc(nx + look[0] * 13, ny + look[1] * 13, 15), C.brown);
      }
    });
    if (dress) hat(0, -118 - (1 - dress) * 700, 0.92, 0.09);
  });
}
/** Someone who has made a lot of pies. */
export function cook(x, y, s, { t = 0, look = [0, 0], turn = 0 } = {}) {
  at(x, y, turn, s, () => {
    paint(P('M-190 420C-196 220 -120 150 0 150C120 150 196 220 190 420Z'), C.paper);
    paint(P('M-74 128C-40 176 40 176 74 128L60 188C22 214 -22 214 -60 188Z'), C.red);
    for (const i of [0, 1, 2]) paint(disc(0, 246 + i * 62, 11), C.brown);
    paint(rect(-104, -112, 208, 262, 100), C.peach);
    for (const i of [-1, 1]) {
      paint(disc(i * 106, 24, 24), C.peach);
      paint(disc(i * 40 + look[0] * 8, -6 + look[1] * 8, 12), C.brown);
      line(P(`M${i * 60} -44Q${i * 40} ${-58 + look[1] * 8} ${i * 20} -44`), 9, C.brown);
      paint(disc(i * 66, 56, 22), C.orange);
    }
    paint(rect(-18, 6, 36, 56, 18), C.orange);
    paint(P('M0 70C-30 48 -84 66 -96 96C-66 104 -24 106 0 86C24 106 66 104 96 96C84 66 30 48 0 70Z'), C.brown);
    hat(0, -82, 1.62, Math.sin(t * 1.4) * 0.02);
  });
}
export function oven(x, y, s, { t = 0, hot = 1, open = 0 } = {}) {
  at(x, y, 0, s, () => {
    paint(rect(-250, -290, 500, 590, 26), C.teal);
    paint(rect(-250, -290, 500, 112, 26), C.night);
    for (let i = 0; i < 4; i++) {
      paint(disc(-168 + i * 112, -234, 30), C.cream);
      at(-168 + i * 112, -234, hot ? hash(i) * 5 : 0, 1, () => paint(rect(-4, -26, 8, 26, 4), C.brown));
    }
    paint(rect(-196, -132, 392, 330, 18), C.brown);
    if (hot) {
      paint(rect(-166, -60, 332, 224, 12), hash(Math.floor(t * 8)) > 0.5 ? C.red : C.orange);
      for (let i = 0; i < 3; i++) line(P(`M-166 ${-8 + i * 58}L166 ${-8 + i * 58}`), 7, C.brown);
    } else paint(rect(-166, -60, 332, 224, 12), C.night);
    at(0, -98, 0, 1, () => paint(rect(-140, -10, 280, 20, 10), C.mustard), 1 - open * 0.4);
    paint(rect(-196, 224, 392, 48, 10), C.night);
    for (const i of [-1, 1]) paint(rect(i * 200 - 22, 300, 44, 30, 4), C.brown);
  });
}
/** A looking glass: the old trick. */
export function lens(x, y, s, turn = 0) {
  at(x, y, turn, s, () => {
    line(P('M84 84L190 190'), 40, C.brown);
    line(disc(0, 0, 112), 26, C.red);
  });
}
export function rays(x, y, a, b, turn = 0, n = 16, r = 1300) {
  at(x, y, turn, 1, () => {
    paint(rect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4), a);
    for (let i = 0; i < n; i++) {
      const [p, q] = [(i / n) * Math.PI * 2, ((i + 0.5) / n) * Math.PI * 2];
      paint(P(`M0 0L${Math.cos(p) * r * 1.5} ${Math.sin(p) * r * 1.5}L${Math.cos(q) * r * 1.5} ${Math.sin(q) * r * 1.5}Z`), b);
    }
  });
}

/** Sixty-four numbers as sixty-four spots: red above nothing, teal below it, and the bigger the further. */
export function gist(values, x, y, s, { turn = 0, grown = 1, face = C.cream, frame = C.brown } = {}) {
  if (s <= 0.01) return;
  at(x, y, turn, s, () => {
    paint(rect(-122, -120, 250, 250, 10), [0, 0, 0, 0.3], { over: true });
    paint(rect(-126, -126, 252, 252, 10), frame);
    paint(rect(-118, -118, 236, 236, 6), face);
    values.forEach((v, i) => {
      const k = clamp(grown * 64 - i);
      const r = (2.5 + Math.min(1, Math.abs(v) / 1.25) * 11) * k;
      if (r > 0.3) paint(disc(-98 + (i % 8) * 28, -98 + Math.floor(i / 8) * 28, r), v > 0 ? C.red : C.teal);
    });
  });
}
