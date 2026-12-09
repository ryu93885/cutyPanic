# 稲妻らしい「ぎざぎざの電気」の絵を、16コマ並べた1枚の絵として描く（第2版。2026-12-09）
#   bolt_sheet_blue.png … 青い電気（白い芯 → 水色 → 青いふち → 青い光）
#   bolt_sheet_red.png  … 赤い電気（白い芯 → うすいピンク → 赤いふち → 赤い光）。テストプレーのページのビーム（ピンク）に合わせた色
#   どちらも 横 1024 × 縦 1024。1コマは 512×128（横2列 × 縦8段）。形は2つとも同じ（色だけちがう）
#
# 第1版（arc_sheet.py）との違い
#   ・折れ方：同じ幅で交互に折れる波（うねうね見えた）をやめ、線のまん中を何度もずらしていく作り方
#     （中点変位法。大きな折れの中に小さな折れが入る）で、ふぞろいに鋭く折れる
#   ・枝：本線から2〜4本、さらに枝の先が分かれる。枝は先へ行くほど細く、うすくなる
#   ・太さ：本線のまん中が太く、両端が細い
#   ・明るさ：白い芯と水色を太くし、外の光を広く明るくした。青い（赤い）ふちは残す（白い盤面の上で形が見えるように）
#   ・コマ：8 → 16。同じ形がくり返し出にくくする
# 使い方: python bolt_sheet.py <出力フォルダ>
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FW, FH = 512, 128          # 1コマの大きさ
COLS, ROWS = 2, 8
SS = 4                     # なめらかに描くための拡大（描いてから縮める）

# 色：外の層から順に（光、ふち、水色、芯）
PALETTES = {
    'blue': [(60, 140, 255), (40, 125, 255), (175, 235, 255), (255, 255, 255)],
    'red':  [(255, 55, 105), (225, 25, 75), (255, 190, 210), (255, 255, 255)],
}

def jag(p0, p1, rng, ks):
    # 中点変位法：線分のまん中を、線に直角な向きに、長さに比例した量だけずらす。ks の段の数だけくり返す
    #   ks … 段ごとのずらす強さ。大きな形はおだやかに（線に沿う）、細かい折れは強く（ぎざぎざ）
    pts = [np.array(p0, float), np.array(p1, float)]
    for kk in ks:
        new = [pts[0]]
        for a, b in zip(pts[:-1], pts[1:]):
            e = b - a
            ln = np.hypot(*e) or 1.0
            nrm = np.array([-e[1], e[0]]) / ln
            mid = (a + b) / 2 + nrm * rng.uniform(-1, 1) * ln * kk + e * rng.uniform(-0.12, 0.12)
            new += [mid, b]
        pts = new
    return np.array(pts)

def fit_y(pts, lo, hi, center=None):
    # 縦にはみ出すときは、まん中の線からのずれを縮めて、コマの中に収める
    c = FH / 2 if center is None else center
    dev = pts[:, 1] - c
    up = (c - lo) / max(1e-6, -dev.min()) if dev.min() < 0 else np.inf
    dn = (hi - c) / max(1e-6, dev.max()) if dev.max() > 0 else np.inf
    s = min(1.0, up, dn)
    out = pts.copy()
    out[:, 1] = c + dev * s
    return out

def branch(rng, root, direction, length, ks):
    # 枝：はみ出すときは、付け根を中心に縮めて、コマの中に収める（切って平らにしない）
    ang = np.arctan2(direction[1], direction[0])
    end = root + length * np.array([np.cos(ang), np.sin(ang)])
    pts = jag(root, end, rng, ks)
    lo, hi = FH * 0.07, FH * 0.93
    for _ in range(12):
        if pts[:, 1].min() >= lo and pts[:, 1].max() <= hi and pts[:, 0].min() >= FW * 0.03 and pts[:, 0].max() <= FW * 0.97:
            break
        pts = root + (pts - root) * 0.85
    return pts

