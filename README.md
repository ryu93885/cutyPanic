# cutyPanic

スマートフォン向けの 2D ゲーム「cutyPanic」のリポジトリです。

- エンジン：Unity（C#）
- 見た目：2D
- 対象：まず Android 版を作り、あとで iOS 版を出す
- 公開先：Google Play、App Store

## 今の状態

- 開発方針と、iOS 版へ移りやすくするための取り決めを決めました。
- ゲームの構想の草案（第1版）を受け取り、本番のプログラムを作る前に検証しています。
- 戦闘の進み方と操作の見分け方を比べるために、ブラウザで動く操作の試作を作りました（[`prototypes/`](prototypes/)）。
- Unity プロジェクトはまだありません。作り方は [`docs/setup.md`](docs/setup.md) にあります。

## 資料

| ファイル | 内容 |
|---|---|
| [`docs/concept/draft_v1.md`](docs/concept/draft_v1.md) | ゲームの構想の草案（第1版、原文） |
| [`docs/concept/review_v1.md`](docs/concept/review_v1.md) | 草案（第1版）の検証の結果 |
| [`docs/decisions.md`](docs/decisions.md) | 決まったことと、まだ決めていないこと |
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
