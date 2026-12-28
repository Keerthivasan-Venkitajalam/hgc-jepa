// What is on the table at every moment. Times come from lines.mjs.
import { at, C, clip, H, hash, imagine, line, paint, PLAIN, rect, TYPE, W, write } from './art.mjs';
import { CHANGES, GOAL, GUESSES } from './changes.mjs';
import { END, T } from './lines.mjs';
import { apple, card, clamp, cook, ease, flame, gist, lens, mix, network, oven, pie, pop, rays, slice, sway } from './props.mjs';

const P = (d) => new Path2D(d);
const sheet = (c) => paint(rect(-40, -40, W + 80, H + 80), c);
const say = (words, x, y, size, c, o = {}) => write(words, x, y, size, c, { face: PLAIN, weight: 500, ...o });

function title(t) {
  rays(W / 2, 620, C.mustard, C.orange, t * 0.05, 14);
  paint(P(`M-40 ${H + 40}L-40 860C300 800 1140 800 ${W + 40} 860L${W + 40} ${H + 40}Z`), C.teal);
  apple(W / 2, 730, 1.55 * pop(t, 0.35, 0.5), sway(t, 1, 2));
  const k = pop(t, 0.8, 0.5);
  at(W / 2, 330, 0, k, () => {
    write('A film about', 0, -30, 104, C.brown);
    write('guessing', 7, 137, 196, C.brown);
    write('guessing', 0, 130, 196, C.paper);
  });
  if (t > 1.7) say('in four colours', W / 2, 1000, 34, C.cream, { space: 1 });
}

const COLS = Array.from({ length: 7 }, (_, i) => 168 + i * 184);
function table(t) {
  sheet(C.cream);
  paint(P(`M-40 ${H + 40}L-40 842L${W + 40} 842L${W + 40} ${H + 40}Z`), C.teal);
  paint(rect(-40, 842, W + 80, 16), C.night);
  const cut = (i) => T.makes.from + 0.55 + i * 0.32;
  const gather = T.pairs.from - 0.25;
  const baked = (i) => (i === 0 ? T.pairs.from + 1.05 : T.seven.from + 0.02 + i * 0.075);
  const g = ease(t, gather, 0.6);
  const spots = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) spots.push([380 + i * 340 + (j - 1) * 92, 360 + (j === 1 ? 84 : -10), cut(i), (j - 1) * 0.5]);
  for (let i = 0; i < 5; i++) spots.push([320 + i * 200, 720, T.have.from + 1.3 + i * 0.13, (hash(i) - 0.5) * 0.4]);
  for (let i = 0; i < 3; i++) if (t < cut(i)) apple(380 + i * 340, 390, 1.2 * pop(t, T.have.from + 0.1 + i * 0.22) * (t > cut(i) - 0.12 ? 1.12 : 1), sway(t, i));
  spots.forEach(([x, y, from, turn], n) => {
    if (t < from) return;
    const pair = Math.floor(n / 2);
    if (t >= baked(pair)) return;
    const [gx, gy] = [COLS[pair], 668 + (n % 2) * 78];
    const hop = Math.sin(Math.PI * clamp((t - gather) / 0.6)) * (60 + hash(n) * 70);
    slice(mix(x, gx, g), mix(y, gy, g) - (g < 1 ? hop : 0), mix(0.92, 0.76, g) * pop(t, from, 0.3), mix(turn, 0, g) + sway(t, n));
  });
  COLS.forEach((x, i) => t >= baked(i) && pie(x, 792, 0.68 * pop(t, baked(i), 0.32), sway(t, i), { steam: t }));
  if (t > T.ask.from - 0.1 && t < T.seven.from) at(W / 2, 330, 0, pop(t, T.ask.from - 0.1), () => write('How many pies?', 0, 40, 138, C.red));
  if (t >= T.seven.from) at(W / 2, 330, 0, pop(t, T.seven.from + 0.1, 0.36), () => write('Seven', 0, 60, 236, C.red));
}

function wrote(t) {
  sheet(C.red);
  paint(P('M-40 -40L520 -40L-40 760Z'), C.jam);
  const k = ease(t, T.wrote.from - 0.2, 0.6);
  at(mix(1900, 720, k), 360, mix(0.3, -0.03, k) + sway(t, 3, 0.4), 1, () => {
    paint(rect(-482, -214, 976, 440, 12), [0, 0, 0, 0.35], { over: true });
    paint(rect(-490, -224, 976, 440, 12), C.cream);
    paint(rect(-490, -120, 976, 7), C.red);
    write('Apple pie', -436, -146, 64, C.red, { align: 'left' });
    say('x apples, y slices', 436, -150, 34, C.brown, { align: 'right' });
    const typed = Math.floor(clamp((t - T.wrote.from - 0.6) / 1.5) * 28);
    const one = 'a = (x * 3 + y) // 3';
    write(one.slice(0, typed), -436, 0, 66, C.brown, { face: TYPE, weight: 700, align: 'left' });
    write('return a'.slice(0, Math.max(0, typed - 20)), -436, 112, 66, C.brown, { face: TYPE, weight: 700, align: 'left' });
  });
  if (t >= T.four.from) {
    for (let i = 0; i < 4; i++) pie(196 + i * 226, 850, 0.86 * pop(t, T.four.from + 0.35 + i * 0.1, 0.32), sway(t, i));
    at(1220, 850, -0.1, pop(t, T.four.from + 0.3, 0.4), () => {
      write('4', 0, 96, 300, C.cream);
    });
  }
}

