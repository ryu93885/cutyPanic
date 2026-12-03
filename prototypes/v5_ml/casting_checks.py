"""V-5 C (part 2): why do all cast capsules end up with about the same attack?

1. Keep the attack of the glass ball (42) and set size, shell weight and bounce to their extremes:
   how much does strength change?
2. How many of the glass ball's hits on enemies reach the damage cap (impact / 3 >= 2.5)?

    python casting_checks.py     # about 10 seconds
"""
import itertools
import json
import os

import numpy as np

import casting as C
import cutysim as cs


def physics_only(k=48, seed=777):
    rows = [{"radius": r, "shell_mass": m, "bounce": e, "attack": 1.0, "capacity": 6}
            for r, m, e in itertools.product(C.RANGES["radius"][:2], C.RANGES["shell_mass"][:2], C.RANGES["bounce"][:2])]
    rows.append(dict(C.GLASS))
    dpf, se, cpf = C.evaluate(np.array([C.encode(c) for c in rows]), k, seed)
    out = []
    for c, d, s, n in zip(rows, dpf, se, cpf):
        out.append({"radius_m": c["radius"], "shell_mass": c["shell_mass"], "bounce": c["bounce"],
                    "damage_per_flick": round(float(d), 1), "se": round(float(s), 1),
                    "strength_ratio": round(float(d / dpf[-1]), 3), "collision_count_per_flick": round(float(n), 2)})
        print(f"radius {c['radius']:.2f}  shell {c['shell_mass']:.1f}  bounce {c['bounce']:.2f}"
              f"  damage/flick {d:6.1f}  ratio {d / dpf[-1]:.3f}  counts/flick {n:.2f}")
    return out


class ImpactLog(cs.Battle):
    """A battle that remembers the impact speed of every counted hit between unit 0 and an enemy."""
    impacts = []

    def _score(self, impact):
        valid = (impact >= cs.COUNT_MIN_SPEED) & (self.pair_cool <= 0) & self.running[:, None]
        for p, (i, j) in enumerate(self.pairs):
            if self.pair_kind[p] == 1 and 0 in (i, j):
                ImpactLog.impacts.extend(impact[valid[:, p], p].tolist())
        super()._score(impact)


def damage_cap(n=96, seed=5):
    ImpactLog.impacts = []
    b = ImpactLog(n, cs.v4_team() + [cs.enemy_body() for _ in range(3)], seed, enemy_hp=1e9, bot_order="round")
    b.place(enemy_spots=C.SPOTS)
    cs.run(b, C.SECONDS)
    x = np.array(ImpactLog.impacts)
    mul = np.clip(x / 3.0, 0.4, 2.5)
    out = {"hits": int(len(x)), "impact_median": round(float(np.median(x)), 1),
           "share_at_cap": round(float((mul >= 2.5).mean()), 2), "share_at_floor": round(float((mul <= 0.4).mean()), 2),
           "mean_multiplier": round(float(mul.mean()), 2)}
    print("glass ball hits:", out)
    return out


def main():
    res = {"physics_only": physics_only(), "damage_cap": damage_cap()}
    with open(os.path.join(C.OUT, "casting_checks.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
