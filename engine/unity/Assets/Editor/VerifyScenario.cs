using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class VerifyScenario
{
    public static void Run()
    {
        var scene = EditorSceneManager.OpenScene("Assets/Scenes/CharacterShowcase.unity", OpenSceneMode.Single);
        var switcher = UnityEngine.Object.FindFirstObjectByType<CharacterSwitcher>();
        if (switcher == null)
        {
            Debug.LogError("[SCENARIO] switcher not found");
            return;
        }
        var results = new List<string>();
        bool ok = true;
        for (int i = 0; i < 4; i++)
        {
            switcher.SelectCharacter(i);
            switcher.Step(0.016f);
            var st = switcher.GetState();
            results.Add("{\"action\":\"select\",\"expect\":" + i + ",\"state\":\"" + st + "\"}");
            if (!st.Contains("idx=" + i)) ok = false;
            if (switcher.characterPrefabs[i] == null) ok = false;
        }
        switcher.TriggerJump();
        switcher.Step(0.1f);
        var air = switcher.GetState();
        results.Add("{\"action\":\"jump\",\"state\":\"" + air + "\"}");
        if (switcher.grounded) ok = false;
        for (int k = 0; k < 60; k++) switcher.Step(0.016f);
        var land = switcher.GetState();
        results.Add("{\"action\":\"land\",\"state\":\"" + land + "\"}");
        if (!switcher.grounded) ok = false;
        if (switcher.jumpCount < 1 || switcher.switchCount < 4) ok = false;
        switcher.SetMove(1f);
        switcher.Step(0.2f);
        switcher.SetMove(0f);
        results.Add("{\"action\":\"move\",\"state\":\"" + switcher.GetState() + "\"}");

        // Background assertions: >=10 clouds, >=3 meteors, starfield present, animation advances
        var bg = UnityEngine.Object.FindFirstObjectByType<BackgroundAnimator>();
        var cloudsGo = GameObject.Find("Clouds");
        var meteorsGo = GameObject.Find("Meteors");
        var starfieldGo = GameObject.Find("Starfield");
        if (bg == null || cloudsGo == null || meteorsGo == null || starfieldGo == null
            || starfieldGo.GetComponent<MeshRenderer>() == null)
        {
            ok = false;
            results.Add("{\"action\":\"background\",\"error\":\"missing background root\"}");
        }
        else
        {
            string bg0 = bg.GetBackgroundState();
            bg.Step(0.5f);
            string bg1 = bg.GetBackgroundState();
            results.Add("{\"action\":\"background\",\"before\":\"" + Esc(bg0) + "\",\"after\":\"" + Esc(bg1) + "\"}");
            if (bg.clouds == null || bg.clouds.Length < 10) ok = false;
            if (bg.meteors == null || bg.meteors.Length < 3) ok = false;
            if (bg0 == bg1) ok = false;
            if (cloudsGo.transform.childCount < 10) ok = false;
            if (meteorsGo.transform.childCount < 3) ok = false;
        }

        var outPath = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "scenario_report.json");
        var sb = new StringBuilder();
        sb.Append("{\"pass\":").Append(ok ? "true" : "false").Append(",\"results\":[\n");
        sb.Append(string.Join(",\n", results));
        sb.Append("\n]}");
        File.WriteAllText(outPath, sb.ToString());
        Debug.Log("[SCENARIO] PASS=" + ok + " report=" + outPath);
    }

    private static string Esc(string s)
    {
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"");
    }
}
