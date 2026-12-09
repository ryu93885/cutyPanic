# アニメ風の雷のエフェクトを作る（Effekseer 1.80.8 の編集用ファイル .efkefc）。第2版（2026-12-09）
#   thunder_skill.efkefc … スキル用。まん中で「パッと光る → 稲妻が2〜3回またたく → 稲妻が外へ広がって消える → 火花 → 残光」（約0.7秒）
#   thunder_line.efkefc  … ビームにまとわせる電気（青）。x = -5 から +5 の線（太さ約0.5）のまわりに、出し続ける（ゲームのビームに重ねる版）
#   thunder_line_preview.efkefc … 上と同じ動きの「赤い」電気に、仮のレーザー（テストプレーのページと同じ見た目）を足した版（Effekseer で見た目を確かめる用）
#
# 第2版で直したこと（2026-12-09 のユーザーの感想から。どのノードのどの項目かは README の「第2版の直し方」にある）
#   ・電気の絵を、ふぞろいに折れて枝分かれする稲妻の絵（bolt_sheet_blue.png / bolt_sheet_red.png、16コマ）に替えた
#   ・電気の1粒は、消えるまで同じ形のまま（1枚あたりの時間 60）。横に流れる速さもなくした（同じ物が平行に動いて見えないように）
#   ・線の電気の「大きな放電」（ZapA・ZapB）は、ユーザーの稲妻の絵（形が1つ）をやめ、稲妻の絵（16コマ）にした
#     （同じ形が、場所を変えてくり返し出ていたため。ユーザーの絵は、スキルで使う）
#   ・明るさ：エミッシブ倍率（色を明るくする倍率）を上げ、もやを濃くした
#   ・スキル：明るくし、外へ広がってから消える稲妻（BoltOut）を足した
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
T_ARC = 'textures/arc_sheet.png'        # 第1版のぎざぎざの電気（8コマ。第2版では使わない）
T_BOLTS_BLUE = 'textures/bolt_sheet_blue.png'   # 稲妻（青。16コマ。1コマ 512×128、横2列 × 縦8段）
T_BOLTS_RED = 'textures/bolt_sheet_red.png'     # 稲妻（赤。形は青と同じ）
T_BEAM = 'textures/beam_preview.png'    # 仮のレーザー（テストプレーのページと同じ見た目）

N, ADD = BLEND_NORMAL, BLEND_ADD
# 開始枚数は 0〜16：Effekseer は「最小以上・最大未満」で選ぶので、16 と書くと 0〜15 の16コマのどれかになる
#   （画面で「中心・振幅」と出るときは、中心 8・振幅 8）
BOLT_UV = dict(size=(512, 128), cols=2, rows=8, frame=60, start=(0, 16))   # 16コマから1つ選び、消えるまで同じ形（60フレーム = 1秒は、1粒の生存時間より長い）
BOLT_UV_CRACKLE = dict(size=(512, 128), cols=2, rows=8, frame=3, start=(0, 16))  # 3フレームごとに形を替える（外へ広がる稲妻用）
ROT_ANY = ('pva', (0, 0, (0, 360)), (0, 0, 0), (0, 0, 0))     # 画面の中で、向きをばらばらに

