"use client";

import { useSyncExternalStore } from "react";
import english from "./english.json";
import spanish from "./spanish.json";
import german from "./german.json";
import italian from "./italian.json";
import french from "./french.json";
import chineseSimplified from "./chinese-simplified.json";
import chineseTraditional from "./chinese-traditional.json";

export const languages = {
  en: "English",
  ru: "Русский",
  es: "Español",
  de: "Deutsch",
  it: "Italiano",
  fr: "Français",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
};
export type Language = keyof typeof languages;
export function isLanguage(value: string | null): value is Language {
  return value !== null && Object.hasOwn(languages, value);
}
export function matchLanguage(tag: string | null | undefined): Language | null {
  if (!tag) return null;
  const normalized = tag.trim().toLowerCase();
  if (normalized === "zh" || normalized.startsWith("zh-")) {
    return /^zh-(?:hant|tw|hk|mo)(?:-|$)/.test(normalized) ? "zh-TW" : "zh-CN";
  }
  const base = normalized.split("-")[0];
  return isLanguage(base) ? base : null;
}
export const DEFAULT_LANGUAGE: Language = "en";
const preference = "bookworm.language";
const event = "bookworm:language";
let fallback: Language | undefined;

function current(): Language {
  if (typeof window === "undefined") return DEFAULT_LANGUAGE;
  if (fallback) return fallback;
  try {
    const value = localStorage.getItem(preference);
    return isLanguage(value) ? value : matchLanguage(navigator.language) ?? DEFAULT_LANGUAGE;
  }
  catch { return DEFAULT_LANGUAGE; }
}
export function setLanguage(language: Language) {
  try { localStorage.setItem(preference, language); fallback = undefined; }
  catch { fallback = language; }
  window.dispatchEvent(new Event(event));
}
function subscribe(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}
function translator(dictionary: Record<string, string>, singlePage?: string) {
  return (text: string, ...values: (string | number)[]) => {
    const template = Object.hasOwn(dictionary, text) ? dictionary[text] : text;
    if (!values.length) return template;
    if (singlePage && text === "{0} стр." && values[0] === 1) return singlePage;
    return template.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)]));
  };
}
const translators = {
  en: translator(english, "1 page"),
  ru: translator({}),
  es: translator(spanish, "1 página"),
  de: translator(german, "1 Seite"),
  it: translator(italian, "1 pagina"),
  fr: translator(french, "1 page"),
  "zh-CN": translator(chineseSimplified),
  "zh-TW": translator(chineseTraditional),
} satisfies Record<Language, ReturnType<typeof translator>>;
export const translate = (text: string, ...args: (string | number)[]) => translators[current()](text, ...args);

// Cloud errors carry message keys. HTTP errors may include a status instead.
export class ServiceError extends Error {
  constructor(key: unknown, status: number) {
    super(typeof key === "string" && Object.hasOwn(english, key)
      ? translate(key) : translate("Ошибка сервера ({0})", status));
  }
}
export function serviceMessage(error: unknown, fallback: string) {
  if (error instanceof ServiceError) return error.message;
  if (error instanceof Error && Object.hasOwn(english, error.message)) return translate(error.message);
  return translate(fallback);
}

export function useLanguage() {
  const language = useSyncExternalStore(subscribe, current, () => DEFAULT_LANGUAGE);
  return { language, tr: translators[language] };
}
