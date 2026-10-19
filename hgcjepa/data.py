"""Builds (program, edit, execution trace) triplets and batches them."""

from __future__ import annotations

import random
from dataclasses import dataclass, field

import torch

from .graph import Graph, batch_graphs, to_graph
from .programs import (
    ACTION_KINDS,
    SLOTS,
    TEST_INPUTS,
    VALUE_BUCKETS,
    Action,
    Trace,
    apply,
    enumerate_actions,
    generate,
    outputs,
    run,
    source,
    value_bucket,
)

T_HEAD, T_TAIL = 40, 24  # long traces keep their start and their end


@dataclass
class ProgramExample:
    src: str
    graph: Graph
    base: list[Trace]  # traces of the unedited program
    actions: list[Action]
    traces: list[list[Trace]]  # traces after each action
    # Two-step chains for rollout training: (index of the first action, graph after it,
    # a second action, traces after both). Empty in datasets built without rollouts.
    chains: list[tuple[int, Graph, Action, list[Trace]]] = field(default_factory=list)

    def signature(self, i: int) -> tuple:
        return tuple(t.signature() for t in self.traces[i])


def build(n_programs: int, actions_per_program: int, seed: int, rollouts: int = 0) -> list[ProgramExample]:
    """`rollouts` > 0 adds that many two-edit chains per program. They are drawn from a
    separate random stream, so the one-edit data is identical with or without them."""
    rng = random.Random(seed)
    chain_rng = random.Random(seed * 7919 + 1)
    out: list[ProgramExample] = []
    while len(out) < n_programs:
        fn = generate(rng)
        base = run(fn)
        # Skip programs that already fail on most inputs: little to learn from.
        if sum(t.outcome == "return" for t in base) < len(TEST_INPUTS) // 2:
            continue
        candidates = enumerate_actions(fn)
        if len(candidates) < actions_per_program:
            continue
        acts = rng.sample(candidates, actions_per_program)
        ex = ProgramExample(source(fn), to_graph(fn), base, acts, [run(apply(fn, a)) for a in acts])
        for i in chain_rng.sample(range(actions_per_program), min(rollouts, actions_per_program)):
            mid = apply(fn, acts[i])
            nxt = enumerate_actions(mid)
            if nxt:
                a2 = chain_rng.choice(nxt)
                ex.chains.append((i, to_graph(mid), a2, run(apply(mid, a2))))
        out.append(ex)
    return out


def trace_tensors(traces: list[Trace]):
    """lines [I, T], values [I, T, S], outcome [I], result [I] for one program's traces."""
    seqs = []
    for t in traces:
        steps = t.steps if len(t.steps) <= T_HEAD + T_TAIL else t.steps[:T_HEAD] + t.steps[-T_TAIL:]
        seqs.append(steps or [(0, tuple([41] * len(SLOTS)))])
    T = max(len(s) for s in seqs)
    lines = torch.zeros(len(traces), T, dtype=torch.long)
    values = torch.full((len(traces), T, len(SLOTS)), 41, dtype=torch.long)
    mask = torch.zeros(len(traces), T, dtype=torch.bool)
    for i, s in enumerate(seqs):
        for j, (line, vals) in enumerate(s):
            lines[i, j] = min(line, 64)
            values[i, j] = torch.tensor(vals)
            mask[i, j] = True
    outcome = torch.tensor([["return", "error", "timeout"].index(t.outcome) for t in traces])
    result = torch.tensor([value_bucket(t.result) if t.outcome == "return" else VALUE_BUCKETS for t in traces])
    return lines, values, mask, outcome, result


def stack_traces(groups: list[list[Trace]]):
    """Pads and stacks trace tensors of several programs: [B, I, T, …]."""
    parts = [trace_tensors(g) for g in groups]
    T = max(p[0].shape[1] for p in parts)

    def pad(x, fill):
        if x.shape[1] == T:
            return x
        shape = list(x.shape)
        shape[1] = T - x.shape[1]
        return torch.cat([x, torch.full(shape, fill, dtype=x.dtype)], 1)

    lines = torch.stack([pad(p[0], 0) for p in parts])
    values = torch.stack([pad(p[1], 41) for p in parts])
    mask = torch.stack([pad(p[2], False) for p in parts])
    outcome = torch.stack([p[3] for p in parts])
    result = torch.stack([p[4] for p in parts])
    return lines, values, mask, outcome, result


@dataclass
class Batch:
    graphs: tuple
    prog_idx: torch.Tensor
    kind: torch.Tensor
    node: torch.Tensor
    new: torch.Tensor
    targets: tuple
    base: tuple  # traces of the unedited programs (the observed current state)
    # Two-step chains: graphs after the first edit, which first-step prediction each continues,
    # the second edit, and the traces after both. None when the examples carry no chains.
    chain: tuple | None = None


def collate(examples: list[ProgramExample]) -> Batch:
    prog_idx, kind, node, new, groups = [], [], [], [], []
    c_graphs, c_first, c_kind, c_node, c_new, c_traces = [], [], [], [], [], []
    for p, ex in enumerate(examples):
        start = len(prog_idx)
        for a, tr in zip(ex.actions, ex.traces, strict=True):
            prog_idx.append(p)
            kind.append(ACTION_KINDS.index(a.kind))
            node.append(a.node)
            new.append(a.new)
            groups.append(tr)
        for i, g, a2, tr2 in getattr(ex, "chains", []):  # older pickled datasets have no chains
            c_graphs.append(g)
            c_first.append(start + i)
            c_kind.append(ACTION_KINDS.index(a2.kind))
            c_node.append(a2.node)
            c_new.append(a2.new)
            c_traces.append(tr2)
    chain = (
        (
            batch_graphs(c_graphs),
            torch.tensor(c_first),
            torch.tensor(c_kind),
            torch.tensor(c_node),
            torch.tensor(c_new),
            stack_traces(c_traces),
        )
        if c_graphs
        else None
    )
    return Batch(
        batch_graphs([ex.graph for ex in examples]),
        torch.tensor(prog_idx),
        torch.tensor(kind),
        torch.tensor(node),
        torch.tensor(new),
        stack_traces(groups),
        stack_traces([ex.base for ex in examples]),
        chain,
    )


def behaviour_changes(ex: ProgramExample) -> float:
    """Share of this program's edits that change observable outputs."""
    base = outputs(ex.base)
    return sum(outputs(t) != base for t in ex.traces) / len(ex.traces)
