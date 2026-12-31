// Run after npm run build:pages with Chrome installed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { strToU8, zipSync } from "fflate";

function zip(files) {
  const bytes = Object.entries(files).map(([name, data]) =>
    [name, typeof data === "string" ? strToU8(data) : data]);
  return Buffer.from(zipSync(Object.fromEntries(bytes)));
}

const text = "Литература и физика. Наблюдения за движением планет и звёзд.\n".repeat(65);
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const base = "http://localhost/bookworm/";
const mime = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html",
  txt: "text/x-component", wasm: "application/wasm", woff2: "font/woff2", png: "image/png", webp: "image/webp" };

async function openLibrary(errors) {
  const page = await browser.newPage({ deviceScaleFactor: 0.6, viewport: { width: 780, height: 540 } });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.route("**/*", async route => {
    const url = route.request().url().split("?")[0];
    if (!url.startsWith(base)) return route.abort();
    const path = url.slice(base.length) + (url.endsWith("/") ? "index.html" : "");
    const body = await readFile("site/out/" + path).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({ body, contentType: mime[path.split(".").at(-1)] || "application/octet-stream" });
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem("bookworm.language")) localStorage.setItem("bookworm.language", "ru");
  });
  await page.goto(base);
  await page.getByText("Поставить на полку демо-книгу").waitFor();
  return page;
}

