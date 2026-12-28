// Runs the browser port on the programs test_web.py sends, and prints what it computed.
import { readFileSync } from 'node:fs';
import { applyAction, behaviour, enumerateActions, generate, parse, random, run, source, toGraph } from '../hgcjepa/web/lang.js';
import { METHODS, arrange, foundWithin, nodeLines, rank, triesNeeded } from '../hgcjepa/web/engine.js';
import { Model, energy, unpack } from '../hgcjepa/web/model.js';

const { layout, weights, cases, generated } = JSON.parse(readFileSync(0, 'utf8'));
const bytes = readFileSync(weights);
const model = new Model(unpack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), layout));
const trace = (t) => ({ steps: t.steps, outcome: t.outcome, result: t.result === null ? null : String(t.result) });

const results = cases.map(({ bug, good }) => {
  const fn = parse(bug);
  const traces = run(fn);
  const goal = model.execution(run(parse(good)));
  const context = model.context(toGraph(fn), traces);
  const actions = enumerateActions(fn);
  const { ranked } = rank(model, parse(good), fn);
  const groups = METHODS.map((m) => arrange(ranked, m));
  return {
    lines: nodeLines(fn),
    ranked: ranked.map((c) => [[c.action.kind, c.action.node, c.action.new], c.suspicion, c.right]),
    found: groups.map((g) => [1, 5, 10, 20].map((k) => foundWithin(g, k))),
    tries: triesNeeded(groups[0]),
    source: source(fn),
    traces: traces.map(trace),
    graph: toGraph(fn),
    actions: actions.map((a) => [a.kind, a.node, a.new]),
    edited: actions.map((a) => source(applyAction(fn, a))),
    outputs: actions.map((a) => behaviour(applyAction(fn, a))),
    nodes: context.nodes.map((v) => [...v]),
    state: [...context.state],
    energies: actions.map((a) => energy(model.predict(context, a), goal)),
  };
});
const programs = Array.from({ length: generated }, (_, seed) => generate(random(seed)));
console.log(
  JSON.stringify({
    parameters: model.parameters,
    results,
    generated: programs.map((fn) => ({ source: source(fn), traces: run(fn).map(trace), roundTrip: source(parse(source(fn))) })),
  }),
);
