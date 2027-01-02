import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import english from "../src/lib/client/english.json" with { type: "json" };

for (const name of ["english", "spanish", "german", "italian", "french", "chinese-simplified", "chinese-traditional"]) {
  test(`${name} messages are complete and preserve placeholders and spacing`, () => {
    const messages = JSON.parse(readFileSync(new URL(`../src/lib/client/${name}.json`, import.meta.url), "utf8"));
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(english).sort());
    const slots = s => (s.match(/\{\d+\}/g) ?? []).sort();
    for (const [ru, message] of Object.entries(messages)) {
      assert.ok(message.trim() && !/[а-яё]/i.test(message), ru);
      assert.deepEqual(slots(ru), slots(message), ru);
      assert.equal(message.endsWith(" "), ru.endsWith(" "), ru);
    }
  });
}

test("Every Russian UI string has an English translation", () => {
  for (const root of ["src", "site/app"]) {
    for (const filename of readdirSync(root, { recursive: true })) {
      if (!/\.tsx?$/.test(filename) || /(?:fonts|bookMaterials)\.ts$/.test(filename)) continue;
      const file = join(root, filename);
      const ast = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
      function visit(node) {
        if (ts.isStringLiteralLike(node) && node.text !== "Русский" && /[а-яё]/i.test(node.text)) {
          assert.ok(Object.hasOwn(english, node.text), file + " — " + node.text);
        }
        if (ts.isJsxText(node)) assert.doesNotMatch(node.text, /[а-яё]/i, file);
        ts.forEachChild(node, visit);
      }
      visit(ast);
    }
  }
});
