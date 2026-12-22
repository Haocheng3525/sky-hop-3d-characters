using System;
using UnityEngine;

/// <summary>
/// CharacterShowcase runtime controller — 1/2/3/4 or UI buttons switch characters,
/// Space jumps, A/D moves. Drives Animator bool "Grounded" from the generated
/// Idle/Jump controllers (see SetupAnimatorControllers.cs).
/// </summary>
public class CharacterSwitcher : MonoBehaviour
{
    public GameObject[] characterPrefabs;
    public Transform spawnPoint;
    public int selectedIndex = 0;
    public int switchCount = 0;
    public int jumpCount = 0;
    public bool grounded = true;
    public float moveX = 0f;

    private GameObject current;
    private Animator currentAnimator;
    private float vy = 0f;

    public void SelectCharacter(int index)
    {
        if (characterPrefabs == null || index < 0 || index >= characterPrefabs.Length) return;
        if (current != null) Destroy(current);
        var pos = spawnPoint != null ? spawnPoint.position : Vector3.zero;
        current = Instantiate(characterPrefabs[index], pos, Quaternion.identity);
        currentAnimator = current.GetComponentInChildren<Animator>(true);
        selectedIndex = index;
        switchCount++;
        grounded = true;
        vy = 0f;
        SetGrounded(true);
    }

    public void TriggerJump()
    {
        if (!grounded) return;
        grounded = false;
        vy = 3.2f;
        jumpCount++;
        SetGrounded(false);
    }

    public void SetMove(float dir)
    {
        moveX = Mathf.Clamp(dir, -1f, 1f);
    }

    public void SetGrounded(bool value)
    {
        grounded = value;
        if (currentAnimator != null)
        {
            // SetBool is a no-op when the controller has no such parameter.
            currentAnimator.SetBool("Grounded", value);
        }
    }

    public void Step(float dt)
    {
        if (current == null) return;
        if (Mathf.Abs(moveX) > 0.001f)
        {
            current.transform.position += Vector3.right * moveX * 2f * dt;
            current.transform.rotation = Quaternion.Euler(0, moveX < 0 ? 180f : 0f, 0);
        }
        if (!grounded)
        {
            var p = current.transform.position;
            p.y += vy * dt;
            vy -= 9.8f * dt;
            if (p.y <= 0f)
            {
                p.y = 0f;
                grounded = true;
                SetGrounded(true);
            }
            current.transform.position = p;
        }
    }

    void Start()
    {
        SelectCharacter(0);
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Alpha1)) SelectCharacter(0);
        if (Input.GetKeyDown(KeyCode.Alpha2)) SelectCharacter(1);
        if (Input.GetKeyDown(KeyCode.Alpha3)) SelectCharacter(2);
        if (Input.GetKeyDown(KeyCode.Alpha4)) SelectCharacter(3);
        if (Input.GetKeyDown(KeyCode.Space)) TriggerJump();
        float dir = 0f;
        if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) dir -= 1f;
        if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) dir += 1f;
        SetMove(dir);
        Step(Time.deltaTime);
    }

    public string GetState()
    {
        var anim = currentAnimator != null && currentAnimator.runtimeAnimatorController != null
            ? currentAnimator.GetCurrentAnimatorStateInfo(0).fullPathHash : 0;
        return string.Format("idx={0} switches={1} jumps={2} grounded={3} y={4:F3} state={5}",
            selectedIndex, switchCount, jumpCount, grounded,
            current != null ? current.transform.position.y : -1f, anim);
    }
}
