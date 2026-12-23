using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

public static class BuildShowcaseScene
{
    private static readonly Color[] CloudTints = new[]
    {
        Hex(0xffb27a), Hex(0xff96c8), Hex(0xb494ff),
        Hex(0x7fdcff), Hex(0xffd280), Hex(0x8ce8d0)
    };
    private static readonly string[] CloudNames = { "Cloud_1", "Cloud_2", "Cloud_3" };
    private const int CloudCount = 10;
    private const int MeteorCount = 5;

    private static Color Hex(int rgb)
    {
        return new Color(((rgb >> 16) & 0xFF) / 255f, ((rgb >> 8) & 0xFF) / 255f, (rgb & 0xFF) / 255f, 1f);
    }

    public static void Run()
    {
        AssetDatabase.ImportAsset("Assets/Background/DuskSky.shader", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Background/Starfield.shader", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Background/Cloud_1.glb", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Background/Cloud_2.glb", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Background/Cloud_3.glb", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Background/Star.glb", ImportAssetOptions.ForceUpdate);
        AssetDatabase.Refresh();

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        // Camera
        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = Hex(0x1A1F4A);
        cam.fieldOfView = 45f;
        cam.transform.position = new Vector3(0f, 1.05f, 3.2f);
        cam.transform.LookAt(new Vector3(0f, 0.5f, 0f));

        // Dusk-purple sky gradient + twinkling starfield (fullscreen clip-space quads, behind 3D)
        var quad = CreateOrLoadQuad();
        var spriteShader = Shader.Find("Sprites/Default");

        var skyGo = new GameObject("SkyBackdrop");
        skyGo.transform.SetParent(camGo.transform, false);
        skyGo.transform.localPosition = new Vector3(0f, 0f, 10f);
        skyGo.AddComponent<MeshFilter>().sharedMesh = quad;
        var skyMr = skyGo.AddComponent<MeshRenderer>();
        skyMr.sharedMaterial = new Material(Shader.Find("Showcase/DuskSky"));
        skyMr.shadowCastingMode = ShadowCastingMode.Off;
        skyMr.receiveShadows = false;

        var starsGo = new GameObject("Starfield");
        starsGo.transform.SetParent(camGo.transform, false);
        starsGo.transform.localPosition = new Vector3(0f, 0f, 10f);
        starsGo.AddComponent<MeshFilter>().sharedMesh = quad;
        var starsMr = starsGo.AddComponent<MeshRenderer>();
        starsMr.sharedMaterial = new Material(Shader.Find("Showcase/Starfield"));
        starsMr.shadowCastingMode = ShadowCastingMode.Off;
        starsMr.receiveShadows = false;

        // Lights
        var key = new GameObject("Key Light").AddComponent<Light>();
        key.type = LightType.Directional;
        key.intensity = 1.6f;
        key.transform.rotation = Quaternion.Euler(42f, -30f, 0f);
        var fill = new GameObject("Fill Light").AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.intensity = 0.7f;
        fill.transform.rotation = Quaternion.Euler(30f, 150f, 0f);

        // Ground
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "Ground";
        ground.transform.localScale = new Vector3(0.6f, 1f, 0.6f);
        var gm = new Material(Shader.Find("Standard"));
        gm.color = new Color(0.16f, 0.18f, 0.22f);
        ground.GetComponent<Renderer>().material = gm;

        // 10 tinted volumetric clouds from converted glTFast GLBs
        var cloudPrefabs = new GameObject[3];
        for (int c = 0; c < 3; c++)
            cloudPrefabs[c] = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Background/" + CloudNames[c] + ".glb");
        var cloudsRoot = new GameObject("Clouds").transform;
        for (int i = 0; i < CloudCount; i++)
        {
            var prefab = cloudPrefabs[i % 3];
            if (prefab == null)
            {
                Debug.LogError("[BUILD] cloud prefab missing: " + CloudNames[i % 3]);
                continue;
            }
            var inst = GameObject.Instantiate(prefab, cloudsRoot, false);
            inst.name = "Cloud_" + i;
            float span = 20f;
            float bx = -10f + Mathf.Repeat(i * 3.37f + 1.2f, span);
            float by = 1.25f + ((i * 71) % 230) / 230f * 2.6f + Mathf.Sin(i * 1.7f) * 0.15f;
            float bz = -9f + (i % 3) * 1.4f;
            float scl = 0.90f + (i % 3) * 0.20f + (i % 2) * 0.10f;
            inst.transform.localPosition = new Vector3(bx, by, bz);
            inst.transform.localScale = Vector3.one * scl;
            TintCloud(inst, CloudTints[i % CloudTints.Length]);
        }

        // 5 diagonal down-right meteor streaks with fading trails
        var meteorsRoot = new GameObject("Meteors").transform;
        var headMesh = CreateOrLoadHeadMesh();
        for (int i = 0; i < MeteorCount; i++)
        {
            var m = new GameObject("Meteor_" + i);
            m.transform.SetParent(meteorsRoot, false);
            var line = m.AddComponent<LineRenderer>();
            line.useWorldSpace = true;
            line.positionCount = 8;
            line.startWidth = 0.055f;
            line.endWidth = 0.004f;
            line.numCapVertices = 2;
            line.alignment = LineAlignment.View;
            line.shadowCastingMode = ShadowCastingMode.Off;
            line.receiveShadows = false;
            line.material = new Material(spriteShader);
            var grad = new Gradient();
            grad.SetKeys(
                new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0.32f, 0.45f), new GradientAlphaKey(0f, 1f) });
            line.colorGradient = grad;
            var head = new GameObject("Head");
            head.transform.SetParent(m.transform, false);
            head.AddComponent<MeshFilter>().sharedMesh = headMesh;
            var hmr = head.AddComponent<MeshRenderer>();
            hmr.sharedMaterial = new Material(spriteShader);
            hmr.shadowCastingMode = ShadowCastingMode.Off;
            hmr.receiveShadows = false;
        }

