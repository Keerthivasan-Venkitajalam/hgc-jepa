// Breaking programs, ranking repairs, and keeping score: everything that needs no page. It also
// runs in background threads, where `contest` plays many rounds (see app.js).
import { applyAction, behaviour, enumerateActions, generate, random, run, toGraph } from './lang.js';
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

/** Every one-step edit of `bug`, best guess first. `fixes` is found by running the edited program. */
export function rank(model, good, bug) {
  const goal = model.execution(run(good));
  const context = model.context(toGraph(bug), run(bug));
  const start = performance.now();
  const ranked = enumerateActions(bug).map((action) => ({ action, energy: energy(model.predict(context, action), goal) }));
  const ms = performance.now() - start;
  const expected = behaviour(good);
  for (const c of ranked) c.fixes = behaviour(applyAction(bug, c.action)) === expected;
  ranked.sort((a, b) => a.energy - b.energy);
  return { ranked, nodes: context.nodes, ms };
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

/** What a background thread does with its share of the contest. */
export function contest({ weights, layout, seed, rounds }, report) {
  const model = new Model(unpack(weights, layout));
  const rng = random(seed);
  for (let i = 0; i < rounds; i++) report(round(model, rng));
}
