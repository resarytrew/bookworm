// BOOKWORM_RENDER_TEST=1 npm run test:offline after build:pages.
import assert from "node:assert/strict";

export async function testRendering({ page, button, close }) {
  await page.setViewportSize({width:1280,height:720});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.bringToFront();
  // Count actual GPU submissions, including offscreen passes. Other components
  // can use requestAnimationFrame even while the WebGL scene sleeps.
  function instrument() {
    window.draws = 0;
    window.lastDraw = 0;
    window.drawFrames = 0;
    let stamp;
    const proto = WebGL2RenderingContext.prototype;
    for (const key of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]) {
      const draw = proto[key];
      proto[key] = function(...args) {
        window.draws++;
        if (stamp !== document.timeline.currentTime) {
          stamp = document.timeline.currentTime;
          window.drawFrames++;
        }
        window.lastDraw = performance.now();
        return draw.apply(this,args);
      };
    }
  }
  await page.addInitScript(instrument);
  await page.evaluate(instrument);
  const count = () => page.evaluate(() => window.draws);
  async function idle(label, ms = 500) {
    await page.waitForFunction(() => window.draws && performance.now()-window.lastDraw > 800);
    const before = await count();
    await page.waitForTimeout(ms);
    assert.equal(await page.evaluate(() => document.visibilityState), "visible");
    assert.equal(await count(), before, label+" kept drawing");
    console.log(label+" idle for "+ms+" ms");
  }
  async function change(label, action, ms) {
    const before = await count();
    await action();
    await page.waitForFunction(n => window.draws > n, before);
    await idle(label,ms);
  }
  async function flicker(label) {
    await page.waitForTimeout(2300);
    for (let i=0;i<3;i++) {
      const before=await count();
      await page.waitForTimeout(350);
      assert.ok(await count()>before,label+" stopped");
    }
  }
  const key = name => () => page.keyboard.press(name);
  const click = name => () => button(name).click();
  async function turn(label, direction, expected) {
    const before = await page.evaluate(() => window.drawFrames);
    await change(label,key(direction));
    assert.equal(await page.locator('[aria-label="Page"]').inputValue(),String(expected));
    assert.ok(await page.evaluate(() => window.drawFrames) > before + 1,label+" skipped animation");
  }
  await click("Add sample book")();
  await click("Remind me in a week")();
  await idle("Shelf");
  await click("Place on desk")();
  await button("Read").waitFor();
  await idle("Classic desk",10000);
  await key("ArrowLeft")();
  await idle("First page boundary");
  await turn("Page turn","ArrowRight",2);
  await change("Classic book",click("Read"),10000);
  await change("Zoom",key("="));
  await change("Reset zoom",key("0"));
  await change("Pen",key("p"));
  await change("Draw",async()=>{
    await page.mouse.move(730,270);
    await page.mouse.down();
    await page.mouse.move(780,300,{steps:6});
    await page.mouse.up();
  });
  await change("Undo",key("Control+z"));
  await key("Escape")();
  await click("Lighting and settings")();
  await click("Candle")();
  await flicker("Candle");
  const toggle = page.getByRole("switch",{name:"Flickering",exact:true});
  await change("Steady candle",()=>toggle.click());
  await change("Steady fire",click("Fireside"));
  await toggle.click();
  await flicker("Fire");
  await change("Reduced motion",()=>page.emulateMedia({reducedMotion:"reduce"}));
  await change("Desk lamp",click("Desk lamp"));
  await page.emulateMedia({reducedMotion:"no-preference"});
  const follow = page.getByRole("switch",{name:"Follow the pointer"});
  await change("Follow enabled",()=>follow.click());
  await change("Lamp movement",()=>page.mouse.move(420,305));
  await change("Follow disabled",()=>follow.click());
  await change("Morning",click("Morning by the window"),10000);
  await key("Escape")();
  await turn("Morning turn","ArrowLeft",1);
  await change("Morning desk",click("Back to desk"),10000);
  await change("Resize",()=>page.setViewportSize({width:1200,height:750}));
  const canvas = page.locator("main canvas[data-engine]");
  await canvas.evaluate(el=>new Promise(resolve=>{
    el.addEventListener("webglcontextlost",()=>resolve(),{once:true});
    window.loss = el.getContext("webgl2").getExtension("WEBGL_lose_context");
    window.loss.loseContext();
  }));
  await idle("Lost context");
  await change("Restored context",()=>page.evaluate(()=>window.loss.restoreContext()));
  await turn("Turn after restore","ArrowRight",2);
  await close();
}
