"""V-5 A (part 2): difficulty dials for the learned enemies, using the saved weights.

    python enemy_dials.py     # after train_enemy.py (plain and shaped)
"""
import json
import os

import numpy as np

import cutysim as cs
from train_enemy import N_UNITS, NET, OUT, damage_runs


def load(name):
    with open(os.path.join(OUT, f"enemy_policy_{name}.json"), encoding="utf-8") as f:
        w = json.load(f)
    return np.concatenate([np.ravel(w[k]) for k in ("W1", "b1", "W2", "b2")])


def scaled_run(theta, scale, k, seed):
    """The learned enemy, but its target speed is multiplied by scale (a speed limit dial)."""
    b = cs.Battle(k, cs.v4_team() + [cs.enemy_body()], seed, enemy_hp=1e9, controlled=[N_UNITS], crn=k)
    b.place()
    w = NET.unpack(np.repeat(theta[None, :], k, axis=0))
    cs.run(b, 20.0, {N_UNITS: lambda o: NET.forward(w, o) * scale})
    return float(b.damage_taken[:, N_UNITS].mean())


def main():
    k, seed = 400, 4242
    rule = float(damage_runs("rule", k, seed).damage_taken[:, N_UNITS].mean())
    still = float(damage_runs("still", k, seed).damage_taken[:, N_UNITS].mean())
    out = {"rule": round(rule, 1), "still": round(still, 1), "speed_dial": {}}
    for name in ("plain", "shaped"):
        theta = load(name)
        rows = []
        for scale in (1.0, 0.75, 0.5, 0.25):
            d = scaled_run(theta, scale, k, seed)
            rows.append({"speed_scale": scale, "damage_per_episode": round(d, 1), "vs_rule": round(d / rule - 1, 3)})
            print(f"{name:6s} speed x{scale:.2f}: damage/episode {d:6.1f} ({d / rule - 1:+.1%} vs rule)", flush=True)
        out["speed_dial"][name] = rows
    with open(os.path.join(OUT, "enemy_dials.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"rule {rule:.1f}, still {still:.1f}")


if __name__ == "__main__":
    main()
