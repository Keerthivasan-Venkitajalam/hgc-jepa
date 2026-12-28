// Breaking programs, ranking repairs, and keeping score: everything that needs no page. It also
// runs in background threads, where `contest` plays many rounds (see app.js).
import { applyAction, behaviour, children, enumerateActions, generate, numberLines, parse, random, run, toGraph } from './lang.js';
import { Model, energy, unpack } from './model.js';

/** One edit that changes what the program returns, or null if there is none. */
export function breakOnce(good, rng) {
  const expected = behaviour(good);
  const left = enumerateActions(good);
  while (left.length) {
    const broken = applyAction(good, left.splice(rng.int(0, left.length - 1), 1)[0]);
    if (behaviour(broken) !== expected) return broken;
  }
  return null;
}

/** A random program that runs on every test input, and a broken version of it. */
export function breakable(rng) {
  for (;;) {
    const good = generate(rng);
    if (run(good, false).some((t) => t.outcome !== 'return')) continue;
    const bug = breakOnce(good, rng);
    if (bug) return { good, bug };
  }
}

const answers = (traces) => traces.map((t) => `${t.outcome}:${t.result}`);

/** The source line of every node, counted from the `def` line the way traces count them. */
export function nodeLines(fn) {
  numberLines(fn);
  const lines = [];
  const walk = (n, line) => {
    const mine = n.line ?? line;
    lines.push(mine);
    for (const c of children(n)) walk(c, mine);
  };
  walk(fn, 0);
  return lines;
}

/** How suspicious each line is (Ochiai): high if the failing inputs run it and the others do not. */
export function ochiai(traces, goal) {
  const wrong = answers(traces).map((a, i) => a !== answers(goal)[i]);
  const failed = wrong.filter(Boolean).length;
  const seen = new Map();
  for (const [i, t] of traces.entries())
    for (const line of new Set(t.steps.map((s) => s[0]))) {
      const [ef, ep] = seen.get(line) ?? [0, 0];
      seen.set(line, wrong[i] ? [ef + 1, ep] : [ef, ep + 1]);
    }
  return new Map([...seen].map(([line, [ef, ep]]) => [line, failed ? ef / Math.sqrt(failed * (ef + ep)) : 0]));
}

/**
 * Every one-step edit of `bug`: the network's `energy` (distance from the goal it imagines), the
 * `suspicion` of the line it is on, and, found by running it, how many inputs come out `right`.
 */
export function rank(model, good, bug) {
  const wanted = run(good);
  const seen = run(bug);
  const goal = model.execution(wanted);
  const context = model.context(toGraph(bug), seen);
  const start = performance.now();
  const edits = enumerateActions(bug).map((action) => ({ action, energy: energy(model.predict(context, action), goal) }));
  const ms = performance.now() - start;
  const lines = nodeLines(bug);
  const suspicion = ochiai(seen, wanted);
  const expected = answers(wanted);
  for (const c of edits) {
    c.suspicion = suspicion.get(lines[c.action.node]) ?? 0;
    c.right = answers(run(applyAction(bug, c.action), false)).filter((a, i) => a === expected[i]).length;
    c.fixes = c.right === expected.length;
  }
  return { ranked: arrange(edits, 'network').flat(), nodes: context.nodes, ms };
}

export const METHODS = ['blind', 'network', 'lines', 'both'];

/** The order a method tries the edits in, as groups that tie. */
export function arrange(edits, method) {
  const key = (c) => [method === 'lines' || method === 'both' ? -c.suspicion : 0, method === 'network' || method === 'both' ? c.energy : 0];
  const compare = (p, q) => p[0] - q[0] || p[1] - q[1];
  const sorted = edits.map((c) => [key(c), c]).sort((a, b) => compare(a[0], b[0]));
  const groups = [];
  for (const [i, [k, c]] of sorted.entries()) {
    if (i && !compare(k, sorted[i - 1][0])) groups.at(-1).push(c);
    else groups.push([c]);
  }
  return groups;
}

/** The chance that k tries in this order reach a fix, over the random order inside each group. */
export function foundWithin(groups, k) {
  let tried = 0;
  for (const g of groups) {
    const fixes = g.filter((c) => c.fixes).length;
    if (fixes) return luck(g.length, fixes, Math.max(0, k - tried));
    tried += g.length;
  }
  return 0;
}

/** The average number of tries up to the first fix, or null if there is none. */
export function triesNeeded(groups) {
  let tried = 0;
  for (const g of groups) {
    const fixes = g.filter((c) => c.fixes).length;
    if (fixes) return tried + (g.length + 1) / (fixes + 1);
    tried += g.length;
  }
  return null;
}

/** The chance that at least one of k random picks is among the `good` ones of n. */
export function luck(n, good, k) {
  let miss = 1;
  for (let j = 0; j < Math.min(k, n); j++) miss *= Math.max(0, (n - good - j) / (n - j));
  return 1 - miss;
}

/** One round: breaks a program one edit can fix. `first` is where the first real fix is ranked, from 0. */
export function round(model, rng) {
  for (;;) {
    const { good, bug } = breakable(rng);
    const { ranked } = rank(model, good, bug);
    const first = ranked.findIndex((c) => c.fixes);
    if (first >= 0) return { first, edits: ranked.length, fixes: ranked.filter((c) => c.fixes).length };
  }
}

/** One bug, all four orders: the chance of a fix within 1, 2, … `most` tries. Null if no edit fixes it. */
export function race(model, good, bug, most) {
  const { ranked } = rank(model, good, bug);
  if (!ranked.some((c) => c.fixes)) return null;
  return METHODS.map((m) => {
    const groups = arrange(ranked, m);
    return Array.from({ length: most }, (_, k) => foundWithin(groups, k + 1));
  });
}

/** What a background thread does with its share of the race: the bugs it is given, or random ones. */
export function races({ weights, layout, seed, rounds, bugs, most }, report) {
  const model = new Model(unpack(weights, layout));
  if (bugs) for (const [good, bug] of bugs) report(race(model, parse(good), parse(bug), most));
  const rng = random(seed);
  for (let done = 0; done < (rounds ?? 0); ) {
    const { good, bug } = breakable(rng);
    const result = race(model, good, bug, most);
    if (!result) continue;
    report(result);
    done++;
  }
}

/** One long comparison of the network with luck (scripts/repair_many.mjs). */
export function contest({ weights, layout, seed, rounds }, report) {
  const model = new Model(unpack(weights, layout));
  const rng = random(seed);
  for (let i = 0; i < rounds; i++) report(round(model, rng));
}
