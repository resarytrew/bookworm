// From the repository root: node prototype/desk/build.mjs
import {build} from "esbuild";
import {readFileSync, writeFileSync} from "node:fs";
import {resolve, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const read = file => readFileSync(resolve(here,file),"utf8");
const bundle = await build({
  entryPoints:[resolve(here,"desk.js")], bundle:true, write:false,
  platform:"browser", minify:true, legalComments:"inline", loader:{".png":"dataurl"},
  alias:{"@":resolve(here,"../../src")},define:{"process.env.NEXT_PUBLIC_BOOKWORM_PATH":'""'}
});
const css=read("desk.css").replace(/url\("(.+?)"\)/g,(_,file)=>
  'url("data:font/woff2;base64,'+readFileSync(resolve(here,file)).toString("base64")+'")');
const notices=["../../LICENSE",...["three","@fontsource/caveat","@fontsource/pt-serif"].map(p=>"../../node_modules/"+p+"/LICENSE")].map(read).join("\n").replaceAll("--","- -");
const html=read("index.html").replace(/id="msg">[^<]*/, 'id="msg">Загрузка стола…')
  .replace(/<link rel="stylesheet"[^>]*>/,()=>"<style>"+css+"</style>")
  .replace(/<script type="module".*<\/script>/,()=>"<script>"+bundle.outputFiles[0].text.replace(/<\/script/gi,"<\\/script")+"</script>\n<!--"+notices+"-->");
writeFileSync(resolve(here,"Bookworm-3D.html"),html);
