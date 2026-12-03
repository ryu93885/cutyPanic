"""V-5 C: "casting" new capsules with rules + randomness + automatic evaluation (a genetic algorithm).

A capsule is 5 numbers: radius, shell mass, bounciness, attack multiplier and capacity (total puni size).
It replaces the glass ball of the V-4 team (puni 1, 2, 3 go in while they fit). Its strength is measured
by automatic battles: damage dealt per flick of that capsule, against 3 rule-based enemies, with a
scripted player that flicks the 4 units in turn. The goal is to cast many *different* capsules whose
strength stays within +-7 % of the glass ball.

    python casting.py            # about 8 minutes on 4 CPU cores
    python casting.py --quick
"""
import argparse
import json
import math
import os
import time

import numpy as np

import cutysim as cs

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "results")
SPOTS = [(0.24, 0.78), (0.74, 0.70), (0.46, 0.54)]
SECONDS = 40.0
BAND = 0.07          # +-7 % counts as "the same strength"
SEARCH_BAND = 0.05   # while searching, keep only capsules within +-5 % (the measurement is noisy)
TOO_STRONG = 0.15    # more than +15 % is "too strong"

# genome (all 0..1) -> capsule stats. These ranges are the "rules" of casting.
RANGES = {"radius": (0.32, 0.46), "shell_mass": (0.3, 1.5), "bounce": (0.60, 0.97), "attack": (0.80, 1.40), "capacity": (3, 7)}
GENES = list(RANGES)
GLASS = {"radius": 0.40, "shell_mass": 0.5, "bounce": 0.86, "attack": 1.0, "capacity": 6}


def decode(g):
    out = {}
    for k, v in zip(GENES, g):
        lo, hi = RANGES[k]
        out[k] = lo + (hi - lo) * float(v)
    out["capacity"] = int(round(out["capacity"]))
    return out


def encode(c):
    return np.array([(c[k] - RANGES[k][0]) / (RANGES[k][1] - RANGES[k][0]) for k in GENES])


def fill(capacity):
    """Puni 1 (size 3), 2 (size 2), 3 (size 1) go in, in this order, while they fit."""
    inside, used = [], 0
    for no in (1, 2, 3):
        s = cs.PUNI_SIZE_OF[no]
        if used + s <= capacity:
            inside.append(no)
            used += s
    return inside


def unit_of(c):
    u = cs.capsule(c["radius"], c["shell_mass"], c["bounce"], c["attack"], fill(c["capacity"]))
    u["puni"] = fill(c["capacity"])
    return u


