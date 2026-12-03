# iOS 版へ移りやすくするための取り決め

決めた日：2026-12-03

cutyPanic は、まず Android 版を作り、あとで iOS 版を出します。
iOS 版を作るときに作り直しが起きないように、Android 版の段階から次のことを守ります。
この取り決めを変えるときは、相談して [`decisions.md`](decisions.md) に記録します。

## 1. 開発環境

### 1-1. Unity のバージョンを固定する

- Unity 6 の LTS 版（長期サポート版）を使います。今は Unity 6.3 LTS（`6000.3.30f1`）です（[`decisions.md`](decisions.md) の D-30）。
- 使うバージョンは `CutyPanic/ProjectSettings/ProjectVersion.txt` に記録され、リポジトリに入ります。
- バージョンを上げるときは、相談してから上げます。上げたら `decisions.md` に記録します。

### 1-2. Android 版も最初から IL2CPP・ARM64 でビルドする

- iOS は IL2CPP という方式でしかビルドできません。Android も同じ方式にしておけば、iOS で起きる不具合（下の 2-4）を Android の段階で見つけられます。
- Google Play は 64 ビット（ARM64）対応を必須にしています。
- 設定する場所：Project Settings → Player → Android → Other Settings → Configuration
  - Scripting Backend：IL2CPP
  - Target Architectures：ARM64 だけにチェック

## 2. コードの作り方

### 2-1. ゲームのルール部分は、Unity にも OS にも頼らない C# で書く

- 置き場所：`CutyPanic/Assets/Scripts/Core/`
- この部分では `UnityEngine` を使いません。Assembly Definition の「No Engine References」をオンにして、使えないようにします。
- 点数の計算、敵の出現、ステージの進行、セーブデータの中身など、ゲームの決まりごとはここに書きます。
- テストはこの部分に対して書き、`dotnet test` で確かめます（`tests/` に置きます）。

### 2-2. OS ごとに違う機能は、決まった窓口（インターフェース）を通して使う

- 対象：課金、広告、セーブデータの保存、振動、通知、レビュー依頼、共有、ログインなど。
- 窓口と中身の置き場所：`CutyPanic/Assets/Scripts/Platform/`
- ゲーム本体は窓口（例：`IHaptics`、`ISaveStorage`）だけを使い、中身がどの OS 用かを知らないようにします。
- 先に Android 用とエディタ用の中身を作り、iOS 用はあとから足します。
- `#if UNITY_ANDROID`、`#if UNITY_IOS` のような OS ごとの分岐は、この窓口の中身にだけ書きます。

### 2-3. 外部サービスは、iOS と Android の両方に対応したものだけを使う

- 課金：Unity の In-App Purchasing（Google Play と App Store の両方に対応）。
- 広告：iOS と Android の両方に対応した SDK を選びます（例：Google Mobile Ads の Unity プラグイン、Unity LevelPlay）。
- Android でしか動かない Java / Kotlin のプラグインは使いません。
- 新しいパッケージや SDK を入れるときは、iOS に対応しているかを先に確かめます。

### 2-4. IL2CPP で動かない書き方をしない

- 実行中にコードを作る機能（`System.Reflection.Emit` など）は使いません。iOS では動きません。
- リフレクションに頼る処理（文字列から型を探すなど）は避けます。使う場合は、ビルドで消されないように設定します。
- C# の言語機能は、Unity 6 が対応している範囲（C# 9）で書きます。

## 3. 画面と操作

### 3-1. どの画面にも「戻る」「閉じる」ボタンを置く

- iPhone には Android のような戻るボタンがありません。画面のボタンだけで全部の操作ができるようにします。
- Android の戻るボタンは、画面の「戻る」ボタンと同じ動きをする補助の操作として扱います。

### 3-2. 画面の切り欠きや角の丸みを避けて UI を置く（Safe Area 対応）

- ボタンや文字は `Screen.safeArea` の内側に置きます。背景は画面いっぱいに広げてかまいません。
- 縦横の比率が違う端末でも崩れないようにします。
- iPhone の画面は、Unity の Device Simulator（Window → General → Device Simulator）で、Windows の PC でも確かめられます。

### 3-3. フォントはゲームに同梱する

- OS の標準フォントは iOS と Android で違うため、見た目がずれます。
- 同梱するフォントは、アプリへの組み込みと配布が許されているライセンスのものだけを使います（例：SIL Open Font License のフォント）。ライセンスの文書もリポジトリに入れます。

### 3-4. 画面の向きを最初に決めて固定する

- 縦向きか横向きかは、ゲームの構想を受け取ってから決めます（[`decisions.md`](decisions.md) の未決事項）。

## 4. データとファイル

### 4-1. セーブデータはアプリ専用の保存場所に JSON で保存する

- 保存場所：`Application.persistentDataPath`
- 形式：JSON。セーブデータには版番号を入れ、あとで形式を変えても古いデータを読めるようにします。
- 外部ストレージや、OS ごとに違う保存場所は使いません。

### 4-2. ファイル名は半角英数字にし、大文字と小文字も正確に書く

- iOS はファイル名の大文字と小文字を区別します。Windows で動いていても、iOS で読み込みに失敗することがあります。
- コードからファイル名を指定するとき（`Resources.Load` など）は、実際のファイル名と大文字・小文字まで合わせます。
- 日本語や空白を含むファイル名・フォルダ名は使いません。

## 5. ストア関連

### 5-1. アプリの ID を最初に1つ決め、両方のストアで同じものを使う

- Android のパッケージ名と iOS の Bundle ID を同じにします。公開したあとは変えられません。
- 形式：`com.（名前や屋号）.cutypanic`。両方のストアで使えるように、小文字の英字・数字・ピリオドだけで書き、区切りごとに英字で始めます。
- 何にするかは未決です（[`decisions.md`](decisions.md)）。

### 5-2. バージョン番号の付け方

- 画面に出す番号：`1.0.0` の形（大きな変更.機能追加.修正）。Unity の Player Settings の Version に書き、Android と iOS で共通にします。
- ストアに出すたびに増やす通し番号：Android は Bundle Version Code、iOS は Build に書きます。1から始めて、ストアに出すたびに1ずつ増やします。

### 5-3. iOS の審査で必要になる機能を、最初から設計に入れておく

- 課金をするなら、「購入を復元」ボタンを置きます。
- Google アカウントなどでのログインを入れるなら、Apple が求める別のログイン手段（Sign in with Apple など）も用意します。
- 広告のために利用者を追跡するなら、追跡してよいかを尋ねる画面（App Tracking Transparency）を出します。
- 両方のストアで、集めるデータの申告（Google Play のデータセーフティ、App Store のプライバシー情報）が必要です。集めるデータは、窓口（2-2）ごとに記録しておきます。

### 5-4. 署名の鍵はリポジトリに入れない

- Android の署名に使う鍵（keystore）、iOS の証明書やプロビジョニングプロファイルは、リポジトリに入れません（`.gitignore` で除外しています）。
- keystore は失くすと困るので、リポジトリとは別の場所に、パスワードと一緒に控えを取っておきます。

## 6. Git での管理

- Unity が自動で作るフォルダ（`Library`、`Temp`、`Logs` など）はコミットしません。
- Project Settings → Editor で、次の2つになっていることを確かめます（Unity 6 では最初からこの設定です）。
  - Version Control の Mode：Visible Meta Files
  - Asset Serialization の Mode：Force Text
- `.meta` ファイルは必ずコミットします。消すと、画像やスクリプトのつながりが切れます。
- Git LFS は、今は使いません。画像や音声のファイルが大きくなってきたら相談します。
