using UnityEngine;
using UnityEngine.Rendering;

namespace CutyProto
{
    /// <summary>
    /// マテリアルとテクスチャを、再生したときにその場で作る（試作なので、アセットとしては保存しない）。
    /// </summary>
    public static class Look
    {
        static Shader lit, glass, sprite;
        static Texture2D blob, dots, white;

        /// <summary>URP の標準のシェーダー（Lit）が見つかったか。</summary>
        public static bool LitOk { get; private set; }

        /// <summary>ガラス専用のシェーダー（CutyProto/Glass）が使えるか。</summary>
        public static bool GlassShaderOk { get; private set; }

        public static void Init()
        {
            lit = Shader.Find("Universal Render Pipeline/Lit");
            glass = Shader.Find("CutyProto/Glass");
            sprite = Shader.Find("Sprites/Default");
            LitOk = lit != null;
            GlassShaderOk = glass != null && glass.isSupported;
        }

        /// <summary>"FF6F91" のような6けたの色。Unity の機能を使わないので、どこからでも呼べる。</summary>
        public static Color Hex(string hex)
        {
            int v;
            if (hex == null || hex.Length != 6 ||
                !int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out v))
            {
                return Color.magenta;
            }
            return new Color(((v >> 16) & 255) / 255f, ((v >> 8) & 255) / 255f, (v & 255) / 255f, 1f);
        }

        /// <summary>光の当たる、不透明なもの（ぷに、敵、盤面）。</summary>
        public static Material Opaque(Color color, float smoothness, float metallic = 0f)
        {
            var m = new Material(lit != null ? lit : Shader.Find("Standard"));
            m.SetColor("_BaseColor", color);
            m.SetFloat("_Smoothness", smoothness);
            m.SetFloat("_Metallic", metallic);
            return m;
        }

        /// <summary>ガラス「標準」：URP の Lit を透明にしたもの（光の反射を残す「Premultiply」の重ね方）。</summary>
        public static Material LitGlass(Color color, float smoothness, float metallic)
        {
            var m = Opaque(color, smoothness, metallic);
            m.SetFloat("_Surface", 1f);
            m.SetFloat("_Blend", 1f);
            m.SetFloat("_SrcBlend", (float)BlendMode.One);
            m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_SrcBlendAlpha", (float)BlendMode.One);
            m.SetFloat("_DstBlendAlpha", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_ZWrite", 0f);
            m.SetOverrideTag("RenderType", "Transparent");
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            m.EnableKeyword("_ALPHAPREMULTIPLY_ON");
            m.renderQueue = (int)RenderQueue.Transparent;
            m.SetShaderPassEnabled("DepthOnly", false);
            m.SetShaderPassEnabled("ShadowCaster", false);
            return m;
        }

        /// <summary>ガラス「ふち光り」：専用のシェーダー。ふちが光り、強いハイライトが出る。</summary>
        public static Material CustomGlass(Color tint, Color rim, float rimPower, float specPower, float specIntensity)
        {
            if (glass == null) return null;
            var m = new Material(glass);
            m.SetColor("_Tint", tint);
            m.SetColor("_RimColor", rim);
            m.SetFloat("_RimPower", rimPower);
            m.SetFloat("_SpecPower", specPower);
            m.SetFloat("_SpecIntensity", specIntensity);
            return m;
        }

        /// <summary>光の当たらない半透明のもの（まる影、線、輪）。</summary>
        public static Material Sprite(Color color, Texture texture)
        {
            var m = new Material(sprite != null ? sprite : Shader.Find("Universal Render Pipeline/Unlit"));
            if (texture != null) m.mainTexture = texture;
            m.color = color;
            return m;
        }

        /// <summary>模様を貼る。色はテクスチャの色そのままにする（_BaseColor を白に戻す）。</summary>
        public static void SetBaseMap(Material m, Texture texture, Vector2 tiling)
        {
            m.SetColor("_BaseColor", Color.white);
            m.SetTexture("_BaseMap", texture);
            m.SetTextureScale("_BaseMap", tiling);
        }

        /// <summary>まる影：中心が濃く、ふちに向かって消える円。</summary>
        public static Texture2D BlobTexture()
        {
            if (blob != null) return blob;
            const int n = 64;
            blob = new Texture2D(n, n, TextureFormat.RGBA32, false);
            blob.name = "まる影";
            blob.wrapMode = TextureWrapMode.Clamp;
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
            {
                for (int x = 0; x < n; x++)
                {
                    float dx = (x + 0.5f) / n * 2f - 1f, dy = (y + 0.5f) / n * 2f - 1f;
                    float a = Mathf.Clamp01(1f - Mathf.Sqrt(dx * dx + dy * dy));
                    a = a * a * (3f - 2f * a);
                    px[y * n + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(a * 255f));
                }
            }
            blob.SetPixels32(px);
            blob.Apply();
            return blob;
        }

        /// <summary>盤面の水玉模様（1マスに1つの点。くり返して貼る）。</summary>
        public static Texture2D DotTexture(Color background, Color dot)
        {
            if (dots != null) return dots;
            const int n = 32;
            dots = new Texture2D(n, n, TextureFormat.RGBA32, true);
            dots.name = "盤面の水玉";
            dots.wrapMode = TextureWrapMode.Repeat;
            dots.filterMode = FilterMode.Bilinear;
            dots.anisoLevel = 4;
            Color32 bg = background, fg = dot;
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
            {
                for (int x = 0; x < n; x++)
                {
                    float dx = x + 0.5f - n / 2f, dy = y + 0.5f - n / 2f;
                    float t = Mathf.Clamp01(3.2f - Mathf.Sqrt(dx * dx + dy * dy));
                    px[y * n + x] = Color32.Lerp(bg, fg, t);
                }
            }
            dots.SetPixels32(px);
            dots.Apply(true);
            return dots;
        }

        /// <summary>画面のボタンや帯の背景に使う、1色だけのテクスチャ。</summary>
        public static Texture2D Solid(Color color)
        {
            var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
            t.SetPixel(0, 0, color);
            t.Apply();
            return t;
        }

        public static Texture2D White()
        {
            if (white == null) white = Solid(Color.white);
            return white;
        }
    }
}