/** Imagined, in dots small enough for the sixty-four spots. */
const dotted = (draw) => imagine(draw, 0.15);
const RIGHT = 'a = (x * 3 + y) // 3';
/** The piece of a changed line that is new, with its neighbours: what fits on a small card. */
const PIECES = CHANGES.map((c) => {
  if (!c.line) return 'cut it';
  if (c.line.startsWith('return')) return c.line;
  const bare = (w) => w.replace(/[()]/g, '');
  const [was, now] = [RIGHT.split(' '), c.line.split(' ')];
  const i = now.findIndex((w, k) => bare(w) !== bare(was[k] ?? ''));
  const op = i % 2 ? i : i - 1;
  return [now[op - 1], now[op], now[op + 1]].filter(Boolean).map(bare).join(' ').replace(/^= /, '');
});

function forty(t) {
  sheet(C.teal);
  const up = ease(t, T.forty.from - 0.35, 0.5);
  at(W / 2, mix(520, 142, up), mix(-0.02, 0, up), mix(1.22, 0.86, up), () => {
    card(0, 0, 940, 190, RIGHT, { size: 66 });
  });
  if (t < T.forty.from - 0.2) {
    // Somewhere in here.
    const spots = [-280, -30, 160, 330];
    const k = clamp((t - T.wrong.from - 0.3) / 1.9) * 2.999;
    const i = Math.floor(k);
    lens(W / 2 + 1.22 * mix(spots[i], spots[i + 1], ease(k - i, 0.45, 0.5)), 528, 0.82 * pop(t, T.wrong.from + 0.1), 0.1);
  }
  const only = pop(t, T.one.from + 0.5, 0.35);
  CHANGES.forEach((c, i) => {
    const [x, y] = [138 + (c.came % 8) * 166, 336 + Math.floor(c.came / 8) * 150];
    const k = pop(t, T.forty.from + 0.1 + c.came * 0.042, 0.3);
    const hit = c.fixes && only > 0;
    if (!hit) card(x, y, 148, 112, PIECES[i], { size: 25, s: k, turn: sway(t, c.came), face: only > 0 ? C.mist : C.cream });
  });
  const c = CHANGES.findIndex((q) => q.fixes);
  if (only > 0) card(138 + (CHANGES[c].came % 8) * 166 - 40 * only, 336 + Math.floor(CHANGES[c].came / 8) * 150, 148, 112, PIECES[c], { size: 25, s: 1 + only * 0.75, turn: -0.05, face: C.mustard });
}

function bake(t) {
  sheet(C.mustard);
  paint(P(`M-40 ${H + 40}L-40 900L${W + 40} 900L${W + 40} ${H + 40}Z`), C.orange);
  const from = T.bake.from + 0.1;
  const n = Math.min(40, Math.floor(clamp((t - from) / 3.1) * 40) + 1);
  oven(1010, 560, 1.15, { t });
  for (let i = 0; i < 5; i++) {
    const age = (t * 0.6 + i * 0.2) % 1;
    paint(new Path2D(`M${1040 + i * 44 - age * 90} ${210 - age * 250}m-60 0a60 60 0 1 0 120 0a60 60 0 1 0 -120 0`), C.grey, { over: true });
  }
  for (let i = 0; i < 40; i++) {
    const at0 = from + (i / 40) * 3.1;
    const k = (t - at0) / 0.55;
    if (k > 0 && k < 1) card(mix(690, 1000, k), mix(850, 560, k) - Math.sin(k * Math.PI) * 130, 190, 120, PIECES[i], { size: 28, turn: (k - 0.5) * 0.8, s: 1 - k * 0.35 });
  }
  at(300, 560, 0, 1 + 0.05 * hash(n), () => write(String(n), 0, 90, 310, C.brown));
  say(n === 1 ? 'pie' : 'pies', 300, 740, 64, C.brown);
}

