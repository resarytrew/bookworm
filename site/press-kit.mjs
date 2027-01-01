// Run after the Pages build. Keep media out of the app and the self-hosted ZIPs.
import { readFileSync, writeFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";

const repository = "https://github.com/resarytrew/bookworm/blob/main/";
const files = {};
for (const name of ["press.ru.md", "press.md"]) {
  const source = readFileSync("docs/" + name, "utf8");
  // Keep local links to the included media. Link back to GitHub for longer guides.
  const portable = source.replace(/(\]\(|src=")([^)"\s]+)/g, (match, prefix, url) => {
    if (/^(https?:|#|press(?:\.ru)?\.md)/.test(url)) return match;
    const path = url.replace(/\?raw=true$/, "");
    if (/^(images|media)\/[\w.-]+\.(gif|jpg|png|pdf)$/.test(path)) {
      files[path] = readFileSync("docs/" + path);
      return prefix + path;
    }
    if (/^\.\.\/(public\/bookworm-\d+\.png|src\/app\/icon\.svg)$/.test(path)) {
      const icon = "icons/" + path.split("/").pop();
      files[icon] = readFileSync(path.slice(3));
      return prefix + icon;
    }
    return prefix + new URL(url, repository + "docs/").href;
  });
  files[name] = strToU8(portable);
}
files["media/bookworm-desk.mp4"] = readFileSync("docs/media/bookworm-desk.mp4");
files["LICENSE"] = readFileSync("LICENSE");
writeFileSync(process.argv[2], zipSync(files, { level: 0 }));
