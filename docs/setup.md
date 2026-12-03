# PC の準備と Unity プロジェクトの作り方

Unity エディタは、あなたの PC で動かします。開発には Windows の PC を使います（[`decisions.md`](decisions.md) の D-27）。
この手順は、Android 版を作るための準備です。iOS 版の準備は、Mac を使うときに追記します。

Unity の画面の名前は、バージョンによって少し違うことがあります。違っていたら、近い名前のものを選んでください。

## 1. 必要なものを入れる

1. **Git for Windows** を公式のページ（https://git-scm.com/downloads/win ）から入れます。インストール中の選択は、最初の設定のままで大丈夫です。

2. このリポジトリを PC にクローンします。PowerShell で、次のコマンドを1つずつ実行します（GitHub のサインイン画面が出たら、サインインします）。

   ```bash
   mkdir C:\dev
   ```

   ```bash
   cd C:\dev
   ```

   ```bash
   git clone https://github.com/ryu93885/cutyPanic.git
   ```

   置き場所は、`C:\dev` のように**短く、日本語を含まない場所**にします。
   - パスに日本語が入っていたり長すぎたりすると、Android 用の書き出しが失敗することがあります。
   - 「ドキュメント」や「デスクトップ」は OneDrive で同期されていることが多く、Unity の作業用ファイルと相性が悪いので避けます。

3. **Unity Hub** を Unity の公式サイト（https://unity.com/download ）の「Download for Windows」から入れて、Unity のアカウントでサインインします。
   ライセンスは、無料の Unity Personal で始められます。

4. Unity Hub の「Installs」→「Install Editor」で、**Unity 6.3 LTS（`6000.3.30f1`）**を入れます。このプロジェクトで使うと決めたバージョンです（[`decisions.md`](decisions.md) の D-30）。
   すでに入れてあれば、この手順は飛ばします。Mac で iOS 版を作るときも、同じ番号のものを入れます。
   入れるときに、次のモジュールにチェックを入れます。

   - **Android Build Support**
     - その下の **OpenJDK** と **Android SDK & NDK Tools** にもチェックを入れます。
   - **Microsoft Visual Studio Community**（C# を書くための道具。無料）。すでに使っているエディタがあれば不要です。

   iOS Build Support は、Mac で iOS 版を作るときに入れます。
   ダウンロードが大きいので、空き容量は 30GB 以上あると安心です。

## 2. Unity プロジェクトを作る

> 今は構想を検証している段階（[`decisions.md`](decisions.md) の D-09）なので、本番の `CutyPanic/` はまだ作りません。
> 見た目の試作（V-3）は、本番とは別の Unity プロジェクトで行います。作り方は [`../prototypes/v3_visuals/README.md`](../prototypes/v3_visuals/README.md) にあります。

1. Unity Hub の「Projects」→「New project」を開きます。
2. 上の「Editor Version」で、1-4 で入れた Unity 6.3 LTS（`6000.3.30f1`）を選びます。
3. テンプレートは **「Universal 3D」** を選びます（3D 用の URP のテンプレートです）。
   遊びは平面の上で行いますが、キャラクターを浮き上がって見せたり、スキルの発動時に立体的に見せたりするために、3D のテンプレートを使います（[`decisions.md`](decisions.md) の D-13）。
4. 次のように入力します。
   - Project name：**`CutyPanic`**
   - Location：**クローンした `cutyPanic` フォルダ**
   - これで、`cutyPanic/CutyPanic/` に Unity プロジェクトができます。
5. 「Connect to Unity Cloud」や「Use Unity Version Control」が表示されたら、**チェックを外します**（GitHub で管理するためです）。
6. 「Create project」を押します。

## 3. Android 用に切り替えて、設定を確かめる

1. File → **Build Profiles** を開き、Android を選んで「Switch Platform」を押します。
2. Edit → Project Settings → **Editor** で、次の2つを確かめます。
   - Version Control の Mode：**Visible Meta Files**
   - Asset Serialization の Mode：**Force Text**
3. Edit → Project Settings → **Player** → Android のタブ → **Other Settings** で、次の設定にします。
   - Configuration → Scripting Backend：**IL2CPP**
   - Configuration → Target Architectures：**ARM64 だけ**にチェック
   - Configuration → Api Compatibility Level：**.NET Standard 2.1**
   - Identification → Package Name：**アプリの ID が決まるまで変えません**（[`decisions.md`](decisions.md) の未決事項）
4. Window → **Package Manager** を開き、左の「Built-in」で **Physics 2D** が有効（Enabled）になっていることを確かめます。遊びの動きと当たり判定に使います。
5. Unity を閉じます。

## 4. コミットしてプッシュする

1. リポジトリのフォルダで、変更されたファイルを確かめます。

   ```bash
   git status
   ```

   `CutyPanic/Assets/`、`CutyPanic/Packages/`、`CutyPanic/ProjectSettings/` だけが表示されれば正しいです。
   `CutyPanic/Library/` や `CutyPanic/Temp/` が表示されたら、コミットせずに知らせてください（`.gitignore` の設定を直します）。

2. コミットしてプッシュします。

   ```bash
   git add CutyPanic
   ```

   ```bash
   git commit -m "Create the Unity project"
   ```

   ```bash
   git push
   ```

3. プッシュしたら、使った Unity のバージョン（`CutyPanic/ProjectSettings/ProjectVersion.txt` の1行目）を教えてください。`decisions.md` に記録します。

## 5. iPhone の画面を確かめる方法（Windows でもできます）

- Window → General → **Device Simulator** を開くと、iPhone や Android 端末の画面の形（切り欠きや角の丸み）を再現して、ゲームを確かめられます。
