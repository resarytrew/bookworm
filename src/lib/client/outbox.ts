import type { WriteAction } from "./conflicts";
import type { Annotation } from "../types";

export type Edit = { key: string; value: Annotation | null | number; at?: string; bases?: string[]; restore?: boolean };
export type Journal = {
  durable?: boolean;
  put: (edit: Edit) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

// A reader may unmount while its last page or annotation is still being saved.
let unsettled = 0;
export const hasPendingEdits = () => unsettled > 0;

// Serialize writes per record. A newer edit always supersedes a failed one.
export class Outbox {
  onSettled?: (edit: Edit, result?: WriteAction) => void;
  pending = new Map<string, Edit>();
  private running = new Map<string, Promise<void>>();
  private failed = new Set<string>();
  private journal: Journal;
  private send: (edit: Edit) => Promise<WriteAction | undefined>;
  private changed: (failed: boolean, unsafe: boolean) => void;
  private writing = new Set<string>();
  get unsafe() { return this.writing.size > 0; }
  private disk = new Map<string, Promise<void>>();
  revision = 0;

  private canSend: () => boolean;
  constructor(journal: Journal, send: (edit: Edit) => Promise<WriteAction | undefined>, changed: (failed: boolean, unsafe: boolean) => void,
    canSend: () => boolean = () => true) {
    this.journal = journal;
    this.send = send;
    this.changed = changed;
    this.canSend = canSend;
  }

  // Disk writes must not wait for a slow or offline network request.
  private write(key: string, fn: () => Promise<void>) {
    const task = (this.disk.get(key) ?? Promise.resolve()).then(fn).catch(() => {
      this.failed.add(key);
      this.changed(true, this.unsafe);
    });
    this.disk.set(key, task);
    return task;
  }

  add(edit: Edit, fromDisk = false) {
    this.revision++;
    const previous = this.pending.get(edit.key);
    // Only chain revisions actually derived from the pending value.
    const prior = previous?.value;
    if (prior && typeof prior !== "number" && edit.bases?.includes(prior.revision ?? prior.updatedAt ?? prior.createdAt)) {
      edit.bases = [...new Set([...(previous?.bases ?? []), ...edit.bases])];
      if (previous?.restore && edit.value && typeof edit.value !== "number" && !edit.value.deletedAt) edit.restore = true;
    }
    this.pending.set(edit.key, edit);
    if (!fromDisk) {
      if (!this.writing.has(edit.key)) unsettled++;
      this.writing.add(edit.key);
      this.write(edit.key, async () => {
        await this.journal.put(edit);
        if (this.pending.get(edit.key) === edit && this.journal.durable !== false && this.writing.delete(edit.key)) unsettled--;
      });
    }
    void this.flush(edit.key);
  }

  retry = async () => {
    // A manual retry can coincide with the online event or the retry timer.
    // Wait for the same writes instead of reporting completion immediately.
    await Promise.all(Array.from(this.pending.keys(), key => this.flush(key)));
    return this.failed.size === 0 && this.pending.size === 0;
  };

  private flush(key: string) {
    const active = this.running.get(key);
    if (active) return active;
    const task = this.drain(key);
    this.running.set(key, task);
    return task;
  }

  private async drain(key: string) {
    try {
      while (this.pending.has(key)) {
        await this.disk.get(key);
        const edit = this.pending.get(key)!;
        // Keep the durable journal for a future opt-in. Pausing is not a failed write.
        if (!this.canSend()) {
          if (!this.writing.has(key) && this.failed.delete(key)) this.changed(this.failed.size > 0, this.unsafe);
          return;
        }
        let result: WriteAction | undefined;
        try {
          result = await this.send(edit);
        } catch {
          if (this.pending.get(key) !== edit) continue;
          this.failed.add(key);
          this.changed(true, this.unsafe);
          return;
        }
        if (this.pending.get(key) !== edit) continue;
        this.failed.delete(key);
        await this.write(key, () => this.journal.remove(key));
        if (this.pending.get(key) !== edit) continue;
        if (this.failed.has(key)) return;
        this.disk.delete(key);
        if (this.writing.delete(key)) unsettled--;
        this.pending.delete(key);
        this.revision++;
        this.changed(this.failed.size > 0, this.unsafe);
        this.onSettled?.(edit, result);
      }
    } finally {
      this.running.delete(key);
    }
  }
}

export function overlay(remote: Annotation[], edits: Iterable<Edit>) {
  const merged = new Map(remote.map(a => [a.id, a]));
  for (const { key, value } of edits) {
    if (value === null) merged.delete(key);
    else if (typeof value !== "number") merged.set(key, value);
  }
  return [...merged.values()];
}
