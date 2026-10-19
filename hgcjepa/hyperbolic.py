"""Poincaré-ball operations (curvature −c) used by the hyperbolic graph encoder."""

from __future__ import annotations

import torch

EPS = 1e-5


def _norm(x: torch.Tensor) -> torch.Tensor:
    return x.norm(dim=-1, keepdim=True).clamp_min(EPS)


def project(x: torch.Tensor, c: float) -> torch.Tensor:
    """Keeps points strictly inside the ball of radius 1/√c."""
    max_norm = (1 - 1e-3) / c**0.5
    n = _norm(x)
    return torch.where(n > max_norm, x / n * max_norm, x)


def expmap0(v: torch.Tensor, c: float) -> torch.Tensor:
    """Tangent vector at the origin → point on the ball."""
    sc = c**0.5
    n = _norm(v)
    return project(torch.tanh(sc * n) * v / (sc * n), c)


def logmap0(y: torch.Tensor, c: float) -> torch.Tensor:
    """Point on the ball → tangent vector at the origin."""
    sc = c**0.5
    n = _norm(y)
    return torch.atanh((sc * n).clamp(max=1 - 1e-5)) * y / (sc * n)


def mobius_add(x: torch.Tensor, y: torch.Tensor, c: float) -> torch.Tensor:
    xy = (x * y).sum(-1, keepdim=True)
    x2 = (x * x).sum(-1, keepdim=True)
    y2 = (y * y).sum(-1, keepdim=True)
    num = (1 + 2 * c * xy + c * y2) * x + (1 - c * x2) * y
    den = 1 + 2 * c * xy + c**2 * x2 * y2
    return project(num / den.clamp_min(EPS), c)


def distance(x: torch.Tensor, y: torch.Tensor, c: float) -> torch.Tensor:
    """Geodesic distance d_c(x, y) = 2/√c · artanh(√c ‖−x ⊕ y‖)."""
    sc = c**0.5
    return 2 / sc * torch.atanh((sc * mobius_add(-x, y, c).norm(dim=-1)).clamp(max=1 - 1e-5))
