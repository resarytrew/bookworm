// Build-time substitutions in offline-build.mjs. Cache only public files on the allowlist.
const version = "BUILD_ID";
const assets = ["ASSETS"];
const privateBuild = "PRIVATE_EDITION" === "true";
function network(req) {
  if (!privateBuild) return fetch(req);
  if (new URL(req.url).origin !== self.location.origin) return Promise.reject(new Error("External request"));
  return fetch(req, { redirect: "error", referrerPolicy: "no-referrer" });
}
const scope = self.registration.scope;
const prefix = "bookworm-shell:" + scope + ":";
const nameForBuild = prefix + version;
const urls = new Set(assets.map(path => new URL(path, scope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(nameForBuild);
    // Limit simultaneous requests for PDF fonts and character maps.
    const pending = [...urls];
    try {
      while (pending.length) {
        // Never follow an asset redirect to a third party or cache a login redirect.
        await cache.addAll(pending.splice(0, 16).map(url => new Request(url, {
          cache: "reload", mode: "same-origin", redirect: "error", referrerPolicy: "no-referrer",
        })));
      }
    } catch (error) {
      await caches.delete(nameForBuild);
      throw error;
    }
  })());
});

self.addEventListener("message", event => {
  if (event.data === "BOOKWORM_BUILD") return event.ports[0]?.postMessage(version);
  if (!["BOOKWORM_ACTIVATE", "BOOKWORM_ALONE"].includes(event.data) || !event.ports[0]) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const others = windows.some(client => client.url.startsWith(scope) && client.id !== event.source?.id);
    if (others) return event.ports[0].postMessage("busy");
    if (event.source?.url?.split(/[?#]/)[0] !== scope) {
      return event.ports[0].postMessage("cancel");
    }
    if (event.data === "BOOKWORM_ALONE") return event.ports[0].postMessage("alone");
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // Keep one generation for old lazy chunks during a deployment.
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== nameForBuild);
    for (const key of old.slice(0, -1)) await caches.delete(key);
    if (old.length) {
      const previous = await caches.open(old.at(-1));
      const stale = (await previous.keys()).filter(req => !req.url.startsWith(scope + "_next/static/") || urls.has(req.url));
      await Promise.all(stale.map(req => previous.delete(req)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(scope) || req.headers.has("rsc")) return;
  const url = new URL(req.url);
  url.search = "";
  url.hash = "";
  const path = url.href.slice(scope.length);
  const navigation = req.mode === "navigate";
  // Install the English voice pack only when the reader requests it.
  if (/^tts\/v1\/(worker\.mjs|ort\.wasm\.min\.mjs|ort-wasm-simd-threaded\.(mjs|wasm)|model\.(json|onnx)|lexicon\.tsv)$/.test(path)) {
    event.respondWith((async () => {
      const cache = await caches.open(nameForBuild);
      const hit = await cache.match(url.href, { ignoreVary: true });
      if (hit) return hit;
      const response = await network(req);
      if (!response.ok || response.redirected) return response;
      // Materialize the model before writing. Cloning a large streaming body
      // while awaiting Cache.put can leave one branch of the tee unread.
      const bytes = await response.arrayBuffer();
      const headers = new Headers(response.headers);
      headers.delete("content-encoding");
      headers.delete("content-length");
      try {
        await cache.put(url.href, new Response(bytes, { headers }));
      } catch {
        // Continue online. The reader checks the complete pack before showing offline readiness.
        headers.set("X-Bookworm-Cache", "failed");
      }
      return new Response(bytes, { headers });
    })());
    return;
  }
  if (!urls.has(url.href) && path.startsWith("_next/static/")) {
    event.respondWith((async () => {
      for (const key of (await caches.keys()).reverse()) {
        if (!key.startsWith(prefix) || key === nameForBuild) continue;
        const hit = await (await caches.open(key)).match(url.href, { ignoreVary: true });
        if (hit) return hit;
      }
      return network(req);
    })());
    return;
  }
  let key = url.href;
  if (navigation && /^read(\/[^/]*)?$/.test(path)) key = scope + assets[1];
  if (!urls.has(key) || (!navigation && (path === "" || path === assets[1]))) return;
  event.respondWith((async () => {
    if (navigation) {
      try {
        const response = await network(req);
        if (response.ok) return response;
      } catch { /* Offline navigation uses the installed shell. */ }
    }
    const cache = await caches.open(nameForBuild);
    return await cache.match(key, { ignoreVary: true }) || network(req);
  })());
});
