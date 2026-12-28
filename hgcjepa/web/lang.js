// The toy language of programs.py and graph.py, for the browser: a parser and printer for small
// integer Python functions f(x, y), a tracer that records what sys.settrace would, every one-node
// edit, and the typed graph the model reads. tests/test_web.py holds it to the Python original.

export const PARAMS = ['x', 'y'];
export const LOCALS = ['a', 'b', 'c', 'd'];
export const SLOTS = [...PARAMS, ...LOCALS, 'i'];
export const TEST_INPUTS = [
  [3, 5],
  [-2, 7],
  [10, 0],
  [0, -4],
];
export const MAX_STEPS = 160;
export const VALUE_BUCKETS = 43;
export const BINOPS = ['Add', 'Sub', 'Mult', 'FloorDiv', 'Mod'];
export const CMPOPS = ['Lt', 'Gt', 'Eq', 'NotEq', 'LtE', 'GtE'];
export const CONSTS = [0, 1, 2, 3, 5, 7, 10];
export const ACTION_KINDS = ['const', 'binop', 'cmpop', 'var', 'delete'];
const SYMBOL = { Add: '+', Sub: '-', Mult: '*', FloorDiv: '//', Mod: '%', Lt: '<', Gt: '>', Eq: '==', NotEq: '!=', LtE: '<=', GtE: '>=' };
const OP = Object.fromEntries(Object.entries(SYMBOL).map(([type, s]) => [s, type]));
export const symbol = (type) => SYMBOL[type];

// ---------------------------------------------------------------- syntax trees

// Nodes are { t: type, … } with the fields of Python's ast; operators and contexts are nodes too.
const op = (t) => ({ t });
export const name = (id, ctx) => ({ t: 'Name', id, ctx: op(ctx) });
export const constant = (value) => ({ t: 'Constant', value: BigInt(value) });
export const binop = (left, o, right) => ({ t: 'BinOp', left, op: op(o), right });
export const compare = (left, o, right) => ({ t: 'Compare', left, ops: [op(o)], comparators: [right] });
export const assign = (id, value) => ({ t: 'Assign', targets: [name(id, 'Store')], value });
export const augassign = (id, o, value) => ({ t: 'AugAssign', target: name(id, 'Store'), op: op(o), value });
export const forRange = (id, count, body) => ({
  t: 'For',
  target: name(id, 'Store'),
  iter: { t: 'Call', func: name('range', 'Load'), args: [count] },
  body,
  orelse: [],
});
export const func = (body) => ({ t: 'FunctionDef', args: { t: 'arguments', args: PARAMS.map((arg) => ({ t: 'arg', arg })) }, body });

/** Child fields in the order of ast.iter_child_nodes. */
const FIELDS = {
  FunctionDef: ['args', 'body'],
  arguments: ['args'],
  Assign: ['targets', 'value'],
  AugAssign: ['target', 'op', 'value'],
  If: ['test', 'body', 'orelse'],
  For: ['target', 'iter', 'body', 'orelse'],
  While: ['test', 'body', 'orelse'],
  Return: ['value'],
  BinOp: ['left', 'op', 'right'],
  Compare: ['left', 'ops', 'comparators'],
  Name: ['ctx'],
  Call: ['func', 'args'],
};
export const children = (n) => (FIELDS[n.t] ?? []).flatMap((f) => n[f]);

export function preorder(fn) {
  const out = [];
  const walk = (n) => {
    out.push(n);
    const fields = FIELDS[n.t];
    if (!fields) return;
    for (const f of fields) {
      if (Array.isArray(n[f])) for (const c of n[f]) walk(c);
      else walk(n[f]);
    }
  };
  walk(fn);
  return out;
}

export const clone = (n) => {
  if (Array.isArray(n)) return n.map(clone);
  if (typeof n !== 'object') return n;
  const out = {};
  for (const k in n) out[k] = clone(n[k]);
  return out;
};

// ---------------------------------------------------------------- printing

const PREC = { Add: 1, Sub: 1, Mult: 2, FloorDiv: 2, Mod: 2 };