        // Runtime driver for clouds + meteors
        var animator = new GameObject("BackgroundAnimator").AddComponent<BackgroundAnimator>();
        animator.Configure(cam, cloudsRoot, meteorsRoot, headMesh);

        // Spawn point
        var spawn = new GameObject("SpawnPoint").transform;
        spawn.position = Vector3.zero;

        // CharacterSwitcher with ready prefabs (explicit references, no Resources load)
        var ctrlGo = new GameObject("CharacterSwitcher");
        var switcher = ctrlGo.AddComponent<CharacterSwitcher>();
        switcher.spawnPoint = spawn;
        var prefabs = new GameObject[4];
        var names = new[] { "minion", "bean", "runner", "monster" };
        for (int i = 0; i < 4; i++)
        {
            var p = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Characters/Ready/" + names[i] + ".prefab");
            prefabs[i] = p;
        }
        switcher.characterPrefabs = prefabs;

        // UI
        var canvasGo = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
        var canvas = canvasGo.GetComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        var hint = new GameObject("Hint", typeof(Text));
        hint.transform.SetParent(canvasGo.transform, false);
        var ht = hint.GetComponent<Text>();
        ht.text = "Unity 2022.3 — 1/2/3/4 切换角色 · Space 跳跃 · A/D 移动";
        ht.color = Color.white;
        ht.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        ht.fontSize = 18;
        var hr = hint.GetComponent<RectTransform>();
        hr.anchorMin = new Vector2(0, 1);
        hr.anchorMax = new Vector2(0, 1);
        hr.pivot = new Vector2(0, 1);
        hr.anchoredPosition = new Vector2(20, -20);
        hr.sizeDelta = new Vector2(700, 40);

