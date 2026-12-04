# cutyPanic

スマートフォン向けのゲーム「cutyPanic」のリポジトリです。

- エンジン：Unity（C#）
- 遊び：ぷにを詰めた玉を、平面の上（2D）ではじいたり集めたりして敵と戦う。戦闘はリアルタイムで進む
- 見た目：平面の上にキャラクターが浮き上がって見える形（描画には 3D を使う）
- 対象：まず Android 版を作り、あとで iOS 版を出す
- 公開先：Google Play、App Store

## 今の状態

- 開発方針と、iOS 版へ移りやすくするための取り決めを決めました。
- ゲームの構想の草案（第1版）を受け取り、本番のプログラムを作る前に検証しています。
- ブラウザで動く操作の試作（[`prototypes/`](prototypes/)）を触り比べて、戦闘はリアルタイムで進めること、操作の選び方は2つの方式を設定で切り替えられるようにすることを決めました。
- 画面は縦向きにすることを決めました。戦闘中に玉の中身が変わる仕組み（飛び出し、融合、入れ替え、割れる、合体）をブラウザで動く試作（V-4）で確かめ、試作の設定のまま、いったん進めることにしました。
- Unity での見た目（V-3）を確かめ、試作の今の設定で進めることにしました（D-35、[`prototypes/v3_visuals/README.md`](prototypes/v3_visuals/README.md)）。使う Unity は Unity 6.3 LTS にしました（D-30）。安い Android 端末での滑らかさは、端末を用意してから確かめます（U-31）。
- 機械学習（V-5）の実験と試作の結果から、敵の動きはルールで動く部品として作り、機械学習は、まず開発の道具として使うことにしました（D-29、[`prototypes/v5_ml/README.md`](prototypes/v5_ml/README.md)）。
- 敵の動きの部品は、ブラウザで動く試作（V-7）で、2回に分けて触って確かめました。用意する部品（D-33）と、敵の強さを攻撃の型でも調整すること（D-34）を決めました。敵のほうからぶつかってきたときは、衝突カウントは増えるが、敵にダメージは入らない、という決まりにしました（D-32）。詳しくは [`docs/enemy_parts.md`](docs/enemy_parts.md) と [`prototypes/v7_enemy_parts/README.md`](prototypes/v7_enemy_parts/README.md) にあります。
- 残りの検証は、組み合わせの強さの釣り合い（V-6）です（[`docs/concept/review_v1.md`](docs/concept/review_v1.md) の14章）。V-6 は、属性とスキルの決まりを決めてから行います（D-28）。属性の仕組みは決まりました（D-36〜D-47、[`docs/elements.md`](docs/elements.md)）。最初の属性は、おばか、まんまる、短足の三すくみで、色はまんまる＝きいろ、おばか＝ピンク、短足＝あおです。印は、あとで描いた絵に差し替えられるようにします。属性ごとに下がるステータス（U-35）は、ステータスの計算式（U-17）と一緒に決めます。V-6 の前に残っているのは、スキルの決まり（U-18）の残り（向きや場所を選ぶスキル、中身が変わったときの決まり、数値の大きさ、使うスキルの指定の方法）です。
- 決まった属性の仕組みを入れて遊べる試作（V-8）を触って確かめました。相性の倍率と見せ方はこのまま進め、編成の画面に三すくみの対応表を出すこと、付け替えの流れは初めの1回をチュートリアルで教え、ぷにを玉に入れて確定する前に注意事項を出して「はい」「いいえ」で確かめることを決めました（D-48〜D-51、[`prototypes/v8_elements/README.md`](prototypes/v8_elements/README.md)）。敵の攻撃の狙い方を増やすこと（U-36）は、敵・ステージの内容（U-19）と一緒に決めます。
- スキルの決まりを決めました（D-53〜D-58、[`docs/skills.md`](docs/skills.md)）。ゲージが溜まったらボタンを押して使い、玉に入っていないぷには自分のスキルを、玉はコンボスキルを最優先で、なければ編成の画面で選んだ1体のスキルを使います。得意な属性は、設定で表示を選べるようにしました（D-52）。これらを入れて遊べるスキルの試作（V-9、[`prototypes/v9_skills/README.md`](prototypes/v9_skills/README.md)）を作りました。V-9 を触った結果で、スキルの決まりの残り（U-18）を決めます。
- Unity プロジェクトはまだありません。作り方は [`docs/setup.md`](docs/setup.md) にあります。

## 資料

| ファイル | 内容 |
|---|---|
| [`docs/concept/draft_v1.md`](docs/concept/draft_v1.md) | ゲームの構想の草案（第1版、原文） |
| [`docs/concept/review_v1.md`](docs/concept/review_v1.md) | 草案（第1版）の検証の結果 |
| [`docs/decisions.md`](docs/decisions.md) | 決まったことと、まだ決めていないこと |
| [`docs/elements.md`](docs/elements.md) | 属性の仕組み（D-36〜D-52 で決定。下がるステータスは U-35、敵の攻撃の狙い方は U-36） |
| [`docs/elements_colors.html`](docs/elements_colors.html) | 属性の色と印（D-46）を、盤面の上で確かめるページ。印を描いた絵に切り替えて試せる（ブラウザで開く） |
| [`docs/skills.md`](docs/skills.md) | スキルの仕組み（D-53〜D-58 で決定。V-9 での形。残りは U-18） |
| [`docs/enemy_parts.md`](docs/enemy_parts.md) | 敵の動きの部品（まず用意するものは D-33 で決定。残りの候補は U-32） |
| [`docs/platform_policy.md`](docs/platform_policy.md) | iOS 版へ移りやすくするための取り決め（開発の基本ルール） |
| [`docs/setup.md`](docs/setup.md) | PC の準備と、Unity プロジェクトの作り方 |

## ディレクトリ構成（予定）

```
README.md          このファイル
CLAUDE.md          Claude Code 向けの作業ルール
docs/              設計資料
  concept/         ゲームの構想の草案と、その検証の結果（版ごと）
CutyPanic/         Unity プロジェクト（PC の Unity Hub で作る）
  Assets/
    Scripts/
      Core/        ゲームのルール部分（Unity にも OS にも頼らない C#）
      Platform/    OS ごとに違う機能の窓口と、その中身
      ...          画面や演出など、Unity を使う部分
  Packages/
  ProjectSettings/
tests/             ゲームのルール部分のテスト（dotnet test で実行）
prototypes/        検証用の試作（捨てる前提。本番には使わない）
```
