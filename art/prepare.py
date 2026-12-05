#!/usr/bin/env python3
# 元の絵（art/originals/）から、型に合わせた絵（docs/art_format.md。D-101）と、
# 試し遊びのページに入れる小さい版（art/web/）を作る。
#   python3 art/prepare.py
# 要るもの：Python 3、Pillow、NumPy（pip install pillow numpy）
#
# 1枚ずつ、次のようにする。
#   - 属性の印：絵の外まわりの円（絵がちょうど入る円）の中心を、キャンバスの真ん中に置き、
#     円の半径を 226 にする（512×512。白いふちは 230 から外。耳やひげが切れないように）。
#   - 敵：顔の円（当たりの円）を、真ん中の直径800の円に合わせる（1024×1024）。
#   - 背景が透明でない絵（チェック模様が描きこまれた絵）は、端からつながっている灰色と白の所を消す。
# 元の絵は、変えない。作り直すときは、このプログラムを実行し直す。
import os
import numpy as np
from PIL import Image, ImageDraw

ART = os.path.dirname(os.path.abspath(__file__))

#   元の絵                 作る絵                 種類       背景
JOBS = [
    ('originals/el_mm.png', 'elements/el_mm.png', 'element', 'checker'),
    ('originals/el_ob.png', 'elements/el_ob.png', 'element', None),
    ('originals/el_tn.png', 'elements/el_tn.png', 'element', None),
    ('originals/enemy01.png', 'enemies/enemy01.png', 'enemy', None),
]
SPEC = {
    # キャンバス、合わせる半径、ページ用の小さい版の大きさ
    # （属性の印は、ページで読み込んだ絵と同じ 256。敵は、ボスを細かい画面で大きく出しても粗くならないように 512）
    'element': {'side': 512, 'radius': 226, 'web': 256},
    'enemy': {'side': 1024, 'radius': 400, 'web': 512},
}


def remove_checker(im):
    """描きこまれたチェック模様（灰色と白）のうち、絵の端からつながっている所を透明にする。
    線（濃い色）で囲まれた中は消さない。"""
    a = np.asarray(im.convert('RGB')).astype(np.int16)
    sat = a.max(axis=2) - a.min(axis=2)
    lum = a.mean(axis=2)
    cand = (sat <= 14) & (lum >= 95)
    # .copy()：NumPy から作った画像は、そのままでは塗りつぶしが効かない（Pillow 13 で確かめた）
    m = Image.fromarray((np.pad(cand, 1, constant_values=True) * 255).astype(np.uint8)).copy()
    ImageDraw.floodfill(m, (0, 0), 128, thresh=0)
    bg = np.asarray(m)[1:-1, 1:-1] == 128
    # 背景と接する所（2ピクセルまで）で、色の薄い灰色は、暗さに合わせて透けさせ、色を線の色にする
    near = dilate(bg, 2) & ~bg
    dark = near & (lum <= 60)
    line = np.median(a[dark], axis=0) if dark.any() else np.array([24, 16, 15])
    t = np.clip((140 - lum) / 80.0, 0, 1)
    soft = near & (sat <= 40) & (t < 1)
    rgb = a.astype(np.uint8).copy()
    rgb[soft] = line.astype(np.uint8)
    alpha = np.where(bg, 0, 255).astype(np.float32)
    alpha[soft] = 255 * t[soft]
    out = np.dstack([rgb, alpha.round().astype(np.uint8)])
    return Image.fromarray(out, 'RGBA')


def dilate(m, n):
    for _ in range(n):
        p = np.pad(m, 1)
        m = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return m


def edge_points(alpha, th):
    """不透明な所（alpha > th）の、ふちのピクセルの座標（x, y）"""
    m = alpha > th
    p = np.pad(m, 1)
    inner = p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    ys, xs = np.nonzero(m & ~inner)
    return xs.astype(np.float64) + 0.5, ys.astype(np.float64) + 0.5


def enclosing_center(xs, ys):
    """絵がちょうど入る円の中心（ふちの点までの、いちばん遠い距離が短くなる所）を探す"""
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    step = max(xs.max() - xs.min(), ys.max() - ys.min()) * 0.04
    best = (np.inf, cx, cy)
    for _ in range(4):
        for dx in np.linspace(-step, step, 21):
            for dy in np.linspace(-step, step, 21):
                d = np.max((xs - cx - dx) ** 2 + (ys - cy - dy) ** 2)
                if d < best[0]:
                    best = (d, cx + dx, cy + dy)
        _, cx, cy = best
        step /= 8
    return cx, cy, float(np.sqrt(best[0]))


def fit_circle(xs, ys):
    """ふちの点に円を当てはめる（最小二乗）。敵の顔の円を求める"""
    A = np.column_stack([xs, ys, np.ones_like(xs)])
    b = -(xs ** 2 + ys ** 2)
    D, E, F = np.linalg.lstsq(A, b, rcond=None)[0]
    cx, cy = -D / 2, -E / 2
    return cx, cy, float(np.sqrt(cx * cx + cy * cy - F))


def place(im, cx, cy, scale, side):
    """元の絵の (cx, cy) を、side×side のキャンバスの真ん中に、scale 倍で置く"""
    half = side / 2 / scale
    pad = int(np.ceil(max(0, half - cx, half - cy, cx + half - im.width, cy + half - im.height))) + 2
    big = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0))
    big.paste(im, (pad, pad))
    box = (cx + pad - half, cy + pad - half, cx + pad + half, cy + pad + half)
    return big.resize((side, side), Image.LANCZOS, box=box)


def main():
    for src, dst, kind, bg in JOBS:
        sp = SPEC[kind]
        im = Image.open(os.path.join(ART, src)).convert('RGBA')
        if bg == 'checker':
            im = remove_checker(im)
        alpha = np.asarray(im)[..., 3]
        xs, ys = edge_points(alpha, 128)
        if kind == 'enemy':
            cx, cy, r = fit_circle(xs, ys)
        else:
            cx, cy, r = enclosing_center(xs, ys)
        scale = sp['radius'] / r
        out = place(im, cx, cy, scale, sp['side'])
        # キャンバスの外に出た所がないかを確かめる（端の1ピクセルが透明でなければ、切れている）
        a = np.asarray(out)[..., 3]
        cut = max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max())
        path = os.path.join(ART, dst)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        out.save(path, optimize=True)
        web = os.path.join(ART, 'web', os.path.splitext(dst)[0] + '.webp')
        os.makedirs(os.path.dirname(web), exist_ok=True)
        out.resize((sp['web'], sp['web']), Image.LANCZOS).save(web, quality=90, method=6)
        print('%-22s → %-20s 中心 (%.0f, %.0f)、半径 %.0f → %d（%.3f 倍）%s  %d KB、web %d KB' % (
            src, dst, cx, cy, r, sp['radius'], scale, '  ※端で切れている' if cut > 8 else '',
            os.path.getsize(path) // 1024, os.path.getsize(web) // 1024))


if __name__ == '__main__':
    main()
