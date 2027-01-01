"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { version } from "../../package.json";
import { basePath, isStatic } from "@/lib/client/api";
import { useLanguage } from "@/lib/client/i18n";
import { day, due, latestRelease, newer, releases, stableVersion } from "@/lib/client/releases";

const enabled = process.env.NEXT_PUBLIC_BOOKWORM_CHECKS !== "off";
const key = "bookworm.releases.v2:" + basePath;
type State = { auto?: boolean; attempted?: number; checked?: number; tag?: string; skipped?: string };
let memory: State = {};
let busy = false;
let automatic: AbortController | undefined;
let failed = false;
const event = "bookworm:releases";
let sessionOnly = false;
function read(): State {
  if (sessionOnly) return memory;
  try { return JSON.parse(localStorage.getItem(key) || "{}") ?? {}; }
  catch { return {}; }
}
function save(values: State) {
  memory = { ...read(), ...values };
  try { localStorage.setItem(key, JSON.stringify(memory)); }
  catch {
    // A failed write must never silently leave a previous opt-in enabled.
    sessionOnly = true;
    memory.auto = false;
    try { localStorage.removeItem(key); } catch { /* Storage unavailable */ }
  }
  window.dispatchEvent(new Event(event));
}
function subscribe(fn: () => void) {
  window.addEventListener(event, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(event, fn);
    window.removeEventListener("storage", fn);
  };
}
function snapshot() { return JSON.stringify({ ...read(), busy, failed }); }
function useRelease() {
  const raw = useSyncExternalStore(subscribe, enabled ? snapshot : () => "{}", () => "{}");
  return JSON.parse(raw) as State & { busy?: boolean; failed?: boolean };
}

async function check(manual = false) {
  if (!enabled || busy || !navigator.onLine) return;
  const state = read();
  if (!manual && (state.auto !== true || document.hidden || !due(state.attempted ?? 0, Date.now()))) return;
  busy = true;
  const controller = new AbortController();
  if (!manual) automatic = controller;
  failed = false;
  save({ attempted: Date.now(), ...(manual && { skipped: "" }) });
  try {
    const tag = await latestRelease(controller.signal);
    if (!controller.signal.aborted) save({ tag, checked: Date.now() });
  } catch { failed = manual; }
  finally { automatic = undefined; busy = false; window.dispatchEvent(new Event(event)); }
}

export function followReleases() {
  if (!enabled) return;
  let timer: number;
  const schedule = () => {
    clearTimeout(timer);
    const state = read();
    if (state.auto !== true || document.hidden || !navigator.onLine) {
      automatic?.abort();
      return;
    }
    const last = state.attempted ?? 0;
    const now = Date.now();
    if (!busy && due(last, now)) {
      if (navigator.locks) void navigator.locks.request(key, () => check());
      else void check();
    }
    timer = window.setTimeout(schedule, due(last, now) ? day : day - (now - last));
  };
  schedule();
  const events = ["online", "offline", "storage", "visibilitychange", "pageshow", event];
  for (const name of events) window.addEventListener(name, schedule);
  return () => {
    automatic?.abort();
    clearTimeout(timer);
    for (const name of events) window.removeEventListener(name, schedule);
  };
}

async function activeBuild() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return "";
  return new Promise<string>(resolve => {
    const channel = new MessageChannel();
    const finish = (value: string) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    };
    const timer = setTimeout(() => finish(""), 500);
    channel.port1.onmessage = e => finish(typeof e.data === "string" ? e.data : "");
    try { controller.postMessage("BOOKWORM_BUILD", [channel.port2]); }
    catch { finish(""); }
  });
}

export function ReleaseIndicator() {
  const { tr } = useLanguage();
  const { tag, skipped } = useRelease();
  return enabled && tag && skipped !== tag && newer(tag, version) ?
    <span className="absolute right-0 top-0 size-2 rounded-full bg-[#edc77c]" role="img" aria-label={tr("Доступна версия {0}", tag)} /> : null;
}

export function ReleaseSettings({ online, cached }: { online: boolean; cached: boolean }) {
  const { tr, language } = useLanguage();
  const { auto, tag, checked, skipped, busy, failed } = useRelease();
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(id);
  }, [copied]);
  const commit = process.env.NEXT_PUBLIC_BOOKWORM_COMMIT;
  const available = tag && skipped !== tag && newer(tag, version);
  async function copy() {
    const build = await activeBuild();
    const info = ["Bookworm " + version, build && "Offline build: " + build, commit && "Commit: " + commit,
      "Deployment: " + (isStatic ? "Static" : "Next.js"), "Offline: " + (cached ? "Ready" : "Unavailable")].filter(Boolean).join("\n");
    try { await navigator.clipboard.writeText(info); setCopied(true); }
    catch { setFallback(info); }
  }
  return <section className="mt-5 space-y-3 border-t border-white/15 pt-4 text-sm text-white/75">
    <div className="flex items-center justify-between">
      <strong className="text-[#ebd4a1]">Bookworm v{version}</strong>
      <button className="btn-ghost flex items-center gap-2" onClick={copy}>
        {copied ? <Check size={15} /> : <Copy size={15} />}{tr("Скопировать сведения")}
      </button>
    </div>
    {fallback && <pre className="select-all">{fallback}</pre>}
    <details>
      <summary className="cursor-pointer">{tr("Что нового")}</summary>
      <p className="mt-2">{tr("На компьютере можно создать отдельный стол для каждого проекта. Откройте книги рядом, перетащите выделенный текст на стол и нажмите на источник, чтобы вернуться к нужной странице. В блокноте можно оформить текст, нарисовать схему и выгрузить конспект в Markdown. Попробуйте оформление «Утро у окна».")}</p>
    </details>
    {process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE !== "true" && <button className="cursor-pointer underline" onClick={() => window.open(releases, "_blank", "noopener,noreferrer")}>{tr("История версий")} · GitHub ↗</button>}
    {enabled && <>
      <div aria-live="polite" className="space-y-2">
        {available && <div className="space-y-2 rounded-xl bg-white/5 p-3">
          <button className="cursor-pointer text-[#ebd4a1] underline" onClick={() => window.open(releases + "/tag/" + tag, "_blank", "noopener,noreferrer")}>{tr("Доступна версия {0}", tag)} · GitHub ↗</button>
          <p>{tr("Чтобы обновить сервер, обратитесь к его владельцу.")}</p>
          <button className="btn-ghost" onClick={() => save({ skipped: tag })}>{tr("Пропустить версию")}</button>
        </div>}
        {failed ? <p>{tr("Не удалось проверить обновления.")}</p> :
          tag && stableVersion(tag) && !newer(tag, version) && checked && <p>{tr("Новых версий нет")}</p>}
        {!!checked && <p>{tr("Последняя проверка — {0}", new Date(checked).toLocaleString(language))}</p>}
      </div>
      <p className="text-xs">{tr("Проверка обращается к GitHub. При включении — раз в сутки, пока приложение открыто. GitHub видит ваш IP-адрес.")}</p>
      <button className="btn-gold" disabled={!online || busy} onClick={() => void check(true)}>
        {busy ? "…" : tr("Проверить обновления")}
      </button>
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={auto === true} onChange={e => save({ auto: e.target.checked })} />
        {tr("Проверять автоматически")}
      </label>
    </>}
  </section>;
}