function dream(t) {
  sheet(C.teal);
  const deep = t > T.imagine.from + 1;
  paint(P(`M-40 ${H + 40}L-40 940C300 890 700 890 ${W + 40} 960L${W + 40} ${H + 40}Z`), C.night);
  cook(400, 560, 1.12, { t, look: deep ? [0.9, -0.9] : [0.5, 1] });
  card(720, 830, 470, 230, RIGHT, { size: 34, turn: 0.07 + sway(t, 2), s: pop(t, T.cook.from + 0.9) });
  const b = T.imagine.from + 1.05;
  paint(new Path2D(`M640 400m-22 0a22 22 0 1 0 44 0a22 22 0 1 0 -44 0`), t > b ? C.cream : C.teal);
  if (t > b + 0.12) paint(new Path2D(`M706 340m-34 0a34 34 0 1 0 68 0a34 34 0 1 0 -68 0`), C.cream);
  at(1040, 300, sway(t, 9, 0.5), pop(t, b + 0.24, 0.5), () => {
    paint(P('M-280 40C-340 -60 -240 -170 -140 -140C-90 -230 70 -230 120 -150C230 -190 330 -80 270 20C330 120 210 210 110 170C40 230 -90 230 -140 170C-240 210 -320 130 -280 40Z'), C.cream);
    imagine(() => pie(0, 10, 1.5, 0, { steam: t }));
  });
}

const STEPS = ['n % 2', 'x + y', 's * 2', 'i < n', 'a - b', 'x // 5', 'y == 0', 't + i', 'b * b', 'n - 1'];
function named(t) {
  sheet(C.red);
  paint(P(`M${W + 40} -40L900 -40L${W + 40} 720Z`), C.jam);
  const m = ease(t, T.watched.from - 0.3, 0.6);
  const run = Math.max(0, t - T.watched.from + 0.1);
  if (m > 0)
    for (let i = 0; i < 64; i++) {
      const x = W + 300 + i * 300 - run * run * 520 - run * 700;
      if (x > -200 && x < W + 200) {
        card(x, 236, 262, 196, STEPS[i % 10], { size: 46, turn: (hash(i) - 0.5) * 0.12 });
      }
    }
  network(W / 2, mix(500, 660, m), mix(1.95, 1.35, m) * pop(t, T.name.from - 0.35, 0.5), { t, dress: ease(t, T.name.from + 0.15, 0.4), look: m > 0.5 ? [Math.sin(t * 9) * 0.9, -0.9] : [0, 0.1], thinking: m > 0.5, turn: sway(t, 4), spark: C.paper });
  if (m < 1) at(W / 2, 930 + m * 300, 0, pop(t, T.name.from + 0.5, 0.4), () => write('H-GC-JEPA', 0, 40, 168, C.paper));
  if (m > 0.3) {
    const n = Math.round((clamp(run / 3.7) ** 2 * 3000) / 10) * 10;
    at(W / 2, 960, 0, ease(t, T.watched.from, 0.4), () => {
      write(n.toLocaleString('en'), -30, 40, 150, C.paper, { align: 'right' });
      say('programs, watched', 10, 36, 58, C.paper, { align: 'left' });
    });
  }
}

const NAME = ['Joint', 'embedding', 'predictive', 'architecture'];
const SAID = [1.33, 1.71, 2.33, 2.87];
function stands(t) {
  sheet(C.mustard);
  const k = ease(t, T.simple.from - 0.1, 0.7);
  at(mix(170, 170, k), mix(0, 260, k), 0, mix(1, 0.52, k), () => {
    NAME.forEach((w, i) => {
      const s = pop(t, T.stands.from + SAID[i], 0.32);
      at(0, 258 + i * 212, 0, s, () => {
        write(w, 0, 40, 176, C.brown, { align: 'left' });
        write(w[0], 0, 40, 176, C.red, { align: 'left' });
      });
    });
  });
  if (k > 0.2) apple(1060, 560, 2.1 * pop(t, T.simple.from + 0.9), sway(t, 5));
}

function crumb(t) {
  sheet(C.cream);
  const clear = T.crumb.from + 1.95;
  const n = Math.floor(clamp((t - T.crumb.from + 0.2) / 1.2) * 260);
  for (let i = 0; i < n; i++) {
    const a = hash(i) * 6.283;
    const r = 90 + Math.sqrt(hash(i + 0.5)) * 640;
    const go = ease(t, clear + hash(i + 7) * 0.25, 0.45);
    const [x, y] = [W / 2 + Math.cos(a) * r * (1 + go * 1.6), 560 + Math.sin(a) * r * 0.74 * (1 + go * 1.6)];
    if (go < 1) at(x, y, hash(i) * 6, 1, () => paint(P('M-9 -5L4 -9L10 3L-2 9Z'), i % 3 ? C.crust : C.brown));
  }
  // A pencil line to every crumb: what guessing all of it would mean.
  if (t < clear)
    for (let i = 0; i < Math.min(n, 60); i++) {
      const a = hash(i) * 6.283;
      const r = 90 + Math.sqrt(hash(i + 0.5)) * 640;
      line(P(`M${W / 2} 560L${W / 2 + Math.cos(a) * r} ${560 + Math.sin(a) * r * 0.74}`), 1.6, C.grey);
    }
  pie(W / 2, 590, mix(1.1, 3.1, pop(t, clear + 0.1, 0.5)), sway(t, 3, 0.5), { steam: t > clear + 0.5 ? t : -1 });
}

