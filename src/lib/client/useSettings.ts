"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Settings, localSettings, morningDefaults, sanitize, saveLocalSettings } from "./settings";

function mediaPreference(query: string) {
  const subscribe = (notify: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", notify);
    return () => media.removeEventListener("change", notify);
  };
  return [subscribe, () => window.matchMedia(query).matches, () => false] as const;
}
const motion = mediaPreference("(prefers-reduced-motion: reduce)");
const narrowColumn = mediaPreference("(max-width: 480px)");

/** Настройки хранятся локально. */
export function useSettings(id?: string) {
  const key = id && "bookworm.preferences." + id;
  const [overrides, setOverrides] = useState<Partial<Settings>>(() => {
    try { return key ? JSON.parse(localStorage.getItem(key) ?? "{}") : {}; }
    catch { return {}; }
  });
  const [defaults, setSettings] = useState<Settings>(localSettings);
  const update = useCallback((patch: Partial<Settings>) => {
    if ((patch.deskSkin ?? defaults.deskSkin)==="morning") {
      const scene=Object.entries(patch).filter(([k])=>Object.hasOwn(morningDefaults,k));
      if(scene.length){
        patch=Object.fromEntries(Object.entries(patch).filter(([k])=>!Object.hasOwn(morningDefaults,k)));
        setSettings(prev=>{
          const next={...prev,morningScene:{...prev.morningScene,...Object.fromEntries(scene)}};
          try {saveLocalSettings(next);} catch { /* Session only */ }
          return next;
        });
      }
    }
    const { deskSkin, sound, audioEnabled, mix, toolSound, haptics, ambience, volume, ...reading } = patch;
    if (key && Object.keys(reading).length) {
      const next = { ...overrides, ...reading };
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session only */ }
      setOverrides(next);
    }
    const global = Object.fromEntries(Object.entries({ deskSkin, sound, audioEnabled, mix, toolSound, haptics, ambience, volume })
      .filter(([, value]) => value !== undefined));
    if (!Object.keys(global).length) return;
    setSettings((prev) => {
      const next = { ...prev, ...global };
      try { saveLocalSettings(next); } catch { /* Session only */ }
      return next;
    });
  }, [key, overrides,defaults.deskSkin]);

  const reducedMotion = useSyncExternalStore(...motion);
  const narrow = useSyncExternalStore(...narrowColumn);
  const settings = useMemo(() => {
    const lighting=defaults.deskSkin==="morning" ? {...morningDefaults,...defaults.morningScene} : {};
    const result = sanitize({ ...defaults, ...overrides, ...lighting,deskSkin:defaults.deskSkin });
    result.reducedMotion ??= reducedMotion;
    if (narrow && overrides.justify === undefined) result.justify = false;
    return result;
  }, [defaults, overrides, reducedMotion, narrow]);
  return [settings, update] as const;
}
