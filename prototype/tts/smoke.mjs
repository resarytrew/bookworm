import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + (process.env.PORT || 4178));
  await page.waitForFunction(() => !document.querySelector("#run").disabled);
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.context().setOffline(true);
  await page.fill("#text", "Привет");
  await page.click("#run");
  assert.match(await page.innerText("#status"), /английский/);
  await page.fill("#text", "The sun is rising. A new day begins!");
  const sizes = new Set();
  for (let voice = 0; voice < 8; voice++) {
    await page.selectOption("#voice", String(voice));
    await page.click("#run");
    await page.waitForSelector("#save");
    await page.waitForFunction(() => document.querySelector("audio").currentTime > 0);
    const download = page.waitForEvent("download");
    await page.click("#save");
    const stream = await (await download).createReadStream();
    const wav = Buffer.concat(await Array.fromAsync(stream));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    assert(wav.length > 48000);
    sizes.add(wav.length);
    console.log(voice, await page.innerText("#status"));
  }
  assert(sizes.size > 1);
  await page.fill("#text", "Quazzyxyz 2026 " + "the open book ".repeat(60));
  await page.locator("#speed").press("End");
  await page.click("#run");
  await page.waitForSelector("#save");
  assert.match(await page.innerText("#warning"), /quazzyxyz/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
