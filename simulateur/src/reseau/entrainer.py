"""Entraînement des réseaux politique/valeur du simulateur (PyTorch), lu ensuite en TypeScript par modele.ts.

Échantillons d'auto-jeu (JSON Lines, un par décision de l'IA forte) :
  {"x": [[indices], [valeurs]], "a": [[indices d'une action], ...], "pi": [visites normalisées], "z": 0 | 0.5 | 1}
Dimensions (meta.json, écrit par le simulateur) : {"vocab": [...], "D": entrées, "A": entrées d'action}.

Usage :
  python entrainer.py --meta meta.json --donnees iter-1/echantillons.jsonl [...] --sortie modele.json [--init modele.json]
  python entrainer.py --meta meta.json --fixture parite.json   (petit modèle et sorties attendues pour le test de parité)
"""

import argparse
import base64
import json
import random
import sys

import numpy as np
import torch
from torch import nn


class Reseau(nn.Module):
    def __init__(self, D: int, A: int, h1: int, h2: int):
        super().__init__()
        self.e1 = nn.EmbeddingBag(D, h1, mode="sum")
        self.b1 = nn.Parameter(torch.zeros(h1))
        self.l2 = nn.Linear(h1, h2)
        self.v = nn.Linear(h2, 1)
        self.ea = nn.EmbeddingBag(A, h2, mode="sum")
        self.ba = nn.Parameter(torch.zeros(h2))
        for p in (self.e1.weight, self.ea.weight):
            nn.init.normal_(p, std=0.05)

    def tronc(self, idx, off, val):
        a1 = torch.relu(self.e1(idx, off, per_sample_weights=val) + self.b1)
        return torch.relu(self.l2(a1))

    def logits_valeur(self, h):
        return self.v(h).squeeze(-1)

    def actions(self, idx, off):
        return self.ea(idx, off) + self.ba


def f32(t: torch.Tensor) -> str:
    return base64.b64encode(t.detach().cpu().contiguous().numpy().astype("<f4").tobytes()).decode()


def exporter(net: Reseau, vocab, h1: int, h2: int) -> dict:
    return {
        "version": 1,
        "vocab": vocab,
        "h1": h1,
        "h2": h2,
        "poids": {
            "W1": f32(net.e1.weight),
            "b1": f32(net.b1),
            "W2": f32(net.l2.weight.t()),
            "b2": f32(net.l2.bias),
            "wv": f32(net.v.weight[0]),
            "bv": f32(net.v.bias),
            "Wa": f32(net.ea.weight),
            "ba": f32(net.ba),
        },
    }


def importer(net: Reseau, modele: dict):
    def t(k, shape):
        return torch.from_numpy(np.frombuffer(base64.b64decode(modele["poids"][k]), dtype="<f4").copy()).reshape(shape)

    with torch.no_grad():
        net.e1.weight.copy_(t("W1", net.e1.weight.shape))
        net.b1.copy_(t("b1", net.b1.shape))
        net.l2.weight.copy_(t("W2", (net.l2.in_features, net.l2.out_features)).t())
        net.l2.bias.copy_(t("b2", net.l2.bias.shape))
        net.v.weight.copy_(t("wv", net.v.weight.shape))
        net.v.bias.copy_(t("bv", net.v.bias.shape))
        net.ea.weight.copy_(t("Wa", net.ea.weight.shape))
        net.ba.copy_(t("ba", net.ba.shape))


def lot(echantillons, device):
    """Tenseurs d'un lot : entrées creuses, actions (complétées par des sacs vides) et masques."""
    idx, val, off = [], [], []
    for e in echantillons:
        off.append(len(idx))
        idx.extend(e["x"][0])
        val.extend(e["x"][1])
    K = max(len(e["a"]) for e in echantillons)
    aidx, aoff, mask, pi = [], [], [], []
    for e in echantillons:
        for k in range(K):
            aoff.append(len(aidx))
            if k < len(e["a"]):
                aidx.extend(e["a"][k])
        mask.append([k < len(e["a"]) for k in range(K)])
        pi.append(e["pi"] + [0.0] * (K - len(e["pi"])))
    T = lambda x, dt: torch.tensor(x, dtype=dt, device=device)  # noqa: E731
    return (
        T(idx, torch.long), T(off, torch.long), T(val, torch.float32),
        T(aidx, torch.long), T(aoff, torch.long), T(mask, torch.bool),
        T(pi, torch.float32), T([e["z"] for e in echantillons], torch.float32), K,
    )