def skill():
    n = []
    # 残光：当たった所が、0.6秒ほどぼんやり青く光る（第2版：濃く、長く）
    n.append(node('Afterglow', T_GLOW, 40, offset=3, blend=N,
                  scale=('fixed', (5.5, 5.5, 1)), color=('fixed', (50, 130, 255, 130)),
                  fade_in=4, fade_out=32))
    # 光った瞬間の、広い青い光（第2版：濃く）
    n.append(node('FlashWide', T_GLOW, 12, blend=N,
                  scale=('single', 6.0, 0.12, 0.0), color=('fixed', (70, 160, 255, 200)), fade_out=11))
    # 衝撃の輪：速く広がって、ゆっくりになる（半径およそ3まで）。2つ目は少し遅れて、内側に
    n.append(node('Ring', T_RING, 13, offset=1, blend=N,
                  scale=('single', 1.0, 1.0, -0.065), color=('fixed', (70, 170, 255, 255)), fade_out=9))
    n.append(node('Ring2', T_RING, 12, offset=5, blend=N,
                  scale=('single', 0.8, 0.75, -0.05), color=('fixed', (40, 120, 255, 190)), fade_out=9))
    # 火花の絵：向きを変えて2枚。広がりながら消える
    n.append(node('SparkBurst', T_SPARK, (13, 15), count=2, offset=1, every=5, blend=N,
                  rot=ROT_ANY, scale=('pva', ((5.6, 6.4), (3.2, 3.6), 1), (0.12, 0.07, 0), (-0.004, -0.0025, 0)),
                  color=('random', 255, 255, 255, (200, 255)), fade_out=10, flip=50))
    # 稲妻：最初に2本、向きを変えて、まん中で交わる（第2版：明るく）
    n.append(node('BoltStrike', T_BOLT, 5, count=2, every=0.00001, blend=N, emissive=1.3,
                  rot=ROT_ANY, scale=('pva', ((5.0, 6.0), (3.4, 4.0), 1), (0.04, 0.03, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, 255), fade_out=2, flip=50))
    # 稲妻のまたたき：3〜5フレームおきに4回（第2版：明るく）
    n.append(node('BoltFlicker', T_BOLT, (2, 3), count=4, offset=5, every=(3, 5), blend=N, emissive=1.3,
                  rot=ROT_ANY, scale=('pva', ((4.2, 5.6), (2.8, 3.7), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (190, 255)), fade_out=1, flip=50))
    # まわりの電気：輪の上に、輪に沿う向きで、稲妻がちらつく（第2版：稲妻の絵、1粒は同じ形のまま、明るく）
    n.append(node('Crackle', T_BOLTS_BLUE, (3, 6), count=16, offset=1, every=(1, 2), blend=N, emissive=1.3,
                  spawn=('circle', (0.7, 2.6), 24, True),
                  rot=('pva', (0, 0, (-25, 25)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((1.8, 2.8), (0.45, 0.7), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (210, 255)), fade_out=2, flip=50, uv=BOLT_UV))
    # 火花の点：外へ速く飛び出し、遅くなって、消える
    n.append(node('SparkDots', T_STAR, (14, 24), count=14, offset=1, every=(0.15, 0.3), blend=N,
                  spawn=('circle', (0.15, 0.5), 16, True),
                  loc=('pva', (0, 0, 0), (0, (0.10, 0.20), 0), (0, -0.005, 0)),
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (0.22, 0.42), -0.008, 0.0),
                  color=('random', 110, 195, 255, (210, 255)), fade_out=8))
    # 外へ広がる稲妻（第2版で追加）：まん中の光が消えるころ、まん中の近くから外へ向かって伸び、輪の外側で消える
    #   円の上に出し、「生成角度に影響」で、1粒ごとに外向きにする（粒の上 = 外）。絵の横（稲妻の向き）を 90° 回して外へ向ける
    #   速さ（外向き）で外へ動かしながら、横の拡大速度で長くする（内側の端は、まん中の近くに残る）
    n.append(node('BoltOut', T_BOLTS_BLUE, (16, 22), count=8, offset=5, every=(0.5, 1.5), blend=N, emissive=1.3,
                  spawn=('circle', (0.4, 0.8), 8, True),
                  loc=('pva', (0, 0, 0), (0, (0.10, 0.14), 0), (0, -0.003, 0)),
                  rot=('pva', (0, 0, (78, 102)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((1.2, 1.6), (0.5, 0.7), 1), ((0.10, 0.14), 0.0, 0), (-0.003, 0, 0)),
                  color=('random', 255, 255, 255, 255), fade_out=10, flip=50, uv=BOLT_UV_CRACKLE))
    # 芯の白い光と、十字の「キラッ」（加算。いちばん上に描く）（第2版：芯を大きく、長く）
    n.append(node('FlashCore', T_GLOW, 10, blend=ADD,
                  scale=('single', 3.2, 0.30, -0.02), color=('fixed', (225, 245, 255, 255)), fade_out=10))
    n.append(node('FlashStar', T_STAR, 9, blend=ADD,
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (5.5, 6.5), 0.25, -0.02), color=('fixed', (230, 245, 255, 255)), fade_out=7))
    return project(n, end_frame=60)

def line(preview=False, red=False):
    # red=True … 赤い電気（ビームの色に合わせる）。形と動きは青と同じで、絵と色だけ替える
    bolts = T_BOLTS_RED if red else T_BOLTS_BLUE
    haze = (255, 60, 100) if red else (60, 150, 255)       # もやの色
    dots = (255, 120, 150) if red else (110, 195, 255)     # 火花の点の色
    n = []
    if preview:
        # 仮のレーザー（Effekseer で見るためだけのもの。長さ10.4、太さ0.51 = 長さ1100・太さ56 のビームと同じ比）
        n.append(node('BeamPreview', T_BEAM, 9999, blend=N,
                      scale=('fixed', (10.4, 0.51, 1)), color=('fixed', (255, 255, 255, 255))))
    # まわりのもや：線の上のあちこちで、濃さが変わる（第2版：濃く）
    n.append(node('Glow', T_GLOW, (5, 8), infinite=True, every=1, blend=N,
                  spawn=('line', (-4.4, 0, 0), (4.4, 0, 0), 12, (-0.35, 0.35)),
                  scale=('pva', ((2.6, 3.4), (1.0, 1.4), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', haze[0], haze[1], haze[2], (50, 90)), fade_in=2, fade_out=3))
    # 巻きつく電気（太い）：線に沿って、稲妻がちらつく。1粒は消えるまで同じ形・同じ場所（第2版）
    n.append(node('Arc', bolts, (3, 7), infinite=True, every=(0.6, 1.2), blend=N, emissive=1.3,
                  spawn=('line', (-3.6, 0, 0), (3.6, 0, 0), 37, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.05, 0.05), 0), (0, 0, 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (-8, 8)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((2.8, 4.2), (0.85, 1.25), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (220, 255)), fade_out=2, flip=50, uv=BOLT_UV))
    # 巻きつく電気（細い）：少し斜めに、短くちらつく（第2版：稲妻の絵、同じ形のまま、白く）
    n.append(node('ArcThin', bolts, (2, 4), infinite=True, every=(1.5, 3), blend=N, emissive=1.3,
                  spawn=('line', (-4.0, 0, 0), (4.0, 0, 0), 41, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.12, 0.12), 0), (0, 0, 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (-18, 18)), (0, 0, 0), (0, 0, 0)),
                  scale=('pva', ((1.6, 2.4), (0.38, 0.55), 1), (0, 0, 0), (0, 0, 0)),
                  color=('random', 255, 255, 255, (150, 220)), fade_out=1, flip=50, uv=BOLT_UV))
    # 火花の点：線から、横へ少し飛んで消える
    n.append(node('Spark', T_STAR, (8, 14), infinite=True, every=(1, 2.5), blend=N,
                  spawn=('line', (-4.8, 0, 0), (4.8, 0, 0), 49, (-0.1, 0.1)),
                  loc=('pva', (0, (-0.15, 0.15), 0), ((-0.035, 0.035), (-0.06, 0.06), 0), (0, 0, 0)),
                  rot=('pva', (0, 0, (0, 90)), (0, 0, 0), (0, 0, 0)),
                  scale=('single', (0.2, 0.36), -0.01, 0.0),
                  color=('random', dots[0], dots[1], dots[2], (210, 255)), fade_out=5))
    # 大きな放電：ときどき、大きな稲妻が一瞬、線に沿って走る（第2版：稲妻の絵 16コマ、少し多く、長く）
    #   「描画共通」は Arc とまったく同じ（Effekseer で、Arc の描画共通の窓をコピーして貼れば、同じになる）
    for name, offset in (('ZapA', 3), ('ZapB', 12)):
        n.append(node(name, bolts, (3, 5), infinite=True, every=(10, 18), offset=offset, blend=N, emissive=1.3,
                      spawn=('line', (-2.4, 0, 0), (2.4, 0, 0), 17, (-0.2, 0.2)),
                      rot=('pva', (0, 0, (-6, 6)), (0, 0, 0), (0, 0, 0)),
                      scale=('pva', ((4.0, 5.5), (1.4, 1.9), 1), (0, 0, 0), (0, 0, 0)),
                      color=('random', 255, 255, 255, 255), fade_out=2, flip=50, uv=BOLT_UV))
    return project(n, end_frame=120)

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, tree in (('thunder_skill', skill()), ('thunder_line', line()),
                       ('thunder_line_preview', line(preview=True, red=True))):
        p = os.path.join(out, name + '.efkefc')
        print(p, write_efkefc(p, tree), 'bytes')
