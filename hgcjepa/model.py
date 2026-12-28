"""The latent execution world model.

    context encoder  f_θ : program AST graph       → s_x   (hyperbolic GNN)
    action encoder        : edit + its target node  → a
    target encoder   f_θ' : execution traces        → s_y   (selective SSM)
    predictor        g_φ  : (s_x, a)                → ŝ_y

Loss (LeWorldModel style, no EMA / stop-gradient):  ‖ŝ_y − s_y‖² + λ·SIGReg.
"""

from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F

from .graph import EDGE_TYPES, N_TOKENS, NODE_TYPES
from .hyperbolic import expmap0, logmap0, mobius_add, project
from .programs import ACTION_KINDS, BINOPS, CMPOPS, SLOTS, VALUE_BUCKETS

N_NEW_TOKENS = max(VALUE_BUCKETS, len(BINOPS), len(CMPOPS), len(SLOTS)) + 1


# ------------------------------------------------------------------ SIGReg


def sigreg(z: torch.Tensor, num_slices: int = 64, num_t: int = 17, t_max: float = 3.0) -> torch.Tensor:
    """Sketched Isotropic Gaussian Regulariser (LeJEPA / LeWorldModel).

    Projects the batch onto random unit directions (Cramér–Wold) and measures,
    per direction, the Epps–Pulley distance between the empirical
    characteristic function and that of N(0, 1):
        EP = ∫ |φ̂(t) − e^{−t²/2}|² e^{−t²/2} dt   (trapezoid rule)
    A collapsed or low-rank embedding cannot be Gaussian along every direction.
    """
    n, d = z.shape
    dirs = F.normalize(torch.randn(d, num_slices, device=z.device), dim=0)
    x = z @ dirs  # [n, slices]
    t = torch.linspace(-t_max, t_max, num_t, device=z.device)
    tx = x.unsqueeze(-1) * t  # [n, slices, T]
    re = torch.cos(tx).mean(0)
    im = torch.sin(tx).mean(0)
    target = torch.exp(-0.5 * t**2)
    err = (re - target) ** 2 + im**2  # [slices, T]
    weight = torch.exp(-0.5 * t**2)
    ep = torch.trapezoid(err * weight, t, dim=-1)
    return n * ep.mean()


def effective_rank(z: torch.Tensor) -> float:
    """exp(entropy of the normalised singular values): 1 for a collapsed embedding, d for isotropic."""
    s = torch.linalg.svdvals(z - z.mean(0))
    p = s / s.sum().clamp_min(1e-12)
    return float(torch.exp(-(p * torch.log(p.clamp_min(1e-12))).sum()))


# ------------------------------------------------------------------ context encoder


class HGCNLayer(nn.Module):
    """Hyperbolic graph convolution (Chami et al., 2019): transform and aggregate in
    the tangent space at the origin, with a Möbius bias, then map back to the ball."""

    def __init__(self, dim: int, c: float, hyperbolic: bool):
        super().__init__()
        self.c, self.hyperbolic = c, hyperbolic
        self.self_lin = nn.Linear(dim, dim)
        self.rel = nn.ModuleList(nn.Linear(dim, dim, bias=False) for _ in EDGE_TYPES)
        self.bias = nn.Parameter(torch.zeros(dim))
        self.norm = nn.LayerNorm(dim)

    def forward(self, h: torch.Tensor, edges: torch.Tensor, edge_type: torch.Tensor) -> torch.Tensor:
        x = logmap0(h, self.c) if self.hyperbolic else h
        out = self.self_lin(x)
        src, dst = edges
        deg = h.new_zeros(h.shape[0], 1).index_add_(0, dst, h.new_ones(dst.numel(), 1)).clamp_min(1)
        for t, lin in enumerate(self.rel):
            m = edge_type == t
            if m.any():
                out = out.index_add(0, dst[m], lin(x[src[m]]))
        out = F.gelu(self.norm(out / deg.sqrt()))
        if not self.hyperbolic:
            return h + out
        # Möbius residual: h ⊕ exp0(out), then a hyperbolic bias.
        h_new = mobius_add(h, expmap0(out, self.c), self.c)
        return project(mobius_add(h_new, expmap0(self.bias, self.c), self.c), self.c)


