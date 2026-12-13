// The page: a program you can break, the network's ranking of every repair, and the two pictures.
import { breakOnce, breakable, luck, rank, round } from './engine.js';
import {
  BINOPS,
  CMPOPS,
  SLOTS,
  TEST_INPUTS,
  applyAction,
  behaviour,
  children,
  clone,
  enumerateActions,
  lineText,
  parse,
  preorder,
  print,
  random,
  run,
  showResult,
  source,
  symbol,
} from './lang.js';
import { Model, unpack } from './model.js';

const K = 5;
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const svgTags = ['circle', 'g', 'line', 'path', 'rect', 'text'];
  const e = svgTags.includes(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids);
  return e;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (p) => `${Math.round(100 * p)}%`;

const data = JSON.parse($('data').textContent);
const weights = Uint8Array.from(atob(data.weights), (c) => c.charCodeAt(0)).buffer;
const model = new Model(unpack(weights, data.layout));

// ---------------------------------------------------------------- state

const rng = random(Math.floor(Math.random() * 2 ** 32));
let good;
let bug;
let history = [];

function start(program) {
  good = program.good;
  bug = program.bug;
  history = [];
  render();
}
function change(action) {
  history.push(bug);
  bug = applyAction(bug, action);
  render();
}

// ---------------------------------------------------------------- small shared pieces

/** One running animation per picture; a new one replaces the old. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
const running = new Map();
function animate(key, draw, ms = 520) {
  cancelAnimationFrame(running.get(key));
  if (still.matches || document.hidden) return draw(1);
  const begin = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - begin) / ms));
    draw(1 - (1 - t) ** 3);
    if (t < 1) running.set(key, requestAnimationFrame(step));
  };
  running.set(key, requestAnimationFrame(step));
}

const tip = $('tip');
function hint(e, text) {
  tip.textContent = text;
  tip.style.opacity = 1;
  const box = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(e.clientX + 14, innerWidth - box.width - 8)}px`;
  tip.style.top = `${e.clientY + 18 + box.height > innerHeight ? e.clientY - box.height - 12 : e.clientY + 18}px`;
}
const unhint = () => {
  tip.style.opacity = 0;
};

/** Points at one tree node everywhere: in the code, on the disk, and (given an edit) in the ranking. */
function point(node, edit) {
  for (const e of document.querySelectorAll('.on')) e.classList.remove('on');
  if (node === undefined) return;
  for (const e of document.querySelectorAll(`[data-node="${node}"]`)) if (e.closest('#code, #disk')) e.classList.add('on');
  if (edit) for (const e of document.querySelectorAll(`[data-edit="${edit}"]`)) e.classList.add('on');
}
const editKey = (a) => `${a.kind}:${a.node}:${a.new}`;

// ---------------------------------------------------------------- the program card

/** Pairs the two programs' lines: [{ old?: i, new?: j }…], by longest common subsequence. */
function diffLines(a, b) {
  const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const out = [];
  let gone = [];
  let added = [];
  const flush = () => {
    const n = Math.max(gone.length, added.length);
    for (let k = 0; k < n; k++) out.push({ old: gone[k], new: added[k], changed: true });
    gone = [];
    added = [];
  };
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush();
      out.push({ old: i++, new: j++ });
    } else if (j < b.length && (i >= a.length || best[i][j + 1] > best[i + 1][j])) added.push(j++);
    else gone.push(i++);
  }
  flush();
  return out;
}

const KEYWORDS = /^(def|for|in|if|elif|else|while|return|pass)\b/;
const styleOf = (token, node) => {
  if (node?.t === 'Constant') return 'num';
  if (node?.t === 'Name') return 'var';
  return KEYWORDS.test(token.text.trim()) ? 'kw' : undefined;
};