/**
 * The program as ast.unparse writes it: an array of lines, each an array of tokens
 * { text, node } where `node` is the pre-order index of the token's node (or undefined).
 */
export function print(fn) {
  const index = new Map(preorder(fn).map((n, i) => [n, i]));
  const lines = [];
  const tok = (text, n) => ({ text, node: n && index.get(n) });
  const expr = (n) => {
    if (n.t === 'Name') return [tok(n.id, n)];
    if (n.t === 'Constant') return [tok(String(n.value), n)];
    if (n.t === 'Call') return [tok('range('), ...expr(n.args[0]), tok(')')];
    if (n.t === 'Compare') return [...expr(n.left), tok(' '), tok(SYMBOL[n.ops[0].t], n.ops[0]), tok(' '), ...expr(n.comparators[0])];
    const p = PREC[n.op.t];
    const side = (s, bracket) => (s.t === 'BinOp' && bracket(PREC[s.op.t]) ? [tok('('), ...expr(s), tok(')')] : expr(s));
    return [...side(n.left, (q) => q < p), tok(' '), tok(SYMBOL[n.op.t], n.op), tok(' '), ...side(n.right, (q) => q <= p)];
  };
  const put = (depth, ...toks) => lines.push([tok('    '.repeat(depth)), ...toks]);
  const stmt = (s, depth, elif) => {
    if (s.t === 'Assign') put(depth, ...expr(s.targets[0]), tok(' '), tok('=', s), tok(' '), ...expr(s.value));
    else if (s.t === 'AugAssign') put(depth, ...expr(s.target), tok(' '), tok(SYMBOL[s.op.t], s.op), tok('=', s), tok(' '), ...expr(s.value));
    else if (s.t === 'Return') put(depth, tok('return'), tok(' '), ...expr(s.value));
    else if (s.t === 'Pass') put(depth, tok('pass'));
    else if (s.t === 'For') {
      put(depth, tok('for', s), tok(' '), ...expr(s.target), tok(' in '), ...expr(s.iter), tok(':'));
      for (const b of s.body) stmt(b, depth + 1);
    } else {
      put(depth, tok(elif ? 'elif' : s.t === 'If' ? 'if' : 'while', s), tok(' '), ...expr(s.test), tok(':'));
      for (const b of s.body) stmt(b, depth + 1);
      if (s.orelse.length === 1 && s.orelse[0].t === 'If') stmt(s.orelse[0], depth, true);
      else if (s.orelse.length) {
        put(depth, tok('else:'));
        for (const b of s.orelse) stmt(b, depth + 1);
      }
    }
  };
  lines.push([tok('def f(x, y):')]);
  for (const s of fn.body) stmt(s, 1);
  return lines;
}
export const lineText = (tokens) => tokens.map((t) => t.text).join('');
export const source = (fn) => print(fn).map(lineText).join('\n');

// ---------------------------------------------------------------- parsing

export class LanguageError extends Error {
  constructor(message, line) {
    super(line ? `Line ${line}: ${message}` : message);
    this.line = line;
  }
}

const TOKEN = /\s*(?:(\d+)|([A-Za-z_]\w*)|(\/\/=|\+=|-=|\*=|%=|==|!=|<=|>=|\/\/|[-+*%<>=():,])|(\S))/y;

