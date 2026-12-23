using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Drives the ported Web showcase sky: tinted volumetric clouds (slow horizontal
/// parallax + vertical bob) and 5 diagonal down-right shooting stars with fading trails.
/// `Step(dt)` is also callable from headless Editor scenario verification.
/// </summary>
[ExecuteAlways]
public class BackgroundAnimator : MonoBehaviour
{
    [Serializable]
    public class CloudEntry
    {
        public Transform tr;
        public Vector3 basePos;
        public float phase;
        public float drift;
        public float bob;
    }

    [Serializable]
    public class MeteorEntry
    {
        public Transform tr;
        public LineRenderer line;
        public Transform head;
        public int index;
        public Vector2 startUV;
        public float period;
        public float phase;
        public float bright;
        public Color color;
        public float progress;
        public bool active;
    }

    public Camera viewCamera;
    public Transform cloudsRoot;
    public Transform meteorsRoot;
    public CloudEntry[] clouds = new CloudEntry[0];
    public MeteorEntry[] meteors = new MeteorEntry[0];
    public float time;

    private const float MeteorDepth = 18f;
    private static readonly Vector2 DirUV = new Vector2(0.78f, -0.62f).normalized;

    public void Configure(Camera cam, Transform cloudRoot, Transform meteorRoot, Mesh headMesh)
    {
        viewCamera = cam;
        cloudsRoot = cloudRoot;
        meteorsRoot = meteorRoot;

        var cl = new List<CloudEntry>();
        for (int i = 0; i < cloudRoot.childCount; i++)
        {
            var tr = cloudRoot.GetChild(i);
            cl.Add(new CloudEntry
            {
                tr = tr,
                basePos = tr.localPosition,
                phase = i * 0.73f,
                drift = 0.28f + (i % 3) * 0.12f,
                bob = 0.18f + (i % 2) * 0.08f
            });
        }
        clouds = cl.ToArray();

        var ml = new List<MeteorEntry>();
        for (int i = 0; i < meteorRoot.childCount; i++)
        {
            var tr = meteorRoot.GetChild(i);
            float fi = i;
            float period = 1.75f + fi * 0.20f;
            float phase = fi * 0.37f / period + fi * 0.20f;
            Vector2 start = new Vector2(
                0.10f + fi * 0.185f,
                0.94f - 0.05f * Mathf.Sin(fi * 1.9f) - (fi >= 2f ? 0.08f : 0f));
            float bright = 0.28f + 0.56f * (0.5f + 0.5f * Mathf.Sin((fi + 1f) * 127.1f + 7.3f * 311.7f));
            Color col = Color.Lerp(new Color(0.92f, 0.90f, 1f), new Color(1f, 0.84f, 0.80f),
                0.5f + 0.5f * Mathf.Sin((fi + 3f) * 127.1f + 2.1f * 311.7f));
            var m = new MeteorEntry
            {
                tr = tr,
                line = tr.GetComponent<LineRenderer>(),
                head = tr.Find("Head"),
                index = i,
                startUV = start,
                period = period,
                phase = phase,
                bright = bright,
                color = col
            };
            if (m.head != null && headMesh != null)
            {
                var mf = m.head.GetComponent<MeshFilter>();
                if (mf != null) mf.sharedMesh = headMesh;
            }
            ml.Add(m);
        }
        meteors = ml.ToArray();
        EvaluateAll();
    }

    public void Step(float dt)
    {
        time += dt;
        for (int i = 0; i < clouds.Length; i++)
        {
            var c = clouds[i];
            if (c.tr == null) continue;
            c.tr.localPosition = new Vector3(
                c.basePos.x + Mathf.Sin(time * 0.18f + c.phase) * c.drift,
                c.basePos.y + Mathf.Sin(time * 0.60f + i) * c.bob,
                c.basePos.z);
        }
        EvaluateAll();
    }

    private void EvaluateAll()
    {
        for (int i = 0; i < meteors.Length; i++)
        {
            var m = meteors[i];
            if (m.tr == null) continue;
            float cyc = Mathf.Repeat(time / m.period + m.phase, 1f);
            float p = cyc / 0.82f;
            m.active = p < 1f;
            m.progress = Mathf.Clamp01(p);
            float fade = GetFade(m);
            Vector2 head = m.startUV + DirUV * (Mathf.Min(p, 1f) * 0.34f);

            if (m.line != null)
            {
                int n = 8;
                m.line.positionCount = n;
                float trail = 0.035f + m.index * 0.003f;
                for (int k = 0; k < n; k++)
                {
                    float f = k / (float)(n - 1);
                    Vector2 uv = head - DirUV * (trail * f);
                    m.line.SetPosition(k, ViewportToWorld(uv));
                }
                // colorGradient fades alpha from head to tail; start/endColor carry brightness.
                var bc = new Color(m.color.r, m.color.g, m.color.b, fade * 0.85f);
                m.line.startColor = bc;
                m.line.endColor = bc;
            }
            if (m.head != null)
            {
                m.head.position = ViewportToWorld(head);
                m.head.localScale = Vector3.one * (0.10f + m.index * 0.008f);
                var mr = m.head.GetComponent<MeshRenderer>();
                if (mr != null)
                {
                    var mat = mr.material;
                    if (mat.HasProperty("_Color"))
                        mat.color = new Color(m.color.r, m.color.g, m.color.b, fade);
                }
            }
        }
    }

    private Vector3 ViewportToWorld(Vector2 uv)
    {
        if (viewCamera == null)
            return new Vector3(uv.x * 20f - 10f, uv.y * 12f - 6f, -10f);
        return viewCamera.ViewportToWorldPoint(new Vector3(uv.x, uv.y, MeteorDepth));
    }

    public static float GetFade(MeteorEntry m)
    {
        if (m == null || !m.active) return 0f;
        float fadeIn = Mathf.SmoothStep(0f, 0.10f, m.progress);
        float fadeOut = 1f - Mathf.SmoothStep(0.74f, 1f, m.progress);
        return fadeIn * fadeOut * m.bright;
    }

    public string GetBackgroundState()
    {
        int active = 0;
        foreach (var m in meteors) if (GetFade(m) > 0.001f) active++;
        string first = clouds.Length > 0 && clouds[0].tr != null
            ? clouds[0].tr.localPosition.ToString("F3") : "none";
        return string.Format("clouds={0} meteors={1} active={2} starfield={3} t={4:F3} first={5}",
            clouds.Length, meteors.Length, active,
            Shader.Find("Showcase/Starfield") != null, time, first);
    }

    void Update()
    {
        Step(Time.deltaTime);
    }
}
