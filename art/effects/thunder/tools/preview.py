# .efkefc（エディタ用のデータ）を読み、粒の動きを近似で描く（こちらで見た目を確かめるため）
# Effekseer の描き方の全部をまねたものではない。位置・速さ・加速度、大きさ、向き、色、
# 出てくる・消えるときの薄さ（フェード）、コマ送り、左右反転、出す場所（点・線・円）、重ね方（加算・ふつう）、
# エミッシブ倍率だけを近似する。
# 使い方: python preview.py <.efkefc> <出力の接頭辞> <1単位の画素数> <幅> <高さ> <フレーム,...> [bg=r,g,b | bgimg=画像] [skip=部品名,...]
import os, sys, zlib, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from efkefc_tree import chunks, parse_edit

def child(n, name):
    if n is None:
        return None
    for k in n[2]:
        if k[0] == name:
            return k
    return None

def at(n, path):
    for p in path.split('/'):
        n = child(n, p)
    return n

def text(n, path, default=None):
    k = at(n, path)
    return default if k is None or k[1] is None else k[1]

def fnum(n, path, default=0.0):
    return float(text(n, path, default))

def frange(n, path, default=0.0):
    k = at(n, path)
    if k is None:
        return (default, default)
    lo, hi = float(text(k, 'Min', default)), float(text(k, 'Max', default))
    return (min(lo, hi), max(lo, hi))

def v3range(n, path, default=0.0):
    return [frange(n, path + '/' + a, default) for a in 'XYZ']

class Tex:
    cache = {}
    @classmethod
    def load(cls, path):
        if path not in cls.cache:
            a = np.asarray(Image.open(path).convert('RGBA')).astype(np.float32) / 255
            cls.cache[path] = a
        return cls.cache[path]

