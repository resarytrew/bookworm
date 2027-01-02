import { deskBinding } from "./profile";
import { deviceScope, libraryScope, remoteLibrary } from "./storage";
import { stack, volumes, decodeDesks, mapDesks, mapCitations, type DeskCollection } from "./deskState";

export const deskEnabled = process.env.NEXT_PUBLIC_BOOKWORM_DESK !== "off";

export function deskPath(id?: string, page?: number) {
  const prefix = process.env.NEXT_PUBLIC_BOOKWORM_STATIC === "true" ? "/read/" : "/read";
  const query = new URLSearchParams({ desk: "1" });
  if (id) query.set("id", id);
  return prefix + "?" + query + (page ? "#deskpage=" + page : "");
}

function browserStore() {
  const name = process.env.NEXT_PUBLIC_BOOKWORM_GPU_TEST === "1" ? "bookworm.desk.v1.mac-test" : "bookworm.desk.v1.browser";
  return {
    name, get: async () => localStorage.getItem(name),
    set: async (value: string) => localStorage.setItem(name, value),
    clear: () => localStorage.removeItem(name),
  };
}

export async function deskStore() {
  const scope = libraryScope();
  const store = remoteLibrary() ? await deskBinding(await deviceScope(scope)) : browserStore();
  const current = () => scope === libraryScope();
  function checkScope() {
    if (!current()) throw Error("Library changed");
  }
  return {
    name: store.name, current,
    async read(): Promise<DeskCollection | null> {
      const raw = await store.get();
      checkScope();
      if (raw === null) return null;
      return decodeDesks(JSON.parse(raw));
    },
    async write(state: DeskCollection) {
      checkScope();
      await store.set(JSON.stringify(decodeDesks(state)));
    },
    clear() { checkScope(); store.clear(); },
  };
}

export async function forgetDeskBook(id: string, hash?: string|null) {
  const store = await deskStore();
  const data = await store.read();
  if (!data) return;
  let changed = false;
  const next = mapDesks(data, state => {
    const remaining = volumes(state).filter(v => v.id !== id);
    if (remaining.length !== volumes(state).length) changed = true;
    return mapCitations(stack(state, remaining), c => {
      if (c.bookId !== id || !hash || c.sourceHash) return c;
      changed = true;
      return {...c,sourceHash:hash};
    });
  });
  if (changed) await store.write(next);
}
