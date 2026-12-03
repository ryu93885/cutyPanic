"""V-5 A (part 3): can a hand-written rule do what the learned enemies do?

The learned enemies spend much of their time in the corners and turn quickly (see the README).
This script writes two ideas as short rules - go to a spot (or a corner) far from the units, and
step aside when a flicked unit is about to hit - and compares them with the learned enemies,
in the same battles (same player, same seeds) as train_enemy.py.

    python avoid_rule.py      # after train_enemy.py (plain and shaped); about 10 seconds
"""
import json
import math
import os

import numpy as np

import cutysim as cs
from enemy_dials import load
from train_enemy import NET, N_UNITS, OUT, bodies

SEED, K, SECONDS = 4242, 400, 20.0


def spot_rule(spots):
    """Go to the spot that is farthest from every unit. A small cost for far-away spots keeps the
    enemy from jumping between two equally good spots."""
    gx, gz = spots

    def policy(obs):
        ex, ez = (obs[:, 0] + 1) / 2 * cs.W, (obs[:, 1] + 1) / 2 * cs.H
        ux = ex[:, None] + obs[:, 4::4] * cs.W                    # the 4 units (sorted by distance)
        uz = ez[:, None] + obs[:, 5::4] * cs.H
        d = np.hypot(gx[None, :, None] - ux[:, None, :], gz[None, :, None] - uz[:, None, :]).min(2)
        d -= 0.15 * np.hypot(gx[None, :] - ex[:, None], gz[None, :] - ez[:, None])
        best = np.argmax(d, 1)
        tx, tz = gx[best] - ex, gz[best] - ez
        dist = np.maximum(np.hypot(tx, tz), 1e-6)
        speed = np.minimum(1.0, dist / 0.3)                       # slow down when arriving
        return np.stack([tx / dist * speed, tz / dist * speed], 1)
    return policy


def grid(margin):
    gx, gz = np.meshgrid(np.linspace(margin, cs.W - margin, 9), np.linspace(margin, cs.H - margin, 15))
    return gx.ravel(), gz.ravel()


def corners(margin=0.45):
    return np.array([margin, cs.W - margin, margin, cs.W - margin]), np.array([margin, margin, cs.H - margin, cs.H - margin])


def dodge(base, reach=1.3, horizon=0.8):
    """Like `base`, but when a unit is about to hit, step sideways out of its path."""
    def policy(obs):
        act = base(obs) if base is not None else np.zeros((obs.shape[0], 2))
        px, pz = obs[:, 4::4] * cs.W, obs[:, 5::4] * cs.H         # unit - enemy
        vx, vz = obs[:, 6::4] * cs.FLICK_SPEED, obs[:, 7::4] * cs.FLICK_SPEED
        v2 = np.maximum(vx * vx + vz * vz, 1e-6)
        t = -(px * vx + pz * vz) / v2                             # time of the closest approach
        mx, mz = px + vx * t, pz + vz * t                         # where the unit passes, seen from the enemy
        miss = np.hypot(mx, mz)
        threat = (t > 0) & (t < horizon) & (miss < reach) & (v2 > 4.0)
        first = np.argmin(np.where(threat, t, np.inf), 1)
        any_threat = threat.any(1)
        i = np.arange(obs.shape[0])
        sx, sz = -mx[i, first], -mz[i, first]                     # away from the unit's path
        small = np.hypot(sx, sz) < 1e-3
        sx = np.where(small, -vz[i, first], sx)                   # dead centre: step to one side
        sz = np.where(small, vx[i, first], sz)
        n = np.maximum(np.hypot(sx, sz), 1e-6)
        act[any_threat] = np.stack([sx / n, sz / n], 1)[any_threat]
        return act
    return policy


def learned(name):
    theta = load(name)
    rows = np.repeat(theta[None, :], K, axis=0)
    w = NET.unpack(rows)
    return lambda obs: NET.forward(w, obs)


def evaluate(policy):
    """Damage the enemy takes (same battles as train_enemy.py), and how it moves."""
    b = cs.Battle(K, bodies(1), SEED, enemy_hp=1e9, controlled=[] if policy is None else [N_UNITS], crn=K)
    b.place()
    e = N_UNITS
    xs, zs = [], []
    for s in range(int(round(SECONDS / cs.DT))):
        if policy is not None and s % cs.DECIDE_EVERY == 0:
            b.command(e, policy(b.observe(e)))
        b.bot()
        b.step()
        xs.append(b.x[:, e].copy())
        zs.append(b.z[:, e].copy())
    x, z = np.array(xs), np.array(zs)
    d = b.damage_taken[:, e]
    corner = (np.minimum(x, cs.W - x) < 1.2) & (np.minimum(z, cs.H - z) < 1.2)
    return {"damage_per_episode": round(float(d.mean()), 1),
            "damage_ci95": round(float(1.96 * d.std() / math.sqrt(K)), 1),
            "hits_per_flick": round(float((b.hits[:, e] / np.maximum(1, b.flicks.sum(1))).mean()), 3),
            "time_in_corners": round(float(corner.mean()), 3),
            "mean_height_on_board": round(float(z.mean() / cs.H), 2)}


def main():
    rows = {"rule (V-4)": None,
            "learned: plain": learned("plain"),
            "learned: shaped": learned("shaped"),
            "hand-written: far spot": spot_rule(grid(0.45)),
            "hand-written: far spot, 1.2 m from walls": spot_rule(grid(1.2)),
            "hand-written: far corner": spot_rule(corners()),
            "hand-written: dodge only": dodge(None),
            "hand-written: far corner + dodge": dodge(spot_rule(corners())),
            "hand-written: far spot 1.2 m + dodge": dodge(spot_rule(grid(1.2)))}
    res = {}
    base = None
    for name, pol in rows.items():
        r = evaluate(pol)
        base = base or r["damage_per_episode"]
        r["vs_rule"] = round(r["damage_per_episode"] / base - 1, 3)
        res[name] = r
        print(f"{name:42s} damage/episode {r['damage_per_episode']:6.1f} ± {r['damage_ci95']:4.1f}"
              f"  ({r['vs_rule']:+.1%})  hits/flick {r['hits_per_flick']:.2f}"
              f"  corners {r['time_in_corners']:.2f}  height {r['mean_height_on_board']:.2f}", flush=True)
    with open(os.path.join(OUT, "avoid_rule.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
