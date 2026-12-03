# cutyPanic での作業ルール

- このリポジトリでは、スマートフォン向けの 2D ゲーム「cutyPanic」を Unity（C#）で作る。
- ほかのリポジトリ（graduationResearch など）とは関係のない、独立したプロジェクトとして扱う。ほかのリポジトリの作業ルールや資料は持ち込まない。
- やり取りは日本語で行う。
- [`docs/platform_policy.md`](docs/platform_policy.md) の取り決め（iOS 版へ移りやすくするためのルール）を守る。取り決めを変えるときは、先にユーザーと相談する。
- 決まったことと、まだ決めていないことは [`docs/decisions.md`](docs/decisions.md) に書く。決まったら「決定事項」に移し、「最終更新」の日付を更新する。
- ゲームの構想の草案は `docs/concept/draft_vN.md` に原文のまま保存し、検証の結果は `docs/concept/review_vN.md` に書く。草案が改訂されたら、前の版は残して新しい版を足す。
- 検証用の試作は `prototypes/` に置く。捨てる前提のもので、本番のプログラム（`CutyPanic/`）には使わない。試作を足したり変えたりしたら `prototypes/README.md` も更新する。
- Unity エディタはクラウドの作業環境では動かない。Unity で確かめる必要がある変更をしたら、ユーザーが PC で確かめる手順（どの画面を開き、何が見えれば正しいか）を伝える。
- ゲームのルール部分（`CutyPanic/Assets/Scripts/Core/`）を変更したら、`tests/` のテストを `dotnet test` で実行して確かめる。
- 次のものはコミットしない（`.gitignore` で除外している）。
  - Unity が自動で作るフォルダ（`Library`、`Temp`、`Logs`、`UserSettings` など）
  - ビルドした成果物（`.apk`、`.aab` など）
  - 署名の鍵や証明書（keystore、`.p12`、プロビジョニングプロファイルなど）
- 画像・音声・フォントなどの素材を入れるときは、ライセンスを確かめ、ライセンスの文書も一緒に入れる。
