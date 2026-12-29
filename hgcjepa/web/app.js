// The page: a wrong program, the order in which the network would try its changes, and what
// happens when they are really run.
import { METHODS, arrange, breakOnce, breakable, rank, race, triesNeeded } from './engine.js';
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
import { TASKS } from './tasks.js';

const $ = (id) => document.getElementById(id);
const SVG = ['circle', 'g', 'line', 'path', 'rect', 'text'];
const el = (tag, attrs = {}, ...kids) => {
  const e = SVG.includes(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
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
const rng = random(Math.floor(Math.random() * 2 ** 32));
const shuffle = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// ---------------------------------------------------------------- state

let good; // how it should behave
let first; // the wrong program as it was given
let bug; // the program on the screen
let kind; // 'real', 'random' or 'own'
let past = [];
let changes = 0;

function start(program) {
  ({ good, bug, kind } = program);
  first = bug;
  past = [];
  changes = 0;
  const real = kind === 'real';
  $('origin').textContent = { real: 'a mistake someone really made', random: 'random, broken by one random change', own: 'yours' }[kind];
  $('task').textContent = real
    ? (TASKS[program.problem] ?? 'It should give the numbers in the middle column.')
    : { random: 'It means nothing. It only has to give the numbers in the middle column.', own: 'The version you wrote counts as right. Change something and see.' }[kind];
  try {
    history.replaceState(null, '', real ? `#${program.id}` : location.pathname + location.search);
  } catch {
    // Some frames do not allow it; the page works without a link to the program.
  }
  render();
}
function change(action) {
  past.push(bug);
  changes++;
  bug = applyAction(bug, action);
  render();
}

// The real mistakes in a random order, one with a short program first.
const queue = shuffle(data.bugs.filter(([problem]) => TASKS[problem]));
queue.unshift(...queue.splice(Math.max(0, queue.findIndex(([, , , wrong]) => wrong.split('\n').length < 9)), 1));
const asProgram = ([problem, id, right, wrong]) => ({ kind: 'real', problem, id, good: parse(right), bug: parse(wrong) });
function nextReal() {
  queue.push(queue.shift());
  start(asProgram(queue.at(-1)));
}

// ---------------------------------------------------------------- small shared pieces

/** One running animation per picture; a new one replaces the old. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
const running = new Map();
function animate(key, draw, ms) {
  cancelAnimationFrame(running.get(key));
  if (still.matches || document.hidden) return draw(1);
  const begin = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - begin) / ms));
    draw(t);
    if (t < 1) running.set(key, requestAnimationFrame(step));
  };
  running.set(key, requestAnimationFrame(step));
}
const stop = (key) => cancelAnimationFrame(running.get(key));

const tip = $('tip');
function hint(e, text) {
  tip.textContent = text;
  tip.style.opacity = 1;
  const box = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - box.width - 8))}px`;
  tip.style.top = `${e.clientY + 18 + box.height > innerHeight ? e.clientY - box.height - 12 : e.clientY + 18}px`;
}
const unhint = () => {
  tip.style.opacity = 0;
};

/** Points at one tree node everywhere: in the code, on the disk, and (given an edit) on the board. */
function point(node, edit) {
  for (const e of document.querySelectorAll('.on')) e.classList.remove('on');
  if (node === undefined) return;
  for (const e of document.querySelectorAll(`[data-node="${node}"]`)) if (e.closest('#code, #disk')) e.classList.add('on');
  if (edit) for (const e of document.querySelectorAll(`[data-edit="${edit}"]`)) e.classList.add('on');
}
const editKey = (a) => `${a.kind}:${a.node}:${a.new}`;

// A 5 × 7 dot matrix for the counters.
const DOTS = {
  0: '0e11131519110e',
  1: '040c040404040e',
  2: '0e11010204081f',
  3: '1f02040201110e',
  4: '02060a121f0202',
  5: '1f101e0101110e',
  6: '0608101e11110e',
  7: '1f010204080808',
  8: '0e11110e11110e',
  9: '0e11110f01020c',
  '-': '0000001f000000',
  ' ': '00000000000000',
};
function showNumber(id, n) {
  const svg = $(id);
  const text = n === null ? ' --' : String(n).padStart(3);
  svg.setAttribute('aria-label', n === null ? 'not known yet' : String(n));
  const dots = [];
  for (const [i, ch] of [...text].entries())
    for (let y = 0; y < 7; y++) {
      const bits = Number.parseInt(DOTS[ch].slice(2 * y, 2 * y + 2), 16);
      for (let x = 0; x < 5; x++) dots.push(el('circle', { cx: 28 * i + 5.2 * x + 3, cy: 6.4 * y + 3.4, r: 2.3, class: (bits >> (4 - x)) & 1 ? 'lit' : undefined }));
    }
  svg.replaceChildren(...dots);
}

// ---------------------------------------------------------------- the program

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
  const nodes = preorder(bug);
  const editable = new Set(enumerateActions(bug).map((a) => a.node));
  const mine = new Set(diffLines(print(first).map(lineText), lines.map(lineText)).flatMap((d) => (d.changed && d.new !== undefined ? [d.new] : [])));
  $('code').replaceChildren(
    ...lines.map((line, at) => {
      const tokens = line.map((t) => {
        const cls = styleOf(t, nodes[t.node]);
        if (!editable.has(t.node)) return cls ? el('span', { class: cls }, t.text) : t.text;
        return el('button', { class: `tok ${cls ?? ''}`, 'data-node': t.node, 'aria-haspopup': 'menu', 'aria-label': `Change ${t.text} on line ${at + 1}` }, t.text);
      });
      return el('div', { class: `row${mine.has(at) ? ' mine' : ''}` }, el('i', {}, at + 1), el('span', {}, ...tokens));
    }),
  );
}

const short = (s) => (s.length > 24 ? `${s.slice(0, 10)}…${s.slice(-6)} (${s.replace('-', '').length} digits)` : s);
function renderResults() {
  const now = run(bug);
  $('io').replaceChildren(
    ...run(good).map((t, i) => {
      const [a, b] = [showResult(t), showResult(now[i])];
      return el('tr', {}, el('td', {}, el('code', {}, `f(${TEST_INPUTS[i].join(', ')})`)), el('td', {}, short(a)), el('td', { class: a === b ? 'ok' : 'bad' }, short(b)));
    }),
  );
}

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
      .map((a) => el('button', { role: 'menuitem', class: `key${a.kind === 'delete' ? ' words' : ''}`, onclick: () => (closeMenu(), change(a)) }, label(a))),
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
  for (const id of ['code', 'table', 'undo', 'sources', 'origin', 'task']) $(id).hidden = on;
  for (const id of ['editor', 'writing']) $(id).hidden = !on;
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
  start({ kind: 'own', good: fn, bug: clone(fn) });
};