function boil(t) {
  sheet(C.teal);
  paint(P(`M-40 ${H + 40}L-40 900L${W + 40} 900L${W + 40} ${H + 40}Z`), C.night);
  const words = ['x = 3', 'y = 5', 'x * 3', '9', '9 + 5', '14', '14 // 2', 'a = 7', 'return 7'];
  const pour = T.gist.from + 0.5;
  words.forEach((w, i) => {
    const on = T.trail.from + 0.4 + i * 0.32;
    const gone = ease(t, pour + i * 0.13, 0.5);
    const [x, y] = [166 + i * 139, 230 + (i % 2) * 190 + Math.sin(i * 1.3) * 22];
    if (gone < 1) card(mix(x, 440, gone), mix(y, 640, gone) - Math.sin(gone * Math.PI) * 120, 236, 140, w, { size: 38, s: pop(t, on, 0.3) * (1 - gone * 0.6), turn: sway(t, i) + (hash(i) - 0.5) * 0.14 + gone * 2 });
  });
  const p = pop(t, T.gist.from - 0.2, 0.45);
  at(440, 760, sway(t, 1, t > pour ? 3 : 0.4), p, () => {
    for (const i of [-1, 1]) line(P(`M${i * 196} -30C${i * 262} -34 ${i * 262} 30 ${i * 190} 34`), 20, C.brown);
    paint(P('M-210 -92L210 -92L188 130C186 156 168 166 140 166L-140 166C-168 166 -186 156 -188 130Z'), C.red);
    paint(rect(-224, -112, 448, 36, 14), C.brown);
  });
  if (t > pour)
    for (let i = 0; i < 6; i++) {
      const age = (t * 0.9 + i / 6) % 1;
      const r = 16 + age * 34;
      paint(new Path2D(`M${330 + i * 44 + r} ${620 - age * 190}a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0`), [0.2, 0, 0, 0.2], { over: false });
    }
  const born = T.gist.from + 1.9;
  gist(GOAL, 1050, 610, 1.62 * pop(t, born, 0.45), { grown: clamp((t - born - 0.1) / 1.2), turn: 0.03 + sway(t, 8, 0.6) });
  if (t > T.gist.from + 2.6) say('64 numbers', 1050, 880, 56, C.cream);
}

const NUDGE = GUESSES[1];
function practise(t) {
  sheet(C.red);
  const g = T.guess.from;
  const c = T.check.from;
  const many = T.times.from;
  const up = ease(t, many - 0.2, 0.5);
  card(270, 280 - 60 * up, 440, 240, RIGHT, { size: 33, s: pop(t, g + 0.1), turn: -0.03 + sway(t, 1) });
  card(270, 590 - 80 * up, 310, 196, PIECES[1], { size: 46, s: pop(t, g + 1.5), turn: 0.04 + sway(t, 2), face: C.mustard });
  const back = t > c + 2.5 && t < c + 3.4 ? Math.sin((t - c - 2.5) * 30) * 0.1 : 0;
  network(720, 500 - 70 * up, 1.35, { t, look: t < g + 1.5 ? [-1, -0.8] : t < g + 2.9 ? [-1, 0.5] : [1, 0.1], thinking: t > g + 2.8, turn: sway(t, 3) + back, spark: C.paper });
  // The guess is made of dots, until something has really run.
  const at0 = g + 3.1;
  const meet = ease(t, c + 0.8, 0.6);
  const learn = ease(t, c + 2.5, 0.8);
  dotted(() => gist(NUDGE.map((v, i) => mix(v + (hash(i) - 0.5) * 1.5, v, learn)), 1170, mix(420, 250, meet), mix(1.3, 1.12, meet) * pop(t, at0), { turn: -0.04 * (1 - meet) + sway(t, 4) }));
  if (t > c - 0.1) {
    oven(1170, 1330 - 330 * pop(t, c - 0.1, 0.4) + meet * 460, 0.8, { t });
    gist(GOAL, 1170, mix(860, 560, meet), 1.12 * pop(t, c + 0.5), { turn: 0.03 * meet + sway(t, 5) });
  }
  if (t > many - 0.1) {
    const k = ease(t, many - 0.1, 0.5);
    at(480, 900, 0, k, () => {
      const n = Math.round((clamp((t - many) / 1.5) ** 2 * 24000) / 100) * 100;
      write(n.toLocaleString('en'), 0, 50, 190, C.paper);
      if (t > many + 2.2) at(440, 26, 0.08, pop(t, many + 2.2, 0.3), () => write('× 10', 0, 24, 110, C.mustard));
    });
  }
}