class GraphEncoder(nn.Module):
    def __init__(self, dim: int = 64, layers: int = 3, c: float = 1.0, hyperbolic: bool = True):
        super().__init__()
        self.c, self.hyperbolic = c, hyperbolic
        self.type_emb = nn.Embedding(len(NODE_TYPES) + 1, dim)
        self.tok_emb = nn.Embedding(N_TOKENS, dim)
        self.layers = nn.ModuleList(HGCNLayer(dim, c, hyperbolic) for _ in range(layers))
        self.readout = nn.Sequential(nn.Linear(2 * dim, dim), nn.GELU(), nn.Linear(dim, dim))

    def forward(self, node_type, token, edges, edge_type, graph_id, num_graphs):
        x = 0.1 * (self.type_emb(node_type) + self.tok_emb(token))
        h = expmap0(x, self.c) if self.hyperbolic else x
        for layer in self.layers:
            h = layer(h, edges, edge_type)
        tangent = logmap0(h, self.c) if self.hyperbolic else h  # Euclidean view of node states
        dim = tangent.shape[1]
        counts = tangent.new_zeros(num_graphs, 1).index_add_(0, graph_id, tangent.new_ones(graph_id.numel(), 1)).clamp_min(1)
        mean = tangent.new_zeros(num_graphs, dim).index_add_(0, graph_id, tangent) / counts
        mx = tangent.new_full((num_graphs, dim), -1e9).scatter_reduce(0, graph_id[:, None].expand(-1, dim), tangent, "amax")
        return self.readout(torch.cat([mean, mx], -1)), tangent


# ------------------------------------------------------------------ target encoder