// ---------------------------------------------------------------- the board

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

const SHOWN = 5;
const WHO = { network: 'The network', lines: 'Failing lines', both: 'Both together' };
const HOW = {
  network: 'It has put every change in order by imagining the result. None of them has been run yet.',
  lines: 'An old trick that learns nothing: lines that run when the answer is wrong, and not when it is right, come first.',
  both: 'The suspicious lines come first, and within a line the network’s favourite.',
};
let method = 'network';
let edits = []; // every change to the program on the screen, with what it really does
let order = []; // the same in the order of trying them
let hit = -1; // the first one that works
let state; // 'ready', 'running', 'done' or 'works'

function renderBoard() {
  stop('tries');
  const broken = behaviour(bug) !== behaviour(good);
  order = arrange(edits, method).flatMap(shuffle);
  hit = order.findIndex((c) => c.fixes);
  state = broken ? 'ready' : 'works';
  showNumber('n-you', changes);
  showNumber('n-net', null);
  showNumber('n-luck', null);
  $('n-net').classList.remove('won');
  $('who').textContent = WHO[method];
  $('count').textContent = edits.length;
  $('lamps').setAttribute('aria-label', broken ? `${edits.length} possible changes in the order they will be tried` : 'Nothing to try');
  const held = $('lamps').contains(document.activeElement);
  $('lamps').replaceChildren(
    ...(broken ? order : []).map((c, i) =>
      el('button', {
        type: 'button',
        class: 'lamp',
        'data-edit': editKey(c.action),
        'aria-label': lampText(c, i),
        // One stop for the Tab key; the arrow keys go from lamp to lamp.
        tabindex: i ? -1 : 0,
        onfocus: (e) => {
          for (const l of $('lamps').children) l.tabIndex = l === e.target ? 0 : -1;
          point(c.action.node, editKey(c.action));
          const box = e.target.getBoundingClientRect();
          hint({ clientX: box.left, clientY: box.bottom - 12 }, lampText(c, i));
        },
        onblur: () => {
          point();
          unhint();
        },
        onpointerenter: (e) => {
          point(c.action.node, editKey(c.action));
          hint(e, lampText(c, i));
        },
        onpointerleave: () => {
          point();
          unhint();
        },
        onclick: () => change(c.action),
      }),
    ),
  );
  // Trying a lamp draws them all again; whoever is on them with the keyboard stays there.
  if (held) ($('lamps').firstElementChild ?? $('go')).focus();
  renderTop(0);
  const go = $('go');
  const verdict = $('verdict');
  verdict.className = 'verdict';
  if (broken && hit < 0) {
    state = 'done';
    verdict.replaceChildren(el('b', {}, 'No single change repairs this any more.'), ' Undo your last one and it is possible again.');
    go.textContent = 'Undo';
  } else if (broken) {
    verdict.textContent = HOW[method];
    go.textContent = { network: 'Let the network try', lines: 'Try the failing lines', both: 'Try both together' }[method];
  } else if (changes && past.length) {
    verdict.classList.add('good');
    verdict.replaceChildren(el('b', {}, `You repaired it in ${plural(changes, 'change')}.`), ...stillWrong(bug), ...authorsFix());
    go.textContent = kind === 'own' ? 'Break it for me' : 'Another real mistake';
  } else {
    verdict.replaceChildren(el('b', {}, 'Nothing is broken yet.'), ' Click an underlined part of the program and change it, or let the page do it.');
    go.textContent = 'Break it for me';
  }
}

