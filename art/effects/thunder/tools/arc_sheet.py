# アニメ風の「ぎざぎざの電気」の絵を、コマ（8コマ）を並べた1枚の絵として描く
#   arc_sheet.png … 横 1024 × 縦 512。1コマは 512×128（横2列 × 縦4段）
#   白い芯 → 水色 → こい青のふち → 青い光（外から順に重ねる）。左右の端は消えていく（四角い切れ目が見えないように）
#   こい青のふちがあるので、白い盤面の上に「ふつうの重ね方」で描いても、電気の形が見える
#   Effekseer の「UV アニメーション」で、コマを順に切り替えて、ちらつかせる
# 使い方: python arc_sheet.py <出力フォルダ>
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FW, FH = 512, 128          # 1コマの大きさ
COLS, ROWS = 2, 4
SS = 4                      # なめらかに描くための拡大（描いてから縮める）

def zigzag(p0, p1, rng, n, swing, jitter):
    # 2点の間を、n か所で折れる線にする。折れる向きは、だいたい交互（アニメの電気の形）
    p0, p1 = np.array(p0, float), np.array(p1, float)
    d = p1 - p0
    ln = np.hypot(*d) or 1.0
    gaps = rng.uniform(0.6, 1.4, n + 1)          # 折れ目の間をほぼ等しく空ける（固まらないように）
    t = np.cumsum(gaps)[:-1] / gaps.sum()
    side = np.where(np.arange(n) % 2 == 0, 1.0, -1.0) * rng.choice([-1, 1])
    off = side * rng.uniform(0.35, 1.0, n) * swing + rng.normal(0, swing * 0.25, n)
    nrm = np.array([-d[1], d[0]]) / ln
    pts = [p0] + [p0 + d * ti + nrm * oi for ti, oi in zip(t, off)] + [p1]
    # 細かいふるえ：線分ごとに、まん中を少しずらす
    out = [pts[0]]
    for a, b in zip(pts[:-1], pts[1:]):
        e = b - a
        el = np.hypot(*e) or 1.0
        m = (a + b) / 2 + np.array([-e[1], e[0]]) / el * rng.normal(0, jitter)
        out += [m, b]
    return np.array(out)

def draw_lines(lines, width):
    im = Image.new('L', (FW * SS, FH * SS), 0)
    dr = ImageDraw.Draw(im)
    for pts, w in lines:
        xy = [(float(x) * SS, float(y) * SS) for x, y in pts]
        dr.line(xy, fill=255, width=max(1, int(round(width * w * SS))))
    return im

def frame(seed):
    rng = np.random.default_rng(seed)
    # 本線：左から右へ。ビームのまわりを巻くように、ゆるい波の上で、ぎざぎざに折れる
    n = int(rng.integers(12, 19))
    main = zigzag((FW * 0.02, FH * 0.5), (FW * 0.98, FH * 0.5), rng, n, FH * 0.15, FH * 0.025)
    k = rng.uniform(0.7, 1.6); ph = rng.uniform(0, 2 * np.pi)
    main[:, 1] += FH * 0.13 * np.sin(2 * np.pi * k * main[:, 0] / FW + ph)
    main[:, 1] = np.clip(main[:, 1], FH * 0.14, FH * 0.86)
    lines = [(main, 1.0)]
    # 枝：本線の折れ目から、斜めに短く（3〜5か所で折れる）
    for _ in range(int(rng.integers(2, 5))):
        i = int(rng.integers(2, len(main) - 2))
        a = main[i]
        d = main[i + 1] - main[i - 1]
        ang = np.arctan2(d[1], d[0]) + rng.choice([-1, 1]) * rng.uniform(0.35, 0.85)
        ln = FW * rng.uniform(0.05, 0.12)
        b = a + ln * np.array([np.cos(ang), np.sin(ang)])
        br = zigzag(a, b, rng, int(rng.integers(3, 6)), ln * 0.12, FH * 0.012)
        br[:, 1] = np.clip(br[:, 1], FH * 0.10, FH * 0.90)
        lines.append((br, 0.55))
    core = draw_lines(lines, 1.8).resize((FW, FH), Image.LANCZOS)
    inner = draw_lines(lines, 3.4).filter(ImageFilter.GaussianBlur(0.6 * SS)).resize((FW, FH), Image.LANCZOS)
    rim = draw_lines(lines, 6.0).filter(ImageFilter.GaussianBlur(1.1 * SS)).resize((FW, FH), Image.LANCZOS)
    glow = draw_lines(lines, 10.0).filter(ImageFilter.GaussianBlur(6.5 * SS)).resize((FW, FH), Image.LANCZOS)
    c, i_, r, g = (np.asarray(im, float) / 255 for im in (core, inner, rim, glow))
    # 左右の端と上下の端で消す
    x = (np.arange(FW) + 0.5) / FW
    y = (np.arange(FH) + 0.5) / FH
    sx = np.clip(np.minimum(x, 1 - x) / 0.12, 0, 1); sx = sx * sx * (3 - 2 * sx)
    sy = np.clip(np.minimum(y, 1 - y) / 0.10, 0, 1); sy = sy * sy * (3 - 2 * sy)
    fade = np.outer(sy, sx)
    # 外の層から順に「上に塗る」重ね方で重ねる（色×濃さ を足していく形で計算する）
    layers = [((40, 110, 250), 0.55 * g),     # 青い光（ぼんやり広い）
              ((30, 125, 255), np.clip(1.15 * r, 0, 1)),  # こい青のふち
              ((160, 230, 255), i_),           # 水色
              ((255, 255, 255), c)]            # 白い芯
    C = np.zeros((FH, FW, 3)); A = np.zeros((FH, FW))
    for col, a in layers:
        C = np.array(col, float)[None, None, :] * a[..., None] + C * (1 - a[..., None])
        A = a + A * (1 - a)
    rgb = C / np.maximum(A, 1e-6)[..., None]
    return rgb, A * fade

def sheet(path):
    out = np.zeros((FH * ROWS, FW * COLS, 4), np.uint8)
    for i in range(COLS * ROWS):
        rgb, a = frame(1000 + i)
        r, cidx = divmod(i, COLS)
        out[r * FH:(r + 1) * FH, cidx * FW:(cidx + 1) * FW, :3] = np.round(np.clip(rgb, 0, 255)).astype(np.uint8)
        out[r * FH:(r + 1) * FH, cidx * FW:(cidx + 1) * FW, 3] = np.round(a * 255).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(path, optimize=True)

if __name__ == '__main__':
    d = sys.argv[1]
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, 'arc_sheet.png')
    sheet(p)
    print(p, Image.open(p).size, os.path.getsize(p), 'bytes')