function why(t) {
  sheet(C.mustard);
  const s = T.crumbs.from;
  if (t < s + 0.1) at(W / 2, 540, 0, pop(t, T.why.from - 0.15), () => write('Why?', 0, 100, 400, C.red));
  else {
    // A sieve: crumbs fall through it, a pie does not.
    for (let i = 0; i < 90; i++) {
      const y = -60 - hash(i) * 900 + (t - s) * (820 + hash(i + 3) * 240);
      if (y < H + 40) at(260 + hash(i + 1) * 920, y, t * 4 + i, 1, () => paint(P('M-11 -6L5 -11L12 4L-3 11Z'), i % 3 ? C.crust : C.brown));
    }
    const drop = clamp((t - s - 0.5) / 0.55);
    pie(W / 2, mix(-200, 560, drop * drop) - (drop === 1 ? Math.abs(Math.sin((t - s) * 9)) * 30 * Math.max(0, 1 - (t - s - 1.05) * 2) : 0), 2.1, sway(t, 1));
    at(W / 2, 700, 0, pop(t, s + 0.05, 0.3), () => {
      line(P('M-520 0L520 0'), 18, C.brown, { dash: [30, 26], cap: 'butt' });
      paint(P('M-560 -60L-520 -60L-500 40L-540 40Z'), C.brown);
      paint(P('M560 -60L520 -60L500 40L540 40Z'), C.brown);
      line(P('M540 -20L760 -80'), 30, C.brown);
    });
  }
}

/** How far each guess is from the goal, as the network measured it, stretched so that near ones can be told apart. */
const near = (i) => CHANGES[i].far;
function beside(t) {
  sheet(C.cream);
  const s = T.same.from;
  const c = T.closest.from;
  if (t > s + 1.35) say('a real run', 380, 170, 50, C.brown);
  gist(GOAL, 380, 400, 1.5 * pop(t, s + 1.45), { turn: sway(t, 1) });
  const slide = ease(t, c + 0.2, 0.7);
  if (t > s + 0.7 && slide < 0.1) say('a guess', 1060, 170, 50, C.brown);
  if (slide > 0.9) say('three guesses', 915, 598, 50, C.brown);
  for (let i = 0; i < 3; i++) {
    const n = [1, 7, 0][i];
    const values = n === 7 ? GUESSES[4] : GUESSES[n];
    const [x0, y0] = [1060, 400];
    const x = mix(x0, 330 + i * 390, slide);
    const y = mix(y0, 800, slide);
    if (i === 0 || slide > 0.02) dotted(() => gist(values, x, y, mix(1.5, 1.12, slide) * (i ? 1 : pop(t, s + 0.8)), { turn: sway(t, 2 + i) }));
  }
  if (t > c + 3.1) {
    at(330 + 2 * 390, 800, 0, pop(t, c + 3.1, 0.35), () => line(rect(-165, -165, 330, 330, 26), 16, C.red));
    say('closest', 1110, 1016, 46, C.red);
  }
}

const ROWS = [0, 1, 2, 3, 4];
const CAME = [...ROWS].sort((a, b) => CHANGES[a].came - CHANGES[b].came);
function queue(t) {
  sheet(C.teal);
  const s = T.show.from;
  const p = T.pictures.from;
  const l = T.lines.from;
  if (t < T.nothing.from - 0.15) {
    gist(GOAL, 250, 300, 1.2 * pop(t, s + 0.4), { turn: sway(t, 1) });
    if (t > s + 0.5) say('the run you wanted', 250, 512, 40, C.cream);
    network(250, 800, 0.98, { t, look: t < p ? [0, -1] : [1, -0.2], thinking: t > p, turn: sway(t, 2) });
    for (const i of ROWS) {
      const k = pop(t, p + 0.1 + CAME.indexOf(i) * 0.24, 0.32);
      const go = ease(t, l + 0.5 + i * 0.1, 0.5);
      const y = mix(148 + CAME.indexOf(i) * 196, 148 + i * 196, go);
      const x = 860 + Math.sin(go * Math.PI) * (i % 2 ? 60 : -60);
      card(x - 60, y, 400, 122, CHANGES[i].line, { size: 27, s: k, turn: sway(t, i + 3, 0.6) });
      dotted(() => gist(GUESSES[i], x + 260, y, 0.68 * k, { turn: sway(t, i + 9) }));
      if (go > 0.6) at(x + 440, y, 0, pop(t, l + 0.95 + i * 0.1, 0.3), () => write(String(i + 1), 0, 34, 104, i ? C.cream : C.mustard));
    }
  } else {
    sheet(C.mustard);
    paint(P(`M-40 ${H + 40}L-40 900L${W + 40} 900L${W + 40} ${H + 40}Z`), C.orange);
    oven(W / 2, 540, 1.35, { t, hot: 0 });
    at(W / 2, 612, -0.06 + sway(t, 1), pop(t, T.nothing.from + 0.35, 0.35), () => {
      line(P('M-120 -70L0 -150L120 -70'), 6, C.cream);
      paint(rect(-190, -78, 380, 150, 10), C.cream);
      write('not yet', 0, 28, 88, C.red);
    });
  }
}

