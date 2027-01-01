export const PAPERS = {
  cream: { name: "Слоновая кость", paper: "#f6edda", ink: "#231c14", dark: false, age: 0.4 },
  vintage: { name: "Старинная", paper: "#d6b98c", ink: "#2a1d10", dark: false, age: 1 },
  white: { name: "Белая", paper: "#f7f5f0", ink: "#111111", dark: false, age: 0.08 },
  sage: { name: "Шалфей", paper: "#d5ddc8", ink: "#1d261c", dark: false, age: 0.2 },
  rose: { name: "Пудровая", paper: "#efd9d2", ink: "#2c1c1c", dark: false, age: 0.2 },
  slate: { name: "Графит", paper: "#2b2a28", ink: "#d8cfbd", dark: true, age: 0.15 },
  night: { name: "Ночь", paper: "#10131a", ink: "#aab4c4", dark: true, age: 0 },
} as const;

export const LIGHTS = {
  day: { name: "День у окна", ambient: "#dfe8ff", ambientI: 1.9, key: "#fff6e8", keyI: 1.55, pos: [-2.2, 1.2, 3], spot: 1.35, flicker: 0 },
  lamp: { name: "Настольная лампа", ambient: "#b7bdc9", ambientI: 1.12, key: "#ffe6c4", keyI: 2.92, pos: [0, 0.65, 2.9], spot: 1.24, flicker: 0 },
  even: { name: "Равномерное", ambient: "#ffffff", ambientI: 2.55, key: "#fffaf2", keyI: 0.72, pos: [0, 0, 4], spot: 1.4, flicker: 0 },
  candle: { name: "Свеча", ambient: "#ada1a0", ambientI: 0.92, key: "#ffbd78", keyI: 3.35, pos: [1.5, 0.5, 1.4], spot: 0.9, flicker: 1 },
  fire: { name: "У камина", ambient: "#bb9d94", ambientI: 0.98, key: "#ffa568", keyI: 3.4, pos: [2.4, -0.8, 1.6], spot: 1.2, flicker: 0.6 },
  moon: { name: "Лунная ночь", ambient: "#9aacc8", ambientI: 0.95, key: "#b1cffc", keyI: 2.1, pos: [-2, 1.6, 2.2], spot: 1.1, flicker: 0 },
} as const;

export const ROOMS = {
  dark: { name: "Темнота", bg: "#000000" },
  walnut: { name: "Тёмный орех", bg: "#130d0a" },
  oak: { name: "Дубовый стол", bg: "#160d07" },
  felt: { name: "Зелёное сукно", bg: "#07130e" },
  leather: { name: "Кожаный бювар", bg: "#140807" },
} as const;

export const FONTS = {
  literata: { name: "Literata", css: "'Literata', Georgia, serif" },
  ptserif: { name: "PT Serif", css: "'PT Serif', Georgia, serif" },
  oldstandard: { name: "Old Standard", css: "'Old Standard TT', 'Times New Roman', serif" },
  playfair: { name: "Playfair", css: "'Playfair Display', Georgia, serif" },
  ptsans: { name: "PT Sans", css: "'PT Sans', Arial, sans-serif" },
  caveat: { name: "Рукописный", css: "'Caveat', cursive" },
} as const;

export const SOUND_CHANNELS = ["flip", "open", "highlight", "underline", "pen", "pencil", "eraser", "note", "rain", "fire"] as const;
export type SoundChannel = typeof SOUND_CHANNELS[number];
export type SoundMix = Partial<Record<SoundChannel, { muted: boolean; level: number }>>;

// The desk has its own daylight and lens. Keep the reader's per-book
// preferences intact when changing between the two desks.
export const morningDefaults = {
  light:"lamp" as keyof typeof LIGHTS, brightness:.97, warmth:0, followLamp:false,
  tilt:18, pageCurl:1, room:"walnut" as keyof typeof ROOMS
};

