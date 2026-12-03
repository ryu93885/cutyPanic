"""cutyPanic V-5: batched battle physics and bots for the machine-learning experiments.

The rules follow the V-3 / V-4 prototypes (units in metres = V-4 px / 100,
board 6 x 10, x to the right, z up the screen). Everything is batched over
N independent battles so that numpy can run hundreds of battles at once.
Throwaway experiment code: not used in the real game.
"""
import math

import numpy as np

W, H = 6.0, 10.0
DT = 1.0 / 60.0
DAMP, SLOW_DAMP, SLOW_SPEED, STOP_SPEED = 1.1, 4.2, 0.55, 0.06
COUNT_MIN_SPEED = 0.9        # slower contacts are not counted (D-20)
PAIR_COOLDOWN = 0.6          # the same pair is counted at most once in this time (D-20)
FLICK_SPEED = 12.5
ENEMY_VMAX = 1.2
DECIDE_EVERY = 15            # a learned enemy decides every 15 steps (0.25 s)

# puni size -> (radius, mass, attack)   (V-4 PUNI_SIZES)
PUNI = {1: (0.17, 0.6, 11), 2: (0.21, 1.0, 14), 3: (0.25, 1.4, 17)}
PUNI_SIZE_OF = {1: 3, 2: 2, 3: 1, 4: 2, 5: 1, 6: 1, 7: 2}
MATERIALS = {
    "glass": dict(mass=0.5, rest=0.86, atk=1.0),
    "rubber": dict(mass=0.6, rest=0.95, atk=0.9),
    "iron": dict(mass=1.2, rest=0.70, atk=1.15),
}
ENEMY = dict(r=0.42, mass=7.0, rest=0.9, hp=240.0, interval=24.0, atk=50.0, vmin=0.6, vmax=1.2)


def capsule(radius, shell_mass, rest, atk_mul, puni_nos):
    """A unit made of a capsule and the puni inside it (V-4 makeCapsuleUnit)."""
    sizes = [PUNI_SIZE_OF[p] for p in puni_nos]
    mass = shell_mass + sum(PUNI[s][1] for s in sizes)
    atk = round(sum(PUNI[s][2] for s in sizes) * atk_mul) if sizes else 3
    return dict(enemy=False, r=radius, mass=mass, rest=rest, atk=float(atk),
                count=float(len(sizes)), speed=min(1.3, max(0.85, 1.32 - 0.1 * mass)))


def material_capsule(material, radius, puni_nos):
    m = MATERIALS[material]
    return capsule(radius, m["mass"], m["rest"], m["atk"], puni_nos)


def bare_puni(no):
    r, mass, atk = PUNI[PUNI_SIZE_OF[no]]
    return dict(enemy=False, r=r, mass=mass, rest=0.55, atk=float(atk), count=1.0,
                speed=min(1.3, max(0.85, 1.32 - 0.1 * mass)))


def enemy_body():
    return dict(enemy=True, r=ENEMY["r"], mass=ENEMY["mass"], rest=ENEMY["rest"], atk=0.0, count=0.0, speed=1.0)


def v4_team():
    """The team of the V-4 prototype: glass ball, iron ball, rubber ball and bare puni 7."""
    return [material_capsule("glass", 0.40, [1, 2, 3]), material_capsule("iron", 0.37, [4, 5]),
            material_capsule("rubber", 0.34, [6]), bare_puni(7)]


