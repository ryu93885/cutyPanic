# いくつかの画像を、ラベル付きで1枚に並べる
import sys
from PIL import Image, ImageDraw
def sheet(paths, labels, cols, out, scale=0.5):
    ims = [Image.open(p) for p in paths]
    w, h = int(ims[0].width * scale), int(ims[0].height * scale)
    rows = (len(ims) + cols - 1) // cols
    S = Image.new('RGB', (cols * w, rows * h), (0, 0, 0))
    d = ImageDraw.Draw(S)
    for i, (im, lb) in enumerate(zip(ims, labels)):
        x, y = (i % cols) * w, (i // cols) * h
        S.paste(im.resize((w, h), Image.LANCZOS), (x, y))
        d.rectangle([x, y, x + w - 1, y + h - 1], outline=(70, 70, 80))
        tw = int(d.textlength(lb)) if hasattr(d, 'textlength') else 7 * len(lb)
        d.rectangle([x + 2, y + 2, x + tw + 10, y + 16], fill=(20, 22, 32))   # 明るい背景でも読めるように
        d.text((x + 6, y + 4), lb, fill=(255, 255, 255))
    S.save(out)
if __name__ == '__main__':
    out, cols, prefix = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    frames = [int(x) for x in sys.argv[4].split(',')]
    scale = float(sys.argv[5]) if len(sys.argv) > 5 else 0.5
    sheet(['%s_%03d.png' % (prefix, f) for f in frames], ['frame %d (%.2fs)' % (f, f / 60) for f in frames], cols, out, scale)