async function check(ext, buffer) {
  if (process.env.BOOKWORM_TEST_FORMAT && process.env.BOOKWORM_TEST_FORMAT !== ext) return;
  console.log("Checking", ext);
  const errors = [];
  const page = await openLibrary(errors);
  if (ext === "txt") {
    await page.getByLabel("Язык интерфейса").selectOption("es");
    await page.reload();
    await page.getByText("Elegir libros", { exact: true }).waitFor();
    await page.getByLabel("Idioma de la interfaz").selectOption("ru");
  }
  if (ext === "epub") {
    await page.locator("input[type=file]").first().setInputFiles({
      name: "Соседняя книга.txt", mimeType: "text/plain", buffer: Buffer.from(text),
    });
    await page.getByText("Открыть книгу").waitFor();
  }
  await page.locator("input[type=file]").first().setInputFiles({
    name: "Sample." + ext, mimeType: "application/octet-stream", buffer,
  });
  await page.getByText("Открыть книгу").waitFor();
  if (ext === "epub") {
    await page.getByText("Этюды", { exact: true }).first().waitFor();
    const title = page.locator(".shelf-caption h1");
    const swipe = async () => {
      await page.mouse.move(450, 265);
      await page.mouse.down();
      await page.mouse.move(300, 295, { steps: 6 });
      await page.mouse.up();
    };
    await page.emulateMedia({ reducedMotion: "reduce" });
    await swipe();
    await page.getByRole("button", { name: "Предыдущая книга" }).click();
    await page.getByRole("button", { name: "Осмотреть" }).click();
    await page.locator(".library-room[data-inspecting=true]").waitFor();
    await swipe();
    await page.keyboard.press("ArrowRight");
    await page.getByRole("button", { name: "Показать обложку" }).click();
    await page.keyboard.press("Escape");
    await title.waitFor();
    assert.equal(await title.innerText(), "Этюды");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const lamp = page.getByLabel("Лампа", { exact: true });
    const chain = await page.locator(".lamp-pull svg").boundingBox();
    assert.ok(chain);
    await page.mouse.move(chain.x + chain.width / 2, chain.y + chain.height * .91);
    await page.mouse.down();
    await page.mouse.move(chain.x + chain.width / 2, chain.y + chain.height + 28, { steps: 5 });
    await page.mouse.up();
    await page.locator(".library-room[data-lit=false]").waitFor();
    await page.reload();
    await page.locator(".library-room[data-lit=false]").waitFor();
    await lamp.press("Enter");
    await page.locator(".library-room[data-lit=true]").waitFor();
    assert.equal(await page.locator(".library-room").getAttribute("data-opening"), "false");
    await page.locator(".shelf-stage canvas").waitFor();
    await page.getByText("Этюды", { exact: true }).first().waitFor();
  }
  if (ext === "epub" || ext === "cbz") {
    await page.locator(".shelf-stage canvas").click();
  } else if (ext === "txt") {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByText("Открыть книгу").click();
  } else {
    await page.getByLabel("Список", { exact: true }).click();
    await page.locator("ul button").first().click();
  }
  const ready = () => page.getByLabel("Вперёд", { exact: true }).waitFor();
  await ready();
  // The book opens over several frames even on software WebGL.
  const frames = n => page.evaluate(n => new Promise(resolve => {
    function frame() { if (--n) requestAnimationFrame(frame); else resolve(); }
    frame();
  }), n);
  await Promise.all([frames(48), page.waitForTimeout(2400)]);
  await page.keyboard.press("ArrowRight");
  const count = page.locator("span.tabular-nums").first();
  await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent.startsWith("2"));
  await Promise.all([frames(26), page.waitForTimeout(1500)]);
  assert.equal(await count.innerText(), "2–3");
  await page.reload();
  await ready();
  assert.equal(await count.innerText(), "2–3");
  if (ext === "txt") {
    page.setDefaultTimeout(15000);
    const reader = page.locator("main");
    assert.equal(await reader.getAttribute("data-reduced-motion"), "true");
    await page.getByLabel("Свет и настройки").click();
    const canvas = await reader.locator("canvas").first().elementHandle();
    const language = reader.locator("aside select");
    for (const [code, title] of Object.entries({
      en: "Settings", es: "Ajustes", de: "Einstellungen", it: "Impostazioni", fr: "Réglages", ru: "Настройки",
    })) {
      await language.selectOption(code);
      await reader.getByRole("heading", { name: title, exact: true }).waitFor();
      await page.locator(`html[lang="${code}"]`).waitFor({ state: "attached" });
      assert.equal(await count.innerText(), "2–3");
      assert.ok(await canvas.evaluate(el => el.isConnected));
    }
    const motion = page.getByRole("switch", { name: "Меньше движения" });
    const follow = page.getByRole("switch", { name: "Лампа следует за курсором" });
    const flicker = page.getByRole("switch", { name: "Мерцание" });
    assert.equal(await follow.getAttribute("aria-checked"), "false");
    await follow.click();
    await page.getByRole("button", { name: "Свеча", exact: true }).click();
    assert.ok(await flicker.isDisabled());
    assert.equal(await flicker.getAttribute("aria-checked"), "false");
    await motion.click();
    await page.getByText("Скорость перелистывания").waitFor();
    assert.equal(await flicker.getAttribute("aria-checked"), "true");
    await flicker.click();
    await page.getByRole("button", { name: "Равномерное" }).click();
    assert.ok(await flicker.isDisabled());
    assert.ok(await follow.isDisabled());
    assert.equal(await follow.getAttribute("aria-checked"), "false");
    await page.getByRole("button", { name: "Свеча", exact: true }).click();
    assert.equal(await flicker.getAttribute("aria-checked"), "false");
    assert.equal(await follow.getAttribute("aria-checked"), "true");
    await follow.click();
    await page.getByRole("button", { name: "Настольная лампа" }).click();
    await motion.click();
    await page.getByText("Мгновенное перелистывание").waitFor();
    await page.keyboard.press("Escape");
    // At 130% zoom, a drag from the middle of the left page must turn it, not pan.
    await page.keyboard.press("Equal");
    await frames(4);
    await page.mouse.move(290, 245);
    await page.mouse.down();
    await page.mouse.move(420, 245, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent.startsWith("1"));
    await page.keyboard.press("0");
    await frames(4);
    // About a quarter of the page width in from the right edge.
    await page.mouse.click(555, 245);
    await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent === "2–3");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("i");
    await page.getByLabel("Показать панели (I)").click();
    await page.keyboard.press("d");
    const focus = page.getByRole("dialog", { name: "Одна страница" });
    const scroll = focus.locator("[tabindex]");
    const offset = () => scroll.evaluate(el => [el.scrollLeft, el.scrollTop]);
    await focus.locator("canvas").waitFor();
    await page.keyboard.press("ArrowRight");
    await focus.getByText(/^3 \/ /).waitFor();
    await page.keyboard.press("Equal");
    await page.keyboard.press("ArrowDown");
    await frames(3);
    const saved = await offset();
    assert.ok(saved[0] > 0 && saved[1] > 0);
    const sample = () => focus.locator("canvas").evaluate(canvas => {
      const rect = canvas.getBoundingClientRect();
      return [...canvas.getContext("2d").getImageData(
        (280 - rect.left) * canvas.width / rect.width, (220 - rect.top) * canvas.height / rect.height, 1, 1,
      ).data];
    });
    const paper = await sample();
    // Canvas compositing can round the paper texture differently after a repaint.
    const contrast = async () => Math.max(...(await sample()).map((v, i) => Math.abs(paper[i] - v)));
    await page.keyboard.press("p");
    await page.mouse.move(200, 220);
    await page.mouse.down();
    await page.mouse.move(360, 220, { steps: 5 });
    await page.mouse.up();
    await frames(3);
    assert.ok(await contrast() > 40);
    await page.keyboard.press("e");
    await page.mouse.click(280, 220);
    await frames(3);
    assert.ok(await contrast() <= 3);
    await focus.getByLabel("Заметка (N)").click();
    await page.mouse.click(280, 220);
    await focus.locator("textarea").fill("Заметка из фокуса");
    await focus.getByText("Готово").click();
    await page.keyboard.press("v");
    await page.mouse.click(280, 220);
    assert.equal(await focus.locator("textarea").inputValue(), "Заметка из фокуса");
    await page.keyboard.press("Escape");
    await focus.locator("textarea").waitFor({ state: "hidden" });
    assert.deepEqual(await offset(), saved);
    await focus.getByLabel("Скрыть панели (I)").click();
    await focus.getByLabel("Показать панели (I)").click();
    await focus.getByLabel("Во весь экран").click();
    await focus.getByLabel("Выйти из полноэкранного режима").click();
    await page.keyboard.press("Escape");
    await focus.waitFor({ state: "hidden" });
    assert.equal(await count.innerText(), "2–3");
    const tab = page.getByRole("button", { name: "Заметка на стр. 3 · Заметка из фокуса" });
    await tab.waitFor();
    await page.keyboard.press("Home");
    assert.equal(await count.innerText(), "1");
    await tab.click();
    assert.equal(await count.innerText(), "2–3");
    assert.equal(await tab.getAttribute("aria-current"), "page");
    await page.getByLabel("Оглавление и заметки").click();
    await page.getByRole("button", { name: "Заметки", exact: true }).click();
    await page.getByText("Заметка из фокуса", { exact: true }).waitFor();
    await page.reload();
    await ready();
    assert.equal(await reader.getAttribute("data-reduced-motion"), "true");
    await page.keyboard.press("d");
    await focus.getByText(/^3 \/ /).waitFor();
    await focus.getByText("125%").waitFor();
    await focus.locator("canvas").waitFor();
    assert.deepEqual(await offset(), saved);
    await page.mouse.click(280, 220);
    await focus.locator("textarea").fill("Исправлено");
    await page.keyboard.press("Control+Enter");
    await page.mouse.click(280, 220);
    assert.equal(await focus.locator("textarea").inputValue(), "Исправлено");
    await focus.getByLabel("Удалить заметку").click();
    await focus.locator('[data-kind="note"]').waitFor({ state: "detached" });
    await page.keyboard.press("Control+z");
    await focus.getByRole("button", { name: "Заметка на стр. 3 · Исправлено" }).waitFor();
    await page.mouse.click(280, 220);
    assert.equal(await focus.locator("textarea").inputValue(), "Исправлено");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowLeft");
    await focus.getByText(/^2 \/ /).waitFor();
    assert.deepEqual(await offset(), [0, 0]);
    await focus.getByRole("button", { name: "Заметка на стр. 3 · Исправлено" }).click();
    await focus.getByText(/^3 \/ /).waitFor();
    console.log("Focus notes, controls, reduced motion, zoom and scroll recovery OK");
    const history = page.getByRole("dialog", { name: "История чтения" });
    const openHistory = () => page.getByRole("button", { name: "История чтения" }).click();
    await page.reload();
    await focus.getByText(/^3 \/ /).waitFor();
    await openHistory();
    await history.getByText("Назад по истории · 2").click();
    await focus.getByText(/^2 \/ /).waitFor();
    await openHistory();
    await history.getByText("Вперёд по истории · 3").click();
    await focus.getByText(/^3 \/ /).waitFor();
    await openHistory();
    await history.getByText("Исправлено").click();
    await focus.waitFor({ state: "hidden" });
    await page.keyboard.press("t");
    const article = page.locator("article");
    await article.locator("[data-block]").first().waitFor();
    const anchor = () => article.evaluate(el => {
      const block = el.querySelector('[data-page="3"] [data-block]');
      return block.getBoundingClientRect().top;
    });
    await article.evaluate(el => { el.parentElement.scrollTop = 180; });
    await page.waitForFunction(() => Object.keys(localStorage).some(k =>
      k.startsWith("bookworm.trail.") && JSON.parse(localStorage[k]).anchor?.page === 3));
    const before = await anchor();
    await page.reload();
    await article.locator(".resume-block").waitFor();
    assert.ok(Math.abs(await anchor() - before) <= 2);
    await page.keyboard.press("t");
    await ready();
    await page.keyboard.press("Equal");
    await page.reload();
    await ready();
    // A second save from the live camera must preserve the restored zoom.
    await page.keyboard.press("Equal");
    await page.waitForFunction(() => Object.keys(localStorage).some(k =>
      k.startsWith("bookworm.trail.") && JSON.parse(localStorage[k]).camera?.zoom > 1.6));
    await page.keyboard.press("0");
    await page.setViewportSize({ width: 360, height: 740 });
    await openHistory();
    await history.getByText("Недавние страницы").waitFor();
    await page.keyboard.press("Escape");
    await history.waitFor({ state: "hidden" });
    console.log("Focus, zoom and paragraph resume, history and recent notes OK");
  }
  if (ext === "pdf") {
    await page.keyboard.press("b");
    await page.getByLabel("Оглавление и заметки", { exact: true }).click();
    await page.getByRole("button", { name: "Заметки", exact: true }).click();
    async function save() {
      const event = page.waitForEvent("download");
      await page.getByText("Сохранить JSON").click();
      const path = await (await event).path();
      return { path, data: JSON.parse(await readFile(path, "utf8")) };
    }
    const copy = await save();
    assert.equal(copy.data.annotations.length, 1);
    assert.equal(copy.data.annotations[0].type, "bookmark");
    assert.equal(copy.data.schemaVersion, 2);
    await page.keyboard.press("b");
    assert.ok((await save()).data.annotations[0].deletedAt);
    await page.keyboard.press("Control+z");
    assert.equal((await save()).data.annotations[0].deletedAt, null);
    for (let i = 0; i < 2; i++) {
      const chooser = page.waitForEvent("filechooser");
      await page.getByText("Загрузить JSON").click();
      page.once("dialog", dialog => dialog.accept());
      await (await chooser).setFiles(copy.path);
      await page.getByText("Добавлено пометок: " + 0).waitFor();
      assert.equal((await save()).data.annotations[0].id, copy.data.annotations[0].id);
    }
    const second = await openLibrary(errors);
    await second.locator("input[type=file]").first().setInputFiles({
      name: "Another name.pdf", mimeType: "application/pdf", buffer,
    });
    await second.getByText("Открыть книгу").waitFor();
    await second.getByRole("button", { name: "Все пометки" }).click();
    second.once("dialog", d => d.accept());
    await second.locator("div[role=dialog] input[type=file]").setInputFiles(copy.path);
    await second.getByLabel("Оглавление и заметки", { exact: true }).click();
    await second.getByRole("button", { name: "Заметки", exact: true }).click();
    const exported = second.waitForEvent("download");
    await second.getByText("Сохранить JSON").click();
    const roundTrip = JSON.parse(await readFile(await (await exported).path(), "utf8"));
    assert.notEqual(roundTrip.bookId, copy.data.bookId);
    assert.equal(roundTrip.sha256, copy.data.sha256);
    assert.deepEqual(roundTrip.annotations, copy.data.annotations);
    await second.close();
    console.log("JSON round-trip across two isolated browser libraries and repeat import OK");
    // Keep the journal available while the main store rejects writes.
    await page.evaluate(() => {
      const remove = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "marks") throw new Error("Simulated write failure");
        return remove.apply(this, args);
      };
    });
    await page.keyboard.press("b");
    await page.getByText("Повторить запись").waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await frames(6);
    assert.ok((await save()).data.annotations[0].deletedAt);
    page.once("dialog", dialog => dialog.accept());
    await page.reload();
    await ready();
    await page.getByLabel("Оглавление и заметки", { exact: true }).click();
    await page.getByRole("button", { name: "Заметки", exact: true }).click();
    assert.ok((await save()).data.annotations[0].deletedAt);
    console.log("Failed deletion survives a snapshot and reload");
    await page.keyboard.press("Escape");
    await Promise.all([frames(48), page.waitForTimeout(2400)]);
    await page.mouse.dblclick(490, 270);
    await frames(10);
    await page.keyboard.press("Escape");
    await Promise.all([frames(28), page.waitForTimeout(1800)]);
    assert.equal(await count.innerText(), "2–3");
    console.log("Double-click and Escape preserve the spread");
    const single = page.getByRole("dialog", { name: "Одна страница" });
    const sheetButton = page.getByRole("button", { name: "Одна страница" });
    await sheetButton.click();
    await single.locator("canvas").waitFor();
    await page.keyboard.press("ArrowRight");
    await single.getByText(/^3 \/ /).waitFor();
    await page.keyboard.press("ArrowLeft");
    await single.locator("canvas").waitFor();
    await page.keyboard.press("Equal");
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => document.querySelector("dialog[open] [tabindex]")?.scrollTop > 0);
    await page.keyboard.press("Escape");
    await single.waitFor({ state: "hidden" });
    await sheetButton.click();
    await single.getByText("125%").waitFor();
    await page.keyboard.press("Escape");
    console.log("Single page, scrolling, turns, zoom and Escape OK");
    page.setDefaultTimeout(15000);
    const dialog = page.getByRole("dialog", { name: "Закреплено · стр. 2" });
    const peek = page.getByLabel("Посмотреть стр. 2 (Q)", { exact: true });
    await page.keyboard.press("f");
    await peek.waitFor();
    await page.keyboard.press("ArrowRight");
    await page.getByText("4–5", { exact: true }).waitFor();
    await page.keyboard.down("q");
    await dialog.locator("canvas").waitFor();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Equal");
    await dialog.getByText("125%").waitFor();
    await page.keyboard.up("q");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await count.innerText(), "4–5");
    for (let i = 0; i < 100; i++) {
      await page.keyboard.down("q");
      await dialog.waitFor();
      await page.keyboard.up("q");
      await dialog.waitFor({ state: "hidden" });
    }
    assert.equal(await count.innerText(), "4–5");
    console.log("100 peek cycles kept the original spread");
    await peek.click();
    await dialog.getByText("125%").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.keyboard.press("t");
    const article = page.locator("article");
    await article.waitFor();
    await article.evaluate(el => { el.parentElement.scrollTop = 87; });
    const offset = await article.evaluate(el => el.parentElement.scrollTop);
    await page.keyboard.down("q");
    await dialog.locator("canvas").waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.keyboard.up("q");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await article.evaluate(el => el.parentElement.scrollTop), offset);
    await page.keyboard.press("t");
    await peek.click();
    await dialog.locator("canvas").waitFor();
    await page.reload();
    await ready();
    assert.equal(await count.innerText(), "4–5");
    await peek.click();
    await dialog.getByText("Перейти сюда").click();
    await page.getByText("2–3", { exact: true }).waitFor();
    await page.keyboard.press("r");
    await page.getByText("4–5", { exact: true }).waitFor();
    await peek.click();
    await dialog.getByText("Открепить", { exact: true }).click();
    await page.getByLabel("Закрепить страницу (F)").waitFor();
    console.log("Hold, zoom, blur, reading mode, reload, jump, return and unpin OK");
    await page.waitForTimeout(700);
    await page.goto(base);
    await page.getByText("Продолжить чтение").waitFor();
    await page.locator("input[type=file]").first().setInputFiles({
      name: "Renamed.pdf", mimeType: "application/pdf", buffer,
    });
    await page.getByRole("button", { name: "Все пометки" }).click();
    const notebook = page.getByRole("dialog", { name: "Все пометки" });
    await notebook.getByText("Корзина").click();
    await notebook.getByRole("button", { name: "Восстановить" }).click();
    await notebook.getByRole("button", { name: "Все пометки" }).click();
    await notebook.getByText("Закладка · стр. 2").waitFor();
    page.once("dialog", d => d.accept());
    await notebook.locator("input[type=file]").setInputFiles(copy.path);
    await ready();
    await page.getByRole("button", { name: "Вернуться, где я читал", exact: false }).click();
    await page.getByText("4–5", { exact: true }).waitFor();
    console.log("Notebook, trash recovery, renamed book, JSON import and return OK");
  }
  assert.deepEqual(errors, []);
  console.log(ext, "import, turn, reload OK");
  await page.close();
}