function renderCode() {
  const lines = print(bug);
  const was = print(good).map(lineText);
  const nodes = preorder(bug);
  const editable = new Set(enumerateActions(bug).map((a) => a.node));
  const row = (cls, number, ...kids) => el('div', { class: `row ${cls}` }, el('i', {}, number), el('span', {}, ...kids));
  const rows = [];
  for (const d of diffLines(was, lines.map(lineText))) {
    if (d.new !== undefined) {
      const tokens = lines[d.new].map((t) => {
        const cls = styleOf(t, nodes[t.node]);
        if (!editable.has(t.node)) return cls ? el('span', { class: cls }, t.text) : t.text;
        return el('button', { class: `tok ${cls ?? ''}`, 'data-node': t.node, 'aria-haspopup': 'menu', 'aria-label': `Change ${t.text} on line ${d.new + 1}` }, t.text);
      });
      rows.push(row(d.changed ? 'hit' : '', d.new + 1, ...tokens));
    }
    if (d.changed && d.old !== undefined) rows.push(row('was', '', was[d.old].match(/^ */)[0], el('s', {}, was[d.old].trim())));
  }
  $('code').replaceChildren(...rows);
}

function renderResults() {
  const now = run(bug);
  $('io').replaceChildren(
    ...run(good).map((t, i) => {
      const [a, b] = [showResult(t), showResult(now[i])];
      return el('tr', {}, el('td', {}, el('code', {}, `f(${TEST_INPUTS[i].join(', ')})`)), el('td', {}, short(a)), el('td', { class: a === b ? undefined : 'bad' }, short(b)));
    }),
  );
}
const short = (s) => (s.length > 24 ? `${s.slice(0, 10)}…${s.slice(-6)} (${s.replace('-', '').length} digits)` : s);

// --- the menu of replacements for a clicked token