const lampText = (c, i) => `${i + 1}: ${describe(c.action).text}${state === 'done' ? `, ${outcome(c)}` : ''}`;
$('lamps').addEventListener('keydown', (e) => {
  const lamps = [...$('lamps').children];
  const at = lamps.indexOf(document.activeElement);
  const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: lamps.length - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  lamps[(to + lamps.length) % lamps.length].focus();
});

const outcome = (c) => (c.fixes ? 'works' : `${c.right} of ${TEST_INPUTS.length} right`);

/** The first changes in the order; those already tried say what came of them. */
function renderTop(tried) {
  const shown = state === 'works' ? [] : order.map((c, i) => [c, i]).filter(([, i]) => i < SHOWN || (state === 'done' && i === hit));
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
            title: `Make this change: ${text}`,
            onclick: () => change(c.action),
            onpointerenter: () => point(c.action.node, key),
            onpointerleave: () => point(),
            onfocus: () => point(c.action.node, key),
          },
          el('span', { class: 'rank' }, i + 1),
          el('code', {}, ...html),
          el('span', { class: `came${c.fixes ? ' good' : ''}` }, i < tried ? `${c.fixes ? '✓' : '✕'} ${outcome(c)}` : ''),
        ),
      );
    }),
  );
}

/** Passing the four calls is not being right: the first other call on a 12 × 12 grid that still goes wrong. */
const GRID = Array.from({ length: 144 }, (_, i) => [1 + Math.floor(i / 12), 1 + (i % 12)]);
function stillWrong(program) {
  const [want, have] = [good, program].map((fn) => run(fn, false, GRID));
  const i = want.findIndex((t, j) => t.outcome === 'return' && showResult(t) !== showResult(have[j]));
  if (i < 0) return [];
  return [' That change passes these four calls, but ', el('code', {}, `f(${GRID[i].join(', ')})`), ` gives ${short(showResult(have[i]))} and should give ${short(showResult(want[i]))}.`];
}

const bare = (line) => line.trim().replace(/:$/, '');
/** What the script's author changed, when it was one line. */
function authorsFix() {
  if (kind !== 'real') return [];
  const [a, b] = [print(first).map(lineText), print(good).map(lineText)];
  const changed = diffLines(a, b).filter((d) => d.changed);
  if (changed.length !== 1 || changed[0].old === undefined || changed[0].new === undefined) return [];
  return [' The author turned ', el('code', {}, bare(a[changed[0].old])), ' into ', el('code', {}, bare(b[changed[0].new])), '.'];
}