class SelectiveSSM(nn.Module):
    """A Mamba-2-style selective state-space layer: scalar-times-identity state
    matrix per head, input-dependent step size, B and C.

    With a scalar decay per head, the recurrence
        h_t = a_t h_{t-1} + dt_t B_t x_tᵀ,   y_t = C_t h_t + D x_t
    equals masked attention with a 1-semiseparable decay matrix
        y_i = Σ_{j≤i} (C_i·B_j) · exp(Σ_{k=j+1..i} log a_k) · dt_j · x_j
    (state-space duality). `forward` uses that quadratic form, which batches
    well for short traces; `forward_recurrent` is the linear-time scan, kept
    as the reference the tests compare against."""

    def __init__(self, dim: int, heads: int = 4, state: int = 16):
        super().__init__()
        assert dim % heads == 0
        self.h, self.n, self.p = heads, state, dim // heads
        self.in_proj = nn.Linear(dim, 2 * dim)
        self.dt_proj = nn.Linear(dim, heads)
        self.b_proj = nn.Linear(dim, heads * state)
        self.c_proj = nn.Linear(dim, heads * state)
        self.a_log = nn.Parameter(torch.log(torch.linspace(1, 8, heads)))
        self.d = nn.Parameter(torch.ones(heads))
        self.out = nn.Linear(dim, dim)
        self.norm = nn.LayerNorm(dim)

    def _inputs(self, u, mask):
        b, t, _ = u.shape
        x, gate = self.in_proj(u).chunk(2, -1)
        x = F.silu(x).view(b, t, self.h, self.p)
        m = mask[..., None].to(u.dtype)
        dt = F.softplus(self.dt_proj(u)) * m  # padding neither writes nor decays
        log_a = dt * -torch.exp(self.a_log)
        bm = self.b_proj(u).view(b, t, self.h, self.n)
        cm = self.c_proj(u).view(b, t, self.h, self.n)
        return x, gate, dt, log_a, bm, cm

    def _finish(self, u, y, gate):
        b, t, _ = u.shape
        return self.norm(u + self.out(y.reshape(b, t, -1) * F.silu(gate)))

    def forward(self, u: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        x, gate, dt, log_a, bm, cm = self._inputs(u, mask)
        t = u.shape[1]
        cs = torch.cumsum(log_a, 1)  # [b, t, h]
        seg = cs[:, :, None, :] - cs[:, None, :, :]  # [b, i, j, h] = Σ_{k=j+1..i} log a_k
        causal = torch.tril(torch.ones(t, t, dtype=torch.bool, device=u.device))[None, :, :, None]
        decay = torch.exp(seg.masked_fill(~causal, float("-inf")))
        scores = torch.einsum("bihn,bjhn->bijh", cm, bm) * decay * dt[:, None, :, :]
        y = torch.einsum("bijh,bjhp->bihp", scores, x) + self.d[None, None, :, None] * x
        return self._finish(u, y, gate)

    def forward_recurrent(self, u: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        x, gate, dt, log_a, bm, cm = self._inputs(u, mask)
        b, t, _ = u.shape
        state = u.new_zeros(b, self.h, self.n, self.p)
        ys = []
        for i in range(t):
            state = torch.exp(log_a[:, i])[..., None, None] * state + dt[:, i, :, None, None] * bm[:, i, :, :, None] * x[:, i, :, None, :]
            ys.append(torch.einsum("bhn,bhnp->bhp", cm[:, i], state) + self.d[None, :, None] * x[:, i])
        return self._finish(u, torch.stack(ys, 1), gate)


class TraceEncoder(nn.Module):
    """Encodes the execution traces of one program (one per test input) into s_y."""

    def __init__(self, dim: int = 64, layers: int = 2, max_lines: int = 64):
        super().__init__()
        self.line_emb = nn.Embedding(max_lines + 1, dim)
        self.slot_emb = nn.ModuleList(nn.Embedding(VALUE_BUCKETS, dim) for _ in SLOTS)
        self.outcome_emb = nn.Embedding(3, dim)
        self.result_emb = nn.Embedding(VALUE_BUCKETS + 1, dim)
        self.layers = nn.ModuleList(SelectiveSSM(dim) for _ in range(layers))
        self.head = nn.Sequential(nn.Linear(3 * dim, dim), nn.GELU(), nn.Linear(dim, dim))

    def forward(self, lines, values, mask, outcome, result):
        # lines [B, I, T], values [B, I, T, S], mask [B, I, T], outcome/result [B, I]
        bsz, n_in, t = lines.shape
        x = self.line_emb(lines)
        for s, emb in enumerate(self.slot_emb):
            x = x + emb(values[..., s])
        x = x.view(bsz * n_in, t, -1)
        m = mask.view(bsz * n_in, t)
        for layer in self.layers:
            x = layer(x, m)
        lengths = m.sum(1).clamp_min(1)
        last = x[torch.arange(x.shape[0]), lengths - 1]
        mean = (x * m[..., None]).sum(1) / lengths[:, None]
        end = self.outcome_emb(outcome.view(-1)) + self.result_emb(result.view(-1))
        per_input = self.head(torch.cat([last, mean, end], -1)).view(bsz, n_in, -1)
        return per_input.mean(1)


# ------------------------------------------------------------------ actions and predictor


class ActionEncoder(nn.Module):
    """An edit = its kind, the (contextual) state of the node it touches, and the new token."""

    def __init__(self, dim: int = 64):
        super().__init__()
        self.kind_emb = nn.Embedding(len(ACTION_KINDS), dim)
        self.new_emb = nn.Embedding(len(ACTION_KINDS) * N_NEW_TOKENS, dim)
        self.mlp = nn.Sequential(nn.Linear(3 * dim, dim), nn.GELU(), nn.Linear(dim, dim))

    def forward(self, kind, node_state, new):
        return self.mlp(torch.cat([self.kind_emb(kind), node_state, self.new_emb(kind * N_NEW_TOKENS + new)], -1))


class Predictor(nn.Module):
    def __init__(self, dim: int = 64, hidden: int = 256, depth: int = 3):
        super().__init__()
        self.inp = nn.Linear(2 * dim, hidden)
        self.blocks = nn.ModuleList(nn.Sequential(nn.LayerNorm(hidden), nn.Linear(hidden, hidden), nn.GELU()) for _ in range(depth))
        self.out = nn.Linear(hidden, dim)

    def forward(self, s_x, a):
        h = self.inp(torch.cat([s_x, a], -1))
        for blk in self.blocks:
            h = h + blk(h)
        return self.out(h)


class LatentExecutionModel(nn.Module):
    """The state s_x combines the program's code graph with its observed
    execution, encoded by the same trace encoder that encodes targets (as in
    LeWorldModel, where one encoder embeds both o_t and o_{t+1})."""

    def __init__(self, dim: int = 64, hyperbolic: bool = True, curvature: float = 1.0, observe: bool = True):
        super().__init__()
        self.observe = observe
        self.context = GraphEncoder(dim, hyperbolic=hyperbolic, c=curvature)
        self.target = TraceEncoder(dim)
        self.fuse = nn.Sequential(nn.Linear(2 * dim, dim), nn.GELU(), nn.Linear(dim, dim))
        self.action = ActionEncoder(dim)
        self.predictor = Predictor(dim)

    def encode_context(self, gb, base_traces=None, s_obs=None):
        """Returns (s_x, node states, s_obs). base_traces: traces of the current programs.

        For a latent rollout pass `s_obs` instead: the *predicted* execution embedding of a
        program that was edited but never run, fused with the edited program's code graph.
        """
        node_type, token, edges, edge_type, graph_id, offsets = gb
        s_code, nodes = self.context(node_type, token, edges, edge_type, graph_id, offsets.numel())
        if not self.observe or (base_traces is None and s_obs is None):
            return s_code, nodes, None
        if s_obs is None:
            s_obs = self.target(*base_traces)
        return self.fuse(torch.cat([s_code, s_obs], -1)) + s_obs, nodes, s_obs

    def rollout(self, pred1, chain):
        """Second-step predictions of a batch's two-edit chains, conditioned on the first-step predictions."""
        graphs, first, kind, node, new, _ = chain
        s_x2, nodes2, _ = self.encode_context(graphs, s_obs=pred1[first])
        return self.predict(s_x2, nodes2, graphs[5], torch.arange(len(first)), kind, node, new)

    def predict(self, s_x, node_states, offsets, prog_idx, kind, node, new):
        """ŝ_y for each action; prog_idx maps actions to programs in the batch."""
        state = node_states[offsets[prog_idx] + node]
        return self.predictor(s_x[prog_idx], self.action(kind, state, new))

    def energy(self, pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        """Incompatibility of a predicted and an observed future state (lower = compatible)."""
        return ((pred - target) ** 2).sum(-1)


def jepa_loss(pred, target, s_x, lam: float, s_obs=None):
    """Prediction MSE plus SIGReg on every embedding the encoders produce."""
    pred_loss = F.mse_loss(pred, target)
    if lam > 0:
        embedded = target if s_obs is None else torch.cat([target, s_obs])
        reg = sigreg(embedded) + sigreg(s_x)
    else:
        # Match the prediction's device and dtype: a plain torch.zeros(()) is float32 on the
        # CPU, which crashes the --lam 0 ablation on a GPU and mis-types the logged value
        # under autocast.
        reg = pred_loss.new_zeros(())
    return pred_loss + lam * reg, pred_loss.detach(), reg.detach()


def count_parameters(m: nn.Module) -> int:
    return sum(p.numel() for p in m.parameters())


__all__ = ["LatentExecutionModel", "count_parameters", "effective_rank", "jepa_loss", "sigreg"]
