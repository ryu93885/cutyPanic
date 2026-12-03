using System;
using System.Collections.Generic;

namespace CutyProto
{
    /// <summary>
    /// 盤面の上で動くもの1つ（玉、玉に入っていないぷに、敵）。
    /// 座標は盤面の左下を (0, 0) とし、X が右、Z が奥（画面の上）。単位はメートル。
    /// </summary>
    public sealed class SimBody
    {
        public bool IsEnemy;
        public bool IsBare;              // 玉に入っていないぷに
        public float X, Z, VX, VZ;
        public float R = 0.3f, Mass = 1f, Rest = 0.6f, Speed = 1f;

        // ぷにぷに感：つぶれの量、その速さ、つぶれる向き（盤面の上の角度。ラジアン）
        public float Sq, SqV, SqA;
        public float HitFlash;

        // 中のぷにの揺れ（玉の加速度から求める）
        public float PrevVX, PrevVZ, AX, AZ;
        public float[] OffX = new float[0], OffZ = new float[0], OffVX = new float[0], OffVZ = new float[0];

        // 敵のうろつき（試作 V-2、V-4 と同じ考え方）
        public float TVX, TVZ, Wait, Tele, Dash, DashX, DashZ, VMin = 0.6f, VMax = 1.2f;

        public void SetInnerCount(int n)
        {
            OffX = new float[n];
            OffZ = new float[n];
            OffVX = new float[n];
            OffVZ = new float[n];
        }
    }

    /// <summary>
    /// 動きと当たり判定。Unity の物理演算は使わず、ブラウザの試作（V-2、V-4）と同じ計算をする。
    /// </summary>
    public sealed class Sim
    {
        public const float Step = 1f / 120f;
        const float Damp = 1.1f, SlowDamp = 4.2f, SlowSpeed = 0.55f, StopSpeed = 0.06f;
        const float JiggleK = 180f, JiggleC = 11f, JiggleGain = 0.05f;
        const float TwoPi = 6.2831853f;

        public float W = 6f, H = 10f;
        public bool Squish = true;
        public readonly List<SimBody> Bodies = new List<SimBody>();

        /// <summary>ぶつかったとき（a、b、ぶつかる速さ、ぶつかった場所の X、Z）。</summary>
        public Action<SimBody, SimBody, float, float, float> Hit;

        readonly Random rng = new Random(20261203);
        float acc;

        float Rand(float a, float b)
        {
            return a + (float)rng.NextDouble() * (b - a);
        }

        public void Advance(float dt)
        {
            acc += dt;
            int n = 0;
            while (acc >= Step && n < 12)
            {
                StepOnce(Step);
                acc -= Step;
                n++;
            }
            if (n >= 12) acc = 0f;
        }

        void StepOnce(float dt)
        {
            foreach (var b in Bodies)
            {
                if (b.IsEnemy) Wander(b, dt);
            }
            foreach (var b in Bodies)
            {
                if (!b.IsEnemy)
                {
                    float sp = (float)Math.Sqrt(b.VX * b.VX + b.VZ * b.VZ);
                    float f = (float)Math.Exp(-(sp < SlowSpeed ? SlowDamp : Damp) * dt);
                    b.VX *= f;
                    b.VZ *= f;
                    if (sp * f < StopSpeed)
                    {
                        b.VX = 0f;
                        b.VZ = 0f;
                    }
                }
                b.X += b.VX * dt;
                b.Z += b.VZ * dt;
            }
            foreach (var b in Bodies) Walls(b);
            for (int i = 0; i < Bodies.Count; i++)
            {
                for (int j = i + 1; j < Bodies.Count; j++) Collide(Bodies[i], Bodies[j]);
            }
            foreach (var b in Bodies) Springs(b, dt);
        }

        void Wander(SimBody e, float dt)
        {
            if (e.Tele > 0f)
            {
                e.Tele -= dt;
                if (e.Tele <= 0f)
                {
                    e.Dash = 0.6f;
                    e.TVX = e.DashX;
                    e.TVZ = e.DashZ;
                }
            }
            else if (e.Dash > 0f)
            {
                e.Dash -= dt;
                if (e.Dash <= 0f) e.Wait = 0f;
            }
            else
            {
                e.Wait -= dt;
                if (e.Wait <= 0f)
                {
                    float ang = Rand(0f, TwoPi);
                    bool nearEdge = e.X < 1.1f || e.X > W - 1.1f || e.Z < 1.1f || e.Z > H - 1.1f;
                    if (nearEdge) ang = (float)Math.Atan2(H * 0.58f - e.Z, W / 2f - e.X) + Rand(-0.6f, 0.6f);
                    float sp = Rand(e.VMin, e.VMax);
                    if (rng.NextDouble() < 0.18)
                    {
                        // 予兆（光る）のあとに、すばやく動く
                        e.Tele = 0.45f;
                        e.DashX = (float)Math.Cos(ang) * sp * 2.6f;
                        e.DashZ = (float)Math.Sin(ang) * sp * 2.6f;
                        e.TVX = 0f;
                        e.TVZ = 0f;
                    }
                    else
                    {
                        e.TVX = (float)Math.Cos(ang) * sp;
                        e.TVZ = (float)Math.Sin(ang) * sp;
                    }
                    e.Wait = Rand(0.9f, 2.3f);
                }
            }
            float k = Math.Min(1f, (e.Dash > 0f ? 6f : 2.2f) * dt);
            e.VX += (e.TVX - e.VX) * k;
            e.VZ += (e.TVZ - e.VZ) * k;
        }