function fire(t) {
  sheet(C.night);
  const b = T.back.from + 0.05;
  const lit = T.burn.from + 0.35;
  CHANGES.forEach((c, i) => {
    const cell = (n) => [142 + (n % 10) * 128.5, 226 + Math.floor(n / 10) * 226];
    const g = ease(t, b + (i / 40) * 0.5, 0.7);
    const [[x0, y0], [x1, y1]] = [cell(c.came), cell(i)];
    const hot = c.crashes && t > lit + hash(i) * 1.1;
    card(mix(x0, x1, g), mix(y0, y1, g) - Math.sin(g * Math.PI) * 40, 116, 98, PIECES[i], { size: 19, turn: sway(t, i, 0.7), face: hot ? C.peach : C.cream, burning: hot ? t + i : -1, s: pop(t, T.burn.from - 0.5 + c.came * 0.008, 0.3) });
  });
}

function tries(t) {
  const won = t > T.pies.from;
  rays(W / 2, 700, won ? C.orange : C.mustard, C.mustard, won ? t * 0.25 : 0, 18);
  const two = T.second.from - 0.15;
  const f = T.first.from;
  const label = (w, from) => at(W / 2, 150, 0, pop(t, from), () => write(w, 0, 40, 112, C.brown));
  if (t < two) {
    label('First guess', f - 0.1);
    card(W / 2, 390, 820, 250, CHANGES[0].line, { size: 58, s: pop(t, f + 0.05), turn: 0.02 + sway(t, 1, 0.5), mark: '-' });
    pie(W / 2, 770, 1.5 * pop(t, f + 0.95), sway(t, 2), { steam: t });
    if (t > f + 2.05) at(1130, 780, 0.12, pop(t, f + 2.05, 0.3), () => write('No.', 0, 60, 230, C.red));
  } else {
    if (!won) label('Second guess', two);
    else at(W / 2, 150, 0, pop(t, T.pies.from, 0.4), () => {
      write('Seven pies', 7, 63, 176, C.brown);
      write('Seven pies', 0, 56, 176, C.paper);
    });
    card(W / 2, 390, 820, 250, CHANGES[1].line, { size: 58, s: pop(t, two + 0.1), turn: -0.02 + sway(t, 1, 0.5), mark: t > T.second.from + 1.4 ? '2' : '' });
    if (won)
      for (let i = 0; i < 7; i++) {
        const top = i < 4;
        const x = top ? 270 + i * 300 : 420 + (i - 4) * 300;
        pie(x, (top ? 680 : 900) - Math.abs(Math.sin((t - T.pies.from) * 5 + i)) * 10, 1.06 * pop(t, T.pies.from + 0.05 + i * 0.07, 0.35), sway(t, i), { steam: t + i });
      }
  }
}

function luck(t) {
  sheet(C.red);
  const s = T.luck.from;
  say('imagining first', 130, 170, 52, C.paper, { align: 'left' });
  for (let i = 0; i < 2; i++) card(206 + i * 170, 300, 150, 116, PIECES[i], { size: 25, s: pop(t, s - 0.2 + i * 0.12), face: i ? C.mustard : C.cream, turn: sway(t, i) });
  write('2', 1240, 350, 190, C.mustard);
  paint(rect(130, 440, W - 260, 5), C.paper);
  say('blind luck', 130, 540, 52, C.paper, { align: 'left' });
  const n = Math.min(20, Math.floor(clamp((t - s - 0.1) / 1.9) * 20) + 1);
  for (let i = 0; i < n; i++) card(196 + (i % 7) * 128, 640 + Math.floor(i / 7) * 138, 116, 108, PIECES[(i * 7 + 5) % 40 === 1 ? 9 : (i * 7 + 5) % 40], { size: 18, s: pop(t, s + 0.1 + (i / 20) * 1.9, 0.25), turn: (hash(i) - 0.5) * 0.12 });
  write(String(n), 1236, 830, 226, C.mustard);
  if (n === 20) say('about', 1240, 590, 46, C.paper);
}

function always(t) {
  sheet(C.night);
  const s = T.always.from;
  for (let i = 0; i < 100; i++) {
    const [x, y] = [118 + (i % 10) * 82, 142 + Math.floor(i / 10) * 88];
    const good = [13, 37, 52, 78, 94].includes(i);
    const k = pop(t, s - 0.2 + (i % 10) * 0.03 + Math.floor(i / 10) * 0.05, 0.3);
    if (good && t > s + 1.6) pie(x, y, 0.33 * k, sway(t, i));
    else at(x, y, sway(t, i, 2), k, () => {
      line(P('M-17 -17L17 17M17 -17L-17 17'), 9, C.teal);
      if (good || t < s + 1.6) paint(new Path2D('M-24 0a24 24 0 1 0 48 0a24 24 0 1 0 -48 0'), C.cream);
    });
  }
  if (t > s + 1.6) at(1170, 480, 0, pop(t, s + 1.6), () => {
    write('5', 0, 40, 330, C.mustard);
    say('first guesses', 0, 130, 54, C.cream);
    say('in 100 work', 0, 196, 54, C.cream);
  });
}