/** Reads one line of code. Helpers throw a LanguageError that names the line. */
function reader(code, line) {
  const toks = [];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(code); m; m = TOKEN.exec(code)) {
    if (m[4]) throw new LanguageError(`"${m[4]}" is not part of the toy language`, line);
    toks.push(m[1] !== undefined ? { num: m[1] } : m[2] !== undefined ? { word: m[2] } : { sym: m[3] });
  }
  let k = 0;
  const fail = (want) => {
    const t = toks[k];
    throw new LanguageError(`expected ${want}, found ${t ? `"${t.num ?? t.word ?? t.sym}"` : 'the end of the line'}`, line);
  };
  const is = (s) => toks[k]?.sym === s || toks[k]?.word === s;
  const eat = (s) => {
    if (!is(s)) return false;
    k++;
    return true;
  };
  const need = (s) => {
    if (!eat(s)) fail(`"${s}"`);
  };
  const variable = (ctx) => {
    const w = toks[k]?.word;
    if (w === undefined) fail('a variable');
    if (!SLOTS.includes(w)) throw new LanguageError(`"${w}" is unknown; the model knows the variables ${SLOTS.join(', ')}`, line);
    k++;
    return name(w, ctx);
  };
  const atom = () => {
    if (eat('(')) {
      const e = sum();
      need(')');
      return e;
    }
    if (toks[k]?.num !== undefined) return constant(toks[k++].num);
    if (is('-')) throw new LanguageError('negative numbers are outside what the model was trained on; write 0 - n', line);
    return variable('Load');
  };
  const chain = (next, ops) => () => {
    let e = next();
    while (ops.includes(toks[k]?.sym)) {
      const o = OP[toks[k++].sym];
      e = binop(e, o, next());
    }
    return e;
  };
  const product = chain(atom, ['*', '//', '%']);
  const sum = chain(product, ['+', '-']);
  const condition = () => {
    const left = sum();
    const o = OP[toks[k]?.sym];
    if (!CMPOPS.includes(o)) fail('a comparison such as < or ==');
    k++;
    return compare(left, o, sum());
  };
  const end = () => {
    if (k < toks.length) fail('the end of the line');
  };
  const header = (read) => {
    const out = read();
    need(':');
    end();
    return out;
  };
  return { is, eat, need, variable, sum, condition, end, header, peek: () => toks[k] };
}

