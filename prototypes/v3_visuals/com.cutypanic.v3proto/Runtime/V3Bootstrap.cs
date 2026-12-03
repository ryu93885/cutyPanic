using UnityEngine;

namespace CutyProto
{
    /// <summary>
    /// 再生（▶）を押したときに、試作を自動で作る。シーンに何かを置く必要はない。
    /// </summary>
    static class V3Bootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void CreateGame()
        {
            if (Object.FindAnyObjectByType<V3Game>() != null) return;
            new GameObject("V3 試作").AddComponent<V3Game>();
        }
    }
}