def pertes(net: Reseau, b):
    idx, off, val, aidx, aoff, mask, pi, z, K = b
    h = net.tronc(idx, off, val)
    pv = nn.functional.binary_cross_entropy_with_logits(net.logits_valeur(h), z)
    e = net.actions(aidx, aoff).view(h.shape[0], K, -1)
    lg = (e * h.unsqueeze(1)).sum(-1).masked_fill(~mask, -1e9)
    pp = -(pi * torch.log_softmax(lg, dim=1)).sum(1).mean()
    return pv, pp


def lire(fichiers):
    out = []
    for f in fichiers:
        with open(f, encoding="utf-8") as fh:
            out.extend(json.loads(line) for line in fh if line.strip())
    return out


def entrainer(args, meta):
    device = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(args.graine)
    random.seed(args.graine)
    net = Reseau(meta["D"], meta["A"], args.h1, args.h2).to(device)
    if args.init:
        with open(args.init, encoding="utf-8") as fh:
            importer(net, json.load(fh))
        net.to(device)
    data = lire(args.donnees)
    if len(data) < 2:
        sys.exit(f"Pas assez d'échantillons pour entraîner ({len(data)}) : l'auto-jeu n'a produit aucune décision")
    random.shuffle(data)
    n_val = max(1, len(data) // 20)
    val, train = data[:n_val], data[n_val:]
    opt = torch.optim.Adam(net.parameters(), lr=args.lr, weight_decay=1e-5)
    print(f"{len(train)} échantillons d'entraînement, {len(val)} de contrôle, appareil {device}", flush=True)
    for ep in range(args.epoques):
        random.shuffle(train)
        net.train()
        for i in range(0, len(train), args.lot):
            pv, pp = pertes(net, lot(train[i : i + args.lot], device))
            opt.zero_grad()
            (pv + pp).backward()
            opt.step()
        net.eval()
        with torch.no_grad():
            tv = tp = 0.0
            for i in range(0, len(val), args.lot):
                pv, pp = pertes(net, lot(val[i : i + args.lot], device))
                n = len(val[i : i + args.lot])
                tv += pv.item() * n
                tp += pp.item() * n
        print(f"époque {ep + 1}/{args.epoques} : perte valeur {tv / len(val):.4f}, politique {tp / len(val):.4f}", flush=True)
    with open(args.sortie, "w", encoding="utf-8") as fh:
        json.dump(exporter(net.cpu(), meta["vocab"], args.h1, args.h2), fh)


def fixture(args, meta):
    """Petit modèle aléatoire et ses sorties PyTorch, pour vérifier que l'inférence TypeScript donne les mêmes."""
    torch.manual_seed(1)
    rng = random.Random(1)
    h1, h2 = 6, 4
    net = Reseau(meta["D"], meta["A"], h1, h2)
    with torch.no_grad():
        for p in net.parameters():
            p.copy_(torch.randn_like(p) * 0.5)
    cas = []
    for _ in range(5):
        xi = sorted(rng.sample(range(meta["D"]), 6))
        x = [xi, [round(rng.uniform(-2, 3), 3) for _ in xi]]
        actions = [sorted(rng.sample(range(meta["A"]), rng.randint(1, 3))) for _ in range(rng.randint(1, 4))]
        e = {"x": x, "a": actions, "pi": [1.0 / len(actions)] * len(actions), "z": 1.0}
        idx, off, val, aidx, aoff, mask, _, _, K = lot([e], "cpu")
        with torch.no_grad():
            h = net.tronc(idx, off, val)
            v = torch.sigmoid(net.logits_valeur(h))[0].item()
            lg = (net.actions(aidx, aoff).view(1, K, -1) * h.unsqueeze(1)).sum(-1)[0].tolist()
        cas.append({"x": x, "actions": actions, "valeur": v, "logits": lg})
    with open(args.fixture, "w", encoding="utf-8") as fh:
        json.dump({"modele": exporter(net, meta["vocab"], h1, h2), "cas": cas}, fh, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--meta", required=True)
    ap.add_argument("--donnees", nargs="*", default=[])
    ap.add_argument("--sortie")
    ap.add_argument("--init")
    ap.add_argument("--fixture")
    ap.add_argument("--h1", type=int, default=128)
    ap.add_argument("--h2", type=int, default=64)
    ap.add_argument("--epoques", type=int, default=4)
    ap.add_argument("--lot", type=int, default=256)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--graine", type=int, default=1)
    args = ap.parse_args()
    with open(args.meta, encoding="utf-8") as fh:
        meta = json.load(fh)
    if args.fixture:
        fixture(args, meta)
    else:
        entrainer(args, meta)


if __name__ == "__main__":
    main()