function letItTry() {
  state = 'running';
  const lamps = [...$('lamps').children];
  let at = 0;
  $('go').disabled = true;
  $('verdict').textContent = 'Running them one by one …';
  animate(
    'tries',
    (t) => {
      const upTo = Math.min(hit + 1, Math.floor(t ** 1.4 * (hit + 1) + 1e-9));
      if (upTo === at && t < 1) return;
      for (; at < upTo; at++) {
        lamps[at - 1]?.classList.remove('now');
        lamps[at].classList.add(at === hit ? 'yes' : 'no', 'now');
      }
      showNumber('n-net', at);
      renderTop(at);
      if (t === 1) finish(lamps);
    },
    Math.min(3200, 450 + 170 * hit),
  );
}
function finish(lamps) {
  state = 'done';
  lamps[hit].classList.remove('now');
  for (const [i, c] of order.entries()) if (c.fixes && i !== hit) lamps[i].classList.add('also');
  for (const [i, c] of order.entries()) lamps[i].setAttribute('aria-label', lampText(c, i));
  const tries = hit + 1;
  const luck = Math.round(triesNeeded([edits]));
  showNumber('n-luck', luck);
  $('n-net').classList.toggle('won', tries < luck);
  $('lamps').setAttribute('aria-label', `${edits.length} changes; number ${tries} was the first that works`);
  const verdict = $('verdict');
  verdict.className = `verdict${tries < luck ? ' good' : ''}`;
  const compared = tries < luck ? ` Blind luck needs ${luck} on average.` : tries === luck ? ' Blind luck needs as many on average.' : ` Blind luck is quicker here: ${luck} on average.`;
  verdict.replaceChildren(el('b', {}, tries === 1 ? 'Right on the first try.' : `It took ${tries} tries.`), compared, ...stillWrong(applyAction(bug, order[hit].action)), ...authorsFix());
  $('go').disabled = false;
  $('go').textContent = kind === 'random' ? 'Another random program' : kind === 'own' ? 'Break it again' : 'Another real mistake';
  renderTop(tries);
}

function breakIt() {
  const broken = breakOnce(good, rng);
  if (!broken) {
    $('verdict').textContent = 'No single change makes this program give anything else. Try a different one.';
    return;
  }
  bug = broken;
  past = [];
  changes = 0;
  first = bug;
  render();
}
$('go').onclick = () => {
  if (state === 'ready') return letItTry();
  if (state === 'done' && hit < 0) return $('undo').click();
  if (kind === 'own' || (state === 'works' && !changes)) return breakIt();
  return kind === 'random' ? newRandom() : nextReal();
};
for (const input of document.querySelectorAll('[name="method"]'))
  input.onchange = () => {
    method = input.value;
    $('go').disabled = false;
    renderBoard();
  };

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
    (s) => {
      const t = 1 - (1 - s) ** 3;
      placed = target.map(([x, y], i) => [from[i][0] + (x - from[i][0]) * t, from[i][1] + (y - from[i][1]) * t]);
      for (const [i, m] of marks.entries()) m.setAttribute('transform', `translate(${(C + placed[i][0] * R).toFixed(1)} ${(C - placed[i][1] * R).toFixed(1)})`);
      for (const [i, [a, b]] of links.entries()) paths[i].setAttribute('d', geodesic(placed[a], placed[b]));
    },
    700,
  );
  $('rho').textContent = spearman(depth, sizes).toFixed(2).replace('-', '−');
}

// ---------------------------------------------------------------- the race

const MOST = 20;
const NAMES = { blind: 'Blind luck', network: 'Network', lines: 'Failing lines', both: 'Both' };
let sums = null; // per method, the summed chance of a fix within 1, 2, … MOST tries
let runs = 0;
const share = (m, k) => sums[m][k - 1] / runs;