function trick(t) {
  sheet(C.mustard);
  const s = T.trick.from;
  at(520, 520, -0.02 + sway(t, 1, 0.4), pop(t, s - 0.25), () => {
    paint(rect(-372, -330, 760, 680, 12), [0, 0, 0, 0.3], { over: true });
    paint(rect(-380, -340, 760, 680, 12), C.cream);
    ['if n < 2:', '  return n', 's = 0', 'for i in range(n):', '  s = s + i * 3', 'return s'].forEach((w, i) => {
      if (i === 4 && t > s + 2.4) paint(rect(-350, -262 + i * 104 - 46, 700, 74, 8), C.red);
      write(w, -330, -254 + i * 104, 46, i === 4 && t > s + 2.4 ? C.paper : C.brown, { face: TYPE, weight: 700, align: 'left' });
    });
  });
  const k = clamp((t - s) / 2.4);
  lens(k < 1 ? mix(330, 520, Math.sin(k * 9) * 0.5 + 0.5) : mix(420, 800, ease(t, s + 2.4, 0.5)), mix(260, 690, k), 1.02 * pop(t, s), 0);
  if (t > s + 3) at(1130, 470, 0, pop(t, s + 3), () => {
    say('within ten tries', 0, -210, 46, C.brown);
    write('43', 0, 0, 230, C.red);
    say('the old trick', 0, 62, 46, C.brown);
    write('39', 0, 270, 170, C.brown);
    say('the network', 0, 330, 46, C.brown);
  });
}

function both(t) {
  sheet(C.red);
  const s = T.both.from;
  const k = ease(t, s - 0.1, 0.8);
  rays(W / 2, 600, C.teal, C.night, t * 0.1, 14);
  network(mix(W + 400, 760, k), 650, 1.95, { t, look: [-0.7, 0.1], turn: sway(t, 1), thinking: k === 1 });
  // It looks through the glass.
  lens(mix(-500, 694, k), 471, 0.95, 2.2 + sway(t, 2));
}

function result(t) {
  sheet(C.cream);
  const s = T.real.from;
  const fill = s + 5.6;
  const n = Math.floor(clamp((t - fill) / 1.4) * 53);
  const old = T.alone.from;
  const bad = T.apart.from + 0.5;
  for (let i = 0; i < 100; i++) {
    const [x, y] = [104 + (i % 10) * 84, 150 + Math.floor(i / 10) * 86];
    const k = pop(t, s - 0.2 + i * 0.006, 0.3);
    if (i >= n) at(x, y, 0, k, () => paint(P('M-30 4L30 4L23 17C10 20 -10 20 -23 17Z'), C.grey));
    else {
      // Fifteen of the fifty-three do not hold on other inputs.
      const breaks = (i * 7 + 3) % 53 < 15 && t > bad + hash(i) * 1.2;
      const extra = i >= 43 && t > old + 0.6;
      if (breaks) {
        at(x - 10, y + 5, -0.5, 1, () => paint(P('M-24 0C-20 -22 -4 -24 4 -18L-2 4Z'), C.ash));
        at(x + 14, y + 9, 0.6, 1, () => paint(P('M-14 -4L12 -14C22 -8 24 2 22 6L-8 8Z'), C.ash));
      } else pie(x, y - (extra && t < bad ? 8 + Math.sin(t * 9 + i) * 5 : 0), 0.305, sway(t, i));
    }
  }
  if (t < fill) {
    at(1165, 420, 0, pop(t, s + 0.2), () => write('833', 0, 40, 220, C.red));
    if (t > s + 1.6) say('real mistakes', 1165, 530, 50, C.brown);
    if (t > s + 2.7) say('one change from right', 1165, 600, 40, C.brown);
  } else {
    write(String(n), 1165, 330, 260, C.red);
    say('together', 1165, 396, 50, C.brown);
    if (t > old) at(1165, 600, 0, pop(t, old + 0.9, 0.35), () => {
      write('43', 0, 40, 190, C.brown);
      say('the old trick alone', 0, 104, 46, C.brown);
    });
    if (t > bad) at(1165, 860, 0, pop(t, bad), () => {
      say('more than 1 in 4', 0, 0, 46, C.red);
      say('fail on other numbers', 0, 54, 42, C.brown);
    });
  }
  say('fixed within ten tries, out of 100', 104, 1010, 38, C.brown, { align: 'left' });
}

function small(t) {
  sheet(C.teal);
  paint(P(`M-40 ${H + 40}L-40 880L${W + 40} 880L${W + 40} ${H + 40}Z`), C.night);
  const k = ease(t, T.taste.from - 0.1, 0.7);
  pie(mix(1900, 960, k), 660, 3, sway(t, 1, 0.3), { steam: t });
  apple(mix(960, -500, k), 640, 2.7, sway(t, 2, 0.4));
  const lean = ease(t, T.taste.from + 1.2, 0.6);
  network(mix(310, 400, lean), 792, 0.66, { t, look: [1, -0.5], turn: lean * 0.12 + sway(t, 3) });
}