const menu = $('menu');
let opener = null;
function closeMenu(refocus) {
  if (menu.hidden) return;
  menu.hidden = true;
  opener?.removeAttribute('aria-expanded');
  if (refocus) opener?.focus();
  opener = null;
}
function openMenu(token) {
  closeMenu();
  const node = Number(token.dataset.node);
  const label = (a) => {
    if (a.kind === 'const') return String(a.new);
    if (a.kind === 'var') return SLOTS[a.new];
    if (a.kind === 'delete') return ['For', 'If'].includes(preorder(bug)[node].t) ? 'Delete this block' : 'Delete this line';
    return symbol((a.kind === 'binop' ? BINOPS : CMPOPS)[a.new]);
  };
  menu.replaceChildren(
    ...enumerateActions(bug)
      .filter((a) => a.node === node)
      .map((a) =>
        el('button', { role: 'menuitem', class: a.kind === 'delete' ? 'words' : undefined, onclick: () => (closeMenu(), change(a)) }, label(a)),
      ),
  );
  menu.hidden = false;
  opener = token;
  token.setAttribute('aria-expanded', 'true');
  const at = token.getBoundingClientRect();
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.left + at.width / 2 - box.width / 2, document.documentElement.clientWidth - box.width - 8)) + scrollX}px`;
  menu.style.top = `${at.bottom + 8 + scrollY}px`;
  menu.firstElementChild.focus({ preventScroll: true });
}
$('code').addEventListener('click', (e) => {
  const token = e.target.closest('.tok');
  if (!token) return;
  e.stopPropagation();
  if (token === opener) closeMenu(true);
  else openMenu(token);
});
$('code').addEventListener('pointerover', (e) => {
  const token = e.target.closest('.tok');
  if (token) point(Number(token.dataset.node));
});
$('code').addEventListener('pointerleave', () => point());
document.addEventListener('click', (e) => menu.contains(e.target) || closeMenu());
document.addEventListener('keydown', (e) => {
  if (menu.hidden) return;
  const items = [...menu.children];
  const at = items.indexOf(document.activeElement);
  if (e.key === 'Escape') closeMenu(true);
  else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') items[(at + 1) % items.length].focus();
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') items.at(at - 1).focus();
  else if (e.key === 'Tab') return closeMenu();
  else return;
  e.preventDefault();
});

// --- writing a program

function edit(on) {
  for (const id of ['code', 'hint']) $(id).hidden = on;
  for (const id of ['undo', 'write', 'new']) $(id).hidden = on;
  document.querySelector('table').hidden = on;
  $('editor').hidden = !on;
}
function check() {
  const note = $('problem');
  try {
    const fn = parse($('text').value);
    note.className = 'fine';
    note.textContent = 'Reads fine.';
    $('use').disabled = false;
    return fn;
  } catch (e) {
    note.className = '';
    note.textContent = e.message;
    $('use').disabled = true;
    return null;
  }
}
$('write').onclick = () => {
  $('text').value = source(good);
  edit(true);
  check();
  $('text').focus();
};
$('cancel').onclick = () => {
  edit(false);
  $('write').focus();
};
$('text').oninput = check;
$('text').onkeydown = (e) => {
  // Enter keeps the indentation, one level deeper after a colon.
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.ctrlKey || e.metaKey) return $('use').click();
  const box = e.target;
  const line = box.value.slice(0, box.selectionStart).split('\n').at(-1);
  e.preventDefault();
  box.setRangeText(`\n${line.match(/^ */)[0]}${line.trimEnd().endsWith(':') ? '    ' : ''}`, box.selectionStart, box.selectionEnd, 'end');
  check();
};
// A plain button, not a form: sandboxed frames block form submission.
$('use').onclick = () => {
  const fn = check();
  if (!fn) return;
  edit(false);
  start({ good: fn, bug: clone(fn) });
};

// ---------------------------------------------------------------- the ranking card

/** The line an edit changes, as it would read, with the new part marked. */
function describe(a) {
  const before = print(bug);
  if (a.kind === 'delete') {
    const text = lineText(before.find((l) => l.some((t) => t.node === a.node))).trim();
    return { text: `delete ${text}`, html: ['delete ', el('s', {}, text)] };
  }
  const i = before.findIndex((l) => l.some((t) => t.node === a.node));
  const tokens = print(applyAction(bug, a))[i].filter((t, j) => j || t.text.trim());
  const old = before[i].find((t) => t.node === a.node).text;
  return {
    text: `${tokens.map((t) => t.text).join('')} (was ${old})`,
    html: tokens.map((t) => (t.node === a.node ? el('mark', {}, t.text) : t.text)),
  };
}

const dots = new Map(); // edit → its circle, so dots slide when the ranking changes
function renderStrip(ranked) {
  const svg = $('strip');
  const [W, H, pad] = [640, 96, 14];
  const logs = ranked.map((c) => Math.log(Math.max(c.energy, 1e-9)));
  const span = logs.at(-1) - logs[0] || 1;
  const x = (i) => pad + ((logs[i] - logs[0]) / span) * (W - 2 * pad);
  if (!svg.childElementCount) {
    svg.append(
      el('rect', { class: 'zone', x: pad - 8, y: 4, height: H - 10, rx: 9 }),
      el('line', { class: 'axis', x1: pad, x2: W - pad, y1: H, y2: H }),
      el('g', {}),
    );
  }
  const edge = x(Math.min(K, ranked.length) - 1) + 7;
  const zone = svg.querySelector('.zone');
  const zoneFrom = Number(zone.getAttribute('width') ?? 0);
  const moves = [];
  const keep = new Set();
  for (const [i, c] of ranked.entries()) {
    const key = editKey(c.action);
    keep.add(key);
    const to = [x(i), H / 2 + ((((i * 37) % 23) - 11) / 11) * 26];
    let dot = dots.get(key);
    const from = dot ? [Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))] : [to[0], H / 2];
    if (!dot) {
      dot = el('circle', { 'data-edit': key });
      dots.set(key, dot);
    }
    dot.setAttribute('class', c.fixes ? 'dot fix' : 'dot');
    dot.setAttribute('r', c.fixes ? 6 : 3.4);
    dot.onpointerenter = (e) => {
      point(c.action.node, key);
      hint(e, `#${i + 1}: ${describe(c.action).text}${c.fixes ? ', really fixes it' : ''}`);
    };
    dot.onpointerleave = () => {
      point();
      unhint();
    };
    dot.onclick = () => {
      unhint();
      change(c.action);
    };
    moves.push({ dot, from, to });
  }
  for (const [key, dot] of dots)
    if (!keep.has(key)) {
      dot.remove();
      dots.delete(key);
    }
  // Real fixes last, so they are drawn on top.
  svg.querySelector('g').append(...ranked.toSorted((a, b) => a.fixes - b.fixes).map((c) => dots.get(editKey(c.action))));
  animate('strip', (t) => {
    zone.setAttribute('width', zoneFrom + (edge - pad + 8 - zoneFrom) * t);
    for (const { dot, from, to } of moves) {
      dot.setAttribute('cx', from[0] + (to[0] - from[0]) * t);
      dot.setAttribute('cy', from[1] + (to[1] - from[1]) * t);
    }
  });
}