function drawRace(cursor) {
  const svg = $('race');
  const width = Math.max(280, svg.parentElement.clientWidth);
  const height = 270;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('height', height);
  const [left, right, top, bottom] = [54, 104, 14, 40];
  const [W, H] = [width - left - right, height - top - bottom];
  const max = Math.max(0.6, runs ? Math.ceil(5 * Math.max(...METHODS.map((_, m) => share(m, MOST)))) / 5 : 0);
  const x = (k) => left + ((k - 1) / (MOST - 1)) * W;
  const y = (v) => top + H - (v / max) * H;
  const ticks = Array.from({ length: Math.round(max / 0.2) + 1 }, (_, i) => i / 5);
  const parts = ticks.flatMap((v) => [el('line', { class: 'grid', x1: left, x2: left + W, y1: y(v), y2: y(v) }), el('text', { x: left - 10, y: y(v) + 4, 'text-anchor': 'end' }, percent(v))]);
  for (const k of [1, 5, 10, 15, 20]) parts.push(el('text', { x: x(k), y: height - bottom + 18, 'text-anchor': 'middle' }, k));
  parts.push(el('text', { x: left + W / 2, y: height - 5, 'text-anchor': 'middle' }, 'tries allowed'));
  if (runs) {
    if (cursor) parts.push(el('line', { class: 'hair', x1: x(cursor), x2: x(cursor), y1: top, y2: top + H }));
    for (const [m, name] of METHODS.entries())
      parts.push(el('path', { class: name, d: `M${sums[m].map((s, i) => `${x(i + 1).toFixed(1)},${y(s / runs).toFixed(1)}`).join('L')}` }));
    // The labels at the lines' ends, pushed apart where the lines meet.
    const ends = METHODS.map((name, m) => ({ name, at: y(share(m, MOST)) })).sort((a, b) => a.at - b.at);
    for (let i = 1; i < ends.length; i++) ends[i].at = Math.max(ends[i].at, ends[i - 1].at + 16);
    const over = ends.at(-1).at - (top + H);
    if (over > 0) for (const e of ends) e.at -= over;
    for (const e of ends) parts.push(el('text', { class: 'end', x: x(MOST) + 9, y: e.at + 4 }, NAMES[e.name]));
  }
  svg.replaceChildren(...parts);
  svg.onpointermove = (e) => {
    if (!runs) return;
    const box = svg.getBoundingClientRect();
    const k = Math.round(1 + ((e.clientX - box.left - left) / W) * (MOST - 1));
    if (k < 1 || k > MOST) return svg.onpointerleave();
    drawRace(k);
    hint(e, `Within ${plural(k, 'try', 'tries')}: ${METHODS.map((name, m) => `${NAMES[name]} ${percent(share(m, k))}`).join(', ')}`);
  };
  svg.onpointerleave = () => {
    unhint();
    if (runs) drawRace();
  };
}
function renderTable() {
  const at = [1, 5, 10, 20];
  $('race-table').replaceChildren(
    el('thead', {}, el('tr', {}, el('th', {}, 'Repaired within'), ...at.map((k) => el('th', {}, plural(k, 'try', 'tries'))))),
    el('tbody', {}, ...METHODS.map((name, m) => el('tr', {}, el('td', {}, el('i', { class: `swatch ${name}` }), NAMES[name]), ...at.map((k) => el('td', {}, runs ? percent(share(m, k)) : '–'))))),
  );
}

/** Plays every bug on background threads, or right here where the browser does not allow them. */
function play(jobs, report) {
  const workers = [];
  const alone = () => {
    let stopped = false;
    const todo = jobs.flatMap((j) => j.bugs ?? Array.from({ length: j.rounds }, () => null));
    const step = () => {
      if (stopped || !todo.length) return;
      const next = todo.pop();
      const { good, bug } = next ? { good: parse(next[0]), bug: parse(next[1]) } : breakable(rng);
      const result = race(model, good, bug, MOST);
      if (result || next) report(result);
      else todo.push(null);
      setTimeout(step);
    };
    step();
    return () => {
      stopped = true;
    };
  };
  let halt = () => {
    for (const w of workers) w.terminate();
  };
  try {
    // A classic worker: Chromium refuses module workers on pages opened from a file. Hence the function around it.
    const code = `'use strict';(() => {\n${$('engine').textContent}\nonmessage = (e) => races(e.data, (r) => postMessage(r));\n})();`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    for (const job of jobs) {
      const w = new Worker(url);
      w.onmessage = (e) => report(e.data);
      w.postMessage({ weights, layout: data.layout, seed: rng.int(0, 2 ** 31), most: MOST, ...job });
      workers.push(w);
    }
  } catch {
    halt();
    return alone();
  }
  workers[0].onerror = () => {
    halt();
    halt = alone();
  };
  return () => halt();
}

