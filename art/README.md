# art（絵）

イラストの型紙と、描いた絵を置く場所です。型の決まりは [`../docs/art_format.md`](../docs/art_format.md) にあります（D-101）。

| 場所 | 中身 |
|---|---|
| `templates/` | 型紙（ガイドの画像）、見本の絵、それらを作るプログラム（`make_templates.js`） |
| `originals/` | 描いてもらった元の絵（受け取ったまま。D-109） |
| `elements/` | 属性の印の絵（512×512。`el_mm.png` まんまる、`el_ob.png` おばか、`el_tn.png` 短足） |
| `enemies/` | 敵の絵（1024×1024。`enemy01.png` 敵1号：暫定でボスの絵。D-111。`enemy02.png` 敵2号：暫定でモブ（ボスでない敵）の絵。D-121） |
| `punis/` | キャラクター（ぷに）の絵（まだない） |
| `web/` | 試し遊びのページに入れる小さい版（WebP。属性の印は256、敵は512。第10版から、エフェクトの絵 `web/effects/` も：長い辺が1024より大きい絵だけ、1024に縮める。D-132） |
| `effects/` | エフェクト（Effekseer）。`effects/thunder/` 雷（スキル用と、敵のビームにまとわせる電気。D-124〜D-129）。第10版から、試し遊びのページにも出す（D-132）。使い方は、それぞれのフォルダの README |
| `prepare.py` | 元の絵から、型に合わせた絵と小さい版を作るプログラム。エフェクトの絵は、形を変えずに小さい版（`web/effects/`）だけを作る |

## 絵を足す・直す

1. 元の絵を `originals/` に置く。
2. `prepare.py` の `JOBS` に1行足す（元の絵、作る絵、種類、背景、合わせ方）。背景が透明でない絵（チェック模様が描きこまれた絵）は、背景を `'checker'` にする。手足・角・しっぽなどが体の円から出ている敵は、合わせ方を `'body'` にする（体の円だけに合わせる。敵2号。D-121）。それ以外は `None`。
3. 作り直す。`elements/`、`enemies/`、`web/` の絵ができる。

   ```
   python3 art/prepare.py
   ```

   1枚だけ作り直すときは、作る絵の名前の一部を付ける（例：`python3 art/prepare.py enemy02`）。エフェクトの絵（`effects/*/textures/*.png`）の小さい版だけを作り直すときは、`python3 art/prepare.py effects`。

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
| `effects/thunder/textures/thunder_bolt.png`、`effects/thunder/textures/thunder_spark.png` | ユーザーが ChatGPT（OpenAI の AI）で作った（U-65 の④の回答。D-128） | 雷のエフェクトの相談（U-65）で受け取った（`雷.efkpkg` の中のもの） | OpenAI の利用規約（2026年1月1日発効の日本語版。`licenses/openai_terms_of_use_ja_2026-01-01.txt`）による。作ったもの（アウトプット）はユーザーのもの（下の「AI で作った絵」。D-130） | 受け取ったまま入れた（1536×1024、1672×941）。名前だけ英数字に変えた。元の名前は「ネオンブルーの稲妻エネルギーエフェクト.png」「電撃スパークの光粒子エフェクト.png」。sha256 の頭16けた：`bfec1be3e4d427f4`、`31fb0374d17f7339`。絵の中に、ChatGPT（gpt-image）で作ったという記録（C2PA という来歴の情報。作った時刻は 2026-12-08 23:52 と 2026-12-09 01:22（日本時間））が入っている |
| `effects/thunder/original/thunder_original.efkefc`、`effects/thunder/original/thunder_original.efk` | ユーザー（Effekseer で作った元の雷のエフェクト） | 雷のエフェクトの相談（U-65）で受け取った | このプロジェクトの中で使う | 受け取ったまま入れた（元の名前は `雷.efkefc`、`雷.efk`）。中の絵の場所は、ユーザーの PC のダウンロードのフォルダ（`../../../Downloads/`）を指したままなので、このフォルダで開いても絵は出ない。`雷.efkpkg` は、この2つと上の2枚の絵をまとめたものなので、入れていない |
| `effects/thunder/textures/bolt_sheet_blue.png`、`bolt_sheet_red.png`、`arc_sheet.png`、`glow_soft.png`、`ring_soft.png`、`spark_star.png`、`beam_preview.png`、`effects/thunder/preview/*.png` | このプロジェクト（Claude が `effects/thunder/tools/` のプログラムで描いた。D-126、D-131） | 2026-12-09（`bolt_sheet_*.png` は第2版で足した） | このプロジェクトの中で自由に使ってよい | 外から持ってきた絵や素材は使っていない。`preview/skill_*.png` には、受け取った2枚の絵も写っている（その絵の決まりにも従う）。`preview/line_*.png`、`preview/line_preview_*.png` には写っていない |
| `effects/thunder/*.efkefc` | このプロジェクト（Claude が `effects/thunder/tools/build_thunder.py` で書いた。ユーザーの元のエフェクトをもとにした） | 2026-12-09（第1版）、2026-12-10（第2版。D-131） | このプロジェクトの中で使う | 受け取った2枚の絵を使うのは `thunder_skill.efkefc` だけ（その絵の決まりにも従う）。レーザー用の2つは、第2版から使っていない |
| `web/effects/thunder/textures/*.webp` | 上の `effects/thunder/textures/*.png` から、`prepare.py` で作った（`python3 art/prepare.py effects`） | 2026-12-10 | 元の絵と同じ（`thunder_bolt.webp`、`thunder_spark.webp` は OpenAI の利用規約。ほかは、このプロジェクトの中で自由に使ってよい） | WebP（質 90）に変えただけ。長い辺が1024より大きい `thunder_bolt`（1536×1024 → 1024×683）と `thunder_spark`（1672×941 → 1024×576）だけ、縦横の比のまま縮めた。切り取りはしていない。元の絵は変えていない（U-57）。試し遊びのページ（第10版。D-132）に入れる |
| `licenses/openai_terms_of_use_ja_2026-01-01.txt` | OpenAI（OpenAI OpCo, LLC）の利用規約（日本語版。2026年1月1日発効） | 2026-12-09 に受け取った（ユーザーが保存して送ったもの） | 規約の文書（ライセンスの文書の代わりとして入れる。CLAUDE.md） | 受け取ったまま入れた（UTF-8、改行は CRLF。改行が変わらないように、`.gitattributes` で `art/licenses/**` を `-text` にした）。元の名前は「chatGPT利用規約.txt」。sha256 の頭16けた：`e1609c9862b29efc`。規約が従うように書いている「共有及び公開に関するポリシー」「使用に関するポリシー」は別のページで、入っていない（U-67） |