function renderTop(ranked) {
  // When the first five miss, the first real fix follows them.
  const first = ranked.findIndex((c) => c.fixes);
  const shown = ranked.map((c, i) => [c, i]).filter(([, i]) => i < K || (i === first && first >= K));
  $('top').replaceChildren(
    ...shown.map(([c, i]) => {
      const { text, html } = describe(c.action);
      const key = editKey(c.action);
      return el(
        'li',
        {},
        el(
          'button',
          {
            'data-edit': key,
            title: `Try it: ${text}`,
            onclick: () => change(c.action),
            onpointerenter: () => point(c.action.node, key),
            onpointerleave: () => point(),
            onfocus: () => point(c.action.node, key),
          },
          el('span', { class: 'rank' }, i + 1),
          el('code', {}, ...html),
          el('span', { class: 'ok' }, c.fixes ? '✓ fixes it' : ''),
        ),
      );
    }),
  );
}

function renderRanking({ ranked, ms }) {
  const broken = behaviour(bug) !== behaviour(good);
  const same = source(bug) === source(good);
  const first = ranked.findIndex((c) => c.fixes);
  const n = ranked.length;
  const fixes = ranked.filter((c) => c.fixes).length;
  let title;
  let detail;
  if (!broken) {
    title = history.length ? (same ? 'Back to the original' : 'It works again') : 'Nothing is broken yet';
    detail = same
      ? 'The program returns what it should on all four inputs. Click something in it to break it.'
      : 'Different code, same results on all four inputs.';
  } else {
    title = first < 0 ? 'No single edit fixes this' : first < K ? `It found a fix: guess ${first + 1}` : `It missed: the first fix is guess ${first + 1}`;
    const odds = first < 0 ? 'Undo one change and it has a chance.' : `${fixes === 1 ? 'One of them is a real fix' : `${fixes} of them are real fixes`}, so five random guesses would find one ${percent(luck(n, fixes, K))} of the time.`;
    detail = `It ranked ${plural(n, 'possible edit')} in ${Math.max(1, Math.round(ms))} ms without running any. ${odds}`;
  }
  $('verdict').textContent = title;
  $('verdict').className = `verdict${(broken && first >= 0 && first < K) || (!broken && history.length) ? ' good' : ''}`;
  $('detail').textContent = detail;
  $('ranking').hidden = !broken;
  $('break').hidden = broken;
  if (!broken) return;
  renderStrip(ranked);
  renderTop(ranked);
}

// ---------------------------------------------------------------- the disk

const R = 210;
const C = 220;
const DEPTHS = ['near the top', '2 deep', '3', '4', '5 or more'];

