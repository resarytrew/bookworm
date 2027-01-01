"use client";

import { LanguageSwitch } from "../Language";
import { useLanguage } from "@/lib/client/i18n";
import { basePath } from "@/lib/client/api";
import { BookOpen, Headphones, Keyboard, LampDesk, Layers, MousePointer2, Play, Type, type LucideIcon, Volume2, VolumeX, X } from "lucide-react";
import { ReactNode, useEffect, useRef, useState } from "react";
import { playFlip, playThud, beginStroke, toolTouch } from "@/lib/client/sound";
import { lightEffects, soundLevel, type SoundChannel, DEFAULT_SETTINGS, FONTS, LIGHTS, PAPERS, ROOMS, Settings } from "@/lib/client/settings";

function Section({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="mb-3 rounded-xl bg-white/5 p-3">
      <h3 className="mb-3 flex items-center gap-2 font-['PT_Serif'] text-base text-[#ebd4a1]">
        <Icon aria-hidden size={17} />{title}
      </h3>
      {children}
    </section>
  );
}

function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([k, label]) => (
        <button
          key={k}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`cursor-pointer rounded-full border px-3 py-1.5 text-[13px] transition ${
            value === k ? "border-[#d8bc7a] bg-[#d8bc7a]/20 text-[#f3d99a]" : "border-white/12 hover:bg-white/8"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider(p: { label: string; value: number; min: number; max: number; step: number; show?: string; onChange: (v: number) => void }) {
  return (
    <label className="mt-3 block text-[13px] text-white/85">
      <span className="flex justify-between">
        {p.label}
        <span className="tabular-nums text-[#ebd4a1]">{p.show ?? p.value}</span>
      </span>
      <input type="range" aria-label={p.label} aria-valuetext={p.show} min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button className="mt-2 flex w-full cursor-pointer items-center justify-between gap-2 py-1 text-left text-[13px] text-white/85 disabled:cursor-default disabled:opacity-60" disabled={disabled} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      {label}
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-[#c4a362]" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-4.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function TypographyControls({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr, language } = useLanguage();
  return (
    <>
      <Chips value={s.font} options={Object.entries(FONTS).map(([k, f]) => [k as Settings["font"], tr(f.name)])} onChange={(font) => update({ font })} />
      <Slider label={tr("Размер шрифта")} min={14} max={34} step={1} value={s.fontSize} show={`${s.fontSize} px`} onChange={(fontSize) => update({ fontSize })} />
      <Slider label={tr("Межстрочный интервал")} min={1.2} max={2.2} step={0.05} value={s.lineHeight} show={s.lineHeight.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} onChange={(lineHeight) => update({ lineHeight })} />
      <Slider label={tr("Ширина колонки")} min={40} max={95} step={1} value={s.measure} show={tr("{0} зн.", s.measure)} onChange={(measure) => update({ measure })} />
      <Toggle label={tr("Выравнивание по ширине")} on={s.justify} onChange={(justify) => update({ justify })} />
    </>
  );
}

export function ScanControls({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  return (
    <div className="mt-3 border-t border-white/10 pt-1">
      <Toggle label={tr("Улучшить сканы")} on={s.scanEnabled} onChange={scanEnabled => update({ scanEnabled })} />
      {s.scanEnabled && <>
        <p className="mt-1 text-xs leading-5 text-white/60">{tr("Для всех страниц этой книги. Исходный файл сохраняется без изменений.")}</p>
        <div className="mt-3 flex items-center justify-between gap-2 text-[13px]">
          <label className="flex items-center gap-2">{tr("Фон скана")}
            <input type="color" className="h-7 w-9 cursor-pointer" value={s.scanBackground || PAPERS[s.paper].paper}
              onChange={e => update({ scanBackground: e.target.value })} />
          </label>
          <button className="cursor-pointer text-[#ebd4a1] underline underline-offset-4 disabled:no-underline" disabled={!s.scanBackground}
            onClick={() => update({ scanBackground: "" })}>{tr("Цвет бумаги")}</button>
        </div>
        <Slider label={tr("Контрастность")} min={.5} max={2} step={.05} value={s.scanContrast}
          show={Math.round(s.scanContrast * 100) + "%"} onChange={scanContrast => update({ scanContrast })} />
        <Toggle label={tr("Сохранять цвета иллюстраций")} on={s.scanColors} onChange={scanColors => update({ scanColors })} />
      </>}
    </div>
  );
}

export function PaperSwatches({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(78px,1fr))] gap-2">
      {Object.entries(PAPERS).map(([k, p]) => (
        <button
          key={k}
          aria-pressed={s.paper === k}
          onClick={() => update({ paper: k as Settings["paper"], scanBackground: "" })}
          className="flex cursor-pointer flex-col text-center text-xs text-white/70 aria-pressed:text-[#f3d99a]"
        >
          <span
            className={`mb-2 flex h-12 w-full items-center justify-center rounded-lg border-2 font-['Old_Standard_TT'] text-lg ${s.paper === k ? "border-transparent ring-2 ring-[#e8c98d] ring-offset-2 ring-offset-[#302d29]" : "border-transparent"}`}
            style={{ background: p.paper, color: p.ink }}
          >
            {tr("Аа")}
          </span>
          {tr(p.name)}
        </button>
      ))}
    </div>
  );
}

const GESTURES = [
  ["↔", "Потяните страницу вбок или нажмите на её внешний край"],
  ["✥", "При увеличении двигайте книгу за свободное место на столе"],
  ["◉", "Клик в центре — скрыть или показать кнопки"],
  ["⤢", "Колесо, щипок или двойной клик — приблизить"],
  ["𝐀", "Для выделения текста выберите маркер или подчёркивание на нижней панели"],
  ["✋", "Коснитесь летящей страницы — и она остановится"],
  ["⚑", "Клик по флажку сбоку — переход к закладке"],
  ["✎", "Повторный клик по инструменту — цвет и толщина"],
];

const KEYS = [
  ["← →", "Листать"],
  ["Esc", "Закрыть"],
  ["H U P G E N V", "Инструменты"],
  ["Ctrl F", "Поиск"],
  ["Ctrl Z", "Отменить; с Shift — вернуть"],
  ["B", "Закладка"],
  ["R", "Вернуться, где были"],
  ["+ − 0", "Масштаб"],
  ["D", "Фокус · одна страница"],
  ["W", "Вписать страницу"],
  ["I", "Скрыть или показать панели"],
  ["↑ ↓", "Прокрутка в фокусе"],
  ["T", "Режим чтения"],
  ["L", "Сменить свет"],
];

export function SoundButton({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const show = () => {
    clearTimeout(hideTimer.current);
    setOpen(true);
  };
  const label = s.audioEnabled ? tr("Отключить все звуки") : tr("Включить все звуки");
  const percent = Math.round(s.volume * 100);
  return (
    <div className="relative flex shrink-0 max-w-[calc(12.5vw-5.5px)]"
      onPointerEnter={e => { if (e.pointerType !== "touch") show(); }}
      onPointerLeave={e => {
        if (e.pointerType !== "touch" && !e.buttons) {
          hideTimer.current = setTimeout(() => setOpen(false), 240);
        }
      }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => {
        if (e.key === " ") e.stopPropagation();
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          button.current?.focus();
          setOpen(false);
        }
      }}>
      <button ref={button} className="icon-btn max-w-full" aria-label={label} data-on={!s.audioEnabled}
        aria-expanded={open} onFocus={e => { if (e.target.matches(":focus-visible")) show(); }}
        onClick={() => update({ audioEnabled: !s.audioEnabled })}>
        {s.audioEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
      </button>
      {open && (
        <div className="absolute -right-1 top-full z-10 w-52 pt-2">
          <label className="glass block rounded-2xl px-4 py-3 text-[13px] text-white">
            <span className="flex justify-between gap-2">
              {tr("Общая громкость")}
              <span className="tabular-nums text-[#e6ca91]">{percent}%</span>
            </span>
            <input type="range" className="mt-1 block h-6 cursor-pointer"
              aria-label={tr("Общая громкость")} aria-valuetext={percent + "%"}
              min={0} max={100} value={percent}
              onChange={e => update({ volume: Number(e.target.value) / 100 })} />
          </label>
        </div>
      )}
    </div>
  );
}

export function SoundControls({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  const channel = (key: SoundChannel, name: string) => {
    const item = s.mix[key] ?? { muted: false, level: 1 };
    const patch = (change: Partial<typeof item>) =>
      update({ mix: { ...s.mix, [key]: { ...item, ...change } } });
    const preview = () => {
      if (key === "flip") playFlip();
      else if (key === "open") playThud();
      else if (key !== "rain" && key !== "fire") {
        if (key === "note") return toolTouch(key);
        const stroke = beginStroke(key);
        stroke?.move(12, 0.55);
        setTimeout(() => stroke?.stop(), 180);
      }
    };
    return (
      <div key={key} className="mt-2 flex items-center gap-1">
        <button className="icon-btn !h-9 !w-9" role="switch" aria-checked={!item.muted}
          aria-label={name} title={name} onClick={() => patch({ muted: !item.muted })}>
          {item.muted ? <VolumeX size={17} className="text-white/50" /> : <Volume2 size={17} className="text-[#e6ca91]" />}
        </button>
        <label className={`flex min-w-0 flex-1 flex-col text-[13px] ${item.muted ? "text-white/50" : ""}`}>
          <span className="flex justify-between gap-1">{name}
            <span className="tabular-nums text-white/60">{Math.round(item.level * 100)}%</span>
          </span>
          <input type="range" aria-label={name} min={0} max={100} value={Math.round(item.level * 100)}
            onChange={e => patch({ level: Number(e.target.value) / 100 })} />
        </label>
        {key !== "rain" && key !== "fire" && (
          <button className="icon-btn !h-9 !w-9" disabled={!soundLevel(s, key)}
            aria-label={tr("Прослушать · {0}", name)} title={tr("Прослушать · {0}", name)} onClick={preview}>
            <Play size={14} />
          </button>
        )}
      </div>
    );
  };
  return (
    <>
      <div className="mb-3 rounded-xl bg-white/5 px-3 pb-3 pt-1">
        <Toggle label={tr("Все звуки")} on={s.audioEnabled} onChange={audioEnabled => update({ audioEnabled })} />
        <Slider label={tr("Общая громкость")} min={0} max={1} step={0.01} value={s.volume}
          show={Math.round(s.volume * 100) + "%"} onChange={volume => update({ volume })} />
      </div>
      <fieldset disabled={!s.audioEnabled} className="min-w-0 disabled:opacity-50">
        <div className="mb-3 rounded-xl bg-white/5 px-3 pb-3 pt-1">
          <Toggle label={tr("Звуки книги")} on={s.sound} onChange={sound => update({ sound })} />
          <fieldset disabled={!s.sound} className="min-w-0 disabled:opacity-50">
            {channel("flip", tr("Перелистывание"))}
            {channel("open", tr("Открытие книги"))}
          </fieldset>
        </div>
        <div className="mb-3 rounded-xl bg-white/5 px-3 pb-3 pt-1">
          <Toggle label={tr("Звук инструментов")} on={s.toolSound} onChange={toolSound => update({ toolSound })} />
          <fieldset disabled={!s.toolSound} className="min-w-0 disabled:opacity-50">
            {channel("highlight", tr("Выделение"))}
            {channel("underline", tr("Подчёркивание"))}
            {channel("pen", tr("Перо"))}
            {channel("pencil", tr("Карандаш"))}
            {channel("eraser", tr("Ластик"))}
            {channel("note", tr("Заметка"))}
          </fieldset>
        </div>
        <Section icon={Headphones} title={tr("Фоновые звуки")}>
          <Chips value={s.ambience} options={[
            ["none", tr("Тишина")], ["rain", tr("Дождь")], ["fire", tr("Камин")],
          ]} onChange={ambience => update({ ambience })} />
          {s.ambience !== "none" && channel(s.ambience, s.ambience === "rain" ? tr("Дождь") : tr("Камин"))}
        </Section>
      </fieldset>
      {typeof navigator !== "undefined" && "vibrate" in navigator && navigator.maxTouchPoints > 0 && (
        <Toggle label={tr("Вибрация при касании")} on={s.haptics} onChange={haptics => update({ haptics })} />
      )}
    </>
  );
}

export function DeskSkinPicker({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  const skins = [
    ["classic", tr("Классика"), "walnut.png"],
    ["morning", tr("Утро у окна"), "morning.webp"],
  ] as const;
  return <Section title={tr("Оформление стола")} icon={Layers}>
    <div className="grid grid-cols-2 gap-2">
      {skins.map(([skin, label, image]) => (
        <button key={skin} type="button" aria-pressed={s.deskSkin === skin} onClick={() => update({ deskSkin: skin })}
          className="flex cursor-pointer flex-col overflow-hidden rounded-xl border border-white/15 text-[13px] hover:bg-white/10 aria-pressed:border-[#ebcd89] aria-pressed:bg-[#e4bf72]/15 aria-pressed:text-[#ffe8b7]">
          <span className="h-14 w-full bg-cover bg-top" style={{ backgroundImage: `url("${basePath}/${image}")` }} />
          <span className="m-auto px-1 py-1.5">{label}</span>
        </button>
      ))}
    </div>
  </Section>;
}

export default function SettingsPanel({
  s,
  update,
  onClose,
}: {
  s: Settings;
  update: (p: Partial<Settings>) => void;
  onClose: () => void;
}) {
  const { tr, language } = useLanguage();
  const groups = [
    ["scene", tr("Свет и стол")],
    ["reading", tr("Чтение")],
    ["audio", tr("Звук")],
    ["help", tr("Справка")],
  ] as const;
  const [tab, setTab] = useState<(typeof groups)[number][0]>("scene");
  return (
    <aside aria-label={tr("Настройки")} className="glass slidein absolute bottom-3 right-3 top-3 z-30 flex w-[min(340px,calc(100vw-24px))] flex-col rounded-3xl"
      onKeyDown={e => {
        if (e.key === "Escape" && e.target instanceof HTMLInputElement && e.target.type === "range") {
          e.stopPropagation();
          onClose();
        }
      }}>
      <div className="flex items-center gap-2 pl-4 pr-2 pt-2">
        <h2 className="mr-auto font-['PT_Serif'] text-lg">{tr("Настройки")}</h2>
        <LanguageSwitch />
        <button className="icon-btn" onClick={onClose} aria-label={tr("Закрыть")}>
          <X size={20} />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-3">
        {groups.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className="cursor-pointer rounded-full px-2 py-1.5 text-[13px] text-white/65 transition-colors hover:bg-white/8 aria-pressed:bg-white/15 aria-pressed:text-white"
          >
            {label}
          </button>
        ))}
      </div>
      <div key={tab} className="thin-scroll flex-1 overflow-y-auto overscroll-contain px-3 pb-1">
        {tab === "scene" ? (
          <>
            <DeskSkinPicker s={s} update={update} />
            <Section icon={LampDesk} title={tr("Освещение")}>
              <Chips value={s.light} options={Object.entries(LIGHTS).map(([k, l]) => [k as Settings["light"], tr(l.name)])} onChange={(light) => update({ light })} />
              <Slider label={tr("Яркость")} min={0.35} max={1.6} step={0.05} value={s.brightness} show={`${Math.round(s.brightness * 100)}%`} onChange={(brightness) => update({ brightness })} />
              <Slider label={tr("Теплота")} min={-1} max={1} step={0.05} value={s.warmth} show={s.warmth > 0.02 ? tr("теплее") : s.warmth < -0.02 ? tr("холоднее") : tr("нейтрально")} onChange={(warmth) => update({ warmth })} />
              <Toggle label={tr("Лампа следует за курсором")} on={lightEffects(s).follow} disabled={s.light === "even"} onChange={(followLamp) => update({ followLamp })} />
              <Toggle label={tr("Мерцание")} on={!!lightEffects(s).flicker} disabled={s.reducedMotion || !LIGHTS[s.light].flicker} onChange={(flickering) => update({ flickering })} />
              <p className="text-xs text-white/65">{tr("Мерцание доступно для свечи и камина, когда выключено «Меньше движения».")}</p>
            </Section>
            <Section icon={Layers} title={tr("Стол")}>
              {s.deskSkin === "classic" &&
                <Chips value={s.room} options={Object.entries(ROOMS).map(([k, r]) => [k as Settings["room"], tr(r.name)])} onChange={(room) => update({ room })} />}
              <Slider label={tr("Наклон книги")} min={0} max={38} step={1} value={s.tilt} show={`${s.tilt}°`} onChange={(tilt) => update({ tilt })} />
              <Slider label={tr("Изгиб страниц")} min={0} max={1} step={0.05} value={s.pageCurl} show={`${Math.round(s.pageCurl * 100)}%`} onChange={(pageCurl) => update({ pageCurl })} />
              <Toggle label={tr("Меньше движения")} on={!!s.reducedMotion} onChange={reducedMotion => update({ reducedMotion })} />
              {s.reducedMotion
                ? <p className="text-xs text-white/65">{tr("Мгновенное перелистывание")}</p>
                : <Slider label={tr("Скорость перелистывания")} min={0.5} max={2} step={0.1} value={s.flipSpeed} show={`×${s.flipSpeed.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`} onChange={(flipSpeed) => update({ flipSpeed })} />}
            </Section>
          </>
        ) : tab === "reading" ? (
          <>
            <Section icon={Type} title={tr("Текст на страницах книги")}>
              <Slider label={tr("Чёткость текста")} min={0} max={1} step={.05} value={s.textSharpness}
                show={Math.round(s.textSharpness * 100) + "%"} onChange={textSharpness => update({ textSharpness })} />
              <Slider label={tr("Контрастность текста")} min={.5} max={1.75} step={.05} value={s.textContrast}
                show={Math.round(s.textContrast * 100) + "%"} onChange={textContrast => update({ textContrast })} />
              <button className="mt-2 cursor-pointer text-[13px] text-[#ebd4a1] underline underline-offset-4 disabled:cursor-default disabled:opacity-50"
                disabled={s.textSharpness === DEFAULT_SETTINGS.textSharpness && s.textContrast === DEFAULT_SETTINGS.textContrast}
                onClick={() => update({ textSharpness: DEFAULT_SETTINGS.textSharpness, textContrast: DEFAULT_SETTINGS.textContrast })}>
                {tr("Сбросить")}
              </button>
            </Section>
            <Section icon={BookOpen} title={tr("Бумага")}>
              <PaperSwatches s={s} update={update} />
              <ScanControls s={s} update={update} />
            </Section>
            <Section icon={Type} title={tr("Шрифт режима чтения")}>
              <TypographyControls s={s} update={update} />
            </Section>
          </>
        ) : tab === "audio" ? (
          <SoundControls s={s} update={update} />
        ) : (
          <>
            <Section icon={MousePointer2} title={tr("Жесты и мышь")}>
              <ul className="space-y-3">
                {GESTURES.map(([icon, text]) => (
                  <li key={tr(text)} className="flex items-center gap-3 text-[13px]">
                    <span className="flex h-9 w-14 flex-none items-center justify-center rounded-md border border-white/25 text-base">{icon}</span>
                    {tr(text)}
                  </li>
                ))}
              </ul>
            </Section>
            <Section icon={Keyboard} title={tr("Клавиши")}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
                {KEYS.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[#ebd4a1]">{k}</dt>
                    <dd>{tr(v)}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          </>
        )}
      </div>
    </aside>
  );
}