/** Parses the part of Python the model was trained on, and says what is outside it. */
export function parse(text) {
  const rows = [];
  for (const [i, raw] of text.split('\n').entries()) {
    const code = raw.replace(/#.*/, '').replace(/\t/g, '    ').trimEnd();
    if (code.trim()) rows.push({ indent: code.length - code.trimStart().length, code: code.trim(), line: i + 1 });
  }
  let r = 0;

  const block = (parent) => {
    const first = rows[r];
    if (!first || first.indent <= parent.indent) throw new LanguageError('expected an indented block after this line', parent.line);
    const out = [];
    while (rows[r]?.indent === first.indent) out.push(statement(rows[r]));
    if (rows[r]?.indent > first.indent) throw new LanguageError('unexpected indentation', rows[r].line);
    return out;
  };
  const branch = (row, p) => {
    const test = p.header(p.condition);
    const body = block(row);
    let orelse = [];
    const next = rows[r];
    if (next?.indent === row.indent) {
      const q = reader(next.code, next.line);
      if (q.eat('elif')) {
        r++;
        orelse = [branch(next, q)];
      } else if (q.eat('else')) {
        r++;
        q.header(() => {});
        orelse = block(next);
      }
    }
    return { t: 'If', test, body, orelse };
  };
  const statement = (row) => {
    r++;
    const p = reader(row.code, row.line);
    if (p.eat('pass')) {
      p.end();
      return { t: 'Pass' };
    }
    if (p.eat('if')) return branch(row, p);
    if (p.eat('while')) {
      const test = p.header(p.condition);
      return { t: 'While', test, body: block(row), orelse: [] };
    }
    if (p.eat('for')) {
      const target = p.variable('Store');
      for (const s of ['in', 'range', '(']) p.need(s);
      const count = p.sum();
      p.need(')');
      p.header(() => {});
      return forRange(target.id, count, block(row));
    }
    if (p.eat('return')) {
      const value = p.sum();
      p.end();
      return { t: 'Return', value };
    }
    for (const w of ['def', 'import', 'print', 'else', 'elif', 'break', 'continue'])
      if (p.is(w)) throw new LanguageError(`"${w}" cannot be used here`, row.line);
    const target = p.variable('Store');
    const sym = p.peek()?.sym ?? '';
    const o = OP[sym.slice(0, -1)];
    const aug = sym.length > 1 && sym.endsWith('=') && BINOPS.includes(o);
    p.need(aug ? sym : '=');
    const value = p.sum();
    p.end();
    return aug ? augassign(target.id, o, value) : assign(target.id, value);
  };

  if (!rows.length) throw new LanguageError('write a function f(x, y)');
  const head = rows[r++];
  if (!/^def\s+\w+\s*\(\s*x\s*,\s*y\s*\)\s*:$/.test(head.code)) throw new LanguageError('start with "def f(x, y):"', head.line);
  const fn = func(block(head));
  if (rows[r]) throw new LanguageError('this is outside the function', rows[r].line);
  if (fn.body.at(-1).t !== 'Return') throw new LanguageError('end the function with a return');
  if (preorder(fn).filter((n) => n.t === 'Return').length > 1) throw new LanguageError('only one return, at the end, is supported');
  return fn;
}

// ---------------------------------------------------------------- running

/** sign(v)·ceil(log2(|v|+1)) clipped to ±20 → 0..40; 41 = undefined. (The logarithm is |v|'s bit length.) */
export function valueBucket(v) {
  if (v === undefined) return 41;
  const bits = (n) => (n >= 1n << 20n ? 20 : 32 - Math.clz32(Number(n)));
  return v < 0n ? 20 - bits(-v) : 20 + bits(v);
}

/** Sets `line` on every statement: its offset from the `def` line, as the tracer reports it. */
export function numberLines(fn) {
  let line = 1;
  const block = (body) => {
    for (const s of body) {
      s.line = line++;
      if (s.body) block(s.body);
      if (!s.orelse?.length) continue;
      if (s.orelse.length > 1 || s.orelse[0].t !== 'If') line++; // "else:" has a line of its own, "elif" does not
      block(s.orelse);
    }
  };
  block(fn.body);
}

/** How a run ends: "return", "error" or "timeout". Thrown, but not an Error: those collect a slow stack trace. */
class Stop {
  constructor(outcome, result) {
    this.outcome = outcome;
    this.result = result;
  }
}
const HUGE = 1n << 100_000n;

const ARITH = {
  Add: (a, b) => a + b,
  Sub: (a, b) => a - b,
  Mult: (a, b) => a * b,
  // Python rounds division down, and the remainder takes the divisor's sign.
  FloorDiv: (a, b) => {
    if (b === 0n) throw new Stop('error', 'ZeroDivisionError');
    return a % b !== 0n && a < 0n !== b < 0n ? a / b - 1n : a / b;
  },
  Mod: (a, b) => {
    if (b === 0n) throw new Stop('error', 'ZeroDivisionError');
    const m = a % b;
    return m !== 0n && m < 0n !== b < 0n ? m + b : m;
  },
};
const TEST = { Lt: (a, b) => a < b, Gt: (a, b) => a > b, Eq: (a, b) => a === b, NotEq: (a, b) => a !== b, LtE: (a, b) => a <= b, GtE: (a, b) => a >= b };

function runOnce(fn, args, assigned, record) {
  const env = new Map(PARAMS.map((p, i) => [p, BigInt(args[i])]));
  const steps = [];
  let count = 0;
  // One entry per "line" event: before each statement, and again each time a loop returns to its header.
  const at = (line) => {
    if (count++ >= MAX_STEPS) throw new Stop('timeout', null);
    if (record) steps.push([line, ...SLOTS.map((s) => valueBucket(env.get(s)))]);
  };
  const calc = (o, a, b) => {
    const v = ARITH[o](a, b);
    if (v > HUGE || v < -HUGE) throw new Stop('error', 'a number too large to show');
    return v;
  };
  const value = (n) => {
    if (n.t === 'Constant') return n.value;
    if (n.t === 'BinOp') {
      const left = value(n.left);
      return calc(n.op.t, left, value(n.right));
    }
    const v = env.get(n.id);
    // A name assigned somewhere in the function is a local; any other is looked up as a global.
    if (v === undefined) throw new Stop('error', assigned.has(n.id) ? 'UnboundLocalError' : 'NameError');
    return v;
  };
  const holds = (n) => {
    const left = value(n.left);
    return TEST[n.ops[0].t](left, value(n.comparators[0]));
  };
  const exec = (body) => {
    for (const s of body) {
      at(s.line);
      if (s.t === 'Assign') env.set(s.targets[0].id, value(s.value));
      else if (s.t === 'AugAssign') {
        const left = value(s.target);
        env.set(s.target.id, calc(s.op.t, left, value(s.value)));
      } else if (s.t === 'If') exec(holds(s.test) ? s.body : s.orelse);
      else if (s.t === 'For') {
        const count = value(s.iter.args[0]);
        for (let i = 0n; i < count; i++) {
          env.set(s.target.id, i);
          exec(s.body);
          at(s.line);
        }
      } else if (s.t === 'While') {
        while (holds(s.test)) {
          exec(s.body);
          at(s.line);
        }
      } else if (s.t === 'Return') throw new Stop('return', value(s.value));
    }
  };
  try {
    exec(fn.body);
    throw new Error('the function has no return');
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return { steps, outcome: e.outcome, result: e.result, bucket: e.outcome === 'return' ? valueBucket(e.result) : undefined };
  }
}

/** Runs f on each test input: [{ steps: [[line, …value buckets]…], outcome, result, bucket }…]. */
export function run(fn, record = true, inputs = TEST_INPUTS) {
  numberLines(fn);
  const assigned = new Set(PARAMS);
  for (const n of preorder(fn)) if (n.t === 'Name' && n.ctx.t === 'Store') assigned.add(n.id);
  return inputs.map((args) => runOnce(fn, args, assigned, record));
}

/** Observable behaviour, as a comparable string. */
export const outputs = (traces) => traces.map((t) => `${t.outcome}:${t.result}`).join('|');
/** The same for a program, without recording its traces. */
export const behaviour = (fn) => outputs(run(fn, false));
export const showResult = (t) => (t.outcome === 'return' ? String(t.result) : t.outcome === 'timeout' ? 'never ends' : t.result);

// ---------------------------------------------------------------- edits

/** Every one-node edit { kind, node, new }, in the order of enumerate_actions. */
export function enumerateActions(fn) {
  const acts = [];
  for (const [i, n] of preorder(fn).entries()) {
    const add = (kind, list) => acts.push(...list.map((x) => ({ kind, node: i, new: x })));
    const others = (ops) => ops.map((_, j) => j).filter((j) => ops[j] !== n.t);
    if (n.t === 'Constant')
      add(
        'const',
        CONSTS.filter((c) => BigInt(c) !== n.value),
      );
    else if (BINOPS.includes(n.t)) add('binop', others(BINOPS));
    else if (CMPOPS.includes(n.t)) add('cmpop', others(CMPOPS));
    else if (n.t === 'Name' && n.ctx.t === 'Load' && SLOTS.includes(n.id))
      add(
        'var',
        [...PARAMS, ...LOCALS].filter((v) => v !== n.id).map((v) => SLOTS.indexOf(v)),
      );
    else if (['Assign', 'AugAssign', 'If', 'For'].includes(n.t)) add('delete', [0]);
  }
  return acts;
}

export function applyAction(fn, a) {
  const out = clone(fn);
  const nodes = preorder(out);
  const target = nodes[a.node];
  if (a.kind === 'const') target.value = BigInt(a.new);
  else if (a.kind === 'binop') target.t = BINOPS[a.new];
  else if (a.kind === 'cmpop') target.t = CMPOPS[a.new];
  else if (a.kind === 'var') target.id = SLOTS[a.new];
  else {
    for (const p of nodes)
      for (const f of ['body', 'orelse'])
        if (p[f]?.includes(target)) {
          const rest = p[f].filter((s) => s !== target);
          p[f] = rest.length ? rest : [{ t: 'Pass' }];
        }
  }
  return out;
}

// ---------------------------------------------------------------- graph

export const NODE_TYPES = [
  ...['FunctionDef', 'arguments', 'arg', 'Assign', 'AugAssign', 'If', 'For', 'While', 'Return', 'Pass'],
  ...['BinOp', 'Compare', 'Name', 'Constant', 'Call', 'Load', 'Store'],
  ...BINOPS,
  ...CMPOPS,
];
const TOKEN_VAR = 1;
const TOKEN_CONST = TOKEN_VAR + SLOTS.length + 1;

/** Node types, tokens and typed edges [type, from, to]: syntax (both ways), siblings and data flow. */
export function toGraph(fn) {
  const nodes = preorder(fn);
  const index = new Map(nodes.map((n, i) => [n, i]));
  const slot = (id) => TOKEN_VAR + (SLOTS.includes(id) ? SLOTS.indexOf(id) : SLOTS.length);
  const token = (n) => {
    if (n.t === 'Name') return slot(n.id);
    if (n.t === 'arg') return slot(n.arg);
    return n.t === 'Constant' ? TOKEN_CONST + valueBucket(n.value) : 0;
  };
  const edges = [];
  for (const n of nodes) {
    const me = index.get(n);
    const kids = children(n).map((c) => index.get(c));
    for (const c of kids) edges.push([0, me, c], [1, c, me]);
    for (let i = 0; i + 1 < kids.length; i++) edges.push([2, kids[i], kids[i + 1]], [3, kids[i + 1], kids[i]]);
  }
  // Each read of a variable links to the latest earlier write in program order.
  const write = new Map(fn.args.args.map((a) => [a.arg, index.get(a)]));
  for (const [i, n] of nodes.entries()) {
    if (n.t !== 'Name') continue;
    if (n.ctx.t === 'Store') write.set(n.id, i);
    else if (write.has(n.id)) edges.push([4, write.get(n.id), i], [5, i, write.get(n.id)]);
  }
  return { types: nodes.map((n) => NODE_TYPES.indexOf(n.t)), tokens: nodes.map(token), edges };
}

// ---------------------------------------------------------------- random programs

/** A small seeded generator (mulberry32). */
export function random(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (list) => list[Math.floor(next() * list.length)] };
}