/** The two directions the node vectors spread along most, by power iteration from the last ones. */
let axes = [0, 1].map((s) => Float64Array.from({ length: model.dim }, (_, k) => Math.sin(1 + k * (s + 1.7))));
function principal(vectors) {
  const { dim } = model;
  const mean = new Float64Array(dim);
  for (const v of vectors) for (let k = 0; k < dim; k++) mean[k] += v[k] / vectors.length;
  const rows = vectors.map((v) => v.map((z, k) => z - mean[k]));
  const along = (v, w) => v.reduce((s, z, k) => s + z * w[k], 0);
  const found = [];
  for (let v of axes) {
    for (let step = 0; step < 120; step++) {
      const next = new Float64Array(dim);
      for (const r of rows) {
        const a = along(r, v);
        for (let k = 0; k < dim; k++) next[k] += a * r[k];
      }
      for (const u of found) {
        const a = along(next, u);
        for (let k = 0; k < dim; k++) next[k] -= a * u[k];
      }
      const size = Math.sqrt(along(next, next)) || 1;
      v = next.map((z) => z / size);
    }
    found.push(v);
  }
  axes = found;
  return vectors.map((v) => found.map((u) => along(v, u)));
}

/** The hyperbolic straight line between two points: an arc that meets the rim at right angles. */
function geodesic([px, py], [qx, qy]) {
  const at = (x, y) => `${(C + x * R).toFixed(1)},${(C - y * R).toFixed(1)}`;
  const det = 2 * (px * qy - py * qx);
  if (Math.abs(det) < 1e-5) return `M${at(px, py)}L${at(qx, qy)}`;
  const p = px * px + py * py + 1;
  const q = qx * qx + qy * qy + 1;
  const cx = (p * qy - q * py) / det;
  const cy = (px * q - qx * p) / det;
  const radius = Math.sqrt(Math.max(cx * cx + cy * cy - 1, 1e-12)) * R;
  if (radius > 50 * R) return `M${at(px, py)}L${at(qx, qy)}`;
  const cross = (px - cx) * (qy - cy) - (py - cy) * (qx - cx);
  return `M${at(px, py)}A${radius.toFixed(1)},${radius.toFixed(1)} 0 0 ${cross < 0 ? 1 : 0} ${at(qx, qy)}`;
}

function spearman(a, b) {
  const ranks = (xs) => {
    const sorted = xs.toSorted((p, q) => p - q);
    return xs.map((x) => (sorted.indexOf(x) + sorted.lastIndexOf(x)) / 2);
  };
  const [ra, rb] = [ranks(a), ranks(b)];
  const mean = (a.length - 1) / 2;
  let [cov, va, vb] = [0, 0, 0];
  for (const [i, r] of ra.entries()) {
    cov += (r - mean) * (rb[i] - mean);
    va += (r - mean) ** 2;
    vb += (rb[i] - mean) ** 2;
  }
  return va && vb ? cov / Math.sqrt(va * vb) : 0;
}

const nodeName = (n) => {
  if (n.t === 'Name') return `variable ${n.id}`;
  if (n.t === 'Constant') return `number ${n.value}`;
  if (n.t === 'arg') return `argument ${n.arg}`;
  return symbol(n.t) ? `operator ${symbol(n.t)}` : n.t;
};

