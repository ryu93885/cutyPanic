# art（絵）

イラストの型紙と、描いた絵を置く場所です。型の決まりは [`../docs/art_format.md`](../docs/art_format.md) にあります（D-101）。

| 場所 | 中身 |
|---|---|
| `templates/` | 型紙（ガイドの画像）、見本の絵、それらを作るプログラム（`make_templates.js`） |
| `originals/` | 描いてもらった元の絵（受け取ったまま。D-109） |
| `elements/` | 属性の印の絵（512×512。`el_mm.png` まんまる、`el_ob.png` おばか、`el_tn.png` 短足） |
| `enemies/` | 敵の絵（1024×1024。`enemy01.png` 敵1号：暫定でボスの絵。D-111。`enemy02.png` 敵2号：暫定でモブ（ボスでない敵）の絵。D-121） |
| `punis/` | キャラクター（ぷに）の絵（まだない） |
| `web/` | 試し遊びのページに入れる小さい版（WebP。属性の印は256、敵は512） |
| `effects/` | エフェクト（Effekseer）。`effects/thunder/` 雷（スキル用と、敵のビームにまとわせる電気。D-124〜D-129）。使い方は、それぞれのフォルダの README |
| `prepare.py` | 元の絵から、型に合わせた絵と小さい版を作るプログラム |

## 絵を足す・直す

1. 元の絵を `originals/` に置く。
2. `prepare.py` の `JOBS` に1行足す（元の絵、作る絵、種類、背景、合わせ方）。背景が透明でない絵（チェック模様が描きこまれた絵）は、背景を `'checker'` にする。手足・角・しっぽなどが体の円から出ている敵は、合わせ方を `'body'` にする（体の円だけに合わせる。敵2号。D-121）。それ以外は `None`。
3. 作り直す。`elements/`、`enemies/`、`web/` の絵ができる。

   ```
   python3 art/prepare.py
   ```

   1枚だけ作り直すときは、作る絵の名前の一部を付ける（例：`python3 art/prepare.py enemy02`）。

4. データに、絵の場所を書く。
   - 敵とぷに：それぞれのデータの `look.art`（例：`"enemies/enemy01.png"`）。
   - 属性の印と、絵のない敵・ぷにに使う絵：[`../content/rules/looks.json`](../content/rules/looks.json)。
5. 試し遊びのページに入れる（`node prototypes/play/build.js`）。絵のファイルがないと、ここで止まる。

`prepare.py` は、絵の外まわりの円（属性の印）または顔の円（敵）を見つけて、型の円に合わせます。合わせ方 `body` では、ふちの点から円を作ることを何度もくり返し、ふちの点がいちばん多く乗る円を体の円とします（手足などのふちは数に入らない。くり返しの選び方は決めてあるので、何度作り直しても同じ絵になる）。合わないときは、元の絵を型紙の上で描いてもらうか、`prepare.py` で中心と大きさを直します。

要るもの：Python 3、Pillow、NumPy（`pip install pillow numpy`）。

## ライセンスの記録

画像を入れるときは、だれが作ったか、どう使ってよいかを、この表に書きます（CLAUDE.md）。

