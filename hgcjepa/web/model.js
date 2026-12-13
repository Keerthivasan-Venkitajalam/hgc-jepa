// The trained network of model.py, forward pass only, in plain JavaScript. Shapes, constants and
// the order of operations follow the PyTorch code; tests/test_web.py compares the numbers.
import { ACTION_KINDS, SLOTS, VALUE_BUCKETS } from './lang.js';

const T_HEAD = 40;
const T_TAIL = 24;
const NEW_TOKENS = 44;

/** Weights as { name: Float32Array }, from one little-endian float32 block and [[name, length]…]. */
export function unpack(buffer, layout) {
  const out = {};
  let at = 0;
  for (const [key, length] of layout) {
    out[key] = new Float32Array(buffer, at, length);
    at += length * 4;
  }
  return out;
}

/** erf by its series near zero and a continued fraction in the tails, to double precision. */
function erf(x) {
  const a = Math.abs(x);
  if (a > 6) return Math.sign(x);
  if (a < 2.2) {
    let term = a;
    let sum = a;
    for (let n = 1; n < 80 && Math.abs(term) > 1e-17 * sum; n++) {
      term *= (-a * a) / n;
      sum += term / (2 * n + 1);
    }
    return (Math.sign(x) * 2 * sum) / Math.sqrt(Math.PI);
  }
  let f = 0;
  for (let n = 80; n > 0; n--) f = (n * 0.5) / (a + f);
  return Math.sign(x) * (1 - Math.exp(-a * a) / ((a + f) * Math.sqrt(Math.PI)));
}

// The exact GELU, x·Φ(x), from a table: cubic Hermite interpolation between points 1/64 apart is
// good to about 1e-10 and many times faster than the series.
const STEP = 64;
const SPAN = 8;
const GELU = new Float64Array(2 * (2 * SPAN * STEP + 1)); // value, slope, value, slope, …
for (let i = 0; i < GELU.length / 2; i++) {
  const x = i / STEP - SPAN;
  const phi = 0.5 * (1 + erf(x / Math.SQRT2));
  GELU[2 * i] = x * phi;
  GELU[2 * i + 1] = (phi + (x * Math.exp(-0.5 * x * x)) / Math.sqrt(2 * Math.PI)) / STEP;
}
function gelu(x) {
  if (x >= SPAN) return x;
  if (x <= -SPAN) return 0;
  const at = (x + SPAN) * STEP;
  const i = Math.floor(at);
  const t = at - i;
  const k = 2 * i;
  const s = 1 - t;
  return s * s * ((1 + 2 * t) * GELU[k] + t * GELU[k + 1]) + t * t * ((3 - 2 * t) * GELU[k + 2] - s * GELU[k + 3]);
}
const silu = (x) => x / (1 + Math.exp(-x));
const softplus = (x) => (x > 30 ? x : Math.log1p(Math.exp(x)));

const EPS = 1e-5;
const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const norm = (v) => Math.max(EPS, Math.sqrt(dot(v, v)));

// The Poincaré ball with c = 1 (hyperbolic.py).
const project = (x) => {
  const n = norm(x);
  return n > 1 - 1e-3 ? x.map((v) => (v / n) * (1 - 1e-3)) : x;
};
const expmap0 = (v) => {
  const n = norm(v);
  const s = Math.tanh(n) / n;
  return project(v.map((x) => x * s));
};
const logmap0 = (y) => {
  const n = norm(y);
  const s = Math.atanh(Math.min(n, 1 - 1e-5)) / n;
  return y.map((x) => x * s);
};
const mobiusAdd = (x, y) => {
  const xy = dot(x, y);
  const x2 = dot(x, x);
  const y2 = dot(y, y);
  const den = Math.max(EPS, 1 + 2 * xy + x2 * y2);
  return project(x.map((v, i) => ((1 + 2 * xy + y2) * v + (1 - x2) * y[i]) / den));
};

