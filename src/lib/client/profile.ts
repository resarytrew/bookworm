import { fingerprint } from "./backup";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytes = (text: string) => encoder.encode(text);

function binary(bytes: Uint8Array) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return result;
}

// A device's original seed addresses its encrypted books, sources and outbox.
// Wrap it locally with the replacement credential. Never upload the seed or
// make readers copy large files just to change their sync credentials.
async function binding(scope: string, purpose: "seed" | "pending" | "erase" | "desk") {
  const context = "bookworm.local." + purpose + ".v1.";
  const name = context + await fingerprint(bytes(context + scope));
  const secret = await crypto.subtle.digest("SHA-256", bytes("key/" + context + scope));
  const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const params = (iv: Uint8Array<ArrayBuffer>) => ({ name: "AES-GCM", iv, additionalData: bytes(name) });
  return {
    name,
    async get() {
      const saved = localStorage.getItem(name);
      if (!saved) return null;
      const box = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
      return decoder.decode(await crypto.subtle.decrypt(params(box.slice(0, 12)), key, box.slice(12)));
    },
    async set(value: string) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(params(iv), key, bytes(value));
      localStorage.setItem(name, btoa(binary(iv) + binary(new Uint8Array(encrypted))));
    },
    clear: () => localStorage.removeItem(name),
  };
}

export const pendingErase = (scope: string) => binding(scope, "erase");
export const deskBinding = (scope: string) => binding(scope, "desk");
export const pendingRotation = (scope: string) => binding(scope, "pending");

export async function deviceSeed(scope: string) {
  const saved = await (await binding(scope, "seed")).get();
  return saved ?? scope.slice(scope.indexOf("/") + 1);
}

export async function keepProfile(scope: string, next: string) {
  const target = await binding(scope.slice(0, scope.indexOf("/") + 1) + next, "seed");
  const seed = await deviceSeed(scope);
  const saved = await target.get();
  if (saved && saved !== seed) throw new Error("Код уже используется");
  if (!saved) await target.set(seed);
}
