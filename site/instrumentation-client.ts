// Project Pages share an origin. Install the preview namespace before hydration,
// including enumeration used by backup cleanup and native cross-tab events.
if (process.env.NEXT_PUBLIC_BOOKWORM_GPU_TEST === "1") {
  const prefix = "mac-test:";
  for (const name of ["localStorage", "sessionStorage"] as const) {
    const raw = window[name];
    const keys = () => Object.keys(raw).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
    const scoped = new Proxy({
      get length() { return keys().length; },
      key: (i: number) => keys()[i] ?? null,
      getItem: (k: string) => raw.getItem(prefix + k),
      setItem: (k: string, value: string) => raw.setItem(prefix + k, value),
      removeItem: (k: string) => raw.removeItem(prefix + k),
      clear: () => keys().forEach(k => raw.removeItem(prefix + k)),
    }, {
      ownKeys: keys,
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    });
    Object.defineProperty(window, name, { value: scoped });
  }
  window.addEventListener("storage", event => {
    if (!event.key?.startsWith(prefix)) event.stopImmediatePropagation();
    else Object.defineProperty(event, "key", { value: event.key.slice(prefix.length) });
  }, true);

  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (name, version) => open(prefix + name, version);
}