// Vectors are plain arrays: at these sizes they are as fast as typed ones, and cheaper to make.
const zeros = (n) => new Array(n).fill(0);
const concat = (...parts) => {
  const out = [];
  for (const p of parts) for (let i = 0; i < p.length; i++) out.push(p[i]);
  return out;
};

export class Model {
  constructor(weights) {
    this.w = weights;
    this.dim = weights['context.layers.0.bias'].length;
  }

  get parameters() {
    return Object.values(this.w).reduce((n, w) => n + w.length, 0);
  }

  linear(layer, x) {
    const w = this.w[`${layer}.weight`];
    const b = this.w[`${layer}.bias`];
    const n = x.length;
    const out = [];
    // Four sums at a time (every width here is a multiple of four): several times faster than one.
    for (let i = 0, k = 0; k < w.length; i++) {
      let p = b ? b[i] : 0;
      let q = 0;
      let r = 0;
      let s = 0;
      for (let j = 0; j < n; j += 4, k += 4) {
        p += w[k] * x[j];
        q += w[k + 1] * x[j + 1];
        r += w[k + 2] * x[j + 2];
        s += w[k + 3] * x[j + 3];
      }
      out.push(p + q + r + s);
    }
    return out;
  }

  layerNorm(layer, x) {
    const g = this.w[`${layer}.weight`];
    const b = this.w[`${layer}.bias`];
    let mean = 0;
    for (const v of x) mean += v / x.length;
    let variance = 0;
    for (const v of x) variance += (v - mean) ** 2 / x.length;
    const sd = Math.sqrt(variance + EPS);
    return x.map((v, i) => ((v - mean) / sd) * g[i] + b[i]);
  }

  embed(table, i) {
    return this.w[`${table}.weight`].subarray(i * this.dim, (i + 1) * this.dim);
  }

  mlp(layer, x) {
    return this.linear(`${layer}.2`, this.linear(`${layer}.0`, x).map(gelu));
  }

  /** GraphEncoder: the code's embedding, and each node's tangent vector at the ball's origin. */
  graph({ types, tokens, edges }) {
    const { dim } = this;
    const inDegree = zeros(types.length);
    for (const [, , to] of edges) inDegree[to]++;
    let h = types.map((t, i) => {
      const a = this.embed('context.type_emb', t);
      const b = this.embed('context.tok_emb', tokens[i]);
      return expmap0(Array.from(a, (v, k) => 0.1 * (v + b[k])));
    });
    for (let l = 0; this.w[`context.layers.${l}.bias`]; l++) {
      const layer = `context.layers.${l}`;
      const bias = expmap0(Array.from(this.w[`${layer}.bias`]));
      const x = h.map(logmap0);
      const out = x.map((v) => this.linear(`${layer}.self_lin`, v));
      const sent = new Map(); // a node sends the same message along all its edges of one type
      for (const [type, from, to] of edges) {
        const key = type * types.length + from;
        if (!sent.has(key)) sent.set(key, this.linear(`${layer}.rel.${type}`, x[from]));
        const m = sent.get(key);
        for (let k = 0; k < dim; k++) out[to][k] += m[k];
      }
      h = h.map((v, i) => {
        const scale = 1 / Math.sqrt(Math.max(1, inDegree[i]));
        const message = this.layerNorm(
          `${layer}.norm`,
          out[i].map((z) => z * scale),
        ).map(gelu);
        return mobiusAdd(mobiusAdd(v, expmap0(message)), bias);
      });
    }
    const nodes = h.map(logmap0);
    const pooled = [...zeros(dim), ...nodes[0]];
    for (const v of nodes)
      for (let k = 0; k < dim; k++) {
        pooled[k] += v[k] / nodes.length;
        pooled[dim + k] = Math.max(pooled[dim + k], v[k]);
      }
    return { code: this.mlp('context.readout', pooled), nodes };
  }

