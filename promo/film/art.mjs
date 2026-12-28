// Four inks on cheap paper. Everything is painted as amounts of ink, plate by plate, and printed one plate over
// the other, a little out of register. Solid ink is real. Dots are imagined.
export const W = 1440;
export const H = 1080;
const INKS = [
  [236, 174, 44], // mustard
  [221, 74, 38], // tomato
  [24, 104, 110], // teal
  [44, 29, 22], // brown
];
/** Colours, as [mustard, tomato, teal, brown]. */
export const C = {
  paper: [0, 0, 0, 0],
  cream: [0.2, 0, 0, 0],
  mustard: [1, 0, 0, 0],
  flesh: [0.3, 0, 0, 0],
  peach: [0.42, 0.2, 0, 0],
  crust: [1, 0.3, 0, 0],
  orange: [1, 0.55, 0, 0],
  red: [0, 1, 0, 0],
  jam: [1, 1, 0, 0.1],
  green: [1, 0, 0.9, 0],
  teal: [0, 0, 1, 0],
  mist: [0, 0, 0.2, 0],
  night: [0, 0, 1, 0.45],
  brown: [0, 0, 0, 1],
  ash: [0.3, 0.2, 0, 0.72],
  grey: [0, 0, 0, 0.35],
};
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const plates = INKS.map(() => canvas(W, H).getContext('2d'));
const tinted = canvas(W, H).getContext('2d');
let seed = 7;
export const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
/** The same number for the same question. */
export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Dot patterns: one screen angle for each plate, so that dots of two inks make a rosette and not a mess.
const ANGLE = [0, 0.26, 1.31, 0.785];
const dots = new Map();
function screen(ctx, plate, amount) {
  const k = `${plate}:${Math.round(amount * 20)}`;
  if (!dots.has(k)) {
    const c = canvas(48, 48);
    const g = c.getContext('2d');
    const r = 24 * Math.sqrt(Math.min(1, amount) / Math.PI) * 1.02;
    for (const [x, y] of [
      [0, 0],
      [48, 0],
      [0, 48],
      [48, 48],
      [24, 24],
    ]) {
      g.beginPath();
      g.arc(x, y, r / Math.SQRT2 * 1.41, 0, 7);
      g.fill();
    }
    dots.set(k, ctx.createPattern(c, 'repeat'));
  }
  const p = dots.get(k);
  const now = ctx.getTransform();
  p.setTransform(now.inverse().multiply(new DOMMatrix().rotate((ANGLE[plate] * 180) / Math.PI).scale(fine)));
  return p;
}

const all = (f) => plates.forEach(f);
/** Everything painted between these two is moved, turned and scaled together. */
export function at(x, y, turn, scale, draw, sy = scale) {
  all((g) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.scale(scale, sy);
  });
  draw();
  all((g) => g.restore());
}
export function clip(path, draw) {
  all((g) => {
    g.save();
    g.clip(path);
  });
  draw();
  all((g) => g.restore());
}
let imagined = false;
let fine = 0.27;
/** Whatever is painted inside is imagined: dots, not solid ink. */
export function imagine(draw, dot = 0.27) {
  const was = [imagined, fine];
  imagined = true;
  fine = dot;
  draw();
  [imagined, fine] = was;
}
const ink = (g, i, amount, use) => {
  g.globalCompositeOperation = 'source-over';
  if (imagined) {
    const s = screen(g, i, amount * 0.62);
    g.fillStyle = s;
    g.strokeStyle = s;
  } else {
    g.globalAlpha = amount;
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
  }
  use(g);
  g.globalAlpha = 1;
};
const lay = (use, mix, over) =>
  all((g, i) => {
    if (!over) {
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      g.strokeStyle = '#000';
      use(g);
    }
    if (mix[i]) ink(g, i, mix[i], use);
  });
/** Paints a shape. It covers what is under it, unless `over`: then its inks land on top of the others. */
export const paint = (path, mix, { over = false } = {}) => lay((g) => g.fill(path), mix, over);
export const line = (path, width, mix, { over = false, dash = [], cap = 'round' } = {}) =>
  lay(
    (g) => {
      g.lineWidth = width;
      g.lineCap = cap;
      g.lineJoin = 'round';
      g.setLineDash(dash);
      g.stroke(path);
    },
    mix,
    over,
  );
