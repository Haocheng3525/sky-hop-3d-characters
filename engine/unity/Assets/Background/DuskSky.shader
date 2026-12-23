Shader "Showcase/DuskSky"
{
    SubShader
    {
        Tags { "RenderType"="Background" "Queue"="Background" "IgnoreProjector"="True" }
        Cull Off
        ZWrite Off
        ZTest Always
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
                // Fullscreen clip-space quad from a unit (-0.5..0.5) mesh
                o.pos = float4(v.vertex.xy * 2.0, 0.9999, 1.0);
                o.uv = v.uv;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float y = 1.0 - i.uv.y; // 0 at top, 1 at bottom (matches Web vUV orientation)
                float3 c0 = float3(0.0431, 0.0627, 0.1490); // #0B1026
                float3 c1 = float3(0.1020, 0.1216, 0.2902); // #1A1F4A
                float3 c2 = float3(0.1804, 0.1490, 0.3765); // #2E2660
                float3 c3 = float3(0.2902, 0.2000, 0.4471); // #4A3372
                float3 c4 = float3(0.3843, 0.2706, 0.4980); // #62457F
                float3 col = lerp(c0, c1, smoothstep(0.0, 0.30, y));
                col = lerp(col, c2, smoothstep(0.24, 0.56, y));
                col = lerp(col, c3, smoothstep(0.50, 0.78, y));
                col = lerp(col, c4, smoothstep(0.74, 1.0, y));
                float2 md = float2(i.uv.x, 1.0 - i.uv.y) - float2(0.78, 0.24);
                md.x *= 1.5;
                float3 glow = float3(0.725, 0.651, 0.910); // #B9A6E8
                col += glow * (exp(-dot(md, md) * 5.0) * 0.09 + exp(-dot(md, md) * 32.0) * 0.14);
                return fixed4(col, 1.0);
            }
            ENDCG
        }
    }
}