function last(t) {
  rays(W / 2, 700, C.mustard, C.orange, t * 0.05, 14);
  paint(P(`M-40 ${H + 40}L-40 810C300 750 1140 750 ${W + 40} 810L${W + 40} ${H + 40}Z`), C.red);
  at(W / 2, 180, 0, pop(t, T.yours.from - 0.15), () => {
    for (const [d, c] of [
      [6, C.brown],
      [0, C.paper],
    ]) {
      write('Have a guess', d, d, 146, c);
      write('yourself', d, 142 + d, 146, c);
    }
  });
  network(450, 688, 0.76 * pop(t, T.yours.from + 0.2), { t, look: [0.8, 0.3], turn: sway(t, 1), body: C.teal });
  pie(900, 704, 1.35 * pop(t, T.yours.from + 0.35), sway(t, 2), { steam: t });
  const b = T.browser.from;
  if (t > b) {
    at(W / 2, 890, 0, pop(t, b), () => write('H-GC-JEPA', 0, 26, 96, C.paper));
    say('keerthivasan-venkitajalam.github.io/hgc-jepa', W / 2, 976, 42, C.paper);
    say('voice by elevenlabs.io', W / 2, 1030, 24, C.paper);
  }
}

const CUE = (id, by = 0.35) => T[id].from - by;
const SCENES = [
  [0, title],
  [CUE('have'), table],
  [CUE('wrote', 0.4), wrote],
  [CUE('wrong'), forty],
  [CUE('bake'), bake],
  [CUE('cook'), dream],
  [CUE('name', 0.45), named],
  [CUE('stands'), stands],
  [CUE('crumb'), crumb],
  [CUE('trail'), boil],
  [CUE('practise'), practise],
  [CUE('why'), why],
  [CUE('same', 0.3), beside],
  [CUE('show'), queue],
  [CUE('burn', 0.55), fire],
  [CUE('first'), tries],
  [CUE('luck', 0.45), luck],
  [CUE('always', 0.4), always],
  [CUE('trick'), trick],
  [CUE('both'), both],
  [CUE('real'), result],
  [CUE('small', 0.4), small],
  [CUE('yours', 0.45), last],
];
const WIPE = 0.42;
/** What people see before they press play. */
export function thumbnail() {
  rays(W / 2, 620, C.mustard, C.orange, 0.1, 14);
  paint(P(`M-40 ${H + 40}L-40 800C300 740 1140 740 ${W + 40} 800L${W + 40} ${H + 40}Z`), C.teal);
  const big = (words, y, size) => {
    write(words, W / 2 + 7, y + 7, size, C.brown);
    write(words, W / 2, y, size, C.paper);
  };
  big('One thing in this', 176, 128);
  big('recipe is wrong', 316, 128);
  network(280, 640, 1.12, { look: [0.9, 0.1], turn: -0.04, body: C.teal });
  card(900, 560, 840, 290, RIGHT, { turn: 0.025, size: 60 });
  at(900, 560, 0.025, 1, () => {
    write('Apple pie', -390, -98, 40, C.red, { align: 'left' });
    say('x apples, y slices', 390, -100, 32, C.brown, { align: 'right' });
  });
  say('An apple makes three slices. Two slices make a pie.', W / 2, 884, 52, C.paper);
  say('Find it before the network does:', W / 2, 966, 40, C.cream);
  say('keerthivasan-venkitajalam.github.io/hgc-jepa', W / 2, 1026, 44, C.cream);
}

export function paintAt(t) {
  let i = SCENES.length - 1;
  while (SCENES[i][0] > t) i--;
  const k = clamp((t - SCENES[i][0]) / WIPE);
  if (i && k < 1) {
    SCENES[i - 1][1](t);
    // The next sheet is pushed in from one side after the other, with a slanted, hand-cut edge.
    const e = 1 - (1 - k) ** 2;
    const x = mix(-90, W + 90, e);
    const edge = P(i % 2 ? `M-60 -60L${x + 50} -60L${x - 40} ${H + 60}L-60 ${H + 60}Z` : `M${W + 60} -60L${W - x - 50} -60L${W - x + 40} ${H + 60}L${W + 60} ${H + 60}Z`);
    paint(edge, C.brown);
    clip(edge, () => SCENES[i][1](t));
  } else SCENES[i][1](t);
  const shut = clamp((t - (END - 1.1)) / 0.8);
  if (shut > 0) {
    const r = 960 * (1 - shut) ** 1.4;
    const lid = new Path2D(`M-60 -60L${W + 60} -60L${W + 60} ${H + 60}L-60 ${H + 60}Z`);
    if (r > 1) lid.addPath(new Path2D(`M${900 + r} 690a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0Z`));
    paint(lid, C.brown);
  }
}
