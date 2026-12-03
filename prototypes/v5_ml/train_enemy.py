"""V-5 A: learn an enemy movement that avoids the player's flicks (evolution strategies, numpy only).

The enemy sees its own position and velocity and the units' positions and velocities, and chooses
a target velocity every 0.25 s with the same speed limit and the same turning as the rule-based
enemy of V-2 / V-4 (no dash). A scripted player flicks units at it. The score is the damage taken.

    python train_enemy.py            # about 5 minutes on 4 CPU cores
    python train_enemy.py --quick    # a short run to check that everything works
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
N_UNITS = 4
NET = cs.MLP(4 + 4 * N_UNITS, 32, 2)
EPISODE = 20.0          # seconds (about 13 flicks)


def bodies(n_enemies):
    return cs.v4_team() + [cs.enemy_body() for _ in range(n_enemies)]


def policy_of(flat_rows):
    w = NET.unpack(flat_rows)
    return lambda obs: NET.forward(w, obs)


def damage_runs(kind, k, seed, theta=None, n_enemies=1, delay=0, aim=4.0, seconds=EPISODE, hp=1e9,
                spots=None, cands=None, shaped=False):
    """Run k episodes per candidate. kind: still / rule / random / learned. Returns the battle."""
    p = 1 if cands is None else cands.shape[0]
    enemies = list(range(N_UNITS, N_UNITS + n_enemies))
    controlled = [] if kind == "rule" else enemies
    b = cs.Battle(p * k, bodies(n_enemies), seed, enemy_hp=hp, controlled=controlled, crn=k, aim_sigma_deg=aim)
    b.place(enemy_spots=spots)
    if kind == "rule":
        pols = None
    elif kind == "still":
        pols = {e: (lambda o: np.zeros((o.shape[0], 2))) for e in enemies}
    elif kind == "random":
        rr = np.random.default_rng(seed + 7)
        pols = {e: (lambda o: rr.uniform(-1, 1, (o.shape[0], 2))) for e in enemies}
    else:
        rows = np.repeat(cands if cands is not None else theta[None, :], k, axis=0)
        pol = policy_of(rows)
        if shaped:
            pol = Shaped(pol, p * k)
            b.shaped = pol
        pols = {e: pol for e in enemies}
    cs.run(b, seconds, pols, obs_delay=delay)
    return b


class Shaped:
    """Wraps a policy and adds costs for staying near the walls and for sudden changes of direction.
    Without them, the enemy learns to hide in a far corner (it works, but it is not fun to play against)."""

    def __init__(self, pol, n):
        self.pol, self.prev, self.k = pol, None, 0
        self.wall, self.turn = np.zeros(n), np.zeros(n)

    def __call__(self, obs):
        a = self.pol(obs)
        x, z = (obs[:, 0] + 1) / 2 * cs.W, (obs[:, 1] + 1) / 2 * cs.H
        dw = np.minimum(np.minimum(x, cs.W - x), np.minimum(z, cs.H - z))
        self.wall += np.clip(1.2 - dw, 0, None) / 1.2      # 0 when 1.2 m or more away from every wall
        if self.prev is not None:
            self.turn += np.linalg.norm(a - self.prev, axis=1)
        self.prev, self.k = a, self.k + 1
        return a

    def cost(self):
        return WALL_COST * self.wall / self.k + TURN_COST * self.turn / self.k


WALL_COST, TURN_COST = 500.0, 150.0


def per_flick(b, enemies):
    """Damage the enemies took per flick of the player."""
    return b.damage_taken[:, enemies].sum(1) / np.maximum(1, b.flicks.sum(1))


def train(gens, pairs, k, sigma, lr, seed, log, shaped):
    rng = np.random.default_rng(seed)
    theta = NET.init(rng)
    m = np.zeros_like(theta); v = np.zeros_like(theta)
    b1, b2, wd = 0.9, 0.999, 0.005
    curve = []
    t0 = time.time()
    for g in range(gens):
        eps = rng.normal(size=(pairs, NET.size))
        cands = np.concatenate([theta + sigma * eps, theta - sigma * eps])
        b = damage_runs("learned", k, 10_000 + g, cands=cands, shaped=shaped)
        dmg = b.damage_taken[:, N_UNITS].reshape(2 * pairs, k).mean(1)
        cost = dmg + (b.shaped.cost().reshape(2 * pairs, k).mean(1) if shaped else 0.0)
        rank = np.empty(2 * pairs); rank[np.argsort(-cost)] = np.arange(2 * pairs)   # lower cost = higher rank
        util = rank / (2 * pairs - 1) - 0.5
        grad = ((util[:pairs] - util[pairs:])[:, None] * eps).sum(0) / (2 * pairs * sigma) - wd * theta
        m = b1 * m + (1 - b1) * grad
        v = b2 * v + (1 - b2) * grad * grad
        theta = theta + lr * (m / (1 - b1 ** (g + 1))) / (np.sqrt(v / (1 - b2 ** (g + 1))) + 1e-8)
        if g % 10 == 0 or g == gens - 1:
            val = damage_runs("learned", 96, 999, theta=theta).damage_taken[:, N_UNITS].mean()
            curve.append({"generation": g, "damage_per_episode": round(float(val), 1),
                          "population_mean": round(float(dmg.mean()), 1), "seconds": round(time.time() - t0, 1)})
            log(f"gen {g:4d}  validation damage/episode {val:7.1f}  population {dmg.mean():7.1f}  {time.time() - t0:6.0f}s")
    return theta, curve


def behaviour(kind, theta, seed, k=64, seconds=EPISODE):
    """How the enemy moves: speed, turning, distance to walls / units, time in corners, sample paths."""
    p = 1
    enemies = [N_UNITS]
    b = cs.Battle(p * k, bodies(1), seed, enemy_hp=1e9, controlled=[] if kind == "rule" else enemies, crn=k)
    b.place()
    pols = None if kind == "rule" else {N_UNITS: policy_of(np.repeat(theta[None, :], k, axis=0))}
    steps = int(round(seconds / cs.DT))
    hist = []
    paths = []
    for s in range(steps):
        if pols and s % cs.DECIDE_EVERY == 0:
            b.command(N_UNITS, pols[N_UNITS](b.observe(N_UNITS)))
        b.bot()
        b.step()
        e = N_UNITS
        ux, uz = b.x[:, :N_UNITS], b.z[:, :N_UNITS]
        hist.append((b.x[:, e].copy(), b.z[:, e].copy(), b.vx[:, e].copy(), b.vz[:, e].copy(),
                     np.hypot(ux - b.x[:, e:e + 1], uz - b.z[:, e:e + 1]).min(1)))
        if s % 6 == 0:
            paths.append(np.stack([b.x[:3, :].copy(), b.z[:3, :].copy()], -1).round(2))
    x, z, vx, vz, du = (np.array(a) for a in zip(*hist))
    sp = np.hypot(vx, vz)
    wall = np.minimum(np.minimum(x, cs.W - x), np.minimum(z, cs.H - z))
    corner = (np.minimum(x, cs.W - x) < 1.2) & (np.minimum(z, cs.H - z) < 1.2)
    head = np.unwrap(np.arctan2(vz, vx), axis=0)
    moving = (sp[1:] > 0.2) & (sp[:-1] > 0.2)
    turn = np.abs(np.diff(head, axis=0))[moving].sum() / max(1e-9, moving.sum() * cs.DT)
    return {
        "mean_speed": round(float(sp.mean()), 2),
        "turn_deg_per_s": round(float(math.degrees(turn)), 1),
        "mean_distance_to_wall": round(float(wall.mean()), 2),
        "time_in_corners": round(float(corner.mean()), 3),
        "mean_distance_to_nearest_unit": round(float(du.mean()), 2),
        "mean_height_on_board": round(float(z.mean() / cs.H), 2),
    }, np.array(paths)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--gens", type=int, default=300)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--objective", choices=["plain", "shaped"], default="shaped",
                    help="plain: only avoid damage. shaped: also stay away from walls and turn smoothly")
    args = ap.parse_args()
    shaped = args.objective == "shaped"
    gens = 20 if args.quick else args.gens
    os.makedirs(OUT, exist_ok=True)
    lines = []

    def log(s):
        print(s, flush=True)
        lines.append(s)

    t0 = time.time()
    theta, curve = train(gens, pairs=48, k=6, sigma=0.1, lr=0.03, seed=args.seed, log=log, shaped=shaped)
    train_seconds = time.time() - t0

    k_eval = 64 if args.quick else 400
    res = {"objective": args.objective, "train_seconds": round(train_seconds, 1), "generations": gens,
           "parameters": NET.size, "curve": curve}
    if shaped:
        res["shaping"] = {"wall_cost": WALL_COST, "turn_cost": TURN_COST}

    # 1. one enemy: damage per episode and per flick, against the same player
    one = {}
    for kind in ("still", "random", "rule", "learned"):
        b = damage_runs(kind, k_eval, 4242, theta=theta)
        d = b.damage_taken[:, N_UNITS]
        one[kind] = {"damage_per_episode": round(float(d.mean()), 1),
                     "damage_ci95": round(float(1.96 * d.std() / math.sqrt(len(d))), 1),
                     "damage_per_flick": round(float(per_flick(b, [N_UNITS]).mean()), 1),
                     "hits_per_flick": round(float((b.hits[:, N_UNITS] / np.maximum(1, b.flicks.sum(1))).mean()), 3)}
        log(f"one enemy, {kind:8s}: damage/episode {one[kind]['damage_per_episode']:7.1f} ± {one[kind]['damage_ci95']:.1f}"
            f"  per flick {one[kind]['damage_per_flick']:5.1f}  hits/flick {one[kind]['hits_per_flick']:.2f}")
    res["one_enemy"] = one

    # 2. a difficulty dial: the learned enemy reacts late (it sees the board as it was some time ago)
    dial = []
    for delay in (0, 1, 2, 4, 8):
        d = damage_runs("learned", k_eval, 4242, theta=theta, delay=delay).damage_taken[:, N_UNITS]
        dial.append({"reaction_delay_s": delay * cs.DECIDE_EVERY * cs.DT, "damage_per_episode": round(float(d.mean()), 1)})
        log(f"reaction delay {delay * 0.25:4.2f}s: damage/episode {d.mean():7.1f}")
    res["reaction_delay_dial"] = dial

    # 3. how good the player is (aim error)
    skill = []
    for aim in (2.0, 4.0, 8.0):
        row = {"aim_error_deg": aim}
        for kind in ("rule", "learned"):
            row[kind] = round(float(damage_runs(kind, k_eval, 4343, theta=theta, aim=aim).damage_taken[:, N_UNITS].mean()), 1)
        skill.append(row)
        log(f"aim error {aim:3.0f} deg: rule {row['rule']:7.1f}  learned {row['learned']:7.1f}")
    res["player_skill"] = skill

    # 4. three enemies with normal HP (240), as in V-4: how long the battle takes
    three = {}
    spots = [(0.24, 0.78), (0.74, 0.70), (0.46, 0.54)]
    for kind in ("rule", "learned"):
        b = damage_runs(kind, k_eval, 4545, theta=theta, n_enemies=3, seconds=90, hp=cs.ENEMY["hp"], spots=spots)
        ct = b.clear_time
        three[kind] = {"cleared_within_90s": round(float(np.isfinite(ct).mean()), 3),
                       "median_clear_s": round(float(np.median(np.where(np.isfinite(ct), ct, 90))), 1),
                       "flicks_to_clear": round(float(np.median(b.flicks.sum(1))), 1),
                       "team_hp_left": round(float(b.team_hp.mean()), 1)}
        log(f"three enemies, {kind:8s}: median clear {three[kind]['median_clear_s']:5.1f}s"
            f"  flicks {three[kind]['flicks_to_clear']:5.1f}  team HP left {three[kind]['team_hp_left']:6.1f}")
    res["three_enemies"] = three

    # 5. how it moves (readability)
    beh = {}
    for kind in ("rule", "learned"):
        beh[kind], paths = behaviour(kind, theta, 4646)
        log(f"behaviour {kind:8s}: {beh[kind]}")
        if kind == "learned":
            res["sample_paths"] = {"note": "3 episodes, every 0.1 s, [time][episode][body][x, z]; bodies 0-3 units, 4 enemy",
                                   "paths": paths.tolist()}
        else:
            res["sample_paths_rule"] = paths.tolist()
    res["behaviour"] = beh

    # 6. cost of running the model on a phone
    res["model"] = {"inputs": NET.shapes[0][1], "hidden": NET.shapes[0][0], "outputs": NET.shapes[2][0],
                    "parameters": NET.size, "bytes_float32": NET.size * 4,
                    "multiply_adds_per_decision": NET.shapes[0][0] * NET.shapes[0][1] + NET.shapes[2][0] * NET.shapes[2][1],
                    "decisions_per_second": 1 / (cs.DECIDE_EVERY * cs.DT)}
    res["log"] = lines
    tag = "" if args.quick else "_" + args.objective
    with open(os.path.join(OUT, f"enemy_summary{tag}.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, f"enemy_policy{tag}.json"), "w", encoding="utf-8") as f:
        w1, b1_, w2, b2_ = NET.unpack(theta[None, :])
        json.dump({"note": "obs = [ex/W*2-1, ez/H*2-1, evx/1.2, evz/1.2] + 4 units sorted by distance x [dx/W, dz/H, vx/12.5, vz/12.5];"
                           " action = tanh(W2 tanh(W1 obs + b1) + b2) * 1.2 m/s (target velocity, clipped to 1.2 m/s)",
                   "W1": w1[0].round(5).tolist(), "b1": b1_[0].round(5).tolist(),
                   "W2": w2[0].round(5).tolist(), "b2": b2_[0].round(5).tolist()}, f)
    log(f"total {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