def sample_sprite(canvas, ppu, cx, cy, tex, uv0, uv1, flip, pos, sx, sy, ang, tint, alpha, blend=2, emissive=1.0):
    H, W = canvas.shape[:2]
    th, tw = tex.shape[:2]
    # 画面の座標（上が +y）
    px, py = cx + pos[0] * ppu, cy - pos[1] * ppu
    hw, hh = abs(sx) * ppu / 2, abs(sy) * ppu / 2
    r = math.hypot(hw, hh)
    x0, x1 = int(max(0, math.floor(px - r))), int(min(W, math.ceil(px + r)))
    y0, y1 = int(max(0, math.floor(py - r))), int(min(H, math.ceil(py + r)))
    if x0 >= x1 or y0 >= y1 or alpha <= 0:
        return
    X, Y = np.meshgrid(np.arange(x0, x1) + 0.5 - px, -(np.arange(y0, y1) + 0.5 - py))
    c, s = math.cos(-ang), math.sin(-ang)
    lx, ly = X * c - Y * s, X * s + Y * c          # 絵の向きに戻す
    u = lx / (2 * hw) + 0.5
    v = 0.5 - ly / (2 * hh)
    m = (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
    if not m.any():
        return
    if flip:
        u = 1 - u
    tu = (uv0[0] + u * (uv1[0] - uv0[0])) * tw - 0.5
    tv = (uv0[1] + v * (uv1[1] - uv0[1])) * th - 0.5
    iu = np.clip(np.floor(tu).astype(int), 0, tw - 2); fu = np.clip(tu - iu, 0, 1)
    iv = np.clip(np.floor(tv).astype(int), 0, th - 2); fv = np.clip(tv - iv, 0, 1)
    t00 = tex[iv, iu]; t10 = tex[iv, iu + 1]; t01 = tex[iv + 1, iu]; t11 = tex[iv + 1, iu + 1]
    smp = (t00 * ((1 - fu) * (1 - fv))[..., None] + t10 * (fu * (1 - fv))[..., None]
           + t01 * ((1 - fu) * fv)[..., None] + t11 * (fu * fv)[..., None])
    a = smp[..., 3:4] * alpha * m[..., None]
    col = smp[..., :3] * np.array(tint)[None, None, :] * emissive   # エミッシブ倍率は色（RGB）だけにかかる
    if blend == 1:      # ふつう（上に塗る）。1 をこえた明るさは、白で止まる
        canvas[y0:y1, x0:x1] = np.minimum(canvas[y0:y1, x0:x1] * (1 - a) + col * a, 1)
    else:               # 加算（光を足す）
        canvas[y0:y1, x0:x1] = np.minimum(canvas[y0:y1, x0:x1] + col * a, 1)

class Particle:
    pass

def simulate(tree, base, frames, rng):
    nodes = at(tree, 'Root/Children')[2]
    last = max(frames)
    parts = []
    for nd in nodes:
        name = text(nd, 'Name', 'Node')
        cv = child(nd, 'CommonValues')
        count = int(text(cv, 'MaxGeneration/Value', 1))
        inf = text(cv, 'MaxGeneration/Infinite', 'False') == 'True'
        life = frange(cv, 'Life', 100)
        every = frange(cv, 'Generation/GenerationTime', 1)
        offset = frange(cv, 'Generation/GenerationTimeOffset', 0)
        rc = child(nd, 'RendererCommonValues')
        tex = Tex.load(os.path.join(base, text(rc, 'ColorTexture')))
        fin = fnum(rc, 'FadeIn/Frame', 1) if text(rc, 'FadeInType', '0') == '1' else 0
        fout = fnum(rc, 'FadeOut/Frame', 1) if text(rc, 'FadeOutType', '0') == '1' else 0
        flipp = int(text(rc, 'UVFlipHorizontalProbability', 0)) / 100
        blend = int(text(rc, 'AlphaBlend', 1))
        emis = fnum(rc, 'EmissiveScaling', 1.0)
        uv = None
        if text(rc, 'UV', '0') == '2':
            ap = at(rc, 'UVAnimation/AnimationParams')
            uv = dict(w=fnum(ap, 'Size/X'), h=fnum(ap, 'Size/Y'), cols=int(text(ap, 'FrameCountX', 1)),
                      rows=int(text(ap, 'FrameCountY', 1)), frame=int(text(ap, 'FrameLength/Value', 1)),
                      start=frange(ap, 'StartSheet', 0))
        dv = child(nd, 'DrawingValues')
        ca = child(dv, 'ColorAll')
        ctype = text(ca, 'Type', '0')
        lv, rv, sv, gv = (child(nd, k) for k in ('LocationValues', 'RotationValues', 'ScalingValues', 'GenerationLocationValues'))
        t = rng.uniform(*offset)
        k = 0
        while (inf or k < count) and t <= last:
            p = Particle()
            p.name, p.t0, p.tex, p.fin, p.fout = name, t, tex, fin, fout
            # 幅のある整数（生存時間・開始枚数）は、Effekseer と同じく「最小以上・最大未満」の小数で選ぶ
            p.life = rng.uniform(*life) if life[1] > life[0] else life[0]
            p.flip = rng.random() < flipp
            p.blend, p.emis = blend, emis
            p.uv = uv
            if uv:
                p.sheet0 = int(rng.uniform(*uv['start'])) if uv['start'][1] > uv['start'][0] else int(uv['start'][0])
            # 色
            if ctype == '1':
                p.col = [rng.uniform(*frange(ca, 'Random/' + c, 255)) / 255 for c in 'RGBA']
            elif ca is not None:
                p.col = [fnum(ca, 'Fixed/' + c, 255) / 255 for c in 'RGBA']
            else:
                p.col = [1, 1, 1, 1]
            # 出す場所
            gpos, gang, turn = np.zeros(3), 0.0, False
            if gv is not None:
                gt = text(gv, 'Type', '0'); turn = text(gv, 'EffectsRotation', 'False') == 'True'
                if gt == '4':
                    s = np.array([rng.uniform(*r) for r in v3range(gv, 'Line/PositionStart')])
                    e = np.array([rng.uniform(*r) for r in v3range(gv, 'Line/PositionEnd')])
                    div = max(1, int(text(gv, 'Line/Division', 8)))
                    d = e - s; ln = np.linalg.norm(d); d = d / ln
                    tgt = min(int(div * rng.random()), div - 1)
                    dist = (ln / (div - 1)) * tgt if div > 1 else 0
                    dist += rng.uniform(*frange(gv, 'Line/PositionNoize'))
                    gpos = s + d * dist
                elif gt == '3':
                    rad = rng.uniform(*frange(gv, 'Circle/Radius'))
                    div = max(1, int(text(gv, 'Circle/Division', 8)))
                    a0, a1 = rng.uniform(*frange(gv, 'Circle/AngleStart')), rng.uniform(*frange(gv, 'Circle/AngleEnd', 360))
                    tgt = min(int(div * rng.random()), div - 1)
                    ang = (a1 - a0) * tgt / div + a0 + rng.uniform(*frange(gv, 'Circle/AngleNoize'))
                    gang = math.radians(ang)
                    gpos = np.array([-rad * math.sin(gang), rad * math.cos(gang), 0])
            p.gpos, p.gang, p.turn = gpos, gang, turn
            # 位置
            if lv is not None and text(lv, 'Type', '0') == '1':
                p.l0 = np.array([rng.uniform(*r) for r in v3range(lv, 'PVA/Location')])
                p.lv = np.array([rng.uniform(*r) for r in v3range(lv, 'PVA/Velocity')])
                p.la = np.array([rng.uniform(*r) for r in v3range(lv, 'PVA/Acceleration')])
            else:
                p.l0 = p.lv = p.la = np.zeros(3)
            # 向き（画面の中の回転だけ）
            if rv is not None and text(rv, 'Type', '0') == '1':
                p.r0 = math.radians(rng.uniform(*frange(rv, 'PVA/Rotation/Z')))
                p.rv = math.radians(rng.uniform(*frange(rv, 'PVA/Velocity/Z')))
                p.ra = math.radians(rng.uniform(*frange(rv, 'PVA/Acceleration/Z')))
            else:
                p.r0 = p.rv = p.ra = 0.0
            # 大きさ
            st = text(sv, 'Type', '0') if sv is not None else None
            if st == '1':
                p.s0 = np.array([rng.uniform(*r) for r in v3range(sv, 'PVA/Scale', 1)])
                p.sv = np.array([rng.uniform(*r) for r in v3range(sv, 'PVA/Velocity')])
                p.sa = np.array([rng.uniform(*r) for r in v3range(sv, 'PVA/Acceleration')])
            elif st == '3':
                s0 = rng.uniform(*frange(sv, 'SinglePVA/Scale', 1))
                p.s0 = np.array([s0, s0, s0])
                v = rng.uniform(*frange(sv, 'SinglePVA/Velocity')); a = rng.uniform(*frange(sv, 'SinglePVA/Acceleration'))
                p.sv = np.array([v, v, v]); p.sa = np.array([a, a, a])
            elif st == '0':
                p.s0 = np.array([fnum(sv, 'Fixed/Scale/' + c, 1) for c in 'XYZ']); p.sv = p.sa = np.zeros(3)
            else:
                p.s0 = np.ones(3); p.sv = p.sa = np.zeros(3)
            parts.append(p)
            k += 1
            t += rng.uniform(*every)
    return parts

def render(parts, f, ppu, W, H, bg):
    if isinstance(bg, np.ndarray):
        canvas = bg.astype(np.float32).copy()
    else:
        canvas = np.ones((H, W, 3), np.float32) * (np.array(bg, np.float32) / 255)[None, None, :]
    cx, cy = W / 2, H / 2
    for p in parts:
        a = f - p.t0
        if a < 0 or a >= p.life:
            continue
        loc = p.l0 + p.lv * a + 0.5 * p.la * a * a
        ang = p.r0 + p.rv * a + 0.5 * p.ra * a * a
        if p.turn:
            c, s = math.cos(p.gang), math.sin(p.gang)
            loc = np.array([loc[0] * c - loc[1] * s, loc[0] * s + loc[1] * c, loc[2]])
            ang += p.gang
        pos = p.gpos + loc
        sc = p.s0 + p.sv * a + 0.5 * p.sa * a * a
        alpha = p.col[3]
        if p.fin > 0:
            alpha *= min(1.0, a / p.fin)
        if p.fout > 0:
            alpha *= min(1.0, (p.life - a) / p.fout)
        uv0, uv1 = (0, 0), (1, 1)
        if p.uv:
            th, tw = p.tex.shape[:2]
            n = p.uv['cols'] * p.uv['rows']
            idx = (p.sheet0 + int(a // p.uv['frame'])) % n
            cxi, cyi = idx % p.uv['cols'], idx // p.uv['cols']
            uv0 = (cxi * p.uv['w'] / tw, cyi * p.uv['h'] / th)
            uv1 = ((cxi + 1) * p.uv['w'] / tw, (cyi + 1) * p.uv['h'] / th)
        sample_sprite(canvas, ppu, cx, cy, p.tex, uv0, uv1, p.flip, pos, sc[0], sc[1], ang, p.col[:3], alpha, p.blend, p.emis)
    return Image.fromarray((np.clip(canvas, 0, 1) * 255 + 0.5).astype(np.uint8))

def run(path, prefix, ppu, W, H, frames, bg=(18, 20, 30), seed=7, skip=()):
    b = open(path, 'rb').read()
    tree = parse_edit(zlib.decompress(chunks(b)['EDIT']))
    rng = np.random.default_rng(seed)
    parts = [p for p in simulate(tree, os.path.dirname(path), frames, rng) if p.name not in skip]
    ims = [render(parts, f, ppu, W, H, bg) for f in frames]
    return ims, parts

if __name__ == '__main__':
    path, prefix, ppu, W, H = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
    frames = [int(x) for x in sys.argv[6].split(',')]
    bg, skip = (18, 20, 30), ()
    for arg in sys.argv[7:]:
        k, _, v = arg.partition('=')
        if k == 'bg':
            bg = tuple(int(x) for x in v.split(','))
        elif k == 'bgimg':
            bg = np.asarray(Image.open(v).convert('RGB').resize((W, H)), np.float32) / 255
        elif k == 'skip':
            skip = tuple(v.split(','))
    ims, parts = run(path, prefix, ppu, W, H, frames, bg, skip=skip)
    for f, im in zip(frames, ims):
        im.save('%s_%03d.png' % (prefix, f))
    print(len(parts), 'particles')
