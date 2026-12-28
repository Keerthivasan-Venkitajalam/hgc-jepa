// The mistake the film is about, submission 837814 of "Apple Pie": every change, in the network's order, and what it gives.
//   node star.mjs
import { arrange, bugs, flat, lang, METHODS, model, rank, triesNeeded } from './engine.mjs';

const { parse, run, showResult, applyAction, source } = lang;
const b = bugs.find((q) => q.wrong === 837814);
const good = parse(b.good);
const bug = parse(b.bug);
const { ranked } = rank(model, good, bug);
console.log(`${b.problem} #${b.wrong}\nwrong: ${flat(b.bug)}\nright: ${flat(b.good)}\n`);
for (const m of METHODS) console.log(`${m}: ${triesNeeded(arrange(ranked, m))} tries`);
ranked.forEach((c, i) => {
  const now = applyAction(bug, c.action);
  console.log(`${i + 1}`.padStart(3), c.energy.toFixed(4), c.fixes ? 'FIX' : '   ', flat(source(now)), '->', run(now, false).map(showResult).join(','));
});