let placed = []; // where each node is drawn now
function renderDisk(vectors) {
  const nodes = preorder(bug);
  const index = new Map(nodes.map((n, i) => [n, i]));
  const depth = nodes.map(() => 0);
  const links = [];
  for (const [i, n] of nodes.entries())
    for (const c of children(n)) {
      depth[index.get(c)] = depth[i] + 1;
      links.push([i, index.get(c)]);
    }
  const sizes = vectors.map((v) => Math.sqrt(v.reduce((s, z) => s + z * z, 0)));
  const target = principal(vectors).map(([x, y], i) => {
    const r = Math.tanh(sizes[i]) / (Math.hypot(x, y) || 1);
    return [x * r, y * r];
  });
  const svg = $('disk');
  if (!svg.childElementCount) {
    svg.append(
      el('circle', { class: 'ball', cx: C, cy: C, r: R }),
      ...[1, 2].map((d) => el('circle', { class: 'ring', cx: C, cy: C, r: R * Math.tanh(d) })),
      el('g', { class: 'edges' }),
      el('g', { class: 'nodes' }),
    );
    $('depths').replaceChildren(...DEPTHS.map((text, i) => el('span', {}, el('i', { class: `d${i}` }), text)));
  }
  const paths = links.map(() => el('path', { class: 'edge' }));
  const marks = nodes.map((n, i) => {
    const text = `${nodeName(n)}, ${depth[i]} deep, ${(2 * sizes[i]).toFixed(2)} from the centre`;
    return el(
      'g',
      {
        class: 'node',
        'data-node': i,
        onpointerenter: (e) => {
          point(i);
          hint(e, text);
        },
        onpointerleave: () => {
          point();
          unhint();
        },
      },
      el('circle', { r: 11 }),
      el('circle', { r: 5.5, class: `d${Math.min(Math.max(depth[i] - 1, 0), DEPTHS.length - 1)}` }),
    );
  });
  svg.querySelector('.edges').replaceChildren(...paths);
  svg.querySelector('.nodes').replaceChildren(...marks);
  const from = target.map((_, i) => placed[i] ?? [0, 0]);
  animate(
    'disk',
    (t) => {
      placed = target.map(([x, y], i) => [from[i][0] + (x - from[i][0]) * t, from[i][1] + (y - from[i][1]) * t]);
      for (const [i, m] of marks.entries()) m.setAttribute('transform', `translate(${(C + placed[i][0] * R).toFixed(1)} ${(C - placed[i][1] * R).toFixed(1)})`);
      for (const [i, [a, b]] of links.entries()) paths[i].setAttribute('d', geodesic(placed[a], placed[b]));
    },
    700,
  );
  $('rho').textContent = spearman(depth, sizes).toFixed(2).replace('-', '−');
}

// ---------------------------------------------------------------- the contest

const ROUNDS = 200;
let drawn = [[], []];
function drawRace(net, chance) {
  drawn = [net, chance];
  const svg = $('race');
  // Drawn at its real size, so the labels stay readable on a phone.
  const width = Math.max(260, svg.parentElement.clientWidth < 640 ? svg.parentElement.clientWidth : svg.clientWidth);
  svg.setAttribute('viewBox', `0 0 ${width} 250`);
  const [left, right, top, bottom] = [42, 96, 12, 34];
  const [W, H] = [width - left - right, 250 - top - bottom];
  const max = 0.5;
  const x = (i) => left + (i / ROUNDS) * W;
  const y = (v) => top + H - (Math.min(v, max) / max) * H;
  const share = (sums) => sums.map((s, i) => s / (i + 1));
  const line = (cls, values) => el('path', { class: cls, d: values.length ? `M${values.map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('L')}` : '' });
  const [a, b] = [share(net), share(chance)];
  const ends = [];
  if (a.length) {
    // The two labels sit at their line's end, pushed apart when the lines meet.
    let [ya, yb] = [y(a.at(-1)), y(b.at(-1))];
    const gap = 19 - Math.abs(ya - yb);
    if (gap > 0) {
      const up = ya <= yb ? -1 : 1;
      ya += (up * gap) / 2;
      yb -= (up * gap) / 2;
    }
    const at = x(a.length) + 8;
    ends.push(el('text', { class: 'end net', x: at, y: ya + 4 }, `Network ${percent(a.at(-1))}`), el('text', { class: 'end luck', x: at, y: yb + 4 }, `Luck ${percent(b.at(-1))}`));
  }
  svg.replaceChildren(
    ...[0, 0.25, 0.5].flatMap((v) => [
      el('line', { class: 'grid', x1: left, x2: left + W, y1: y(v), y2: y(v) }),
      el('text', { x: left - 10, y: y(v) + 4, 'text-anchor': 'end' }, percent(v)),
    ]),
    el('text', { x: left, y: H + top + 24 }, 'programs broken'),
    el('text', { x: left + W, y: H + top + 24, 'text-anchor': 'end' }, ROUNDS),
    line('luck', b),
    line('net', a),
    ...ends,
  );
}

