using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

public static class BuildShowcaseScene
{
    public static void Run()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        // Camera
        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.08f, 0.09f, 0.14f, 1f);
        cam.fieldOfView = 45f;
        cam.transform.position = new Vector3(0f, 1.05f, 3.2f);
        cam.transform.LookAt(new Vector3(0f, 0.5f, 0f));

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
        Debug.Log("[BUILD] SCENE_SAVED " + path);
    }
}
