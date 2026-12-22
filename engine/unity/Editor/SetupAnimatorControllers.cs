using System;
using System.IO;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

public static class SetupAnimatorControllers
{
    public static void Run()
    {
        var names = new[] { "minion", "bean", "runner", "monster" };
        Directory.CreateDirectory("Assets/Characters/Ready");
        foreach (var nm in names)
        {
            var path = "Assets/Characters/" + nm + ".glb";
            var assets = AssetDatabase.LoadAllAssetsAtPath(path);
            GameObject prefab = null;
            AnimationClip idle = null, jump = null;
            foreach (var a in assets)
            {
                if (a is AnimationClip ac)
                {
                    if (ac.name == "Idle") idle = ac;
                    else if (ac.name == "Jump") jump = ac;
                }
                else if (a is GameObject go && go.GetComponent<Animator>() != null) prefab = go;
            }
            if (prefab == null || idle == null || jump == null)
            {
                Debug.LogError("[SETUP] missing assets for " + nm);
                continue;
            }
            var ctrlPath = "Assets/Characters/Ready/" + nm + ".controller";
            var ctrl = AnimatorController.CreateAnimatorControllerAtPath(ctrlPath);
            ctrl.AddParameter("Grounded", AnimatorControllerParameterType.Bool);
            var sm = ctrl.layers[0].stateMachine;
            var stIdle = sm.AddState("Idle", new Vector3(300, 100, 0));
            stIdle.motion = idle;
            var stJump = sm.AddState("Jump", new Vector3(300, 300, 0));
            stJump.motion = jump;
            sm.defaultState = stIdle;
            var tUp = stIdle.AddTransition(stJump);
            tUp.AddCondition(AnimatorConditionMode.IfNot, 0, "Grounded");
            tUp.duration = 0.08f;
            var tDown = stJump.AddTransition(stIdle);
            tDown.AddCondition(AnimatorConditionMode.If, 0, "Grounded");
            tDown.duration = 0.08f;
            EditorUtility.SetDirty(ctrl);

            // Save a ready prefab with the controller assigned
            var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            var anim = instance.GetComponent<Animator>();
            anim.runtimeAnimatorController = ctrl;
            var readyPath = "Assets/Characters/Ready/" + nm + ".prefab";
            PrefabUtility.SaveAsPrefabAsset(instance, readyPath);
            UnityEngine.Object.DestroyImmediate(instance);
            Debug.Log("[SETUP] " + nm + " controller=" + ctrlPath + " prefab=" + readyPath);
        }
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SETUP] DONE");
    }
}