/** Plays every round on background threads, or right here where the browser does not allow them. */
function play(report) {
  const threads = Math.min(8, Math.max(1, (navigator.hardwareConcurrency ?? 2) - 1));
  const job = (rounds) => ({ weights, layout: data.layout, seed: rng.int(0, 2 ** 31), rounds });
  const workers = [];
  const alone = () => {
    let left = ROUNDS;
    let stopped = false;
    const step = () => {
      if (stopped) return;
      report(round(model, rng));
      if (--left) setTimeout(step);
    };
    step();
    return () => {
      stopped = true;
    };
  };
  try {
    // A classic worker: Chromium refuses module workers on pages opened from a file. Hence the function around it.
    const code = `'use strict';(() => {\n${$('engine').textContent}\nonmessage = (e) => contest(e.data, (r) => postMessage(r));\n})();`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    for (let i = 0; i < threads; i++) {
      const w = new Worker(url);
      w.onmessage = (e) => report(e.data);
      w.postMessage(job(Math.floor((ROUNDS + i) / threads)));
      workers.push(w);
    }
  } catch {
    for (const w of workers) w.terminate();
    return alone();
  }
  let stop = () => {
    for (const w of workers) w.terminate();
  };
  workers[0].onerror = () => {
    stop();
    stop = alone();
  };
  return () => stop();
}

let stopContest = null;
function toggleContest() {
  const button = $('contest');
  const note = $('contest-note');
  const net = [];
  const chance = [];
  const end = (label) => {
    stopContest();
    stopContest = null;
    button.textContent = label;
  };
  if (stopContest) return end(`Break ${ROUNDS} programs`);
  button.textContent = 'Stop';
  note.textContent = '';
  drawRace(net, chance);
  let due = false;
  stopContest = play((r) => {
    net.push((net.at(-1) ?? 0) + (r.first < K));
    chance.push((chance.at(-1) ?? 0) + luck(r.edits, r.fixes, K));
    if (!due) {
      due = true;
      requestAnimationFrame(() => {
        due = false;
        drawRace(net, chance);
      });
    }
    if (net.length < ROUNDS) return;
    const p = net.at(-1) / ROUNDS;
    const margin = Math.round(200 * Math.sqrt((p * (1 - p)) / ROUNDS));
    note.textContent = `With ${ROUNDS} programs this is good to about ${margin} points either way, so a second run will differ. Over 6,000 programs the network scored 18% and luck 12%.`;
    end(`Break another ${ROUNDS}`);
  });
}

// ---------------------------------------------------------------- putting it together

function render() {
  closeMenu();
  unhint();
  const result = rank(model, good, bug);
  renderCode();
  renderResults();
  renderRanking(result);
  renderDisk(result.nodes);
  $('undo').disabled = !history.length;
}
$('undo').onclick = () => {
  bug = history.pop() ?? bug;
  render();
};
$('new').onclick = () => start(breakable(rng));
$('break').onclick = () => {
  const broken = breakOnce(good, rng);
  if (!broken) {
    $('detail').textContent = 'No single edit changes what this program returns. Try a different one.';
    return;
  }
  history.push(bug);
  bug = broken;
  render();
};
$('contest').onclick = toggleContest;
$('about').textContent = `The network has ${model.parameters.toLocaleString('en')} parameters and learned from ${data.programs?.toLocaleString('en') ?? 'a few thousand'} small random programs. It never sees text: it reads the syntax tree and how the broken version ran, and predicts how each edit would run. Everything happens on this page; nothing is sent anywhere.`;

new ResizeObserver(() => drawRace(...drawn)).observe($('race').parentElement);
start(breakable(rng));
