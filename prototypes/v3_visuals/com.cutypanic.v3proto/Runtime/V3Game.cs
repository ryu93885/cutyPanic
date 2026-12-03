using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace CutyProto
{
    /// <summary>
    /// 見た目の試作（V-3）。再生すると、盤面・玉・ぷに・敵・カメラ・光をその場で作り、
    /// ブラウザの試作（V-4）と同じ考え方で動かす。画面の下のボタンで、見せ方を切り替えられる。
    /// 本番には使わない、捨てる前提の試作。
    /// </summary>
    public sealed class V3Game : MonoBehaviour
    {
        // ---- 見せ方の設定（画面の下のボタンで切り替える） ----
        enum ShadowStyle { Real, Blob, None }
        static readonly string[] ShadowNames = { "リアル", "まる", "なし" };
        static readonly float[] Tilts = { 0f, 20f, 35f };
        static readonly string[] TiltNames = { "真上", "20°", "35°" };

        ShadowStyle shadowStyle = ShadowStyle.Real;
        int tiltIndex = 1;
        bool hover = true;
        bool squish = true;
        bool customGlass = true;

        // ---- 数値（すべて仮） ----
        const float HoverHeight = 0.14f;     // 盤面から浮かせる高さ
        const float TouchScale = 1.5f;       // ユニットに触れたと見なす範囲（見た目の1.5倍。D-19）
        const float Fov = 32f;
        const float FlickSpeed = 12.5f, FlickFull = 2.3f, FlickMin = 0.24f;
        const float ArrowHead = 0.24f;
        const float SkillDuration = 2.0f;
        const float HudHeight = 100f, PanelHeight = 356f, UiWidth = 900f, UiRefHeight = 1600f;
        const int RingPoints = 48;

        static readonly Color PageColor = Look.Hex("EEF4F3");
        static readonly Color Ink = Look.Hex("2A2346");
        static readonly Color InkSoft = Look.Hex("5F5984");
        static readonly Color Accent = Look.Hex("FF6F91");
        static readonly Color Gold = Look.Hex("FFBE3D");
        static readonly Color ShadowColor = new Color(0.16f, 0.14f, 0.27f, 1f);
        static readonly Color AmbientColor = new Color(0.70f, 0.72f, 0.76f);   // まわりの明るさ（影の側の明るさ）

        // ---- ぷにと玉（ブラウザの試作 V-4 と同じ組み合わせ） ----
        enum MatKind { Glass, Iron, Rubber }

        struct PuniDef
        {
            public int No, Size;
            public string Color;
            public PuniDef(int no, int size, string color) { No = no; Size = size; Color = color; }
        }

        static readonly PuniDef[] Punis =
        {
            new PuniDef(1, 3, "FF7FA3"), new PuniDef(2, 2, "FF9F45"), new PuniDef(3, 1, "E0B800"),
            new PuniDef(4, 2, "3FBF73"), new PuniDef(5, 1, "2DB3C8"), new PuniDef(6, 1, "6F8CFF"),
            new PuniDef(7, 2, "B57BFF"),
        };
        static readonly float[] PuniRadius = { 0f, 0.17f, 0.21f, 0.25f };   // 大きさ 1（小）〜 3（大）
        static readonly float[] PuniMass = { 0f, 0.6f, 1.0f, 1.4f };

        sealed class CapDef
        {
            public string Name;
            public MatKind Mat;
            public float R;
            public int[] Puni;
        }

        static readonly CapDef[] Caps =
        {
            new CapDef { Name = "ガラス玉", Mat = MatKind.Glass, R = 0.40f, Puni = new[] { 1, 2, 3 } },
            new CapDef { Name = "鉄の玉", Mat = MatKind.Iron, R = 0.37f, Puni = new[] { 4, 5 } },
            new CapDef { Name = "ゴム玉", Mat = MatKind.Rubber, R = 0.34f, Puni = new[] { 6 } },
        };

        // 玉の中のぷにの並び（玉の半径を1とした位置。x が右、y が画面の上）と、
        // 中に入れるときに小さくする割合（ぷに同士がめり込まないように）
        static readonly Vector2[][] InnerLayout =
        {
            new Vector2[0],
            new[] { new Vector2(0f, 0f) },
            new[] { new Vector2(-0.44f, 0.04f), new Vector2(0.46f, -0.04f) },
            new[] { new Vector2(-0.41f, 0.24f), new Vector2(0.41f, 0.24f), new Vector2(0f, -0.475f) },
        };
        static readonly float[] InnerScale = { 0f, 0.9f, 0.72f, 0.62f };

        sealed class View
        {
            public SimBody Body;
            public bool IsCapsule, IsEnemy;
            public MatKind Mat;
            public Transform Root, Pivot, Content, Face;
            public Renderer Shell;
            public readonly List<Transform> Inner = new List<Transform>();
            public readonly List<Vector3> InnerBase = new List<Vector3>();
            public Transform Shadow;
            public Material ShadowMat, BodyMat;
            public Color BodyColor;
            public float Phase, FaceAngle, Lift, Spin;
        }

        sealed class Drag
        {
            public View View;
            public float PX, PZ;
        }

        sealed class Ring
        {
            public LineRenderer Line;
            public Vector3 Center;
            public float T, Life, R0, R1;
            public Color Color;
        }

        readonly Sim sim = new Sim();
        readonly List<View> views = new List<View>();
        readonly List<Ring> rings = new List<Ring>();
        readonly Vector3[] ringBuffer = new Vector3[RingPoints];
        readonly Dictionary<int, Material> puniMats = new Dictionary<int, Material>();
        readonly Dictionary<Object, float> savedShadowDistance = new Dictionary<Object, float>();
        Material[] glassCustom, glassLit;
        Material lineMat;
        Mesh blobMesh;
        Camera cam;
        Light sun;
        LineRenderer aimShaft, aimHead, pullLine;
        Vector3 camPos0;
        Quaternion camRot0;
        int lastW, lastH;
        Rect lastSafe;
        bool pipelineOk;
        float neededShadowDistance = 40f;
        Drag drag;
        View lastFlicked, skillView;
        float simScale = 1f, fps = 60f, hitRingCool;
        float skillT = -1f, skillW;
        bool skillRingDone;
        string hint = "";
        float hintT;

        // 仕上げの効果（ポストプロセス）。URP の部品を、名前で探して切り替える
        Component camData;
        System.Reflection.PropertyInfo postProp;

        // 画面の文字とボタン（IMGUI。Unity の設定に左右されにくい、いちばん簡単な仕組み）
        GUIStyle titleStyle, smallStyle, fpsStyle, btnStyle, warnStyle;
        Font jpFont;
        Texture2D bgTex, lineTex;
        float ui, uiX, hudTop, panelTop;

        // ================================================================
        // 準備
        // ================================================================

        void Awake()
        {
            useGUILayout = false;
            Application.targetFrameRate = 60;
            Look.Init();
            var rp = GraphicsSettings.currentRenderPipeline;
            pipelineOk = rp != null && rp.GetType().Name.Contains("Universal") && Look.LitOk;
            customGlass = Look.GlassShaderOk;
            sim.Hit = OnHit;
            SetupCamera();
            SetupLight();
            SetupPost();
            BuildMaterials();
            BuildBoard();
            BuildBodies();
            BuildLines();
            PlaceBodies();
            ApplyShadowStyle();
            ApplyGlassStyle();
            FitCamera();
        }

        void OnDestroy()
        {
            // 影の届く距離は URP の設定ファイルに書き込まれるので、止めたときに元へ戻す
            foreach (var kv in savedShadowDistance)
            {
                if (kv.Key == null) continue;
                var prop = kv.Key.GetType().GetProperty("shadowDistance");
                if (prop != null && prop.CanWrite) prop.SetValue(kv.Key, kv.Value, null);
            }
            savedShadowDistance.Clear();
        }

        void SetupCamera()
        {
            cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                go.tag = "MainCamera";
                cam = go.AddComponent<Camera>();
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = PageColor;
            cam.orthographic = false;
            cam.fieldOfView = Fov;
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 200f;
        }

        void SetupLight()
        {
            foreach (var l in FindObjectsByType<Light>(FindObjectsSortMode.None))
            {
                if (l.type == LightType.Directional)
                {
                    sun = l;
                    break;
                }
            }
            if (sun == null)
            {
                var go = new GameObject("Directional Light");
                sun = go.AddComponent<Light>();
                sun.type = LightType.Directional;
            }
            // 画面の左上から光が当たり、影は右下に落ちる
            sun.transform.rotation = Quaternion.Euler(62f, 145f, 0f);
            sun.useColorTemperature = false;
            sun.color = new Color(1f, 0.97f, 0.93f);
            sun.intensity = 0.65f;
            sun.shadowStrength = 0.55f;

            // まわりの明るさを一定にする（空の色に左右されないように）
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = AmbientColor;
            var sh = new SphericalHarmonicsL2();
            sh.AddAmbientLight(QualitySettings.activeColorSpace == ColorSpace.Linear ? AmbientColor.linear : AmbientColor);
            RenderSettings.ambientProbe = sh;
        }

        void SetupPost()
        {
            var t = System.Type.GetType("UnityEngine.Rendering.Universal.UniversalAdditionalCameraData, Unity.RenderPipelines.Universal.Runtime");
            if (t == null) return;
            camData = cam.GetComponent(t);
            if (camData == null) camData = cam.gameObject.AddComponent(t);
            var p = t.GetProperty("renderPostProcessing");
            if (camData != null && p != null && p.CanRead && p.CanWrite && p.PropertyType == typeof(bool)) postProp = p;
        }

        bool PostOk
        {
            get { return postProp != null && camData != null; }
        }

        bool PostOn
        {
            get { return PostOk && (bool)postProp.GetValue(camData, null); }
            set { if (PostOk) postProp.SetValue(camData, value, null); }
        }

        void EnsureShadowDistance()
        {
            // 影が出る距離が短いと、カメラから遠い盤面に影が出ない。盤面全体に届く長さにする
            Object rp = GraphicsSettings.currentRenderPipeline;
            if (rp == null) return;
            var prop = rp.GetType().GetProperty("shadowDistance");
            if (prop == null || !prop.CanRead || !prop.CanWrite || prop.PropertyType != typeof(float)) return;
            if (!savedShadowDistance.ContainsKey(rp)) savedShadowDistance[rp] = (float)prop.GetValue(rp, null);
            prop.SetValue(rp, neededShadowDistance, null);
        }

        void BuildMaterials()
        {
            glassCustom = new Material[3];
            glassLit = new Material[3];
            glassCustom[(int)MatKind.Glass] = Look.CustomGlass(new Color(0.86f, 0.97f, 0.95f, 0.10f), new Color(1f, 1f, 1f, 0.85f), 2.2f, 140f, 1.6f);
            glassLit[(int)MatKind.Glass] = Look.LitGlass(new Color(0.85f, 0.97f, 0.95f, 0.14f), 0.95f, 0f);
            glassCustom[(int)MatKind.Iron] = Look.CustomGlass(new Color(0.62f, 0.66f, 0.74f, 0.28f), new Color(0.86f, 0.89f, 0.96f, 0.95f), 1.4f, 60f, 1.2f);
            glassLit[(int)MatKind.Iron] = Look.LitGlass(new Color(0.60f, 0.64f, 0.72f, 0.34f), 0.85f, 0.6f);
            glassCustom[(int)MatKind.Rubber] = Look.CustomGlass(new Color(1f, 0.72f, 0.62f, 0.22f), new Color(1f, 0.78f, 0.68f, 0.70f), 1.8f, 24f, 0.6f);
            glassLit[(int)MatKind.Rubber] = Look.LitGlass(new Color(1f, 0.70f, 0.60f, 0.28f), 0.45f, 0f);
            lineMat = Look.Sprite(Color.white, null);
        }

        Material PuniMaterial(PuniDef d)
        {
            Material m;
            if (!puniMats.TryGetValue(d.No, out m))
            {
                // 開発中は白いまる（D-15）。見分けやすいように、少しだけ色を付ける
                m = Look.Opaque(Color.Lerp(Look.Hex(d.Color), Color.white, 0.45f), 0.55f);
                puniMats[d.No] = m;
            }
            return m;
        }

        static PuniDef Def(int no)
        {
            return Punis[no - 1];
        }

        static float MatMass(MatKind k)
        {
            return k == MatKind.Iron ? 1.2f : k == MatKind.Rubber ? 0.6f : 0.5f;
        }

        static float MatRest(MatKind k)
        {
            return k == MatKind.Iron ? 0.70f : k == MatKind.Rubber ? 0.95f : 0.86f;
        }

        GameObject Prim(PrimitiveType type, string name, Transform parent)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = name;
            var col = go.GetComponent<Collider>();
            if (col != null) Destroy(col);
            go.transform.SetParent(parent, false);
            return go;
        }

        Renderer Ball(string name, Transform parent, Vector3 localPos, float radius, Material m, bool castShadow)
        {
            var go = Prim(PrimitiveType.Sphere, name, parent);
            go.transform.localPosition = localPos;
            go.transform.localScale = Vector3.one * (radius * 2f);
            var r = go.GetComponent<Renderer>();
            r.sharedMaterial = m;
            r.shadowCastingMode = castShadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
            return r;
        }

        void BuildBoard()
        {
            var board = Prim(PrimitiveType.Cube, "盤面", transform);
            board.transform.localPosition = new Vector3(0f, -0.1f, 0f);
            board.transform.localScale = new Vector3(sim.W, 0.2f, sim.H);
            var m = Look.Opaque(Color.white, 0.15f);
            Look.SetBaseMap(m, Look.DotTexture(Look.Hex("DDF2EC"), Look.Hex("C4E5DC")), new Vector2(sim.W * 3f, sim.H * 3f));
            board.GetComponent<Renderer>().sharedMaterial = m;

            var wallMat = Look.Opaque(Look.Hex("F3B3C6"), 0.35f);
            const float t = 0.16f, h = 0.5f, y = 0.05f;
            Wall(new Vector3(-sim.W / 2f - t / 2f, y, 0f), new Vector3(t, h, sim.H + 2f * t), wallMat);
            Wall(new Vector3(sim.W / 2f + t / 2f, y, 0f), new Vector3(t, h, sim.H + 2f * t), wallMat);
            Wall(new Vector3(0f, y, -sim.H / 2f - t / 2f), new Vector3(sim.W, h, t), wallMat);
            Wall(new Vector3(0f, y, sim.H / 2f + t / 2f), new Vector3(sim.W, h, t), wallMat);
        }

        void Wall(Vector3 pos, Vector3 size, Material m)
        {
            var w = Prim(PrimitiveType.Cube, "壁", transform);
            w.transform.localPosition = pos;
            w.transform.localScale = size;
            w.GetComponent<Renderer>().sharedMaterial = m;
        }

        void BuildBodies()
        {
            foreach (var cap in Caps)
            {
                float mass = MatMass(cap.Mat);
                foreach (int no in cap.Puni) mass += PuniMass[Def(no).Size];
                var b = new SimBody { R = cap.R, Mass = mass, Rest = MatRest(cap.Mat) };
                b.Speed = Mathf.Clamp(1.32f - 0.1f * mass, 0.85f, 1.3f);
                b.SetInnerCount(cap.Puni.Length);
                sim.Bodies.Add(b);
                views.Add(MakeCapsuleView(b, cap));
            }

            var p7def = Def(7);
            var p7 = new SimBody { IsBare = true, R = PuniRadius[p7def.Size], Mass = PuniMass[p7def.Size], Rest = 0.55f };
            p7.Speed = Mathf.Clamp(1.32f - 0.1f * p7.Mass, 0.85f, 1.3f);
            sim.Bodies.Add(p7);
            views.Add(MakePuniView(p7, p7def));

            for (int i = 0; i < 3; i++)
            {
                var e = new SimBody { IsEnemy = true, R = 0.42f, Mass = 7f, Rest = 0.9f, VMin = 0.6f, VMax = 1.2f, Wait = Random.Range(0.2f, 0.9f) };
                sim.Bodies.Add(e);
                views.Add(MakeEnemyView(e, i));
            }
        }

        Mesh BlobMesh(Mesh source)
        {
            // まる影の板に、白い頂点色を付けておく（Sprites/Default は頂点色を掛けるため）
            if (blobMesh != null) return blobMesh;
            blobMesh = Instantiate(source);
            var cols = new Color32[blobMesh.vertexCount];
            for (int i = 0; i < cols.Length; i++) cols[i] = new Color32(255, 255, 255, 255);
            blobMesh.colors32 = cols;
            return blobMesh;
        }

        View NewView(SimBody b, string name)
        {
            var v = new View { Body = b, Phase = Random.Range(0f, 6.28f) };
            v.Root = new GameObject(name).transform;
            v.Root.SetParent(transform, false);
            v.Pivot = new GameObject("つぶれ").transform;
            v.Pivot.SetParent(v.Root, false);
            v.Content = new GameObject("中身").transform;
            v.Content.SetParent(v.Pivot, false);
            v.Face = v.Content;

            // まる影（光の影を使わないときに出す。ガラス玉は、光の影のときも薄く出す）
            var sh = Prim(PrimitiveType.Quad, name + "のまる影", transform);
            sh.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
            var mf = sh.GetComponent<MeshFilter>();
            mf.sharedMesh = BlobMesh(mf.sharedMesh);
            v.ShadowMat = Look.Sprite(ShadowColor, Look.BlobTexture());
            var sr = sh.GetComponent<Renderer>();
            sr.sharedMaterial = v.ShadowMat;
            sr.shadowCastingMode = ShadowCastingMode.Off;
            sr.receiveShadows = false;
            v.Shadow = sh.transform;
            return v;
        }

        View MakeCapsuleView(SimBody b, CapDef cap)
        {
            var v = NewView(b, cap.Name);
            v.IsCapsule = true;
            v.Mat = cap.Mat;
            int n = cap.Puni.Length;
            var layout = InnerLayout[n];
            for (int k = 0; k < n; k++)
            {
                var d = Def(cap.Puni[k]);
                float pr = PuniRadius[d.Size] * InnerScale[n];
                var basePos = new Vector3(layout[k].x * b.R, -0.05f * b.R, layout[k].y * b.R);
                var r = Ball("ぷに" + d.No, v.Content, basePos, pr, PuniMaterial(d), true);
                v.Inner.Add(r.transform);
                v.InnerBase.Add(basePos);
            }
            v.Shell = Ball("玉", v.Content, Vector3.zero, b.R, glassLit[(int)cap.Mat], false);
            v.Shell.receiveShadows = false;
            return v;
        }

        View MakePuniView(SimBody b, PuniDef d)
        {
            var v = NewView(b, "ぷに" + d.No);
            v.Shell = Ball("ぷに" + d.No, v.Content, Vector3.zero, b.R, PuniMaterial(d), true);
            return v;
        }

        View MakeEnemyView(SimBody e, int index)
        {
            var v = NewView(e, "敵" + (index + 1));
            v.IsEnemy = true;
            v.Face = new GameObject("向き").transform;
            v.Face.SetParent(v.Content, false);
            v.BodyColor = Look.Hex("4A3D85");
            v.BodyMat = Look.Opaque(v.BodyColor, 0.45f);
            v.Shell = Ball("体", v.Face, Vector3.zero, e.R, v.BodyMat, true);
            var eyeMat = Look.Opaque(Color.white, 0.7f);
            var pupilMat = Look.Opaque(Look.Hex("1B1533"), 0.6f);
            for (int s = -1; s <= 1; s += 2)
            {
                var dir = new Vector3(0.34f * s, 0.62f, 0.55f).normalized;
                Ball("目", v.Face, dir * (e.R * 0.9f), e.R * 0.22f, eyeMat, false);
                Ball("黒目", v.Face, dir * (e.R * 1.04f), e.R * 0.11f, pupilMat, false);
            }
            return v;
        }

        void BuildLines()
        {
            pullLine = NewLine("引いている線", new Color(0.16f, 0.14f, 0.27f, 0.35f), 0.035f, 4);
            aimShaft = NewLine("ねらいの矢印", Accent, 0.09f, 4);
            aimHead = NewLine("ねらいの矢印の先", Accent, 0.28f, 0);
            aimHead.widthCurve = AnimationCurve.Linear(0f, 1f, 1f, 0f);
        }

        LineRenderer NewLine(string name, Color color, float width, int caps)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            // 線の面を上に向けて、盤面と平行に寝かせる
            go.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
            var lr = go.AddComponent<LineRenderer>();
            lr.sharedMaterial = lineMat;
            lr.useWorldSpace = true;
            lr.alignment = LineAlignment.TransformZ;
            lr.positionCount = 2;
            lr.widthCurve = AnimationCurve.Linear(0f, 1f, 1f, 1f);
            lr.widthMultiplier = width;
            lr.startColor = color;
            lr.endColor = color;
            lr.numCapVertices = caps;
            lr.shadowCastingMode = ShadowCastingMode.Off;
            lr.receiveShadows = false;
            lr.enabled = false;
            return lr;
        }

        void PlaceBodies()
        {
            int unitCount = 0;
            foreach (var b in sim.Bodies)
            {
                if (!b.IsEnemy) unitCount++;
            }
            Vector2[] spots = { new Vector2(0.24f, 0.78f), new Vector2(0.74f, 0.70f), new Vector2(0.46f, 0.54f) };
            int u = 0, en = 0;
            foreach (var b in sim.Bodies)
            {
                b.VX = 0f;
                b.VZ = 0f;
                b.Sq = 0f;
                b.SqV = 0f;
                if (b.IsEnemy)
                {
                    var s = spots[en % spots.Length];
                    b.X = sim.W * s.x;
                    b.Z = sim.H * s.y;
                    en++;
                }
                else
                {
                    b.X = sim.W * (u + 1) / (unitCount + 1);
                    b.Z = 1.4f;
                    u++;
                }
            }
        }

        void ApplyShadowStyle()
        {
            sun.shadows = shadowStyle == ShadowStyle.Real ? LightShadows.Soft : LightShadows.None;
            foreach (var v in views)
            {
                bool on = shadowStyle == ShadowStyle.Blob || (shadowStyle == ShadowStyle.Real && v.IsCapsule);
                v.Shadow.gameObject.SetActive(on);
            }
        }

        void ApplyGlassStyle()
        {
            foreach (var v in views)
            {
                if (!v.IsCapsule) continue;
                int i = (int)v.Mat;
                v.Shell.sharedMaterial = customGlass && glassCustom[i] != null ? glassCustom[i] : glassLit[i];
            }
        }

        // ================================================================
        // カメラ（盤面が画面に収まるように、距離と位置を決める）
        // ================================================================

        float UiScale()
        {
            return Mathf.Min(Screen.width / UiWidth, Screen.height / UiRefHeight);
        }

        void FitCamera()
        {
            lastW = Screen.width;
            lastH = Screen.height;
            lastSafe = Screen.safeArea;
            float s = UiScale();
            Rect safe = Screen.safeArea;
            float topPx = Screen.height - (safe.y + safe.height) + HudHeight * s;
            float bottomPx = safe.y + PanelHeight * s;
            float rectH = Mathf.Max(0.2f, 1f - (topPx + bottomPx) / Screen.height);
            cam.rect = new Rect(0f, bottomPx / Screen.height, 1f, rectH);
            cam.ResetAspect();
            cam.fieldOfView = Fov;

            Quaternion q = Quaternion.Euler(90f - Tilts[tiltIndex], 0f, 0f);
            Vector3 fwd = q * Vector3.forward, up = q * Vector3.up;
            float hx = sim.W / 2f + 0.16f, hz = sim.H / 2f + 0.16f;
            var corners = new Vector3[8];
            int n = 0;
            foreach (float cy in new[] { -0.2f, 0.6f })
            {
                foreach (float cx in new[] { -hx, hx })
                {
                    foreach (float cz in new[] { -hz, hz }) corners[n++] = new Vector3(cx, cy, cz);
                }
            }

            const float margin = 0.03f;
            float dist = 20f, shift = 0f;
            for (int it = 0; it < 40; it++)
            {
                cam.transform.SetPositionAndRotation(-fwd * dist + up * shift, q);
                float minX = float.MaxValue, maxX = float.MinValue, minY = float.MaxValue, maxY = float.MinValue;
                foreach (var c in corners)
                {
                    Vector3 p = cam.WorldToViewportPoint(c);
                    minX = Mathf.Min(minX, p.x);
                    maxX = Mathf.Max(maxX, p.x);
                    minY = Mathf.Min(minY, p.y);
                    maxY = Mathf.Max(maxY, p.y);
                }
                float factor = Mathf.Max((maxX - minX) / (1f - 2f * margin), (maxY - minY) / (1f - 2f * margin));
                float center = (minY + maxY) / 2f;
                float viewH = 2f * dist * Mathf.Tan(Fov * 0.5f * Mathf.Deg2Rad);
                shift += (center - 0.5f) * viewH;
                dist = Mathf.Clamp(dist * factor, 3f, 120f);
                if (Mathf.Abs(factor - 1f) < 0.002f && Mathf.Abs(center - 0.5f) < 0.002f) break;
            }
            cam.transform.SetPositionAndRotation(-fwd * dist + up * shift, q);
            camPos0 = cam.transform.position;
            camRot0 = cam.transform.rotation;

            float far = 0f;
            foreach (var c in corners) far = Mathf.Max(far, Vector3.Dot(c - camPos0, fwd));
            neededShadowDistance = far + 2f;
            EnsureShadowDistance();
        }

        Vector3 BoardToWorld(float x, float z, float y)
        {
            return new Vector3(x - sim.W / 2f, y, z - sim.H / 2f);
        }

        // ================================================================
        // 毎フレームの処理
        // ================================================================

        void Update()
        {
            if (Screen.width != lastW || Screen.height != lastH || Screen.safeArea != lastSafe) FitCamera();
            float dt = Time.deltaTime;
            fps = Mathf.Lerp(fps, 1f / Mathf.Max(0.0001f, Time.unscaledDeltaTime), 0.05f);
            if (hintT > 0f) hintT -= dt;
            hitRingCool -= dt;
            UpdateSkill();
            sim.Squish = squish;
            sim.Advance(dt * simScale);
            UpdateRings(dt);
        }

        void LateUpdate()
        {
            SyncViews();
            UpdateAim();
            UpdateCameraPose();
        }

        void SyncViews()
        {
            float t = Time.time, dt = Time.deltaTime;
            Vector3 lightDir = sun.transform.forward;
            float lightDown = Mathf.Max(0.2f, -lightDir.y);
            foreach (var v in views)
            {
                var b = v.Body;
                float bob = hover ? HoverHeight * (v.IsEnemy ? 0.6f : 1f) + 0.025f * Mathf.Sin(t * 2.2f + v.Phase) : 0f;
                float y = b.R + bob + v.Lift;
                v.Root.position = BoardToWorld(b.X, b.Z, y);

                // ぶつかった向きにつぶれる（中身は向きを保ったまま、同じ向きにつぶれる）
                float s = squish ? b.Sq * (v.IsCapsule ? 0.6f : 1f) : 0f;
                float a = b.SqA * Mathf.Rad2Deg;
                v.Pivot.localRotation = Quaternion.Euler(0f, -a, 0f);
                v.Pivot.localScale = new Vector3(1f - s, 1f + s * 0.35f, 1f + s * 0.7f);
                v.Content.localRotation = Quaternion.Euler(0f, a + v.Spin, 0f);

                for (int k = 0; k < v.Inner.Count; k++)
                {
                    Vector3 off = k < b.OffX.Length ? new Vector3(b.OffX[k], 0f, b.OffZ[k]) : Vector3.zero;
                    v.Inner[k].localPosition = v.InnerBase[k] + off;
                }

                if (v.IsEnemy) SyncEnemy(v, t, dt);

                if (v.Shadow.gameObject.activeSelf)
                {
                    // 光の向きに合わせてずらす（光の影と同じ場所に落ちる）
                    float height = y - b.R;
                    float size = b.R * 2.3f * (1f + height * 0.8f);
                    float k = y / lightDown;
                    v.Shadow.position = BoardToWorld(b.X + lightDir.x * k, b.Z + lightDir.z * k, 0.012f);
                    v.Shadow.localScale = new Vector3(size, size, 1f);
                    var c = ShadowColor;
                    c.a = Mathf.Clamp01(0.5f / (1f + height * 3f)) * (shadowStyle == ShadowStyle.Real ? 0.35f : 1f);
                    v.ShadowMat.color = c;
                }
            }
        }

        void SyncEnemy(View v, float t, float dt)
        {
            var b = v.Body;
            float sp = Mathf.Sqrt(b.VX * b.VX + b.VZ * b.VZ);
            if (sp > 0.05f) v.FaceAngle = Mathf.LerpAngle(v.FaceAngle, Mathf.Atan2(b.VX, b.VZ) * Mathf.Rad2Deg, Mathf.Min(1f, dt * 6f));
            v.Face.localRotation = Quaternion.Euler(0f, v.FaceAngle, 0f);
            Color c = v.BodyColor;
            if (b.Tele > 0f) c = Color.Lerp(c, Accent, 0.35f + 0.35f * Mathf.Abs(Mathf.Sin(t * 20f)));
            if (b.HitFlash > 0f) c = Color.Lerp(c, Color.white, Mathf.Clamp01(b.HitFlash / 0.12f));
            v.BodyMat.SetColor("_BaseColor", c);
        }

        void UpdateAim()
        {
            bool show = drag != null;
            pullLine.enabled = show;
            if (!show)
            {
                aimShaft.enabled = false;
                aimHead.enabled = false;
                return;
            }
            var b = drag.View.Body;
            float y = drag.View.Root.position.y;
            float dx = drag.PX - b.X, dz = drag.PZ - b.Z;
            float len = Mathf.Sqrt(dx * dx + dz * dz);
            pullLine.SetPosition(0, BoardToWorld(b.X, b.Z, y));
            pullLine.SetPosition(1, BoardToWorld(drag.PX, drag.PZ, y));
            bool aim = len >= FlickMin;
            aimShaft.enabled = aim;
            aimHead.enabled = aim;
            if (!aim) return;
            // 引いた向きの反対に、引いた長さに合わせた矢印を出す
            float power = Mathf.Min(1f, len / FlickFull);
            var dir = new Vector3(-dx / len, 0f, -dz / len);
            Vector3 start = BoardToWorld(b.X, b.Z, y) + dir * (b.R + 0.1f);
            float total = 0.5f + power * 1.9f;
            Vector3 neck = start + dir * (total - ArrowHead);
            aimShaft.SetPosition(0, start);
            aimShaft.SetPosition(1, neck);
            aimHead.SetPosition(0, neck);
            aimHead.SetPosition(1, start + dir * total);
        }

        void UpdateCameraPose()
        {
            if (skillW <= 0f || skillView == null)
            {
                cam.transform.SetPositionAndRotation(camPos0, camRot0);
                cam.fieldOfView = Fov;
                return;
            }
            // スキルの演出：玉の近くまで寄り、低い角度から回り込む
            Vector3 p = skillView.Root.position;
            float k = Mathf.Clamp01(skillT / SkillDuration);
            float yaw = Mathf.Lerp(-40f, 40f, k);
            const float elev = 26f;
            float dist = 2.2f + skillView.Body.R * 2.5f;
            Vector3 dir = Quaternion.Euler(0f, yaw, 0f) * new Vector3(0f, Mathf.Sin(elev * Mathf.Deg2Rad), -Mathf.Cos(elev * Mathf.Deg2Rad));
            Vector3 cp = p + dir * dist;
            Quaternion cr = Quaternion.LookRotation(p + Vector3.up * 0.05f - cp, Vector3.up);
            cam.transform.SetPositionAndRotation(Vector3.Lerp(camPos0, cp, skillW), Quaternion.Slerp(camRot0, cr, skillW));
            cam.fieldOfView = Mathf.Lerp(Fov, 42f, skillW);
        }

        // ================================================================
        // スキルの演出と、輪の効果
        // ================================================================

        void StartSkill()
        {
            if (skillT >= 0f) return;
            skillView = lastFlicked;
            if (skillView == null)
            {
                foreach (var v in views)
                {
                    if (v.IsCapsule)
                    {
                        skillView = v;
                        break;
                    }
                }
            }
            if (skillView == null) return;
            drag = null;
            skillT = 0f;
            skillRingDone = false;
        }

        void UpdateSkill()
        {
            if (skillT < 0f)
            {
                simScale = 1f;
                skillW = 0f;
                return;
            }
            skillT += Time.unscaledDeltaTime;
            float k = Mathf.Clamp01(skillT / SkillDuration);
            skillW = Smooth(k / 0.25f) * (1f - Smooth((k - 0.72f) / 0.28f));
            simScale = Mathf.Lerp(1f, 0.2f, skillW);
            skillView.Lift = 0.55f * skillW;
            skillView.Spin = 360f * Smooth(k);
            if (!skillRingDone && k >= 0.42f)
            {
                skillRingDone = true;
                Vector3 p = skillView.Root.position;
                SpawnRing(new Vector3(p.x, 0.03f, p.z), skillView.Body.R, 2.6f, 0.7f, Gold, 0.09f);
                SpawnRing(p, skillView.Body.R, 1.6f, 0.5f, Color.white, 0.05f);
            }
            if (k >= 1f)
            {
                skillT = -1f;
                skillW = 0f;
                skillView.Lift = 0f;
                skillView.Spin = 0f;
                simScale = 1f;
            }
        }

        static float Smooth(float t)
        {
            t = Mathf.Clamp01(t);
            return t * t * (3f - 2f * t);
        }

        void OnHit(SimBody a, SimBody b, float impact, float x, float z)
        {
            if (impact < 2.5f || hitRingCool > 0f) return;
            hitRingCool = 0.05f;
            float y = Mathf.Max(a.R, b.R) + (hover ? HoverHeight : 0f);
            SpawnRing(BoardToWorld(x, z, y), 0.08f, 0.2f + Mathf.Min(0.5f, impact * 0.04f), 0.3f, new Color(1f, 1f, 1f, 0.9f), 0.04f);
        }

        void SpawnRing(Vector3 center, float r0, float r1, float life, Color color, float width)
        {
            var lr = NewLine("輪", color, width, 0);
            lr.loop = true;
            lr.positionCount = RingPoints;
            var ring = new Ring { Line = lr, Center = center, Life = life, R0 = r0, R1 = r1, Color = color };
            SetRing(ring, r0, color);
            lr.enabled = true;
            rings.Add(ring);
        }

        void SetRing(Ring r, float radius, Color c)
        {
            for (int i = 0; i < RingPoints; i++)
            {
                float a = i * (Mathf.PI * 2f / RingPoints);
                ringBuffer[i] = r.Center + new Vector3(Mathf.Cos(a) * radius, 0f, Mathf.Sin(a) * radius);
            }
            r.Line.SetPositions(ringBuffer);
            r.Line.startColor = c;
            r.Line.endColor = c;
        }

        void UpdateRings(float dt)
        {
            for (int i = rings.Count - 1; i >= 0; i--)
            {
                var r = rings[i];
                r.T += dt;
                if (r.T >= r.Life)
                {
                    Destroy(r.Line.gameObject);
                    rings.RemoveAt(i);
                    continue;
                }
                float k = r.T / r.Life;
                float e = 1f - (1f - k) * (1f - k);
                var c = r.Color;
                c.a *= 1f - k;
                SetRing(r, Mathf.Lerp(r.R0, r.R1, e), c);
            }
        }

        void ResetBoard()
        {
            drag = null;
            skillT = -1f;
            skillW = 0f;
            simScale = 1f;
            foreach (var v in views)
            {
                v.Lift = 0f;
                v.Spin = 0f;
            }
            foreach (var r in rings) Destroy(r.Line.gameObject);
            rings.Clear();
            PlaceBodies();
        }

        void ShowHint(string text)
        {
            hint = text;
            hintT = 1.6f;
        }

        // ================================================================
        // 指（マウス）の操作：玉やぷにを引いて離すと、反対の向きにはじける
        // ================================================================

        Vector3 GuiToScreen(Vector2 g)
        {
            return new Vector3(g.x, Screen.height - g.y, 0f);
        }

        bool ScreenToBoard(Vector3 sp, float planeY, out float bx, out float bz)
        {
            Ray ray = cam.ScreenPointToRay(sp);
            var plane = new Plane(Vector3.up, new Vector3(0f, planeY, 0f));
            float enter;
            if (plane.Raycast(ray, out enter))
            {
                Vector3 p = ray.GetPoint(enter);
                bx = p.x + sim.W / 2f;
                bz = p.z + sim.H / 2f;
                return true;
            }
            bx = 0f;
            bz = 0f;
            return false;
        }

        void PointerDown(Vector2 guiPos)
        {
            Vector3 sp = GuiToScreen(guiPos);
            if (!cam.pixelRect.Contains(sp) || skillT >= 0f) return;
            View best = null;
            float bestD = float.MaxValue, bx = 0f, bz = 0f;
            foreach (var v in views)
            {
                if (v.IsEnemy) continue;
                float px, pz;
                if (!ScreenToBoard(sp, v.Root.position.y, out px, out pz)) continue;
                float dx = px - v.Body.X, dz = pz - v.Body.Z;
                float d = Mathf.Sqrt(dx * dx + dz * dz);
                if (d <= Mathf.Max(v.Body.R * TouchScale, 0.3f) && d < bestD)
                {
                    best = v;
                    bestD = d;
                    bx = px;
                    bz = pz;
                }
            }
            if (best == null)
            {
                ShowHint("玉かぷにに触れてから、引いて離してください");
                return;
            }
            drag = new Drag { View = best, PX = bx, PZ = bz };
        }

        void PointerMove(Vector2 guiPos)
        {
            float px, pz;
            if (ScreenToBoard(GuiToScreen(guiPos), drag.View.Root.position.y, out px, out pz))
            {
                drag.PX = px;
                drag.PZ = pz;
            }
        }

        void PointerUp(Vector2 guiPos)
        {
            PointerMove(guiPos);
            var b = drag.View.Body;
            float dx = drag.PX - b.X, dz = drag.PZ - b.Z;
            float len = Mathf.Sqrt(dx * dx + dz * dz);
            if (len >= FlickMin)
            {
                float power = Mathf.Min(1f, len / FlickFull);
                float speed = FlickSpeed * power * b.Speed;
                b.VX = -dx / len * speed;
                b.VZ = -dz / len * speed;
                lastFlicked = drag.View;
            }
            else
            {
                ShowHint("もう少し大きく引いてから離してください");
            }
            drag = null;
        }

        // ================================================================
        // 画面の文字とボタン
        // ================================================================

        void OnGUI()
        {
            EnsureStyles();
            LayoutUi();
            Event e = Event.current;
            Vector2 mp = e.mousePosition;
            DrawHud();
            DrawPanel();
            if (!pipelineOk) DrawWarning();
            // ボタンが使った入力は、ここでは「使用済み」になっている
            if (e.type == EventType.MouseDown && e.button == 0) PointerDown(mp);
            else if (e.type == EventType.MouseDrag && drag != null) PointerMove(mp);
            else if (e.rawType == EventType.MouseUp && drag != null) PointerUp(mp);
        }

        void EnsureStyles()
        {
            if (btnStyle != null) return;
            jpFont = Font.CreateDynamicFontFromOSFont(new[] { "Yu Gothic UI", "Meiryo UI", "Meiryo", "MS UI Gothic", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", "Noto Sans JP", "Arial" }, 32);
            bgTex = Look.Solid(PageColor);
            lineTex = Look.Solid(Look.Hex("DAE2E9"));

            titleStyle = new GUIStyle(GUI.skin.label) { font = jpFont, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft };
            titleStyle.normal.textColor = Ink;
            fpsStyle = new GUIStyle(titleStyle) { alignment = TextAnchor.MiddleRight };
            smallStyle = new GUIStyle(titleStyle) { fontStyle = FontStyle.Normal, wordWrap = true };
            smallStyle.normal.textColor = InkSoft;
            warnStyle = new GUIStyle(titleStyle) { wordWrap = true, alignment = TextAnchor.UpperCenter };
            warnStyle.normal.textColor = Look.Hex("D1335B");

            btnStyle = new GUIStyle(GUI.skin.button) { font = jpFont, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter, wordWrap = true };
            btnStyle.border = new RectOffset(0, 0, 0, 0);
            btnStyle.normal.background = Look.Solid(Color.white);
            btnStyle.normal.textColor = Ink;
            btnStyle.hover.background = Look.Solid(Look.Hex("FFE3EA"));
            btnStyle.hover.textColor = Ink;
            btnStyle.active.background = Look.Solid(Accent);
            btnStyle.active.textColor = Color.white;
        }

        void LayoutUi()
        {
            ui = UiScale();
            uiX = (Screen.width - UiWidth * ui) / 2f;
            Rect safe = Screen.safeArea;
            hudTop = Screen.height - (safe.y + safe.height);
            panelTop = Screen.height - safe.y - PanelHeight * ui;
            titleStyle.fontSize = Mathf.Max(10, Mathf.RoundToInt(34f * ui));
            fpsStyle.fontSize = titleStyle.fontSize;
            btnStyle.fontSize = Mathf.Max(9, Mathf.RoundToInt(27f * ui));
            warnStyle.fontSize = btnStyle.fontSize;
            smallStyle.fontSize = Mathf.Max(8, Mathf.RoundToInt(23f * ui));
        }

        Rect HudRect(float x, float y, float w, float h)
        {
            return new Rect(uiX + x * ui, hudTop + y * ui, w * ui, h * ui);
        }

        Rect PanelRect(float x, float y, float w, float h)
        {
            return new Rect(uiX + x * ui, panelTop + y * ui, w * ui, h * ui);
        }

        void DrawHud()
        {
            GUI.DrawTexture(new Rect(0f, 0f, Screen.width, hudTop + HudHeight * ui), bgTex);
            GUI.Label(HudRect(24f, 6f, 660f, 52f), "cutyPanic 見た目の試作（V-3）", titleStyle);
            GUI.Label(HudRect(680f, 6f, 196f, 52f), "FPS " + Mathf.RoundToInt(fps), fpsStyle);
            GUI.Label(HudRect(24f, 56f, 852f, 40f), hintT > 0f ? hint : "玉やぷにを引いて離すと、はじけます", smallStyle);
        }

        void DrawPanel()
        {
            GUI.DrawTexture(new Rect(0f, panelTop, Screen.width, Screen.height - panelTop), bgTex);
            GUI.DrawTexture(new Rect(0f, panelTop, Screen.width, Mathf.Max(1f, 2f * ui)), lineTex);
            const float bw = 278f, bh = 84f, gap = 17f, x0 = 16f;
            const float x1 = x0 + bw + gap, x2 = x1 + bw + gap;

            if (GUI.Button(PanelRect(x0, 18f, bw, bh), "影：" + ShadowNames[(int)shadowStyle], btnStyle))
            {
                shadowStyle = (ShadowStyle)(((int)shadowStyle + 1) % 3);
                ApplyShadowStyle();
            }
            if (GUI.Button(PanelRect(x1, 18f, bw, bh), "カメラ：" + TiltNames[tiltIndex], btnStyle))
            {
                tiltIndex = (tiltIndex + 1) % Tilts.Length;
                FitCamera();
            }
            if (GUI.Button(PanelRect(x2, 18f, bw, bh), "浮かせる：" + (hover ? "あり" : "なし"), btnStyle)) hover = !hover;

            if (GUI.Button(PanelRect(x0, 116f, bw, bh), "ぷにぷに：" + (squish ? "あり" : "なし"), btnStyle)) squish = !squish;
            string glassLabel = Look.GlassShaderOk ? "ガラス：" + (customGlass ? "ふち光り" : "標準") : "ガラス：標準（ふち光りは使えません）";
            if (GUI.Button(PanelRect(x1, 116f, bw, bh), glassLabel, btnStyle) && Look.GlassShaderOk)
            {
                customGlass = !customGlass;
                ApplyGlassStyle();
            }
            if (GUI.Button(PanelRect(x2, 116f, bw, bh), "画質：" + QualityName(), btnStyle)) NextQuality();

            if (GUI.Button(PanelRect(x0, 214f, bw, bh), "スキルの演出", btnStyle)) StartSkill();
            string postLabel = PostOk ? "仕上げの効果：" + (PostOn ? "あり" : "なし") : "仕上げの効果：使えません";
            if (GUI.Button(PanelRect(x1, 214f, bw, bh), postLabel, btnStyle) && PostOk) PostOn = !PostOn;
            if (GUI.Button(PanelRect(x2, 214f, bw, bh), "やり直す", btnStyle)) ResetBoard();

            GUI.Label(PanelRect(x0, 304f, UiWidth - 2f * x0, 48f), "ボタンで見せ方を切り替えて、見え方を比べてください", smallStyle);
        }

        void DrawWarning()
        {
            GUI.Label(HudRect(24f, HudHeight + 24f, 852f, 320f),
                "URP（Universal 3D のテンプレート）のプロジェクトではないため、正しく表示できません。README の手順で、Universal 3D のテンプレートからプロジェクトを作り直してください。",
                warnStyle);
        }

        static string QualityName()
        {
            string[] names = QualitySettings.names;
            int i = QualitySettings.GetQualityLevel();
            return i >= 0 && i < names.Length ? names[i] : "?";
        }

        void NextQuality()
        {
            int n = QualitySettings.names.Length;
            if (n <= 1) return;
            QualitySettings.SetQualityLevel((QualitySettings.GetQualityLevel() + 1) % n, true);
            EnsureShadowDistance();
            ApplyShadowStyle();
        }
    }
}