class Battle:
    """N battles with the same list of bodies. Per-body stats may differ per battle (casting)."""

    def __init__(self, n, bodies, seed, *, enemy_hp=ENEMY["hp"], aim_sigma_deg=4.0,
                 bot_order="slowest", controlled=(), overrides=None, first_flick=0.5, crn=None):
        """crn=K: the battles are K episodes repeated for n // K candidates. Battles of the same
        episode get the same random numbers (common random numbers), so candidates are compared fairly."""
        self.n = n
        self.B = len(bodies)
        self.rng = np.random.default_rng(seed)
        self.crn = crn
        self.aim_sigma = math.radians(aim_sigma_deg)
        if crn is not None and n % crn:
            raise ValueError("n must be a multiple of crn")
        b = self.B

        def col(key):
            return np.tile(np.array([float(x[key]) for x in bodies]), (n, 1))

        self.r, self.m, self.rest = col("r"), col("mass"), col("rest")
        self.atk, self.count_w, self.speed = col("atk"), col("count"), col("speed")
        for key, arr in (overrides or {}).items():      # per-battle stats, e.g. a cast capsule
            getattr(self, key)[:] = arr
        self.is_enemy = np.array([x["enemy"] for x in bodies])
        self.enemy_idx = np.flatnonzero(self.is_enemy)
        self.unit_idx = np.flatnonzero(~self.is_enemy)
        self.controlled = np.array(sorted(controlled), dtype=int)   # enemies moved by a policy
        self.rule_enemy = self.is_enemy.copy()
        self.rule_enemy[self.controlled] = False

        self.x = np.zeros((n, b)); self.z = np.zeros((n, b))
        self.vx = np.zeros((n, b)); self.vz = np.zeros((n, b))
        self.alive = np.ones((n, b), bool)
        # enemy movement state (rule-based wander of V-2 / V-4, or a policy's target velocity)
        self.tvx = np.zeros((n, b)); self.tvz = np.zeros((n, b))
        self.wait = self.rand(self.rng.uniform, 0.2, 0.9, (b,))
        self.tele = np.zeros((n, b)); self.dash = np.zeros((n, b))
        self.dashx = np.zeros((n, b)); self.dashz = np.zeros((n, b))
        self.hp = np.where(self.is_enemy, enemy_hp, 0.0) * np.ones((n, 1))
        self.countdown = np.where(self.is_enemy, ENEMY["interval"], 0.0) * np.ones((n, 1))

        pi, pj = np.triu_indices(b, 1)
        self.pairs = list(zip(pi.tolist(), pj.tolist()))
        self.pair_cool = np.zeros((n, len(self.pairs)))
        self.pair_kind = np.array([int(self.is_enemy[i]) + int(self.is_enemy[j]) for i, j in self.pairs])

        # the scripted player
        self.bot_order = bot_order
        self.next_flick = np.full(n, first_flick)
        self.flicks = np.zeros((n, b))          # flicks per unit
        self.rr = np.zeros(n, int)               # round-robin position
        self.k_flick = np.zeros(n, int)
        self.aim_seq = self.rand(self.rng.normal, 0.0, self.aim_sigma, (400,))
        self.gap_seq = self.rand(self.rng.uniform, 1.2, 1.8, (400,))   # one operation, then a short wait (D-22)

        # results
        self.t = 0.0
        self.team_hp = np.full(n, 770.0)
        self.damage_taken = np.zeros((n, b))     # per enemy
        self.damage_dealt = np.zeros((n, b))     # per unit
        self.hits = np.zeros((n, b))             # counted unit-enemy contacts, per enemy
        self.count_total = np.zeros(n)
        self.count_by_unit = np.zeros((n, b))   # collision count added by each unit
        self.attacks = np.zeros(n)
        self.clear_time = np.full(n, np.inf)
        self.running = np.ones(n, bool)

    def rand(self, fn, a, b, tail=()):
        """Random numbers of shape (n,) + tail, shared by battles of the same episode when crn is set."""
        if self.crn is None:
            return fn(a, b, (self.n,) + tuple(tail))
        r = fn(a, b, (self.crn,) + tuple(tail))
        return np.tile(r, (self.n // self.crn,) + (1,) * len(tail))

    # ------------------------------------------------------------ set-up
    def place(self, enemy_spots=None, jitter=0.3):
        """Units in a row near the bottom (V-4 placeBodies), enemies at spots (fractions of W, H)."""
        nu = len(self.unit_idx)
        for k, bi in enumerate(self.unit_idx):
            self.x[:, bi] = W * (k + 1) / (nu + 1) + self.rand(self.rng.uniform, -jitter, jitter)
            self.z[:, bi] = 1.4 + self.rand(self.rng.uniform, -jitter, jitter)
        for k, bi in enumerate(self.enemy_idx):
            if enemy_spots is None:
                self.x[:, bi] = self.rand(self.rng.uniform, 1.0, W - 1.0)
                self.z[:, bi] = self.rand(self.rng.uniform, 5.0, H - 1.5)
            else:
                fx, fz = enemy_spots[k % len(enemy_spots)]
                self.x[:, bi] = W * fx + self.rand(self.rng.uniform, -jitter, jitter)
                self.z[:, bi] = H * fz + self.rand(self.rng.uniform, -jitter, jitter)

    # ------------------------------------------------------------ enemies
    def wander(self):
        """Rule-based enemy movement of the V-2 / V-4 prototypes (telegraph then dash, 18%)."""
        dt, em = DT, self.rule_enemy[None, :] & self.alive
        tele_on = em & (self.tele > 0)
        self.tele = np.where(tele_on, self.tele - dt, self.tele)
        start = tele_on & (self.tele <= 0)
        self.dash = np.where(start, 0.6, self.dash)
        self.tvx = np.where(start, self.dashx, self.tvx)
        self.tvz = np.where(start, self.dashz, self.tvz)
        dash_on = em & ~tele_on & (self.dash > 0)
        self.dash = np.where(dash_on, self.dash - dt, self.dash)
        self.wait = np.where(dash_on & (self.dash <= 0), 0.0, self.wait)
        idle = em & ~tele_on & ~dash_on
        self.wait = np.where(idle, self.wait - dt, self.wait)
        choose = idle & (self.wait <= 0)
        if choose.any():
            tail = (self.B,)
            ang = self.rand(self.rng.uniform, 0, 2 * math.pi, tail)
            near = (self.x < 1.1) | (self.x > W - 1.1) | (self.z < 1.1) | (self.z > H - 1.1)
            home = np.arctan2(H * 0.58 - self.z, W / 2 - self.x) + self.rand(self.rng.uniform, -0.6, 0.6, tail)
            ang = np.where(near, home, ang)
            sp = self.rand(self.rng.uniform, ENEMY["vmin"], ENEMY["vmax"], tail)
            tel = self.rand(self.rng.uniform, 0.0, 1.0, tail) < 0.18
            c, s = np.cos(ang), np.sin(ang)
            self.tele = np.where(choose & tel, 0.45, self.tele)
            self.dashx = np.where(choose & tel, c * sp * 2.6, self.dashx)
            self.dashz = np.where(choose & tel, s * sp * 2.6, self.dashz)
            self.tvx = np.where(choose, np.where(tel, 0.0, c * sp), self.tvx)
            self.tvz = np.where(choose, np.where(tel, 0.0, s * sp), self.tvz)
            self.wait = np.where(choose, self.rand(self.rng.uniform, 0.9, 2.3, tail), self.wait)

    def observe(self, e):
        """What a learned enemy sees: itself and the units sorted by distance (all normalised)."""
        ex, ez = self.x[:, e], self.z[:, e]
        own = np.stack([ex / W * 2 - 1, ez / H * 2 - 1, self.vx[:, e] / ENEMY_VMAX, self.vz[:, e] / ENEMY_VMAX], 1)
        u = self.unit_idx
        dx, dz = self.x[:, u] - ex[:, None], self.z[:, u] - ez[:, None]
        order = np.argsort(dx * dx + dz * dz, axis=1)
        take = lambda a: np.take_along_axis(a, order, 1)
        rel = np.stack([take(dx) / W, take(dz) / H, take(self.vx[:, u]) / FLICK_SPEED,
                        take(self.vz[:, u]) / FLICK_SPEED], 2)
        return np.concatenate([own, rel.reshape(self.n, -1)], 1)

    def command(self, e, action):
        """Target velocity for a learned enemy (same speed limit as the rule-based enemy)."""
        tvx, tvz = action[:, 0] * ENEMY_VMAX, action[:, 1] * ENEMY_VMAX
        sp = np.hypot(tvx, tvz)
        k = np.where(sp > ENEMY_VMAX, ENEMY_VMAX / np.maximum(sp, 1e-9), 1.0)
        self.tvx[:, e], self.tvz[:, e] = tvx * k, tvz * k

    # ------------------------------------------------------------ player
    def bot(self):
        """A scripted player: flick a unit at the nearest enemy, leading the target, with aim error."""
        due = self.running & (self.t >= self.next_flick)
        if not due.any():
            return
        n = np.flatnonzero(due)
        u = self.unit_idx
        if self.bot_order == "round":
            ui = u[self.rr[n] % len(u)]
            self.rr[n] += 1
        else:   # the slowest unit (the one that is easiest to pick up)
            sp = np.hypot(self.vx[n][:, u], self.vz[n][:, u]) + 1e-3 * np.arange(len(u))
            ui = u[np.argmin(sp, 1)]
        ux, uz = self.x[n, ui], self.z[n, ui]
        e = self.enemy_idx
        de = np.hypot(self.x[n][:, e] - ux[:, None], self.z[n][:, e] - uz[:, None])
        de = np.where(self.alive[n][:, e], de, np.inf)
        ei = e[np.argmin(de, 1)]
        s0 = FLICK_SPEED * self.speed[n, ui]
        px, pz = self.x[n, ei], self.z[n, ei]
        for _ in range(2):   # aim where the enemy will be
            tt = np.hypot(px - ux, pz - uz) / (0.75 * s0)
            px = np.clip(self.x[n, ei] + self.vx[n, ei] * tt, 0.4, W - 0.4)
            pz = np.clip(self.z[n, ei] + self.vz[n, ei] * tt, 0.4, H - 0.4)
        kf = self.k_flick[n] % self.aim_seq.shape[1]
        ang = np.arctan2(pz - uz, px - ux) + self.aim_seq[n, kf]
        self.vx[n, ui], self.vz[n, ui] = np.cos(ang) * s0, np.sin(ang) * s0
        self.flicks[n, ui] += 1
        self.next_flick[n] += self.gap_seq[n, kf]
        self.k_flick[n] += 1

    # ------------------------------------------------------------ physics
    def step(self):
        dt = DT
        self.wander()
        em = self.is_enemy[None, :] & self.alive
        k = np.minimum(1.0, np.where(self.dash > 0, 6.0, 2.2) * dt)
        self.vx = np.where(em, self.vx + (self.tvx - self.vx) * k, self.vx)
        self.vz = np.where(em, self.vz + (self.tvz - self.vz) * k, self.vz)

        um = ~self.is_enemy[None, :]
        sp = np.hypot(self.vx, self.vz)
        f = np.exp(-np.where(sp < SLOW_SPEED, SLOW_DAMP, DAMP) * dt)
        stop = sp * f < STOP_SPEED
        self.vx = np.where(um, np.where(stop, 0.0, self.vx * f), self.vx)
        self.vz = np.where(um, np.where(stop, 0.0, self.vz * f), self.vz)
        live = self.alive
        self.x = self.x + np.where(live, self.vx * dt, 0.0)
        self.z = self.z + np.where(live, self.vz * dt, 0.0)
        self._walls()
        impact = self._collide()
        self._score(impact)
        self.pair_cool -= dt
        self.t += dt

    def _walls(self):
        e = np.where(self.is_enemy[None, :], 0.9, self.rest)
        live, en = self.alive, self.is_enemy[None, :] & self.alive
        for pos, vel, tv, dv, hi in ((self.x, self.vx, self.tvx, self.dashx, W), (self.z, self.vz, self.tvz, self.dashz, H)):
            lo_hit = live & (pos < self.r)
            pos[:] = np.where(lo_hit, self.r, pos)
            bounce = lo_hit & (vel < 0)
            vel[:] = np.where(bounce, -vel * e, vel)
            tv[:] = np.where(en & bounce, np.abs(tv), tv)
            dv[:] = np.where(en & bounce, np.abs(dv), dv)
            hi_hit = live & (pos > hi - self.r)
            pos[:] = np.where(hi_hit, hi - self.r, pos)
            bounce = hi_hit & (vel > 0)
            vel[:] = np.where(bounce, -vel * e, vel)
            tv[:] = np.where(en & bounce, -np.abs(tv), tv)
            dv[:] = np.where(en & bounce, -np.abs(dv), dv)

    def _collide(self):
        x, z, vx, vz, m, r, rest, alive = self.x, self.z, self.vx, self.vz, self.m, self.r, self.rest, self.alive
        impact = np.zeros((self.n, len(self.pairs)))
        for p, (i, j) in enumerate(self.pairs):
            dx, dz = x[:, j] - x[:, i], z[:, j] - z[:, i]
            rs = r[:, i] + r[:, j]
            d2 = dx * dx + dz * dz
            ov = alive[:, i] & alive[:, j] & (d2 < rs * rs)
            if not ov.any():
                continue
            d = np.sqrt(d2)
            safe = np.maximum(d, 1e-6)
            nx = np.where(d < 1e-6, 1.0, dx / safe)
            nz = np.where(d < 1e-6, 0.0, dz / safe)
            ia, ib = 1.0 / m[:, i], 1.0 / m[:, j]
            corr = np.where(ov, (rs - d) / (ia + ib) * 0.9, 0.0)
            x[:, i] -= nx * corr * ia; z[:, i] -= nz * corr * ia
            x[:, j] += nx * corr * ib; z[:, j] += nz * corr * ib
            vn = (vx[:, j] - vx[:, i]) * nx + (vz[:, j] - vz[:, i]) * nz
            app = ov & (vn < 0)
            e = (rest[:, i] + rest[:, j]) / 2
            jimp = np.where(app, -(1 + e) * vn / (ia + ib), 0.0)
            vx[:, i] -= jimp * nx * ia; vz[:, i] -= jimp * nz * ia
            vx[:, j] += jimp * nx * ib; vz[:, j] += jimp * nz * ib
            impact[:, p] = np.where(app, -vn, 0.0)
        return impact

    def _score(self, impact):
        """Collision count, enemy attacks and damage, as in V-4 (contents changes are left out)."""
        valid = (impact >= COUNT_MIN_SPEED) & (self.pair_cool <= 0) & self.running[:, None]
        if not valid.any():
            return
        self.pair_cool = np.where(valid, PAIR_COOLDOWN, self.pair_cool)
        touched = np.zeros((self.n, self.B), bool)
        for p, (i, j) in enumerate(self.pairs):
            v = valid[:, p]
            if not v.any():
                continue
            touched[:, i] |= v
            touched[:, j] |= v
            if self.pair_kind[p] == 1:   # a unit and an enemy
                u, e = (i, j) if self.is_enemy[j] else (j, i)
                dmg = np.round(self.atk[:, u] * np.clip(impact[:, p] / 3.0, 0.4, 2.5))
                dmg = np.where(v & self.alive[:, e], dmg, 0.0)
                self.hp[:, e] -= dmg
                self.damage_taken[:, e] += dmg
                self.damage_dealt[:, u] += dmg
                self.hits[:, e] += v
                dead = self.alive[:, e] & (self.hp[:, e] <= 0)
                if dead.any():
                    self.alive[:, e] &= ~dead
                    self.x[:, e] = np.where(dead, -50.0 - 3 * e, self.x[:, e])
                    self.z[:, e] = np.where(dead, -50.0, self.z[:, e])
                    self.vx[:, e] = np.where(dead, 0.0, self.vx[:, e])
                    self.vz[:, e] = np.where(dead, 0.0, self.vz[:, e])
        per_unit = touched * self.count_w * ~self.is_enemy[None, :]
        self.count_by_unit += per_unit
        added = per_unit.sum(1)
        self.count_total += added
        if added.any():
            for e in self.enemy_idx:
                live = self.alive[:, e] & self.running
                self.countdown[:, e] -= np.where(live, added, 0.0)
                over = live & (self.countdown[:, e] <= 0)
                times = np.where(over, np.floor(-self.countdown[:, e] / ENEMY["interval"]) + 1, 0.0)
                self.countdown[:, e] += times * ENEMY["interval"]
                self.team_hp -= times * ENEMY["atk"]
                self.attacks += times
        cleared = self.running & ~self.alive[:, self.enemy_idx].any(1)
        self.clear_time = np.where(cleared, self.t, self.clear_time)
        self.running &= ~cleared & (self.team_hp > 0)


class MLP:
    """A tiny policy network (inputs -> tanh hidden -> tanh outputs). Parameters are one flat vector."""

    def __init__(self, n_in, n_hidden, n_out):
        self.shapes = [(n_hidden, n_in), (n_hidden,), (n_out, n_hidden), (n_out,)]
        self.size = sum(int(np.prod(s)) for s in self.shapes)

    def unpack(self, flat):
        """flat: (P, size) -> list of arrays with a leading batch dimension P."""
        out, k = [], 0
        for s in self.shapes:
            n = int(np.prod(s))
            out.append(flat[:, k:k + n].reshape((flat.shape[0],) + s))
            k += n
        return out

    def init(self, rng):
        flat = np.zeros(self.size)
        k = 0
        for s in self.shapes:
            n = int(np.prod(s))
            if len(s) == 2:
                flat[k:k + n] = rng.normal(0, 1.0 / math.sqrt(s[1]), n)
            k += n
        return flat

    def forward(self, params, obs):
        """params: unpacked list (each with batch dim N), obs: (N, n_in)."""
        w1, b1, w2, b2 = params
        h = np.tanh(np.einsum("nhd,nd->nh", w1, obs) + b1)
        return np.tanh(np.einsum("noh,nh->no", w2, h) + b2)


def run(battle, seconds, policies=None, obs_delay=0):
    """Run a battle. policies: {enemy body index: callable(obs) -> action}. obs_delay in decisions."""
    steps = int(round(seconds / DT))
    history = {e: [] for e in (policies or {})}
    for s in range(steps):
        if policies and s % DECIDE_EVERY == 0:
            for e, pol in policies.items():
                history[e].append(battle.observe(e))
                obs = history[e][max(0, len(history[e]) - 1 - obs_delay)]
                if len(history[e]) > obs_delay + 1:
                    history[e].pop(0)
                battle.command(e, pol(obs))
        battle.bot()
        battle.step()
    return battle