  /** One selective state-space layer over a sequence, as the linear-time recurrence. */
  ssm(layer, sequence) {
    const { dim } = this;
    const d = this.w[`${layer}.d`];
    const heads = d.length;
    const width = dim / heads;
    const size = this.w[`${layer}.b_proj.bias`].length / heads;
    const rate = Array.from(this.w[`${layer}.a_log`], Math.exp);
    const h = new Float64Array(heads * size * width);
    return sequence.map((u) => {
      const both = this.linear(`${layer}.in_proj`, u);
      const x = both.slice(0, dim).map(silu);
      const gate = both.slice(dim).map(silu);
      const dt = this.linear(`${layer}.dt_proj`, u).map(softplus);
      const B = this.linear(`${layer}.b_proj`, u);
      const C = this.linear(`${layer}.c_proj`, u);
      const y = [];
      for (let a = 0; a < heads; a++) {
        const decay = Math.exp(-dt[a] * rate[a]);
        for (let p = 0; p < width; p++) {
          const at = a * width + p;
          let s = d[a] * x[at];
          for (let n = 0; n < size; n++) {
            const k = (a * size + n) * width + p;
            h[k] = decay * h[k] + dt[a] * B[a * size + n] * x[at];
            s += C[a * size + n] * h[k];
          }
          y.push(s * gate[at]);
        }
      }
      const o = this.linear(`${layer}.out`, y);
      return this.layerNorm(
        `${layer}.norm`,
        u.map((z, i) => z + o[i]),
      );
    });
  }

  /** TraceEncoder: one embedding for a program's executions on all test inputs. */
  execution(traces) {
    const { dim } = this;
    const total = zeros(dim);
    for (const t of traces) {
      // Long traces keep their start and their end.
      let steps = t.steps.length <= T_HEAD + T_TAIL ? t.steps : [...t.steps.slice(0, T_HEAD), ...t.steps.slice(-T_TAIL)];
      if (!steps.length) steps = [[0, ...SLOTS.map(() => 41)]];
      let x = steps.map(([line, ...values]) => {
        const v = Array.from(this.embed('target.line_emb', Math.min(line, 64)));
        for (const [s, bucket] of values.entries()) {
          const e = this.embed(`target.slot_emb.${s}`, bucket);
          for (let k = 0; k < dim; k++) v[k] += e[k];
        }
        return v;
      });
      for (let l = 0; this.w[`target.layers.${l}.d`]; l++) x = this.ssm(`target.layers.${l}`, x);
      const mean = zeros(dim);
      for (const v of x) for (let k = 0; k < dim; k++) mean[k] += v[k] / x.length;
      const outcome = this.embed('target.outcome_emb', ['return', 'error', 'timeout'].indexOf(t.outcome));
      const result = this.embed('target.result_emb', t.outcome === 'return' ? t.bucket : VALUE_BUCKETS);
      const end = Array.from(outcome, (v, k) => v + result[k]);
      const e = this.mlp('target.head', concat(x.at(-1), mean, end));
      for (let k = 0; k < dim; k++) total[k] += e[k] / traces.length;
    }
    return total;
  }

  /** Where the predictor starts: the program's code fused with its observed execution. */
  context(graph, traces) {
    const { code, nodes } = this.graph(graph);
    const seen = this.execution(traces);
    return { state: this.mlp('fuse', concat(code, seen)).map((v, i) => v + seen[i]), nodes };
  }

  /** The predicted execution embedding after one edit, without running it. */
  predict({ state, nodes }, action) {
    const kind = ACTION_KINDS.indexOf(action.kind);
    const a = this.mlp(
      'action.mlp',
      concat(this.embed('action.kind_emb', kind), nodes[action.node], this.embed('action.new_emb', kind * NEW_TOKENS + action.new)),
    );
    let h = this.linear('predictor.inp', concat(state, a));
    for (let l = 0; this.w[`predictor.blocks.${l}.0.bias`]; l++) {
      const step = this.linear(`predictor.blocks.${l}.1`, this.layerNorm(`predictor.blocks.${l}.0`, h)).map(gelu);
      h = h.map((v, i) => v + step[i]);
    }
    return this.linear('predictor.out', h);
  }
}

/** Squared distance between a predicted and an observed state (lower = compatible). */
export const energy = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