def strokes(seed):
    """1コマ分の線：[(点の列, 各点の太さの倍率, 各点の濃さ)]"""
    rng = np.random.default_rng(seed)
    y0, y1 = FH * rng.uniform(0.35, 0.65), FH * rng.uniform(0.35, 0.65)
    main = jag((FW * 0.02, y0), (FW * 0.98, y1), rng, [0.10, 0.14, 0.32, 0.34, 0.28])
    # 縦のふれ幅を、コマごとに変える（低い・高い）
    target = FH * rng.uniform(0.22, 0.38)
    dev = main[:, 1] - FH / 2
    m = np.abs(dev).max() or 1.0
    main[:, 1] = FH / 2 + dev * min(1.3, target / m)
    main = fit_y(main, FH * 0.10, FH * 0.90)
    t = np.linspace(0, 1, len(main))
    out = [(main, 0.40 + 0.60 * np.sin(np.pi * t) ** 0.6, np.ones(len(main)))]
    # 枝：本線の 15〜85% のどこかから、進む向きに対して 25〜60° 開いて出る
    n_br = int(rng.integers(2, 5))
    for i in rng.choice(np.arange(int(len(main) * 0.15), int(len(main) * 0.85)), n_br, replace=False):
        d = main[min(i + 2, len(main) - 1)] - main[max(i - 2, 0)]
        if rng.random() < 0.25:
            d = -d                                        # ときどき逆向きにも
        a0 = np.arctan2(d[1], d[0])
        opts = [a0 + np.radians(rng.uniform(25, 60)), a0 - np.radians(rng.uniform(25, 60))]
        room = [np.sin(o) * (FH / 2 - main[i][1]) for o in opts]   # 正なら、まん中の線の側（広いほう）へ向かう
        a = opts[int(np.argmax(room))] if rng.random() < 0.75 else opts[int(rng.integers(0, 2))]
        ln = FW * rng.uniform(0.08, 0.24)
        br = branch(rng, main[i], (np.cos(a), np.sin(a)), ln, [0.20, 0.30, 0.30, 0.26])
        tb = np.linspace(0, 1, len(br))
        w0 = 0.40 + 0.60 * np.sin(np.pi * t[i]) ** 0.6
        out.append((br, w0 * (0.55 - 0.40 * tb), 0.95 - 0.45 * tb))
        # 枝の先が、さらに分かれる
        if rng.random() < 0.6:
            j = int(rng.integers(len(br) // 3, max(len(br) // 3 + 1, len(br) - 2)))
            d2 = br[min(j + 2, len(br) - 1)] - br[max(j - 2, 0)]
            a2 = np.arctan2(d2[1], d2[0]) + rng.choice([-1, 1]) * np.radians(rng.uniform(25, 50))
            sb = branch(rng, br[j], (np.cos(a2), np.sin(a2)), ln * rng.uniform(0.35, 0.6), [0.25, 0.30, 0.26])
            ts = np.linspace(0, 1, len(sb))
            wj = w0 * (0.55 - 0.40 * tb[j])
            out.append((sb, wj * (0.8 - 0.6 * ts), (0.95 - 0.45 * tb[j]) * (0.95 - 0.5 * ts)))
    return out

def draw(lines, width, blur):
    im = Image.new('L', (FW * SS, FH * SS), 0)
    dr = ImageDraw.Draw(im)
    # 枝を先に、本線をあとに描く（本線がいちばん濃い）
    for pts, ws, vs in reversed(lines):
        for a, b, w, v in zip(pts[:-1], pts[1:], ws[:-1], vs[:-1]):
            px = max(1.0, width * w * SS)
            fill = int(round(255 * v))
            dr.line([(a[0] * SS, a[1] * SS), (b[0] * SS, b[1] * SS)], fill=fill, width=int(round(px)))
            r = px / 2
            dr.ellipse([b[0] * SS - r, b[1] * SS - r, b[0] * SS + r, b[1] * SS + r], fill=fill)
    if blur > 0:
        im = im.filter(ImageFilter.GaussianBlur(blur * SS))
    return np.asarray(im.resize((FW, FH), Image.LANCZOS), float) / 255

def frame(seed, palette):
    lines = strokes(seed)
    c = draw(lines, 2.2, 0.0)          # 白い芯
    i_ = draw(lines, 4.2, 0.5)         # 水色
    r = draw(lines, 6.6, 1.0)          # ふち
    g = draw(lines, 11.0, 7.0)         # 外の光（ぼんやり広い）
    # 左右の端と上下の端で消す（四角い切れ目が見えないように）
    x = (np.arange(FW) + 0.5) / FW
    y = (np.arange(FH) + 0.5) / FH
    sx = np.clip(np.minimum(x, 1 - x) / 0.10, 0, 1); sx = sx * sx * (3 - 2 * sx)
    sy = np.clip(np.minimum(y, 1 - y) / 0.08, 0, 1); sy = sy * sy * (3 - 2 * sy)
    fade = np.outer(sy, sx)
    cg, cr, ci, cc = PALETTES[palette]
    layers = [(cg, np.clip(0.75 * g, 0, 1)), (cr, np.clip(1.1 * r, 0, 1)), (ci, i_), (cc, c)]
    C = np.zeros((FH, FW, 3)); A = np.zeros((FH, FW))
    for col, a in layers:              # 外の層から順に「上に塗る」重ね方で重ねる
        C = np.array(col, float)[None, None, :] * a[..., None] + C * (1 - a[..., None])
        A = a + A * (1 - a)
    rgb = C / np.maximum(A, 1e-6)[..., None]
    return rgb, A * fade

def sheet(path, palette):
    out = np.zeros((FH * ROWS, FW * COLS, 4), np.uint8)
    for n in range(COLS * ROWS):
        rgb, a = frame(2000 + n, palette)
        r, c = divmod(n, COLS)
        out[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW, :3] = np.round(np.clip(rgb, 0, 255)).astype(np.uint8)
        out[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW, 3] = np.round(a * 255).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(path, optimize=True)

if __name__ == '__main__':
    d = sys.argv[1]
    os.makedirs(d, exist_ok=True)
    for pal in ('blue', 'red'):
        p = os.path.join(d, 'bolt_sheet_%s.png' % pal)
        sheet(p, pal)
        print(p, Image.open(p).size, os.path.getsize(p), 'bytes')