let halt = null;
$('race-lead').textContent = `Better than luck, but no miracle. On ${data.bugs.length} real mistakes that one change can repair, the network alone is not quite as good as an old trick that learns nothing: look first at the lines that run when the answer is wrong. Using both is better than either.`;
const LABELS = { 'race-real': `Run all ${data.bugs.length} real mistakes`, 'race-random': 'Try 200 random programs' };
function compete(button, total, jobs, done) {
  const note = $('race-note');
  const end = () => {
    halt?.();
    halt = null;
    for (const id in LABELS) {
      $(id).textContent = LABELS[id];
      $(id).disabled = false;
    }
  };
  if (halt) return end();
  for (const id in LABELS) $(id).disabled = $(id) !== button;
  button.textContent = 'Stop';
  sums = METHODS.map(() => new Array(MOST).fill(0));
  runs = 0;
  let due = false;
  let seen = 0;
  halt = play(jobs, (r) => {
    seen++;
    if (r) {
      runs++;
      for (const [m, line] of r.entries()) for (const [k, p] of line.entries()) sums[m][k] += p;
    }
    if (!due) {
      due = true;
      requestAnimationFrame(() => {
        due = false;
        note.textContent = seen < total ? `${seen} of ${total} …` : done();
        drawRace();
        renderTable();
      });
    }
    if (seen === total) end();
  });
}
const threads = Math.min(8, Math.max(1, (navigator.hardwareConcurrency ?? 2) - 1));
$('race-real').onclick = () => {
  const pairs = shuffle(data.bugs).map(([, , right, wrong]) => [right, wrong]);
  const jobs = Array.from({ length: threads }, (_, i) => ({ bugs: pairs.filter((_, j) => j % threads === i) }));
  compete($('race-real'), pairs.length, jobs, () => `${runs} mistakes from ${new Set(data.bugs.map(([problem]) => problem)).size} contest problems, every one of them run just now on this page. Three more trained copies of the network gave similar numbers; the project’s README has them all, with their margins.`);
};
$('race-random').onclick = () => {
  const total = 200;
  const jobs = Array.from({ length: threads }, (_, i) => ({ rounds: Math.floor((total + i) / threads) }));
  compete($('race-random'), total, jobs, () => `Random programs, each broken by one random change. With ${total} of them every number is good to about 7 points either way, so a second run will differ.`);
};
$('race-legend').replaceChildren(...METHODS.map((name) => el('span', {}, el('i', { class: `swatch ${name}` }), NAMES[name])));

// ---------------------------------------------------------------- putting it together

function render() {
  closeMenu();
  unhint();
  const result = rank(model, good, bug);
  edits = result.ranked;
  $('go').disabled = false;
  renderCode();
  renderResults();
  renderBoard();
  renderDisk(result.nodes);
  $('undo').disabled = !past.length;
}
$('undo').onclick = () => {
  bug = past.pop() ?? bug;
  render();
};
const newRandom = () => start({ kind: 'random', ...breakable(rng) });
$('new').onclick = newRandom;
$('real').onclick = nextReal;
$('about').textContent = `The network has ${model.parameters.toLocaleString('en')} parameters and learned from ${data.programs?.toLocaleString('en') ?? 'a few thousand'} small random programs, never from a real one. It runs on this page, and nothing you do here is sent anywhere.`;

for (const id in LABELS) $(id).textContent = LABELS[id];
new ResizeObserver(() => drawRace()).observe($('race').parentElement);
renderTable();
const asked = () => data.bugs.find(([, id]) => `#${id}` === location.hash);
const toFilm = location.hash === '#film'; // the program is about to take over the address
if (asked()) start(asProgram(asked()));
else nextReal();
if (toFilm) $('film')?.scrollIntoView();
addEventListener('hashchange', () => {
  if (!asked()) return;
  $('reel')?.pause();
  start(asProgram(asked()));
  scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });
});

// The film, on the website only. It runs silently while it is in view; the key starts it again with sound.
if ($('reel')) {
  const [film, play] = [$('reel'), $('play')];
  let heard = false;
  film.controls = false;
  play.hidden = false;
  const listen = () => {
    heard = true;
    play.hidden = true;
    film.loop = film.muted = false;
    film.controls = true;
    film.currentTime = 0;
    film.play();
    film.focus();
  };
  play.onclick = listen;
  film.onclick = () => heard || listen();
  if (!still.matches && !navigator.connection?.saveData) {
    film.loop = film.muted = true;
    const watch = ([e]) => {
      if (heard) return;
      if (e.isIntersecting) film.play().catch(() => {});
      else film.pause();
    };
    new IntersectionObserver(watch, { threshold: 0.4 }).observe(film);
  }
}