export interface Settings {
  deskSkin: "classic" | "morning";
  morningScene?: Partial<typeof morningDefaults>;
  textSharpness: number;
  textContrast: number;
  scanEnabled: boolean;
  scanContrast: number;
  scanBackground: string;
  scanColors: boolean;
  paper: keyof typeof PAPERS;
  light: keyof typeof LIGHTS;
  room: keyof typeof ROOMS;
  brightness: number;
  warmth: number;
  followLamp: boolean;
  flickering: boolean;
  tilt: number;
  pageCurl: number;
  sound: boolean;
  audioEnabled: boolean;
  mix: SoundMix;
  toolSound: boolean;
  haptics: boolean;
  ambience: "none" | "rain" | "fire";
  volume: number;
  flipSpeed: number;
  reducedMotion?: boolean;
  font: keyof typeof FONTS;
  fontSize: number;
  lineHeight: number;
  measure: number;
  justify: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  deskSkin: "classic",
  textSharpness: .35,
  textContrast: 1.1,
  scanEnabled: false,
  scanContrast: 1.2,
  scanBackground: "",
  scanColors: true,
  paper: "cream",
  light: "lamp",
  room: "walnut",
  brightness: 1,
  warmth: 0,
  followLamp: false,
  flickering: true,
  tilt: 16,
  pageCurl: 1,
  sound: true,
  audioEnabled: true,
  mix: {},
  toolSound: true,
  haptics: true,
  ambience: "none",
  volume: 0.5,
  flipSpeed: 1,
  font: "literata",
  fontSize: 20,
  lineHeight: 1.65,
  measure: 68,
  justify: true,
};

const LOCAL = "folio.settings";

export function lightEffects(s: Settings) {
  return {
    follow: s.light !== "even" && s.followLamp,
    flicker: s.reducedMotion || !s.flickering ? 0 : LIGHTS[s.light].flicker,
  };
}

export function soundLevel(s: Settings, channel: SoundChannel) {
  if (!s.audioEnabled || s.mix[channel]?.muted) return 0;
  if (channel === "rain" || channel === "fire") {
    if (s.ambience !== channel) return 0;
  } else if (channel === "flip" || channel === "open") {
    if (!s.sound) return 0;
  } else if (!s.toolSound) return 0;
  return s.volume * (s.mix[channel]?.level ?? 1);
}

function level(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}

export function sanitize(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  if (s.deskSkin !== "morning") s.deskSkin = "classic";
  if (s.morningScene) {
    const m=s.morningScene;
    const range=(value:number|undefined,min:number,max:number,fallback:number)=>
      typeof value==="number" && Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : fallback;
    s.morningScene={
      light:m.light && Object.hasOwn(LIGHTS,m.light)?m.light:morningDefaults.light,
      room:m.room && Object.hasOwn(ROOMS,m.room)?m.room:morningDefaults.room,
      brightness:range(m.brightness,.35,1.6,morningDefaults.brightness),
      warmth:range(m.warmth,-1,1,0), followLamp:m.followLamp===true,
      tilt:range(m.tilt,0,38,morningDefaults.tilt), pageCurl:level(m.pageCurl??1,1)
    };
  }
  s.textSharpness = level(s.textSharpness, DEFAULT_SETTINGS.textSharpness);
  s.textContrast = Number.isFinite(s.textContrast) ? Math.max(.5, Math.min(1.75, s.textContrast)) : DEFAULT_SETTINGS.textContrast;
  s.scanEnabled = s.scanEnabled === true;
  s.scanColors = s.scanColors !== false;
  s.scanContrast = Number.isFinite(s.scanContrast) ? Math.max(.5, Math.min(2, s.scanContrast)) : DEFAULT_SETTINGS.scanContrast;
  if (typeof s.scanBackground !== "string" || !/^#[a-f0-9]{6}$/i.test(s.scanBackground)) s.scanBackground = "";
  if (typeof s.reducedMotion !== "boolean") delete s.reducedMotion;
  s.followLamp = s.followLamp === true;
  if (typeof s.flickering !== "boolean") s.flickering = DEFAULT_SETTINGS.flickering;
  if (raw?.toolSound === undefined) s.toolSound = s.sound;
  s.audioEnabled = raw?.audioEnabled !== false;
  s.volume = level(s.volume, DEFAULT_SETTINGS.volume);
  s.pageCurl = level(s.pageCurl, DEFAULT_SETTINGS.pageCurl);
  if (s.ambience !== "rain" && s.ambience !== "fire") s.ambience = "none";
  s.mix = {};
  for (const key of SOUND_CHANNELS) {
    const item = raw?.mix?.[key];
    if (item) s.mix[key] = { muted: item.muted === true, level: level(item.level, 1) };
  }
  if (!(s.paper in PAPERS)) s.paper = DEFAULT_SETTINGS.paper;
  if (!(s.light in LIGHTS)) s.light = DEFAULT_SETTINGS.light;
  if (!(s.room in ROOMS)) s.room = DEFAULT_SETTINGS.room;
  if (!(s.font in FONTS)) s.font = DEFAULT_SETTINGS.font;
  return s;
}

export function localSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL) ?? "null");
    // Older audio saves included the old lamp default. Explicit book preferences apply later.
    if (saved?.followLamp === true && saved.flickering === undefined) saved.followLamp = false;
    return sanitize(saved);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const saveLocalSettings = (s: Settings) => localStorage.setItem(LOCAL, JSON.stringify(s));