async function checkEpubPackagePath(fullPath, directory) {
  const errors = [];
  const page = await openLibrary(errors);
  try {
    const chapter = title => `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;
    const buffer = zip({
      mimetype: [strToU8("application/epub+zip"), { level: 0 }],
      "META-INF/container.xml": `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles>
        <rootfile full-path="${fullPath}" media-type="application/oebps-package+xml"/></rootfiles></container>`,
      [directory + "/book.opf"]: `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:identifier id="id">urn:test:package-path</dc:identifier><dc:title>Package path</dc:title>
          <dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
        </metadata><manifest>
          <item id="first" href="first.xhtml" media-type="application/xhtml+xml"/>
          <item id="second" href="chapters/second.xhtml" media-type="application/xhtml+xml"/>
          <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
        </manifest><spine><itemref idref="first"/><itemref idref="second"/></spine></package>`,
      [directory + "/nav.xhtml"]: `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
        <head><title>Contents</title></head><body><nav epub:type="toc"><ol>
          <li><a href="first.xhtml">Chapter one</a></li><li><a href="chapters/second.xhtml">Chapter two</a></li>
        </ol></nav></body></html>`,
      [directory + "/first.xhtml"]: chapter("Chapter one"),
      [directory + "/chapters/second.xhtml"]: chapter("Chapter two"),
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("input[type=file]").first().setInputFiles({
      name: "Package path.epub", mimeType: "application/epub+zip", buffer,
    });
    const open = page.getByText("Открыть книгу", { exact: true });
    const failure = page.getByText(/^Не удалось добавить книгу:/);
    await open.or(failure).waitFor({ timeout: 15000 });
    if (await failure.count()) assert.fail(`${fullPath}: ${await failure.textContent()}`);
    await open.click();
    await page.getByLabel("Оглавление и заметки", { exact: true }).click();
    await page.getByRole("button", { name: "Chapter two 2" }).click();
    await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent === "2");
    assert.deepEqual(errors, []);
    console.log("EPUB package path imported; second chapter opened:", fullPath);
  } finally {
    await page.close();
  }
}

async function checkEpubLinearSpine() {
  const errors = [];
  const page = await openLibrary(errors);
  try {
    const chapter = (title, text) => `<html><body><h1>${title}</h1><p>${text}</p></body></html>`;
    const book = (title, spine) => zip({
      mimetype: "application/epub+zip",
      "META-INF/container.xml": '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
      "OPS/book.opf": `<package><metadata><title>${title}</title></metadata><manifest>
        <item id="front" href="front.xhtml"/><item id="first" href="first.xhtml"/>
        <item id="second" href="second.xhtml"/><item id="notes" href="notes.xhtml"/>
        </manifest><spine>${spine}</spine></package>`,
      "OPS/front.xhtml": chapter("Front matter", "FRONT_MARKER ".repeat(400)),
      "OPS/first.xhtml": chapter("First chapter", "FIRST_MARKER"),
      "OPS/second.xhtml": chapter("Second chapter", "SECOND_MARKER"),
      "OPS/notes.xhtml": chapter("Notes", "NOTES_MARKER ".repeat(400)),
    });
    const control = book("Linear control", '<itemref idref="first"/><itemref idref="second" linear="yes"/>');
    const filtered = book("Linear filtered", '<itemref idref="front" linear="no"/><itemref idref="first" linear="yes"/>'
      + '<itemref idref="second"/><itemref idref="notes" linear="no"/>');
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("input[type=file]").first().setInputFiles([
      { name: "Linear control.epub", mimeType: "application/epub+zip", buffer: control },
      { name: "Linear filtered.epub", mimeType: "application/epub+zip", buffer: filtered },
    ]);
    const queue = page.getByRole("dialog", { name: "Импорт книг" });
    await queue.getByText(/Добавлено 2/).waitFor();
    await queue.getByRole("button", { name: "Готово", exact: true }).click();
    const counts = await page.evaluate(async () => {
      const db = await new Promise(resolve => {
        const request = indexedDB.open("bookworm-library");
        request.onsuccess = () => resolve(request.result);
      });
      const request = db.transaction("books").objectStore("books").getAll();
      const rows = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
      db.close();
      return Object.fromEntries(rows.map(row => [row.title, row.pageCount]));
    });
    assert.equal(counts["Linear filtered"], counts["Linear control"]);
    await page.getByLabel("Список", { exact: true }).click();
    await page.locator("li .text-lg").filter({ hasText: "Linear filtered" }).click();
    await page.getByLabel("Вперёд", { exact: true }).waitFor();
    await page.getByLabel("Поиск", { exact: true }).click();
    const search = page.getByPlaceholder("Искать в книге…");
    await search.fill("SECOND_MARKER");
    await page.locator("aside mark").filter({ hasText: "SECOND_MARKER" }).waitFor();
    for (const marker of ["FRONT_MARKER", "NOTES_MARKER"]) {
      await search.fill("");
      await search.fill(marker);
      await page.getByText("Совпадений нет.", { exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log("EPUB non-linear spine items excluded from pagination and search");
  } finally {
    await page.close();
  }
}

try {
  const cover = await readFile("public/library.png");
  if (!process.env.BOOKWORM_TEST_FORMAT || process.env.BOOKWORM_TEST_FORMAT === "epub") {
    await checkEpubPackagePath("OPS/%C3%89dition%20%232%20%2520/book.opf", "OPS/Édition #2 %20");
    await checkEpubPackagePath("OPS/50% notes/book.opf", "OPS/50% notes");
    await checkEpubLinearSpine();
  }
  await check("epub", zip({
    mimetype: "application/epub+zip",
    "META-INF/container.xml": '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    "OPS/book.opf": '<package><metadata><title>Этюды</title></metadata><manifest><item id="b" href="ch/b.xhtml"/><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    "OPS/a.xhtml": "<html><body><h1>Первая глава</h1><p>Начало книги</p></body></html>",
    "OPS/ch/b.xhtml": '<html><body><h1>Вторая глава</h1><img src="../art.png"/></body></html>',
    "OPS/art.png": cover,
  }));
  await check("fb2", Buffer.from("<FictionBook><body><section><p>" +
    text.replaceAll("\n", "</p><p>") + "</p></section></body></FictionBook>"));
  await check("txt", Buffer.from(text));
  await check("cbz", zip({ "10.png": cover, "1.png": cover, "2.png": cover }));
  await check("pdf", await readFile("public/demo.pdf"));
} finally {
  await browser.close();
}