/** A program from the same distribution as programs.generate (not the same program per seed). */
export function generate(rng) {
  let defined = [...PARAMS];
  const operand = () => (rng.next() < 0.6 ? name(rng.pick(defined), 'Load') : constant(rng.pick(CONSTS)));
  // Mostly divide by a non-zero constant so errors stay the exception, not the rule.
  const rhs = (o) => ((o === 'FloorDiv' || o === 'Mod') && rng.next() < 0.75 ? constant(rng.pick([2, 3, 5, 7])) : operand());
  const expr = (depth = 0) => {
    const o = rng.pick(BINOPS);
    const left = depth < 1 && rng.next() < 0.35 ? expr(depth + 1) : operand();
    return binop(left, o, rhs(o));
  };
  const write = () => {
    const target = rng.pick(LOCALS);
    if (defined.includes(target) && rng.next() < 0.4) return augassign(target, rng.pick(['Add', 'Sub', 'Mult']), operand());
    const node = assign(target, expr());
    if (!defined.includes(target)) defined.push(target);
    return node;
  };
  const writes = (n) => Array.from({ length: n }, write);
  const stmt = () => {
    const r = rng.next();
    const before = [...defined];
    if (r < 0.2) {
      const body = writes(rng.int(1, 2));
      defined = [...before]; // names only defined in a branch are not reliably defined
      const orelse = writes(1);
      defined = before;
      return { t: 'If', test: compare(operand(), rng.pick(CMPOPS), operand()), body, orelse };
    }
    if (r < 0.38) {
      const k = rng.int(2, 4);
      defined.push('i');
      const body = writes(rng.int(1, 2));
      defined = before;
      return forRange('i', constant(k), body);
    }
    if (r < 0.43 && defined.length > 2) {
      const v = rng.pick(defined.filter((d) => LOCALS.includes(d)));
      const step = augassign(v, 'Add', constant(rng.pick([1, 2, 3])));
      return { t: 'While', test: compare(name(v, 'Load'), 'Lt', constant(rng.pick([10, 20, 50]))), body: [step], orelse: [] };
    }
    return write();
  };
  const body = [write(), ...Array.from({ length: rng.int(3, 6) }, stmt)];
  body.push({ t: 'Return', value: expr() });
  return func(body);
}