        void Walls(SimBody b)
        {
            float minX = b.R, maxX = W - b.R, minZ = b.R, maxZ = H - b.R;
            float e = b.IsEnemy ? 0.9f : b.Rest;
            if (b.X < minX)
            {
                b.X = minX;
                if (b.VX < 0f)
                {
                    float imp = -b.VX;
                    b.VX = -b.VX * e;
                    Squash(b, imp, (float)Math.PI);
                    if (b.IsEnemy) { b.TVX = Math.Abs(b.TVX); b.DashX = Math.Abs(b.DashX); }
                }
            }
            else if (b.X > maxX)
            {
                b.X = maxX;
                if (b.VX > 0f)
                {
                    float imp = b.VX;
                    b.VX = -b.VX * e;
                    Squash(b, imp, 0f);
                    if (b.IsEnemy) { b.TVX = -Math.Abs(b.TVX); b.DashX = -Math.Abs(b.DashX); }
                }
            }
            if (b.Z < minZ)
            {
                b.Z = minZ;
                if (b.VZ < 0f)
                {
                    float imp = -b.VZ;
                    b.VZ = -b.VZ * e;
                    Squash(b, imp, -(float)Math.PI / 2f);
                    if (b.IsEnemy) { b.TVZ = Math.Abs(b.TVZ); b.DashZ = Math.Abs(b.DashZ); }
                }
            }
            else if (b.Z > maxZ)
            {
                b.Z = maxZ;
                if (b.VZ > 0f)
                {
                    float imp = b.VZ;
                    b.VZ = -b.VZ * e;
                    Squash(b, imp, (float)Math.PI / 2f);
                    if (b.IsEnemy) { b.TVZ = -Math.Abs(b.TVZ); b.DashZ = -Math.Abs(b.DashZ); }
                }
            }
        }

        void Collide(SimBody a, SimBody b)
        {
            float dx = b.X - a.X, dz = b.Z - a.Z, rs = a.R + b.R;
            float d2 = dx * dx + dz * dz;
            if (d2 >= rs * rs) return;
            float d = (float)Math.Sqrt(d2);
            float nx, nz;
            if (d < 1e-6f)
            {
                float ang = Rand(0f, TwoPi);
                nx = (float)Math.Cos(ang);
                nz = (float)Math.Sin(ang);
                d = 0f;
            }
            else
            {
                nx = dx / d;
                nz = dz / d;
            }
            float ia = 1f / a.Mass, ib = 1f / b.Mass;
            float corr = (rs - d) / (ia + ib) * 0.9f;
            a.X -= nx * corr * ia;
            a.Z -= nz * corr * ia;
            b.X += nx * corr * ib;
            b.Z += nz * corr * ib;
            float vn = (b.VX - a.VX) * nx + (b.VZ - a.VZ) * nz;
            if (vn >= 0f) return;
            float e = (a.Rest + b.Rest) / 2f;
            float j = -(1f + e) * vn / (ia + ib);
            a.VX -= j * nx * ia;
            a.VZ -= j * nz * ia;
            b.VX += j * nx * ib;
            b.VZ += j * nz * ib;
            float impact = -vn;
            Squash(a, impact, (float)Math.Atan2(nz, nx));
            Squash(b, impact, (float)Math.Atan2(-nz, -nx));
            Hit?.Invoke(a, b, impact, a.X + nx * a.R, a.Z + nz * a.R);
        }

        void Squash(SimBody b, float impact, float ang)
        {
            if (b.IsEnemy)
            {
                b.HitFlash = Math.Max(b.HitFlash, Math.Min(0.12f, impact / 30f));
                return;
            }
            if (!Squish) return;
            float amt = Math.Min(0.3f, impact / 18f) * (b.IsBare ? 1.35f : 1f);
            if (amt > b.Sq)
            {
                b.Sq = amt;
                b.SqV = 0f;
                b.SqA = ang;
            }
        }

        void Springs(SimBody b, float dt)
        {
            b.AX = (b.VX - b.PrevVX) / dt;
            b.AZ = (b.VZ - b.PrevVZ) / dt;
            b.PrevVX = b.VX;
            b.PrevVZ = b.VZ;
            if (b.HitFlash > 0f) b.HitFlash = Math.Max(0f, b.HitFlash - dt);
            if (!Squish)
            {
                b.Sq = 0f;
                b.SqV = 0f;
                for (int k = 0; k < b.OffX.Length; k++)
                {
                    b.OffX[k] = 0f; b.OffZ[k] = 0f; b.OffVX[k] = 0f; b.OffVZ[k] = 0f;
                }
                return;
            }
            // つぶれたあと、ばねのように揺れて元に戻る
            b.SqV += (-260f * b.Sq - 14f * b.SqV) * dt;
            b.Sq += b.SqV * dt;
            if (Math.Abs(b.Sq) < 0.0005f && Math.Abs(b.SqV) < 0.01f)
            {
                b.Sq = 0f;
                b.SqV = 0f;
            }
            // 中のぷには、玉の動きに少し遅れてついてくる
            float lim = b.R * 0.14f;
            for (int k = 0; k < b.OffX.Length; k++)
            {
                float gain = JiggleGain * (1f + 0.25f * k);
                b.OffVX[k] += (-JiggleK * b.OffX[k] - JiggleC * b.OffVX[k] - b.AX * gain) * dt;
                b.OffVZ[k] += (-JiggleK * b.OffZ[k] - JiggleC * b.OffVZ[k] - b.AZ * gain) * dt;
                b.OffX[k] += b.OffVX[k] * dt;
                b.OffZ[k] += b.OffVZ[k] * dt;
                float len = (float)Math.Sqrt(b.OffX[k] * b.OffX[k] + b.OffZ[k] * b.OffZ[k]);
                if (len > lim)
                {
                    b.OffX[k] *= lim / len;
                    b.OffZ[k] *= lim / len;
                }
            }
        }
    }
}