| ファイル | 作った人 | 作った日 | 使い方の決まり | メモ |
|---|---|---|---|---|
| `templates/*.png` | このプロジェクト（Claude が `make_templates.js` で作った） | 2026-12-05 | このプロジェクトの中で自由に使ってよい | 外から持ってきた絵は使っていない。型紙の文字は、IPA Pゴシック（IPA フォントライセンス v1.0）で描いた。フォントのファイルは入れていない |
| `originals/el_mm.png`、`originals/el_ob.png`、`originals/el_tn.png`、`originals/enemy01.png` | ユーザー（このプロジェクトのオリジナルのイラスト） | 2026-12-05 に受け取った | このプロジェクトの中で使う | 受け取ったまま入れた。描くのに使った道具や素材に決まりがあれば、ここに書き足す |
| `elements/*.png`、`enemies/enemy01.png`、`web/**/*.webp` | 上の元の絵から、`prepare.py` で作った | 2026-12-05 | 元の絵と同じ | 切り抜き、大きさと位置の調整だけ。まんまるの印は、描きこまれていた背景のチェック模様を消した |
| `originals/enemy02.png` | ユーザー（このプロジェクトのオリジナルのイラスト） | 2026-12-08 に受け取った | このプロジェクトの中で使う | 受け取ったまま入れた（1254×1254）。描くのに使った道具や素材に決まりがあれば、ここに書き足す |
| `enemies/enemy02.png`、`web/enemies/enemy02.webp` | 上の元の絵から、`prepare.py` で作った | 2026-12-08 | 元の絵と同じ | 大きさと位置の調整だけ（合わせ方 `body`。D-121） |
| `effects/thunder/textures/thunder_bolt.png`、`effects/thunder/textures/thunder_spark.png` | ユーザーが ChatGPT（OpenAI の AI）で作った（U-65 の④の回答。D-128） | 雷のエフェクトの相談（U-65）で受け取った（`雷.efkpkg` の中のもの） | OpenAI の利用規約による（下の「AI で作った絵」）【要確認】 | 受け取ったまま入れた（1536×1024、1672×941）。名前だけ英数字に変えた。元の名前は「ネオンブルーの稲妻エネルギーエフェクト.png」「電撃スパークの光粒子エフェクト.png」。sha256 の頭16けた：`bfec1be3e4d427f4`、`31fb0374d17f7339`。絵の中に、ChatGPT（gpt-image）で作ったという記録（C2PA という来歴の情報。作った時刻は 2026-12-08 23:52 と 2026-12-09 01:22（日本時間））が入っている |
| `effects/thunder/original/thunder_original.efkefc`、`effects/thunder/original/thunder_original.efk` | ユーザー（Effekseer で作った元の雷のエフェクト） | 雷のエフェクトの相談（U-65）で受け取った | このプロジェクトの中で使う | 受け取ったまま入れた（元の名前は `雷.efkefc`、`雷.efk`）。中の絵の場所は、ユーザーの PC のダウンロードのフォルダ（`../../../Downloads/`）を指したままなので、このフォルダで開いても絵は出ない。`雷.efkpkg` は、この2つと上の2枚の絵をまとめたものなので、入れていない |
| `effects/thunder/textures/arc_sheet.png`、`glow_soft.png`、`ring_soft.png`、`spark_star.png`、`beam_preview.png`、`effects/thunder/preview/*.png` | このプロジェクト（Claude が `effects/thunder/tools/` のプログラムで描いた。D-126） | 2026-12-09 | このプロジェクトの中で自由に使ってよい | 外から持ってきた絵や素材は使っていない。`preview/` の絵は、受け取った2枚の絵も写っている（その絵の決まりにも従う） |
| `effects/thunder/*.efkefc` | このプロジェクト（Claude が `effects/thunder/tools/build_thunder.py` で書いた。ユーザーの元のエフェクトをもとにした） | 2026-12-09 | このプロジェクトの中で使う | 受け取った2枚の絵を使う（その絵の決まりにも従う） |

`web/` の絵は、試し遊びのページ（[`../prototypes/play/index.html`](../prototypes/play/index.html)。`build.js` が入れる）と、ぷにの動きの試作（[`../prototypes/puni_motion/images.js`](../prototypes/puni_motion/images.js)。`make_images.js` が作る）に、文字に変えて入れています。テストプレー用のページの説明のページ（[`../testplay/index.html`](../testplay/index.html)。D-112）は、`web/` の絵をそのまま読んでいます。使い方の決まりは、元の絵と同じです。

### AI で作った絵

`effects/thunder/textures/thunder_bolt.png` と `thunder_spark.png` は、ユーザーが ChatGPT（OpenAI の AI）で作った絵です（2026-12-09 の回答。D-128）。

- OpenAI の利用規約では、利用者と OpenAI の間では、作ったもの（出力）は利用者のもので、OpenAI が持つ権利があれば利用者に渡す、と書かれています。同じ規約に、ほかの人にも似たものが作られることがある（自分だけのものにはならない）、ともあります。
- ただし、これは検索で見つけた規約の文（前の版をふくむ）で確かめたものです。こちらの作業環境からは、規約のページ（`https://openai.com/policies/terms-of-use/` など。日本からの利用にどの版が当たるかもふくめて）を開けず、今の文面は確かめていません【要確認】。
- ライセンスの文書の代わりに、規約のページを PC で開いて確かめ、PDF などで保存して、このフォルダに入れる【要確認】（CLAUDE.md の決まり）。
- 絵の中の来歴の情報（C2PA）は、受け取ったまま残しています（絵を変えていないので）。
