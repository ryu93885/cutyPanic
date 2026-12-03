# PC の準備と Unity プロジェクトの作り方

Unity エディタは、あなたの PC（Windows または Mac）で動かします。
この手順は、Android 版を作るための準備です。iOS 版の準備は、Mac を使うときに追記します。

Unity の画面の名前は、バージョンによって少し違うことがあります。違っていたら、近い名前のものを選んでください。

## 1. 必要なものを入れる

1. **Git** を入れて、このリポジトリを PC にクローンします。

   ```bash
   git clone https://github.com/ryu93885/cutyPanic.git
   ```

2. **Unity Hub** を Unity の公式サイトから入れて、Unity のアカウントでサインインします。
   ライセンスは、無料の Unity Personal で始められます。

3. Unity Hub の「Installs」→「Install Editor」で、**Unity 6 の LTS 版**を入れます。
   LTS と表示されているもののうち、一番新しいものを選んでください。
   入れるときに、次のモジュールにチェックを入れます。

   - **Android Build Support**
     - その下の **OpenJDK** と **Android SDK & NDK Tools** にもチェックを入れます。
   - C# を書くエディタ（Visual Studio など）。すでに使っているエディタがあれば不要です。

   iOS Build Support は、Mac で iOS 版を作るときに入れます。

## 2. Unity プロジェクトを作る

> 今は構想を検証している段階（[`decisions.md`](decisions.md) の D-09）なので、急いで作る必要はありません。Unity に慣れるために先に作っておくのはかまいません。

1. Unity Hub の「Projects」→「New project」を開きます。
2. 上の「Editor Version」で、1-3 で入れた Unity 6 LTS を選びます。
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
