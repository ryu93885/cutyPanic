# アニメ風の雷のエフェクトを2つ作る（Effekseer 1.80.8 の編集用ファイル .efkefc）
#   thunder_skill.efkefc … スキル用。まん中で「パッと光る → 稲妻が2〜3回またたく → 火花が散る → 残光」（約0.6秒で終わる）
#   thunder_line.efkefc  … ビームにまとわせる電気。x = -5 から +5 の線（太さ約0.5）のまわりに、出し続ける（ゲームのビームに重ねる版）
#   thunder_line_preview.efkefc … 上と同じものに、仮のレーザー（テストプレーのページと同じ見た目）を足した版（Effekseer で見た目を確かめる用）
# 使い方: python build_thunder.py <出力フォルダ>
#   出力フォルダに .efkefc を3つ書く。画像は、出力フォルダの textures/ に置く（このプログラムは画像を作らない）
# 1フレーム = 1/60 秒。大きさと位置の単位は Effekseer の長さ（エディタの方眼の1目）
#
# 重ね方（D-127）：ゲームの盤面は白いので、「加算」（光を足す描き方）は盤面の上では見えなくなる。
#   そこで、見せたい部品（電気・稲妻・輪・青いもや・火花）は「ふつう」（色を上に塗る描き方）で描く。
#   暗い背景の上では、ふつうと加算はほぼ同じに見える。白く光る芯（FlashCore・FlashStar）だけは加算にして、
#   いちばん上に描く（暗い背景では白く光り、白い盤面の上では、下の青いもやを白く明るくする）
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from efkefc_build import node, project, write_efkefc, BLEND_ADD, BLEND_NORMAL

T_BOLT = 'textures/thunder_bolt.png'    # ユーザーの稲妻の絵（受け取ったまま。1536×1024）
T_SPARK = 'textures/thunder_spark.png'  # ユーザーの火花の絵（受け取ったまま。1672×941）
T_GLOW = 'textures/glow_soft.png'       # 丸いぼんやりした光
T_RING = 'textures/ring_soft.png'       # 光の輪
T_STAR = 'textures/spark_star.png'      # 十字に光る火花の点
T_ARC = 'textures/arc_sheet.png'        # ぎざぎざの電気（8コマ。1コマ 512×128）
T_BEAM = 'textures/beam_preview.png'    # 仮のレーザー（テストプレーのページと同じ見た目）

N, ADD = BLEND_NORMAL, BLEND_ADD
ARC_UV = dict(size=(512, 128), cols=2, rows=4, frame=2)       # 2フレームごとにコマを替える（アニメの「2コマ打ち」）
ARC_UV_FAST = dict(size=(512, 128), cols=2, rows=4, frame=1)
ROT_ANY = ('pva', (0, 0, (0, 360)), (0, 0, 0), (0, 0, 0))     # 画面の中で、向きをばらばらに