        string[] labels = { "小黄人", "憨豆先生", "跑酷主角", "怪兽伙伴" };
        for (int i = 0; i < 4; i++)
        {
            int idx = i;
            var btnGo = new GameObject("Btn_" + names[i], typeof(Image), typeof(Button));
            btnGo.transform.SetParent(canvasGo.transform, false);
            var br = btnGo.GetComponent<RectTransform>();
            br.anchorMin = new Vector2(0, 0);
            br.anchorMax = new Vector2(0, 0);
            br.pivot = new Vector2(0, 0);
            br.anchoredPosition = new Vector2(20 + i * 130, 20);
            br.sizeDelta = new Vector2(120, 40);
            btnGo.GetComponent<Image>().color = new Color(0.2f, 0.24f, 0.32f, 0.9f);
            btnGo.GetComponent<Button>().onClick.AddListener(() => switcher.SelectCharacter(idx));
            var labelGo = new GameObject("Label", typeof(Text));
            labelGo.transform.SetParent(btnGo.transform, false);
            var lt = labelGo.GetComponent<Text>();
            lt.text = labels[i];
            lt.color = Color.white;
            lt.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            lt.fontSize = 15;
            lt.alignment = TextAnchor.MiddleCenter;
            var lr = lt.GetComponent<RectTransform>();
            lr.anchorMin = Vector2.zero; lr.anchorMax = Vector2.one; lr.offsetMin = Vector2.zero; lr.offsetMax = Vector2.zero;
        }
        var jumpGo = new GameObject("Btn_Jump", typeof(Image), typeof(Button));
        jumpGo.transform.SetParent(canvasGo.transform, false);
        var jr = jumpGo.GetComponent<RectTransform>();
        jr.anchorMin = new Vector2(1, 0); jr.anchorMax = new Vector2(1, 0); jr.pivot = new Vector2(1, 0);
        jr.anchoredPosition = new Vector2(-20, 20); jr.sizeDelta = new Vector2(120, 40);
        jumpGo.GetComponent<Image>().color = new Color(0.35f, 0.28f, 0.12f, 0.9f);
        jumpGo.GetComponent<Button>().onClick.AddListener(() => switcher.TriggerJump());
        var jl = new GameObject("Label", typeof(Text));
        jl.transform.SetParent(jumpGo.transform, false);
        var jt = jl.GetComponent<Text>();
        jt.text = "跳跃预览"; jt.color = Color.white;
        jt.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); jt.fontSize = 15;
        jt.alignment = TextAnchor.MiddleCenter;
        var jlr = jl.GetComponent<RectTransform>();
        jlr.anchorMin = Vector2.zero; jlr.anchorMax = Vector2.one; jlr.offsetMin = Vector2.zero; jlr.offsetMax = Vector2.zero;

        Directory.CreateDirectory("Assets/Scenes");
        var path = "Assets/Scenes/CharacterShowcase.unity";
        EditorSceneManager.SaveScene(scene, path);
        AssetDatabase.SaveAssets();
        Debug.Log("[BUILD] SCENE_SAVED " + path + " clouds=" + cloudsRoot.childCount + " meteors=" + meteorsRoot.childCount);
    }

    private static void TintCloud(GameObject go, Color tint)
    {
        foreach (var r in go.GetComponentsInChildren<Renderer>(true))
        {
            var src = r.sharedMaterials;
            var dst = new Material[src.Length];
            for (int k = 0; k < src.Length; k++)
            {
                if (src[k] == null) { dst[k] = null; continue; }
                var m = GameObject.Instantiate(src[k]);
                m.name = src[k].name + "_tint";
                if (m.HasProperty("_Color"))
                {
                    var c = m.color;
                    m.color = new Color(c.r * tint.r, c.g * tint.g, c.b * tint.b, c.a);
                }
                if (m.HasProperty("_EmissionColor"))
                {
                    m.EnableKeyword("_EMISSION");
                    m.SetColor("_EmissionColor", tint * 0.28f);
                }
                dst[k] = m;
            }
            r.sharedMaterials = dst;
            r.shadowCastingMode = ShadowCastingMode.Off;
            r.receiveShadows = false;
        }
    }

    private static Mesh CreateOrLoadQuad()
    {
        const string path = "Assets/Background/SkyQuad.asset";
        var existing = AssetDatabase.LoadAssetAtPath<Mesh>(path);
        if (existing != null) return existing;
        var mesh = new Mesh { name = "SkyQuad" };
        mesh.vertices = new[]
        {
            new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f),
            new Vector3(0.5f, 0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f)
        };
        mesh.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) };
        mesh.triangles = new[] { 0, 1, 2, 0, 2, 3 };
        mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh, path);
        return mesh;
    }

    private static Mesh CreateOrLoadHeadMesh()
    {
        const string path = "Assets/Background/MeteorHead.asset";
        var existing = AssetDatabase.LoadAssetAtPath<Mesh>(path);
        if (existing != null) return existing;
        var mesh = new Mesh { name = "MeteorHead" };
        mesh.vertices = new[]
        {
            new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f),
            new Vector3(0.5f, 0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f)
        };
        mesh.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) };
        mesh.triangles = new[] { 0, 1, 2, 0, 2, 3 };
        mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh, path);
        return mesh;
    }
}
