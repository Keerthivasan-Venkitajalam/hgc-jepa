"""AST → typed graph (syntax edges plus data-flow edges)."""

from __future__ import annotations

import ast
from dataclasses import dataclass
from itertools import pairwise

import torch

from .programs import BINOPS, CMPOPS, SLOTS, preorder, value_bucket

NODE_TYPES = [
    "FunctionDef",
    "arguments",
    "arg",
    "Assign",
    "AugAssign",
    "If",
    "For",
    "While",
    "Return",
    "Pass",
    "BinOp",
    "Compare",
    "Name",
    "Constant",
    "Call",
    "Load",
    "Store",
] + [op.__name__ for op in BINOPS + CMPOPS]
NODE_TYPE_ID = {n: i for i, n in enumerate(NODE_TYPES)}
UNKNOWN_TYPE = len(NODE_TYPES)

# Token per node: variable slot, constant bucket, or nothing.
TOKEN_NONE = 0
TOKEN_VAR = 1  # + slot
TOKEN_CONST = TOKEN_VAR + len(SLOTS) + 1  # + value bucket
N_TOKENS = TOKEN_CONST + 43

EDGE_TYPES = ["child", "parent", "next", "prev", "flow", "flow_rev"]


@dataclass
class Graph:
    node_type: torch.Tensor  # [N]
    token: torch.Tensor  # [N]
    edges: torch.Tensor  # [2, E]
    edge_type: torch.Tensor  # [E]

    @property
    def num_nodes(self) -> int:
        return self.node_type.numel()


def to_graph(fn: ast.FunctionDef) -> Graph:
    nodes = preorder(fn)
    index = {id(n): i for i, n in enumerate(nodes)}
    types, tokens = [], []
    for n in nodes:
        types.append(NODE_TYPE_ID.get(type(n).__name__, UNKNOWN_TYPE))
        if isinstance(n, ast.Name):
            tokens.append(TOKEN_VAR + (SLOTS.index(n.id) if n.id in SLOTS else len(SLOTS)))
        elif isinstance(n, ast.Constant):
            tokens.append(TOKEN_CONST + value_bucket(n.value))
        elif isinstance(n, ast.arg):
            tokens.append(TOKEN_VAR + (SLOTS.index(n.arg) if n.arg in SLOTS else len(SLOTS)))
        else:
            tokens.append(TOKEN_NONE)

    src, dst, et = [], [], []

    def add(a, b, t):
        src.append(a)
        dst.append(b)
        et.append(EDGE_TYPES.index(t))

    for n in nodes:
        children = list(ast.iter_child_nodes(n))
        for c in children:
            add(index[id(n)], index[id(c)], "child")
            add(index[id(c)], index[id(n)], "parent")
        for a, b in pairwise(children):
            add(index[id(a)], index[id(b)], "next")
            add(index[id(b)], index[id(a)], "prev")

    # Data flow: each read of a variable links to the latest earlier write in program order.
    last_write: dict[str, int] = {a.arg: index[id(a)] for a in fn.args.args}
    for n in nodes:
        if isinstance(n, ast.Name):
            if isinstance(n.ctx, ast.Store):
                last_write[n.id] = index[id(n)]
            elif n.id in last_write:
                add(last_write[n.id], index[id(n)], "flow")
                add(index[id(n)], last_write[n.id], "flow_rev")

    return Graph(
        torch.tensor(types, dtype=torch.long),
        torch.tensor(tokens, dtype=torch.long),
        torch.tensor([src, dst], dtype=torch.long),
        torch.tensor(et, dtype=torch.long),
    )


def batch_graphs(graphs: list[Graph]):
    """Concatenates graphs into one disjoint graph; returns tensors and per-graph node offsets."""
    offsets, node_type, token, edges, edge_type, graph_id = [], [], [], [], [], []
    n = 0
    for g, gr in enumerate(graphs):
        offsets.append(n)
        node_type.append(gr.node_type)
        token.append(gr.token)
        edges.append(gr.edges + n)
        edge_type.append(gr.edge_type)
        graph_id.append(torch.full((gr.num_nodes,), g, dtype=torch.long))
        n += gr.num_nodes
    return (
        torch.cat(node_type),
        torch.cat(token),
        torch.cat(edges, dim=1),
        torch.cat(edge_type),
        torch.cat(graph_id),
        torch.tensor(offsets, dtype=torch.long),
    )
