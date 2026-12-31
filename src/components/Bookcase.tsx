"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Check, CheckCheck, FolderInput, LibraryBig, ListChecks, Tags, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { shelfRows } from "@/lib/client/shelves";
import { hashString } from "@/lib/client/textures";
import type { BookMeta } from "@/lib/types";
import type { ShelfScene } from "@/lib/three/ShelfScene";
import Modal from "./Modal";
import "./bookcase.css";

type Names = [string, number][];
type Props = {
  scene: ShelfScene | null;
  books: BookMeta[];
  names: Names;
  scope: string | null;
  selected: string | null;
  onScope: (scope: string | null) => void;
  onRead: (id: string) => void;
  onChoose: (id: string) => void;
  onMove: (ids: string[]) => void;
  onOrganize: (ids: string[]) => void;
};

export function Bookcase({ scene, books, names, scope, selected, onScope, onRead, onChoose, onMove, onOrganize }: Props) {
  const { tr } = useLanguage();
  const stage = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(selected);
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [focused, setFocused] = useState(false);
  const [slots, setSlots] = useState(5);
  useLayoutEffect(() => {
    const viewport = stage.current!;
    if (document.activeElement?.matches(".case-toggle")) viewport.focus({ preventScroll: true });
    const observer = new ResizeObserver(() => {
      setSlots(viewport.clientWidth < viewport.clientHeight ? 3 : 5);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  const rows = useMemo(() => {
    // Display small collections across the three bays without changing saved shelf assignments.
    const size = names.filter(([, n]) => n).length === 1 ? Math.ceil(books.length / 3) : slots;
    return shelfRows(books, Math.max(1, Math.min(slots, size)), names);
  }, [books, names, slots]);
  const position = Math.max(0, rows.findIndex(r => r.books.some(b => b.id === active)));
  const row = rows[position];
  const current = row?.books.find(b => b.id === active) ?? row?.books[0];
  const percent = current?.lastOpenedAt && current.pageCount ? Math.min(100, Math.round(current.lastPage * 100 / current.pageCount)) : 0;
  const start = Math.floor(position / 3) * 3;
  const zoomed = focused && !!current;
  const checked = selection ? books.filter(b => selection.has(b.id)).map(b => b.id) : [];
  const label = (name: string) => name || tr("Основная полка");
  useLayoutEffect(() => {
    if (!scene) return;
    return scene.showBookcase(stage.current!, books);
  }, [scene, books]);

  function focusRow(index: number, id = rows[index]?.books[0]?.id) {
    if (!id) return;
    setActive(id);
    setFocused(true);
    stage.current?.focus({ preventScroll: true });
  }

  function overview() {
    setFocused(false);
    stage.current?.focus({ preventScroll: true });
  }

  function toggle(ids: string[]) {
    const next = new Set(selection);
    const remove = ids.every(id => next.has(id));
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    setSelection(next);
  }

  const page = zoomed ? position : start / 3;
  const count = zoomed ? rows.length : Math.ceil(rows.length / 3);
  const pageName = (i: number) => zoomed ? tr("Ряд {0}", i + 1) : tr("Книжный шкаф") + " " + (i + 1);
  function goTo(i: number) {
    if (zoomed) focusRow(i);
    else setActive(rows[i * 3].books[0].id);
  }

  return <section className="case-view" data-zoomed={zoomed} aria-label={tr("Книжный шкаф")}
    onKeyDown={e => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof HTMLSelectElement && e.key !== "Escape")) return;
      if (e.key === "Escape" && zoomed) overview();
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") focusRow(position + (e.key === "ArrowUp" ? -1 : 1));
      else if (zoomed && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const next = row.books.indexOf(current) + (e.key === "ArrowLeft" ? -1 : 1);
        if (row.books[next]) focusRow(position, row.books[next].id);
      } else if (e.key === "Enter" && e.target === stage.current && current) {
        if (!zoomed) focusRow(position, current.id);
        else if (selection) toggle([current.id]);
        else onChoose(current.id);
      } else return;
      e.preventDefault();
    }}>
    <div className="case-stage" ref={stage} tabIndex={-1} data-focus={zoomed ? position - start : -1}
      onClick={e => { if (zoomed && !(e.target as Element).closest("button")) overview(); }}>
      <div className="case-frame">
        {rows.slice(start, start + 3).map((shelf, slot) => {
          const index = start + slot;
          const here = zoomed && index === position;
          const name = label(shelf.name) + (shelf.count > 1 ? " · " + shelf.number + " / " + shelf.count : "");
          return <div key={index} className="case-row" data-here={here} inert={zoomed && !here}>
            <button className="case-bay" aria-label={tr("Приблизить") + " · " + name}
              hidden={here || !!selection} onClick={() => focusRow(index)}>
              <ZoomIn size={22} />
            </button>
            <div className="case-volumes">
              {shelf.books.map(book => {
                const title = [book.title, book.author].filter(Boolean).join(" · ");
                return <button key={book.id} data-volume={book.id} data-current={here && book === current}
                  aria-label={title} title={title} style={{ height: (87 + hashString(book.title) % 11) + "%" }}
                  onPointerMove={e => { if (here && e.pointerType === "mouse" && current !== book) setActive(book.id); }}
                  onFocus={() => { if (here) setActive(book.id); }}
                  aria-pressed={selection ? selection.has(book.id) : undefined}
                  onClick={() => selection ? toggle([book.id]) : here ? onChoose(book.id) : focusRow(index, book.id)}>
                  {selection && <span>{selection.has(book.id) && <Check size={15} />}</span>}
                </button>;
              })}
            </div>
            <button className="case-plaque" aria-pressed={selection ? shelf.books.every(b => selection.has(b.id)) : undefined}
              onClick={() => selection ? toggle(shelf.books.map(b => b.id)) : here ? overview() : focusRow(index)}>
              {name}
            </button>
          </div>;
        })}
      </div>
      {!books.length && <div className="case-empty">{tr("Ничего не найдено")}</div>}
      {zoomed && <footer className="shelf-actions shelf-buttons">
        <div className="case-info" aria-live="polite">
          <h1>{current.title}</h1>
          <p>{[current.author, tr("{0} стр.", current.pageCount), percent ? tr("прочитано {0}%", percent) : tr("новая")].filter(Boolean).join("  ·  ")}</p>
          {percent > 0 && <div className="shelf-progress"><span style={{ width: percent + "%" }} /></div>}
        </div>
        {selection ? <button className="binding-button" onClick={() => toggle(row.books.map(book => book.id))}>
          <CheckCheck size={18} />{tr("Выбрать ряд")}
        </button> : <button className="binding-button" onClick={() => onRead(current.id)}>
          <BookOpen size={18} />{current.lastOpenedAt ? tr("Продолжить чтение") : tr("Открыть книгу")}
        </button>}
      </footer>}
    </div>
    <div className="case-toolbar" data-selecting={!!selection}>
      {zoomed ? <button className="case-back" onClick={overview} title={tr("Уменьшить") + " (Esc)"}>
        <ZoomOut size={19} />{tr("Весь шкаф")}
      </button> : <>
        <LibraryBig className="case-symbol" size={19} />
        <select aria-label={tr("Выбрать полку")} value={scope === null ? "all" : "s" + scope}
          onChange={e => { onScope(e.target.value === "all" ? null : e.target.value.slice(1)); setSelection(null); setActive(null); }}>
          <option value="all">{tr("Все полки")} · {names.reduce((n, [, count]) => n + count, 0)}</option>
          {names.map(([name, count]) => <option value={"s" + name} key={name}>{label(name)} · {count}</option>)}
        </select>
      </>}
      {count > 1 && <div className="case-navigation">
        <button aria-label={pageName(Math.max(0, page - 1))} disabled={page === 0}
          onClick={() => goTo(page - 1)}><ChevronLeft size={18} /></button>
        <select aria-label={tr("Перейти к ряду")} value={page} onChange={e => goTo(Number(e.target.value))}>
          {Array.from({ length: count }, (_, i) => <option key={i} value={i}>{pageName(i)}</option>)}
        </select>
        <button aria-label={pageName(Math.min(count - 1, page + 1))} disabled={page === count - 1}
          onClick={() => goTo(page + 1)}><ChevronRight size={18} /></button>
      </div>}
      <div className="case-status" aria-live="polite">
        {selection ? tr("Выбрано книг: {0}", checked.length) : !zoomed && rows.length <= 3 ? tr("Нажмите на полку, чтобы приблизить") : null}
      </div>
      {selection ? <>
        <button title={tr("Выбрать все")} aria-label={tr("Выбрать все")} onClick={() => toggle(books.map(b => b.id))}>
          <CheckCheck size={18} />
        </button>
        <button disabled={!checked.length} onClick={() => onOrganize(checked)} aria-label={tr("Коллекции")}>
          <Tags size={17} /><span>{tr("Коллекции")}</span>
        </button>
        <button disabled={!checked.length} onClick={() => onMove(checked)} aria-label={tr("Переместить")}>
          <FolderInput size={18} /> <span>{tr("Переместить")}</span> {checked.length || ""}
        </button>
        <button aria-label={tr("Отмена")} onClick={() => setSelection(null)}><X size={18} /></button>
      </> : <button disabled={!books.length} onClick={() => setSelection(new Set())} aria-label={tr("Выбрать книги")}>
        <ListChecks size={19} /><span>{tr("Выбрать книги")}</span>
      </button>}
    </div>
  </section>;
}

export function MoveDialog({ names, count, busy, error, onClose, onSave }: {
  names: Names; count: number; busy: boolean; error: string;
  onClose: () => void; onSave: (name: string) => void;
}) {
  const { tr } = useLanguage();
  const [value, setValue] = useState("");
  const name = value.trim();
  const match = names.find(([n]) => n.toLocaleLowerCase() === name.toLocaleLowerCase());
  return <Modal title={tr("Переместить на полку")} onClose={() => { if (!busy) onClose(); }}>
    <p className="mb-3 text-sm text-amber-100/75">{tr("Выбрано книг: {0}", count)}</p>
    <fieldset disabled={busy}>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name) onSave(match?.[0] ?? name); }}>
        <input className="field min-w-0" value={value} maxLength={60} placeholder={tr("Название новой полки")}
          aria-label={tr("Название новой полки")} onChange={e => setValue(e.target.value)} />
        <button className="btn-gold disabled:opacity-50" disabled={!name}>{name && match ? tr("Переместить") : tr("Создать")}</button>
      </form>
      <div className="thin-scroll mt-4 max-h-[40dvh] overflow-auto">
        {names.map(([name, n]) => <button key={name} className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-3 text-left hover:bg-white/10"
          onClick={() => onSave(name)}><LibraryBig size={17} /><span className="flex-1 truncate">{name || tr("Основная полка")}</span>
          <span className="text-amber-100/60">{n}</span></button>)}
      </div>
    </fieldset>
    {busy && <p role="status">{tr("Переносим книги…")}</p>}
    {error && <p role="alert" className="mt-3 text-red-200">{error}</p>}
  </Modal>;
}
