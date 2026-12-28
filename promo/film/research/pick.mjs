// Which real mistake should the film be about? Prints the short ones of some contest problems, with the number of tries
// that the network, luck and the old trick need.
//   node pick.mjs p03029,p02759
import { arrange, bugs, flat, lang, METHODS, model, rank, triesNeeded } from './engine.mjs';

const { parse, run, showResult, applyAction, source } = lang;
const problems = (process.argv[2] ?? 'p03029').split(',');
for (const b of bugs) {
  if (!problems.includes(b.problem) || b.bug.split('\n').length > 8) continue;
  let good, bug, ranked;
  try {
    good = parse(b.good);
    bug = parse(b.bug);
    ranked = rank(model, good, bug).ranked;
  } catch {
    continue;
  }
  const fix = ranked.find((c) => c.fixes);
  if (!fix) continue;
  const tries = METHODS.map((m) => `${m} ${Number(triesNeeded(arrange(ranked, m)).toFixed(1))}`).join(', ');
  const mended = source(applyAction(bug, fix.action));
  const gives = (p) => run(p, false).map(showResult).join(',');
  console.log(`${b.problem} #${b.wrong}, ${ranked.length} changes | ${tries} | ${flat(b.bug)} | fix ${mended === b.good ? '(the author’s own) ' : ''}${flat(mended)} | gives ${gives(bug)}, wanted ${gives(good)}`);
}
