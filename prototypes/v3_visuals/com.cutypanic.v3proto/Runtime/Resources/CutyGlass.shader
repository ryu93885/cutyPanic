// cutyPanic V-3 prototype: glass shell with a bright rim and a sharp highlight.
// Transparent (premultiplied alpha), no depth write, URP forward pass only.
Shader "CutyProto/Glass"
{
    Properties
    {
        _Tint ("Tint (rgb) and base opacity (a)", Color) = (0.86, 0.97, 0.95, 0.10)
        _RimColor ("Rim color (rgb) and rim opacity (a)", Color) = (1, 1, 1, 0.85)
        _RimPower ("Rim power", Float) = 2.2
        _SpecPower ("Highlight sharpness", Float) = 140
        _SpecIntensity ("Highlight intensity", Float) = 1.6
    }

    SubShader
    {
        Tags
        {
            "RenderType" = "Transparent"
            "Queue" = "Transparent"
            "RenderPipeline" = "UniversalPipeline"
            "IgnoreProjector" = "True"
        }

        Pass
        {
            Name "GlassForward"
            Tags { "LightMode" = "UniversalForward" }

            Blend One OneMinusSrcAlpha
            ZWrite Off
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _Tint;
                float4 _RimColor;
                float _RimPower;
                float _SpecPower;
                float _SpecIntensity;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
            };

            Varyings vert(Attributes input)
            {
                Varyings output;
                VertexPositionInputs pos = GetVertexPositionInputs(input.positionOS.xyz);
                output.positionCS = pos.positionCS;
                output.positionWS = pos.positionWS;
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                return output;
            }

            float4 frag(Varyings input) : SV_Target
            {
                float3 n = normalize(input.normalWS);
                float3 v = normalize(GetCameraPositionWS() - input.positionWS);
                Light mainLight = GetMainLight();
                float3 h = normalize(mainLight.direction + v);

                float rim = pow(max(1e-4, 1.0 - saturate(dot(n, v))), _RimPower);
                float spec = pow(max(1e-4, saturate(dot(n, h))), _SpecPower) * _SpecIntensity;

                float alpha = saturate(_Tint.a + rim * _RimColor.a);
                float3 color = _Tint.rgb * _Tint.a + _RimColor.rgb * (rim * _RimColor.a) + spec * mainLight.color;
                return float4(color, alpha);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