def skill():
    n = []
    # 残光：当たった所が、0.5秒ほどぼんやり青く光る
    n.append(node('Afterglow', T_GLOW, 34, offset=3, blend=N,
                  scale=('fixed', (5.5, 5.5, 1)), color=('fixed', (50, 130, 255, 90)),
                  fade_in=4, fade_out=28))
    # 光った瞬間の、広い青い光
    n.append(node('FlashWide', T_GLOW, 12, blend=N,
                  scale=('single', 6.0, 0.12, 0.0), color=('fixed', (70, 160, 255, 150)), fade_out=11))
    # 衝撃の輪：速く広がって、ゆっくりになる（半径およそ3まで）。2つ目は少し遅れて、内側に
    n.append(node('Ring', T_RING, 13, offset=1, blend=N,
                  scale=('single', 1.0, 1.0, -0.065), color=('fixed', (70, 170, 255, 235)), fade_out=9))
    n.append(node('Ring2', T_RING, 12, offset=5, blend=N,
                  scale=('single', 0.8, 0.75, -0.05), color=('fixed', (40, 120, 255, 150)), fade_out=9))
    # 火花の絵：向きを変えて2枚。広がりながら消える
    n.append(node('SparkBurst', T_SPARK, (13, 15), count=2, offset=1, every=5, blend=N,
                  rot=ROT_ANY, scale=('pva', ((5.6, 6.4), (3.2, 3.6), 1), (0.12, 0.07, 0), (-0.004, -0.0025, 0)),
                  color=('random', 255, 255, 255, (200, 255)), fade_out=10, flip=50))
    # 稲妻：最初に2本、向きを変えて、まん中で交わる
    n.append(node('BoltStrike', T_BOLT, 5, count=2, every=0.00001, blend=N,
                  rot=ROT_ANY, scale=('pva', ((5.0, 6.0), (3.4, 4.0), 1), (0.04, 0.03, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (230, 255)), fade_out=2, flip=50))
    # 稲妻のまたたき：3〜5フレームおきに4回、だんだん（ランダムに）弱く
    n.append(node('BoltFlicker', T_BOLT, (2, 3), count=4, offset=5, every=(3, 5), blend=N,
                  rot=ROT_ANY, scale=('pva', ((4.2, 5.6), (2.8, 3.7), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (150, 230)), fade_out=1, flip=50))
    # まわりの電気：輪の上に、輪に沿う向きで、ぎざぎざの電気がちらつく
    n.append(node('Crackle', T_ARC, (3, 6), count=16, offset=1, every=(1, 2), blend=N,
                  spawn=('circle', (0.7, 2.6), 24, True),
                  rot=('pva', (0, 0, (-25, 25)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((1.8, 2.8), (0.45, 0.7), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (190, 255)), fade_out=2, flip=50, uv=ARC_UV))
    # 火花の点：外へ速く飛び出し、遅くなって、消える
    n.append(node('SparkDots', T_STAR, (14, 24), count=14, offset=1, every=(0.15, 0.3), blend=N,
                  spawn=('circle', (0.15, 0.5), 16, True),
                  loc=('pva', (0, 0, 0), (0, (0.10, 0.20), 0), (0, -0.005, 0)),
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (0.22, 0.42), -0.008, 0.0),
                  color=('random', 110, 195, 255, (210, 255)), fade_out=8))
    # 芯の白い光と、十字の「キラッ」（加算。いちばん上に描く）
    n.append(node('FlashCore', T_GLOW, 7, blend=ADD,
                  scale=('single', 2.6, 0.30, -0.02), color=('fixed', (225, 245, 255, 255)), fade_out=7))
    n.append(node('FlashStar', T_STAR, 9, blend=ADD,
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (5.5, 6.5), 0.25, -0.02), color=('fixed', (230, 245, 255, 255)), fade_out=7))
    return project(n, end_frame=60)

def line(preview=False):
    n = []
    if preview:
        # 仮のレーザー（Effekseer で見るためだけのもの。長さ10.4、太さ0.51 = 長さ1100・太さ56 のビームと同じ比）
        n.append(node('BeamPreview', T_BEAM, 9999, blend=N,
                      scale=('fixed', (10.4, 0.51, 1)), color=('fixed', (255, 255, 255, 255))))
    # まわりの青いもや：線の上のあちこちで、濃さが変わる
    n.append(node('Glow', T_GLOW, (5, 8), infinite=True, every=1, blend=N,
                  spawn=('line', (-4.4, 0, 0), (4.4, 0, 0), 12, (-0.35, 0.35)),
                  scale=('pva', ((2.6, 3.4), (1.0, 1.4), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 60, 150, 255, (30, 60)), fade_in=2, fade_out=3))
    # 巻きつく電気（太い）：線に沿って、ぎざぎざの電気が、形を変えながらちらつく。レーザーのふちより少し外まで
    n.append(node('Arc', T_ARC, (4, 7), infinite=True, every=(0.7, 1.4), blend=N,
                  spawn=('line', (-3.6, 0, 0), (3.6, 0, 0), 37, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.05, 0.05), 0), ((-0.03, 0.03), 0, 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (-5, 5)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((3.2, 4.2), (0.9, 1.2), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (190, 255)), fade_out=2, flip=50, uv=ARC_UV))
    # 巻きつく電気（細い）：少し斜めに、速くちらつく
    n.append(node('ArcThin', T_ARC, (3, 5), infinite=True, every=(1.5, 3), blend=N,
                  spawn=('line', (-4.0, 0, 0), (4.0, 0, 0), 41, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.12, 0.12), 0), (0, 0, 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (-14, 14)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((1.6, 2.4), (0.38, 0.55), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 200, 225, 255, (120, 200)), fade_out=1, flip=50, uv=ARC_UV_FAST))
    # 火花の点：線から、横へ少し飛んで消える
    n.append(node('Spark', T_STAR, (8, 14), infinite=True, every=(1, 2.5), blend=N,
                  spawn=('line', (-4.8, 0, 0), (4.8, 0, 0), 49, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.15, 0.15), 0), ((-0.035, 0.035), (-0.06, 0.06), 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (0.2, 0.36), -0.01, 0.0),
                  color=('random', 110, 195, 255, (210, 255)), fade_out=5))
    # 大きな放電：ときどき、稲妻の絵が一瞬、線に沿って走る。
    #   絵の稲妻の幹は右上がり（横:縦 = 2:1 に縮めると約23°）なので、
    #   そのままの絵は右回り（-37〜-9°）、左右反転した絵は左回り（9〜37°）に回して、線に沿わせる
    for name, flip, rot, offset in (('ZapA', 0, (-37, -9), 3), ('ZapB', 100, (9, 37), 12)):
        n.append(node(name, T_BOLT, (2, 4), infinite=True, every=(18, 32), offset=offset, blend=N,
                      spawn=('line', (-3.2, 0, 0), (3.2, 0, 0), 17, (-0.2, 0.2)),
                      rot=('pva', (0, 0, rot), (0, 0, 0), (0, 0, 0)),
                      scale=('pva', ((2.4, 3.2), (1.2, 1.6), 1), (0, 0, 0), (0, 0, 0)),
                      color=('random', 255, 255, 255, (200, 255)), fade_out=1, flip=flip))
    return project(n, end_frame=120)

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, tree in (('thunder_skill', skill()), ('thunder_line', line()), ('thunder_line_preview', line(preview=True))):
        p = os.path.join(out, name + '.efkefc')
        print(p, write_efkefc(p, tree), 'bytes')
