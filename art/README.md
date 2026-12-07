# art（絵）

イラストの型紙と、描いた絵を置く場所です。型の決まりは [`../docs/art_format.md`](../docs/art_format.md) にあります（D-101）。

| 場所 | 中身 |
|---|---|
| `templates/` | 型紙（ガイドの画像）、見本の絵、それらを作るプログラム（`make_templates.js`） |
| `originals/` | 描いてもらった元の絵（受け取ったまま。D-109） |
| `elements/` | 属性の印の絵（512×512。`el_mm.png` まんまる、`el_ob.png` おばか、`el_tn.png` 短足） |
| `enemies/` | 敵の絵（1024×1024。`enemy01.png` 敵1号：暫定でボスの絵。D-111） |
| `punis/` | キャラクター（ぷに）の絵（まだない） |
| `web/` | 試し遊びのページに入れる小さい版（WebP。属性の印は256、敵は512） |
| `prepare.py` | 元の絵から、型に合わせた絵と小さい版を作るプログラム |

## 絵を足す・直す

1. 元の絵を `originals/` に置く。
2. `prepare.py` の `JOBS` に1行足す（元の絵、作る絵、種類）。背景が透明でない絵（チェック模様が描きこまれた絵）は、背景を `'checker'` にする。
3. 作り直す。`elements/`、`enemies/`、`web/` の絵ができる。

   ```
   python3 art/prepare.py
   ```

4. データに、絵の場所を書く。
   - 敵とぷに：それぞれのデータの `look.art`（例：`"enemies/enemy01.png"`）。
   - 属性の印と、絵のない敵・ぷにに使う絵：[`../content/rules/looks.json`](../content/rules/looks.json)。
5. 試し遊びのページに入れる（`node prototypes/play/build.js`）。絵のファイルがないと、ここで止まる。

`prepare.py` は、絵の外まわりの円（属性の印）または顔の円（敵）を見つけて、型の円に合わせます。合わないときは、元の絵を型紙の上で描いてもらうか、`prepare.py` で中心と大きさを直します。

要るもの：Python 3、Pillow、NumPy（`pip install pillow numpy`）。

## ライセンスの記録

画像を入れるときは、だれが作ったか、どう使ってよいかを、この表に書きます（CLAUDE.md）。

| ファイル | 作った人 | 作った日 | 使い方の決まり | メモ |
|---|---|---|---|---|
| `templates/*.png` | このプロジェクト（Claude が `make_templates.js` で作った） | 2026-12-05 | このプロジェクトの中で自由に使ってよい | 外から持ってきた絵は使っていない。型紙の文字は、IPA Pゴシック（IPA フォントライセンス v1.0）で描いた。フォントのファイルは入れていない |
| `originals/el_mm.png`、`originals/el_ob.png`、`originals/el_tn.png`、`originals/enemy01.png` | ユーザー（このプロジェクトのオリジナルのイラスト） | 2026-12-05 に受け取った | このプロジェクトの中で使う | 受け取ったまま入れた。描くのに使った道具や素材に決まりがあれば、ここに書き足す |
| `elements/*.png`、`enemies/enemy01.png`、`web/**/*.webp` | 上の元の絵から、`prepare.py` で作った | 2026-12-05 | 元の絵と同じ | 切り抜き、大きさと位置の調整だけ。まんまるの印は、描きこまれていた背景のチェック模様を消した |

`web/` の絵は、試し遊びのページ（[`../prototypes/play/index.html`](../prototypes/play/index.html)。`build.js` が入れる）と、ぷにの動きの試作（[`../prototypes/puni_motion/images.js`](../prototypes/puni_motion/images.js)。`make_images.js` が作る）に、文字に変えて入れています。テストプレー用のページの説明のページ（[`../testplay/index.html`](../testplay/index.html)。D-112）は、`web/` の絵をそのまま読んでいます。使い方の決まりは、元の絵と同じです。