`web/` の絵は、試し遊びのページ（[`../prototypes/play/index.html`](../prototypes/play/index.html)。`build.js` が入れる）と、ぷにの動きの試作（[`../prototypes/puni_motion/images.js`](../prototypes/puni_motion/images.js)。`make_images.js` が作る）に、文字に変えて入れています。テストプレー用のページの説明のページ（[`../testplay/index.html`](../testplay/index.html)。D-112）は、`web/` の絵をそのまま読んでいます。使い方の決まりは、元の絵と同じです。

### AI で作った絵

`effects/thunder/textures/thunder_bolt.png` と `thunder_spark.png` は、ユーザーが ChatGPT（OpenAI の AI）で作った絵です（2026-12-09 の回答。D-128）。OpenAI の利用規約は、ユーザーが送ってくれた日本語版（2026年1月1日発効。[`licenses/openai_terms_of_use_ja_2026-01-01.txt`](licenses/openai_terms_of_use_ja_2026-01-01.txt)）で確かめました（2026-12-10。D-130）。規約の相手は OpenAI OpCo, LLC で、規約にはカリフォルニア州の法律が使われると書かれています。

- **作ったものの権利**：「コンテンツの所有権限」に、「お客様と OpenAI との間において、適用される法律で認められる範囲において、お客様は、（a）インプットに対する所有権を保持し、（b）アウトプットを所有します。当社はアウトプットに関する権利、権原、及び利益がある場合、これらすべての権限をお客様に譲渡します。」とあります。ChatGPT で作った絵（アウトプット）はユーザーのもので、このプロジェクトで使ってよいと読めます。
- **自分だけのものではない**：「コンテンツの類似性」に、ほかの人にも同じようなアウトプットが作られることがあり、上の譲渡はほかの人のアウトプットには当たらない、とあります。似た絵を、ほかの人が使っていることがあります。
- **責任**：「お客様のコンテンツ情報」に、入力したもの（インプット）に必要な権利を持っていること、作ったものが法律や規約に反していないかを確かめる責任は利用者にあることが書かれています。ほかの人の作品や商標に似せた絵は使いません。
- **してはいけないこと**（禁止事項から、このプロジェクトにかかわるもの）：ほかの人の権利を侵害すること。人が作ったものでないのに、アウトプットを人が作ったものと表示すること（たとえば、クレジットに「手描き」と書かない）。アウトプットを使って OpenAI と競合する AI のモデルを作ること（このプロジェクトでは当たらない）。
- **ほかのポリシー**：規約は、「共有及び公開に関するポリシー」「使用に関するポリシー」にも従うように書いています。この2つは別のページで、まだ確かめていません（U-67）。
- **日本の法律での注意**（規約ではなく、一般的な注意）：AI だけで作った絵は、日本の著作権法では著作物にならないことがあります（ほかの人がまねしても、著作権では止められないことがある）【要確認】。公開の前に、必要なら専門家に確かめます。
- 絵の中の来歴の情報（C2PA）は、受け取ったまま残しています（絵を変えていないので）。