def evaluate(genomes, k, seed):
    """Strength of each genome: mean over k battles (common random numbers across genomes)."""
    p = len(genomes)
    bodies = cs.v4_team() + [cs.enemy_body() for _ in range(3)]
    b = cs.Battle(p * k, bodies, seed, enemy_hp=1e9, bot_order="round", crn=k)
    b.place(enemy_spots=SPOTS)
    units = [unit_of(decode(g)) for g in genomes]
    for key, attr in (("r", "r"), ("mass", "m"), ("rest", "rest"), ("atk", "atk"), ("count", "count_w"), ("speed", "speed")):
        getattr(b, attr)[:, 0] = np.repeat([u[key] for u in units], k)
    cs.run(b, SECONDS)
    flicks = np.maximum(1, b.flicks[:, 0])
    dpf = (b.damage_dealt[:, 0] / flicks).reshape(p, k)
    cpf = (b.count_by_unit[:, 0] / flicks).reshape(p, k)
    return dpf.mean(1), dpf.std(1) / math.sqrt(k), cpf.mean(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args()
    q = args.quick
    rng = np.random.default_rng(args.seed)
    lines, t0 = [], time.time()

    def log(s):
        print(s, flush=True)
        lines.append(s)

    k = 12 if q else 48
    base_dpf, base_se, base_cpf = evaluate(np.array([encode(GLASS)]), 64 if q else 256, 7)
    base = float(base_dpf[0])
    log(f"glass ball: damage per flick {base:.2f} (+-{1.96 * base_se[0]:.2f}), collision count per flick {base_cpf[0]:.2f}")

    # 1. pure randomness: how often does a random capsule land in the band?
    n_rand = 96 if q else 480
    rand_g = rng.random((n_rand, len(GENES)))
    ratios = []
    for i in range(0, n_rand, 48):
        d, _, _ = evaluate(rand_g[i:i + 48], k, 100 + i)
        ratios.extend((d / base).tolist())
    ratios = np.array(ratios)
    random_stats = {"n": n_rand,
                    "in_band": round(float((np.abs(ratios - 1) <= BAND).mean()), 3),
                    "too_strong": round(float((ratios > 1 + TOO_STRONG).mean()), 3),
                    "too_weak": round(float((ratios < 1 - TOO_STRONG).mean()), 3),
                    "ratio_min": round(float(ratios.min()), 2), "ratio_max": round(float(ratios.max()), 2),
                    "ratio_quartiles": [round(float(x), 2) for x in np.percentile(ratios, [25, 50, 75])]}
    log(f"random capsules: {random_stats}")

    # 2. genetic algorithm with an archive of different capsules that hit the band
    pop_n, gens = (24, 6) if q else (48, 24)
    pop = rng.random((pop_n, len(GENES)))
    archive = []          # (genome, ratio)
    evaluated = 0
    for g in range(gens):
        d, _, _ = evaluate(pop, k, 1000 + g)
        evaluated += len(pop)
        r = d / base
        close = -np.abs(np.log(r))
        for gi, ri in zip(pop, r):
            if abs(ri - 1) <= SEARCH_BAND and all(np.linalg.norm(gi - a) > 0.25 for a, _ in archive):
                archive.append((gi.copy(), float(ri)))
        # novelty: prefer genomes far from what the archive already has
        nov = np.array([min([np.linalg.norm(gi - a) for a, _ in archive] or [1.0]) for gi in pop])
        fit = close + 0.15 * np.minimum(nov, 0.6)
        order = np.argsort(-fit)
        elite = pop[order[:4]]
        children = []
        while len(children) < pop_n - 4 - pop_n // 5:
            a, b2 = (pop[max(rng.choice(pop_n, 3), key=lambda j: fit[j])] for _ in range(2))
            w = rng.random(len(GENES))
            child = np.clip(w * a + (1 - w) * b2 + rng.normal(0, 0.1, len(GENES)), 0, 1)
            children.append(child)
        immigrants = rng.random((pop_n // 5, len(GENES)))      # fresh random capsules keep the search wide
        pop = np.vstack([elite, children, immigrants])
        log(f"gen {g:2d}: in band {(np.abs(r - 1) <= BAND).mean():.2f}  best |log r| {-close.max():.3f}  archive {len(archive)}")

    # 3. check the archive again with new battles (a capsule may have been lucky)
    arch_g = np.array([a for a, _ in archive])
    kv = 48 if q else 128
    d, se, cpf = evaluate(arch_g, kv, 9999)
    vr = d / base
    keep = np.abs(vr - 1) <= BAND
    log(f"recheck: {keep.sum()} of {len(arch_g)} still within +-{BAND:.0%}; max deviation {np.abs(vr - 1).max():.3f}")

    cast = []
    for gi, ri, sei, ci in zip(arch_g, vr, se, cpf):
        c = decode(gi)
        u = unit_of(c)
        cast.append({"radius_m": round(c["radius"], 3), "shell_mass": round(c["shell_mass"], 2), "bounce": round(c["bounce"], 2),
                     "attack_multiplier": round(c["attack"], 2), "capacity": c["capacity"], "puni_inside": u["puni"],
                     "attack": u["atk"], "total_mass": round(u["mass"], 2), "flick_speed_factor": round(u["speed"], 2),
                     "strength_ratio": round(float(ri), 3), "ratio_ci95": round(float(1.96 * sei / base), 3),
                     "collision_count_per_flick": round(float(ci), 2), "within_band_on_recheck": bool(abs(ri - 1) <= BAND)})
    cast.sort(key=lambda c: (not c["within_band_on_recheck"], abs(c["strength_ratio"] - 1)))
    res = {"band": BAND, "too_strong": TOO_STRONG, "battle_seconds": SECONDS, "battles_per_capsule": k,
           "glass_ball": {"damage_per_flick": round(base, 2), "collision_count_per_flick": round(float(base_cpf[0]), 2)},
           "random": random_stats, "ga": {"population": pop_n, "generations": gens, "capsules_evaluated": evaluated,
                                          "archive": len(arch_g), "within_band_on_recheck": int(keep.sum())},
           "cast_capsules": cast, "seconds": round(time.time() - t0, 1), "log": lines}
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "casting_summary.json" if not q else "casting_summary_quick.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    log(f"total {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
