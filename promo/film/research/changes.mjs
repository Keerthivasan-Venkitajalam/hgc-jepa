// Writes ../changes.mjs: the forty changes the film shows, and the sixty-four numbers of its first guesses.
//   node changes.mjs [file]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bugs, lang, model, rank } from './engine.mjs';

const { parse, run, enumerateActions, applyAction, source, toGraph } = lang;
const b = bugs.find((q) => q.wrong === 837814);
const good = parse(b.good);
const bug = parse(b.bug);
const key = (a) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v));
const order = enumerateActions(bug).map(key);
const split = (s) => s.split('\n').map((l) => l.trim());
const was = split(b.bug);
const two = (v) => [...v].map((x) => Number(x.toFixed(2)));
const seen = model.context(toGraph(bug), run(bug));
const { ranked } = rank(model, good, bug);
const rows = ranked.map((c, i) => {
  const program = applyAction(bug, c.action);
  const now = split(source(program));
  const at = was.findIndex((l, k) => l !== now[k]);
  const results = run(program, false);
  return {
    place: i + 1,
    came: order.indexOf(key(c.action)),
    line: now.length < was.length ? '' : now[at],
    gives: results[0].outcome === 'return' ? Number(results[0].result) : null,
    crashes: results.some((q) => q.outcome !== 'return'),
    far: Number(c.energy.toFixed(4)),
    fixes: c.fixes,
  };
});
const guesses = ranked.slice(0, 5).map((c) => two(model.predict(seen, c.action)));
const list = (a) => `[${a.map((r) => `\n  ${JSON.stringify(r)}`).join(',')},\n]`;
writeFileSync(
  process.argv[2] ?? fileURLToPath(new URL('../changes.mjs', import.meta.url)),
  `// The forty changes of the pie program, in the order the network put them (hgcjepa/web with weights/main.pt), and what
// each one really gives for three apples and five slices. Submission 837814 of "Apple Pie", from Project CodeNet.
export const CHANGES = ${JSON.stringify(rows, null, 1).replace(/\n {2}/g, ' ').replace(/\n }/g, ' }')};
/** The run you want, as the sixty-four numbers the network makes of it. */
export const GOAL = ${JSON.stringify(two(model.execution(run(good))))};
/** What it guesses, before running anything, that each of the first five changes would give. */
export const GUESSES = ${list(guesses)};
`,
);
