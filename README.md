# cutyPanic

スマートフォン向けの 2D ゲーム「cutyPanic」のリポジトリです。

- エンジン：Unity（C#）
- 見た目：2D
- 対象：まず Android 版を作り、あとで iOS 版を出す
- 公開先：Google Play、App Store

## 今の状態

- 開発方針と、iOS 版へ移りやすくするための取り決めを決めました。
- ゲームの構想はこれから受け取ります。
- Unity プロジェクトはまだありません。作り方は [`docs/setup.md`](docs/setup.md) にあります。

## 資料

| ファイル | 内容 |
|---|---|
| [`docs/platform_policy.md`](docs/platform_policy.md) | iOS 版へ移りやすくするための取り決め（開発の基本ルール） |
| [`docs/setup.md`](docs/setup.md) | PC の準備と、Unity プロジェクトの作り方 |
| [`docs/decisions.md`](docs/decisions.md) | 決まったことと、まだ決めていないこと |

## ディレクトリ構成（予定）

```
README.md          このファイル
CLAUDE.md          Claude Code 向けの作業ルール
docs/              設計資料
CutyPanic/         Unity プロジェクト（PC の Unity Hub で作る）
  Assets/
    Scripts/
      Core/        ゲームのルール部分（Unity にも OS にも頼らない C#）
      Platform/    OS ごとに違う機能の窓口と、その中身
      ...          画面や演出など、Unity を使う部分
  Packages/
  ProjectSettings/
tests/             ゲームのルール部分のテスト（dotnet test で実行）
```
