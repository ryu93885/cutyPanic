# エフェクト用の小さな画像を、プログラムで描く（白で描き、色は Effekseer で付ける）
#   glow_soft.png   … 丸いぼんやりした光（閃光・残光・線の光）
#   ring_soft.png   … やわらかい光の輪（衝撃の輪）
#   spark_star.png  … 十字に光る火花の点（アニメでよく使う「キラッ」の形）
#   beam_preview.png … 仮のレーザー（テストプレーのページと同じ、ピンクの帯に白い芯）。巻きつく電気を Effekseer で確かめるためだけに使う
# 使い方: python make_textures.py <出力フォルダ>
import sys, os
import numpy as np
from PIL import Image

def grid(n):
    c = (np.arange(n) + 0.5) / n * 2 - 1          # -1..1（画素の中心）
    x, y = np.meshgrid(c, c)
    return x, y, np.hypot(x, y)

def edge_fade(r, start=0.86):
    # ふちで必ず 0 にする（四角い切れ目が見えないように）
    t = np.clip((1 - r) / (1 - start), 0, 1)
    return t * t * (3 - 2 * t)

def save(alpha, path):
    a = np.clip(alpha, 0, 1)
    rgba = np.zeros(a.shape + (4,), np.uint8)
    rgba[..., :3] = 255
    rgba[..., 3] = np.round(a * 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(path, optimize=True)

def glow(n=128):
    x, y, r = grid(n)
    a = 0.8 * np.exp(-(r / 0.38) ** 2) + 0.35 * np.exp(-(r / 0.12) ** 2)
    return a * edge_fade(r)

def ring(n=256):
    x, y, r = grid(n)
    a = np.exp(-((r - 0.76) / 0.035) ** 2) + 0.28 * np.exp(-((r - 0.68) / 0.12) ** 2)   # くっきりした輪＋内側のぼんやりした光
    return a * edge_fade(r, 0.9)

def star(n=128):
    x, y, r = grid(n)
    core = np.exp(-(r / 0.07) ** 2)
    halo = 0.30 * np.exp(-(r / 0.24) ** 2)
    long_ = lambda u, v: np.exp(-(v / 0.022) ** 2) * np.exp(-np.abs(u) / 0.26)
    short = lambda u, v: np.exp(-(v / 0.018) ** 2) * np.exp(-np.abs(u) / 0.11)
    d1, d2 = (x + y) / np.sqrt(2), (x - y) / np.sqrt(2)
    a = core + halo + long_(x, y) + long_(y, x) + 0.45 * (short(d1, d2) + short(d2, d1))
    return a * edge_fade(r)

def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)

def beam_preview(path, w=256, h=64):
    # テストプレーのページのビーム（D-100）の見た目：ピンク（#FF6F91）の帯に、太さ3割の白い芯
    x = (np.arange(w) + 0.5) / w * 2 - 1
    y = (np.arange(h) + 0.5) / h * 2 - 1
    X, Y = np.meshgrid(x, y)
    band = smooth((0.92 - np.abs(Y)) / 0.08)              # 帯（ふちだけ少しなめらかに）
    core = smooth((0.30 - np.abs(Y)) / 0.06)              # 白い芯
    ends = smooth((1 - np.abs(X)) / 0.04)                 # 左右の端
    rgb = np.array([255, 111, 145.])[None, None, :] * (1 - core[..., None]) + 255 * core[..., None]
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., :3] = np.round(rgb).astype(np.uint8)
    rgba[..., 3] = np.round(band * ends * 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(path, optimize=True)

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    save(glow(), os.path.join(out, 'glow_soft.png'))
    save(ring(), os.path.join(out, 'ring_soft.png'))
    save(star(), os.path.join(out, 'spark_star.png'))
    beam_preview(os.path.join(out, 'beam_preview.png'))
    for f in ('glow_soft.png', 'ring_soft.png', 'spark_star.png', 'beam_preview.png'):
        p = os.path.join(out, f); im = Image.open(p)
        print(f, im.size, im.mode, os.path.getsize(p), 'bytes')
