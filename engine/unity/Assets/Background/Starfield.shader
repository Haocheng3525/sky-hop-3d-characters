Shader "Showcase/Starfield"
{
    SubShader
    {
        Tags { "RenderType"="Background" "Queue"="Background+1" "IgnoreProjector"="True" }
        Cull Off
        ZWrite Off
        ZTest Always
        Blend One One
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            struct appdata { float4 vertex : POSITION; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = float4(v.vertex.xy * 2.0, 0.9998, 1.0);
                o.uv = v.uv;
                return o;
            }

            float hash21(float2 p)
            {
                return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float2 uv = float2(i.uv.x, 1.0 - i.uv.y);
                float3 col = float3(0, 0, 0);
                for (int layer = 0; layer < 2; layer++)
                {
                    float fl = (float)layer;
                    float2 sg = uv * float2(110.0 + fl * 70.0, 62.0 + fl * 40.0);
                    float2 si = floor(sg);
                    float2 sf = frac(sg) - 0.5;
                    float h = hash21(si + fl * 37.0);
                    float st = step(lerp(0.955, 0.935, fl), h);
                    float breath = 0.55 + 0.45 * sin(_Time.y * (1.2 + h * 1.8) + h * 62.8);
                    float sGlow = exp(-dot(sf, sf) * (48.0 + fl * 30.0));
                    float v = st * sGlow * breath * (0.55 - fl * 0.18);
                    col += lerp(float3(0.86, 0.90, 1.0), float3(0.725, 0.651, 0.910), h) * v;
                }
                return fixed4(col, 1.0);
            }
            ENDCG
        }
    }
}