export const FAT = 'Caprasimo';
export const PLAIN = 'Jost';
export const TYPE = 'Courier Prime';
export function write(words, x, y, size, mix, { face = FAT, align = 'center', weight = 400, over = false, space = 0 } = {}) {
  lay(
    (g) => {
      g.font = `${weight} ${size}px "${face}"`;
      g.textAlign = align;
      g.letterSpacing = `${space}px`;
      g.fillText(words, x, y);
    },
    mix,
    over,
  );
}
export function wide(words, size, { face = FAT, weight = 400, space = 0 } = {}) {
  const g = plates[0];
  g.font = `${weight} ${size}px "${face}"`;
  g.letterSpacing = `${space}px`;
  return g.measureText(words).width;
}
export const rect = (x, y, w, h, r = 0) => {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
};
export const disc = (x, y, r) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
};

// Paper, ink that did not take everywhere, grain, dust.
let paper;
let holes;
let grain;
let glow;
export function press() {
  const noise = (w, h, f) => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const d = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const [r, gr, b, a] = f(i % w, Math.floor(i / w));
      d.data.set([r, gr, b, a], i * 4);
    }
    g.putImageData(d, 0, 0);
    return c;
  };
  // Blurred together with its neighbours, so that the tile has no edge.
  const soft = (c, by) => {
    const m = Math.ceil(by * 4);
    const big = canvas(c.width + 2 * m, c.height + 2 * m);
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) big.getContext('2d').drawImage(c, m + x * c.width, m + y * c.height);
    const s = canvas(c.width, c.height);
    const g = s.getContext('2d');
    g.filter = `blur(${by}px)`;
    g.drawImage(big, -m, -m);
    return s;
  };
  const rough = noise(W, H, () => {
    const v = 128 + (rnd() - 0.5) * 255;
    return [v, v, v, 255];
  });
  paper = canvas(W, H);
  const p = paper.getContext('2d');
  p.fillStyle = '#f0e4c8';
  p.fillRect(0, 0, W, H);
  p.globalCompositeOperation = 'soft-light';
  p.globalAlpha = 0.55;
  p.drawImage(soft(rough, 2.2), 0, 0);
  p.globalAlpha = 0.25;
  p.drawImage(rough, 0, 0);
  p.globalCompositeOperation = 'multiply';
  p.globalAlpha = 0.12;
  p.strokeStyle = '#7a5a34';
  p.lineWidth = 0.8;
  for (let i = 0; i < 420; i++) {
    const [x, y, a] = [rnd() * W, rnd() * H, rnd() * 6.3];
    p.beginPath();
    p.moveTo(x, y);
    p.quadraticCurveTo(x + 14 * Math.cos(a), y + 14 * Math.sin(a), x + 24 * Math.cos(a + 0.6), y + 24 * Math.sin(a + 0.6));
    p.stroke();
  }
  // Where the ink is thin: a cloud, and pinholes.
  const cloud = soft(
    noise(512, 512, () => [0, 0, 0, rnd() * 255]),
    3.4,
  );
  holes = noise(512, 512, () => [0, 0, 0, 0]);
  const h = holes.getContext('2d');
  const cd = cloud.getContext('2d').getImageData(0, 0, 512, 512);
  for (let i = 0; i < cd.data.length; i += 4) {
    const v = (cd.data[i + 3] - 128) / 24;
    const pin = rnd() < 0.012 ? 150 * rnd() : 0;
    cd.data[i + 3] = Math.max(0, Math.min(255, 14 + v * 26 + pin + rnd() * 16));
  }
  h.putImageData(cd, 0, 0);
  grain = noise(640, 640, () => {
    const v = 128 + (rnd() + rnd() + rnd() - 1.5) * 150;
    return [v, v, v * 0.97, 255];
  });
  glow = canvas(W, H);
  const g = glow.getContext('2d');
  const v = g.createRadialGradient(W / 2, H * 0.48, H * 0.35, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(255,244,214,0.10)');
  v.addColorStop(0.55, 'rgba(120,70,20,0.02)');
  v.addColorStop(1, 'rgba(46,20,4,0.46)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}
export const wipe = () =>
  all((g) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
  });
/** Prints the plates on paper, puts the sheet in front of a camera, and the film in a projector. */
export function print(out, frame) {
  const beat = Math.floor(frame / 2);
  const j = (n, k) => (hash(n * 13.7 + k) - 0.5) * k;
  out.save();
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = '#0d0805';
  out.fillRect(0, 0, W, H);
  // The gate: the picture sways a hair, and once in a while it hops.
  const hop = hash(frame * 3.3) > 0.988 ? 3 : 0;
  out.translate(j(frame, 1.3), j(frame + 900, 1.5) + hop);
  out.beginPath();
  out.roundRect(13, 11, W - 26, H - 22, 40);
  out.clip();
  out.drawImage(paper, 0, 0);
  out.globalCompositeOperation = 'multiply';
  const REG = [
    [1.8, -1.1],
    [-1.4, 1.3],
    [0.7, 1.7],
    [0, 0],
  ];
  plates.forEach((p, i) => {
    tinted.setTransform(1, 0, 0, 1, 0, 0);
    tinted.globalCompositeOperation = 'copy';
    tinted.drawImage(p.canvas, 0, 0);
    tinted.globalCompositeOperation = 'destination-out';
    tinted.globalAlpha = 0.72;
    const t = tinted.createPattern(holes, 'repeat');
    const o = Math.floor(beat / 2);
    t.setTransform(new DOMMatrix().translate(Math.floor(hash(o + i * 7) * 512), Math.floor(hash(o * 1.7 + i * 3) * 512)).scale(1.25));
    tinted.fillStyle = t;
    tinted.fillRect(0, 0, W, H);
    tinted.globalAlpha = 1;
    tinted.globalCompositeOperation = 'source-in';
    tinted.fillStyle = `rgb(${INKS[i]})`;
    tinted.fillRect(0, 0, W, H);
    out.drawImage(tinted.canvas, REG[i][0] + j(beat + i * 50, 0.7), REG[i][1] + j(beat + i * 90, 0.7));
  });
  out.globalCompositeOperation = 'source-over';
  out.drawImage(glow, 0, 0);
  // Grain, a flickering lamp, dust, and now and then a scratch.
  out.globalCompositeOperation = 'overlay';
  out.globalAlpha = 0.2;
  const g = out.createPattern(grain, 'repeat');
  g.setTransform(new DOMMatrix().translate(Math.floor(hash(frame) * 640), Math.floor(hash(frame + 0.5) * 640)));
  out.fillStyle = g;
  out.fillRect(0, 0, W, H);
  out.globalAlpha = 1;
  out.globalCompositeOperation = 'soft-light';
  const lamp = 0.5 + j(frame + 400, 0.09);
  out.fillStyle = `rgba(${lamp > 0.5 ? '255,240,205' : '40,20,5'},${0.1 + Math.abs(lamp - 0.5) * 2})`;
  out.fillRect(0, 0, W, H);
  out.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 7; i++) {
    const n = frame * 17 + i;
    if (hash(n) > 0.42) continue;
    out.fillStyle = hash(n + 0.1) > 0.35 ? 'rgba(30,16,8,.6)' : 'rgba(255,246,220,.75)';
    out.beginPath();
    out.ellipse(hash(n + 0.2) * W, hash(n + 0.3) * H, 0.8 + hash(n + 0.4) * 2.4, 0.7 + hash(n + 0.5) * 1.6, hash(n) * 6, 0, 7);
    out.fill();
  }
  if (hash(Math.floor(frame / 9) * 5.1) > 0.9) {
    out.strokeStyle = 'rgba(24,12,6,.55)';
    out.lineWidth = 1.3;
    const [x, y, a] = [hash(Math.floor(frame / 9)) * W, hash(frame) * H, hash(frame + 3) * 6];
    out.beginPath();
    out.moveTo(x, y);
    out.bezierCurveTo(x + 40 * Math.cos(a), y + 40 * Math.sin(a), x + 60 * Math.cos(a + 1.4), y + 30 * Math.sin(a + 1.4), x + 70 * Math.cos(a + 2), y + 60 * Math.sin(a + 2));
    out.stroke();
  }
  if (hash(Math.floor(frame / 14) * 9.7) > 0.84) {
    out.strokeStyle = 'rgba(255,244,214,.28)';
    out.lineWidth = 1.1;
    const x = hash(Math.floor(frame / 14) + 77) * W + j(frame, 2);
    out.beginPath();
    out.moveTo(x, 0);
    out.lineTo(x + 3, H);
    out.stroke();
  }
  out.restore();
}
