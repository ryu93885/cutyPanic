# 確かめ用の絵（preview/）を作る：エフェクトを簡易の再生で描き、決めたフレームを並べる（暗い背景と白い背景）
#   skill_dark.png / skill_white.png             … thunder_skill.efkefc
#   line_dark.png / line_white.png               … thunder_line.efkefc（青）を、仮のレーザーの上に重ねたもの
#   line_preview_dark.png / line_preview_white.png … thunder_line_preview.efkefc（赤。仮のレーザー入り）
# 使い方: python make_previews.py <エフェクトのフォルダ（.efkefc と textures/ がある所）> <出力フォルダ>
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview import run
from sheet import sheet
from build_thunder import line
from efkefc_build import write_efkefc

DARK, WHITE = (18, 20, 30), (255, 255, 255)
LINE_FRAMES = [4, 13, 31, 35, 51, 77]
SKILL_FRAMES = [1, 4, 7, 10, 13, 16, 20, 24, 28, 34]

def make(path, name, out, ppu, W, H, frames, cols, tmp):
    for tag, bg in (('dark', DARK), ('white', WHITE)):
        ims, _ = run(path, '', ppu, W, H, frames, bg)
        paths = []
        for f, im in zip(frames, ims):
            p = os.path.join(tmp, '%s_%s_%03d.png' % (name, tag, f))
            im.save(p)
            paths.append(p)
        sheet(paths, ['frame %d (%.2fs)' % (f, f / 60) for f in frames], cols, os.path.join(out, '%s_%s.png' % (name, tag)))
        for p in paths:
            os.remove(p)

if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    make(os.path.join(src, 'thunder_skill.efkefc'), 'skill', out, 60, 420, 420, SKILL_FRAMES, 5, out)
    # 青い線の電気は、仮のレーザーを足した形で描く（絵の場所がそろうように、エフェクトのフォルダに一時的に書いて、あとで消す）
    tmp = os.path.join(src, '_preview_line_blue_with_beam.efkefc')
    write_efkefc(tmp, line(preview=True, red=False))
    try:
        make(tmp, 'line', out, 120, 1280, 320, LINE_FRAMES, 1, out)
    finally:
        os.remove(tmp)
    make(os.path.join(src, 'thunder_line_preview.efkefc'), 'line_preview', out, 120, 1280, 320, LINE_FRAMES, 1, out)
    for f in sorted(os.listdir(out)):
        print(os.path.join(out, f))
