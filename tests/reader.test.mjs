import { readerRoute } from "../src/lib/client/readerRoute.ts";
import { ReadingTrail } from "../src/lib/client/readingTrail.ts";
import { resolveWrite, revise, versionOf } from "../src/lib/client/conflicts.ts";
import { readablePdfWords, textAnchor, paragraphs } from "../src/lib/client/pdf.ts";
import { mergeDesks } from "../src/lib/client/deskState.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { readFile } from "node:fs/promises";
import { Outbox, overlay } from "../src/lib/client/outbox.ts";
import { backup, restore, fingerprint } from "../src/lib/client/backup.ts";
import { regionAt } from "../src/lib/client/smartZoom.ts";
import { mapBlock } from "../src/lib/client/bookMap.ts";
import { lightEffects, LIGHTS, sanitize, SOUND_CHANNELS, soundLevel } from "../src/lib/client/settings.ts";
import { dragTurn, gutterX, hinge, pageBow, pageHeight, pageSpan, pageStacks, turnBatches } from "../src/lib/three/pageShape.ts";
import { adjustScan } from "../src/lib/client/scans.ts";
import { bookHash, source, chunkSize } from "../src/lib/client/bookSource.ts";
import { archiveReader, archiveWriter } from "../src/lib/client/archiveFile.ts";
import { formatRange, editFormats, placeText, selectionStyle } from "../src/lib/client/noteFormats.ts";
import { arrange, decodeDesk, decodeDesks, deskPositions, hasDeskContent, mapDesks, takeBook, volumes, checkDesk, newDesk, remapDesk, savesReadingPosition, propNames,
  morningBounds, morningPad, morningHome, morningPlan, exchangeMorningBooks,
  quoteBox, placedQuotes, writingRows, writingOffsets, fittingOffsets, crossesBox, overlaps, paginateCitation, replaceCitation } from "../src/lib/client/deskState.ts";
import { FAN_SIZE, fanLayout } from "../src/lib/three/fanLayout.ts";
import { changeGroup, compareSeries, facets, labels, matches, volume } from "../src/lib/client/classification.ts";
import { filterAnnotations } from "../src/lib/client/annotationFilters.ts";

test("Blender export provides one independent local mesh group per saved desk object", async () => {
  const file=await readFile(new URL("../public/morning.glb", import.meta.url));
  assert.equal(file.toString("ascii",0,4),"glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  const asset=JSON.parse(file.toString("utf8",20,20+file.readUInt32LE(12)));
  const groups=asset.scenes[asset.scene].nodes.map(i=>asset.nodes[i]);
  assert.deepEqual(groups.map(g=>g.name).sort(),[...propNames].sort());
  for(const group of groups){
    assert.deepEqual(group.translation??[0,0,0],[0,0,0]);
    assert.ok(group.children.some(i=>asset.nodes[i].mesh!==undefined));
  }
  assert.ok(asset.images.every(image=>image.bufferView!==undefined));
  for(const name of ["Opal glass","Shade lining","Camomile tea"])
    assert.ok(asset.materials.some(m=>m.name===name));
  const mapped=asset.materials.filter(m=>m.normalTexture);
  for(const name of ["Ivy 4","Terracotta","Olive glaze","Buckram teal","Sunflower enamel","Braided straw","Flax"]){
    const m=mapped.find(m=>m.name===name);
    assert.ok(m?.pbrMetallicRoughness?.baseColorTexture,name);
    const image=tex=>asset.textures[tex.index].source;
    assert.notEqual(image(m.normalTexture),image(m.pbrMetallicRoughness.baseColorTexture),name);
    assert.ok(asset.images[image(m.normalTexture)]);
  }
  const mask=await readFile(new URL("../public/morning-light.jpg",import.meta.url));
  assert.equal(mask.readUInt16BE(0),0xffd8);
});

test("reader routes keep book IDs and imported page numbers in their own URL components", () => {
  assert.equal(readerRoute(true, "a/b?#", 12), "/read/?id=a%2Fb%3F%23#page=12");
  assert.equal(readerRoute(false, "a/b?#", 12), "/read/a%2Fb%3F%23#page=12");
  assert.equal(readerRoute(false, "book"), "/read/book");
  for (const page of [0, -1, 1.5, Infinity, "3", "3#other", null]) {
    assert.throws(() => readerRoute(true, "book", page), /Invalid page/);
  }
  assert.throws(() => readerRoute(false, ".."), /Invalid book ID/);
});

test("broken PDF font mappings do not hide readable headings or multilingual text", () => {
  const good = "МОГУТ ЛИ РОБОТЫ ЭТО ДЕЛАТЬ? bibliothèque Straße español città déjà vu".split(" ").map(t => ({ t }));
  assert.deepEqual(readablePdfWords([...good, { t: "¼ÂÓ×ÑÓÂÊÃÇÉ¾" }, { t: "ÆÉÛÝ" }]), good);
  assert.deepEqual(readablePdfWords([...good, { t: "���" }]), good);
  assert.deepEqual(readablePdfWords(good), good);
});

test("library categories combine without losing existing tags or series numbers", () => {
  const book = { title: "River", series: "Tides", seriesIndex: 2, collections: ["Travel"],
    tags: labels([" Water, SKY; water ", "Sky"]), genres: ["Adventure"] };
  assert.deepEqual(book.tags, ["Water", "SKY"]);
  assert.equal(matches(book, { collections: "travel", tags: "sky" }, "advent"), true);
  assert.equal(matches(book, { series: "Tides", genres: "Poetry" }, ""), false);
  assert.deepEqual(changeGroup(book, "tags", "water", true), { tags: ["SKY"] });
  assert.deepEqual(changeGroup(book, "series", "TIDES", false), {});
  assert.deepEqual(changeGroup(book, "series", "Winds", false), { series: "Winds", seriesIndex: null });
  assert.deepEqual(facets([book, { tags: ["sky"] }, {}], "tags", "en"),
    [{ name: "SKY", count: 2 }, { name: "Water", count: 1 }]);
});

test("volumes sort numerically, including zero, fractional and missing numbers", () => {
  const books = ["10", "0", "2.5", "", "2"].map(n => ({ title: n, series: "Atlas", seriesIndex: volume(n) }));
  books.push({ title: "Other" });
  assert.deepEqual(books.sort((a,b) => compareSeries(a,b,"en")).map(b => b.title), ["0","2","2.5","10","","Other"]);
  assert.equal(volume("invalid"), null);
});

test("desk styles preserve the classic surface and older settings", () => {
  assert.equal(sanitize({}).deskSkin, "classic");
  assert.equal(sanitize({deskSkin:"unknown"}).deskSkin, "classic");
  const morning = sanitize({deskSkin:"morning", room:"leather", light:"day"});
  assert.equal(morning.deskSkin, "morning");
  const classic = sanitize({...morning, deskSkin:"classic"});
  assert.equal(classic.room, "leather");
  assert.equal(classic.light, "day");
});

test("book print adjustments survive a desk change and remain independent of scans", () => {
  const defaults=sanitize({});
  assert.equal(defaults.textSharpness,.35);
  assert.equal(defaults.textContrast,1.1);
  const morning=sanitize({deskSkin:"morning",textSharpness:.8,textContrast:1.4,scanContrast:1.6});
  const classic=sanitize({...morning,deskSkin:"classic"});
  assert.equal(classic.textSharpness,.8);
  assert.equal(classic.textContrast,1.4);
  assert.equal(classic.scanContrast,1.6);
  assert.equal(sanitize({textSharpness:4}).textSharpness,1);
  assert.equal(sanitize({textContrast:-1}).textContrast,.5);
  assert.equal(sanitize({textContrast:Infinity}).textContrast,defaults.textContrast);
  assert.equal(sanitize({textSharpness:null}).textSharpness,defaults.textSharpness);
});

test("the default lamp is centered and steady, and even lighting ignores motion preferences", () => {
  const settings = sanitize({});
  assert.equal(LIGHTS[settings.light].pos[0], 0);
  assert.deepEqual(lightEffects(settings), { follow: false, flicker: 0 });
  const custom = sanitize({ followLamp: true, flickering: true });
  assert.equal(lightEffects(custom).follow, true);
  assert.deepEqual(lightEffects({ ...custom, light: "even" }), { follow: false, flicker: 0 });
  for (const light of ["candle", "fire"]) {
    const lit = { ...custom, light };
    assert.ok(lightEffects(lit).flicker > 0);
    assert.equal(lightEffects({ ...lit, flickering: false }).flicker, 0);
    assert.equal(lightEffects({ ...lit, reducedMotion: true }).flicker, 0);
  }
});

test("scan settings recolor paper, strengthen faded print and optionally retain the illustration", () => {
  const input = [220,220,220,255, 128,128,128,255, 217,20,30,255];
  const apply = options => {
    const pixels = new Uint8ClampedArray(input);
    adjustScan(pixels, 3, sanitize(options), "#f6edda");
    return [...pixels];
  };
  assert.deepEqual(apply({}).slice(0, 4), [246,237,218,255]);
  assert.ok(apply({ scanContrast: 1.8 })[4] < apply({ scanContrast: .8 })[4]);
  assert.deepEqual(apply({ scanBackground: "#111827" }).slice(0, 4), [17,24,39,255]);
  assert.deepEqual(apply({}).slice(-4), input.slice(-4));
  assert.notDeepEqual(apply({ scanColors: false }).slice(-4), input.slice(-4));
  assert.equal(sanitize({ scanContrast: 10 }).scanContrast, 2);
  assert.equal(sanitize({ scanBackground: "red" }).scanBackground, "");
  assert.equal(sanitize({}).scanEnabled, false);
});

test("a library archive verifies the password, each record, and the end of the file", async () => {
  const writer = await archiveWriter("bookworm-test");
  await writer.json({ count: 1 });
  await writer.append(new Uint8Array([3,7,9]));
  const file = writer.finish();
  const open = await archiveReader(file, "bookworm-test");
  const reader = open();
  assert.deepEqual(await reader.json(), { count: 1 });
  assert.throws(reader.finish);
  assert.deepEqual([...await reader.read()], [3,7,9]);
  reader.finish();
  const wrong = await archiveReader(file, "wrong");
  await assert.rejects(wrong().json());
  const truncated = (await archiveReader(file.slice(0, -1), "bookworm-test"))();
  await truncated.json();
  await assert.rejects(truncated.read());
  const data = new Uint8Array(await file.arrayBuffer());
  data[data.length - 1] ^= 1;
  const corrupt = (await archiveReader(new Blob([data]), "bookworm-test"))();
  await corrupt.json();
  await assert.rejects(corrupt.read());
});

test("archive verification streams complete chunks, binds their order and rejects a short tail", async () => {
  const data = new Uint8Array(2 * chunkSize + 23);
  data[chunkSize] = 8;
  data[data.length - 1] = 19;
  const writer = await archiveWriter("chunked-books");
  const input = source(new Blob([data]));
  const sizes = [];
  const hash = await bookHash(input, async part => {
    sizes.push(part.length);
    await writer.append(part);
  });
  assert.deepEqual(sizes, [chunkSize, chunkSize, 23]);
  assert.equal(hash, await fingerprint(data));
  const file = writer.finish();
  const open = await archiveReader(file, "chunked-books");
  const verify = async (reader, size) => {
    const result = await bookHash({ size, parts: reader.parts(size) });
    reader.finish();
    return result;
  };
  assert.equal(await verify(open(), data.length), hash);
  await assert.rejects(verify(open(), data.length + 1));
  await assert.rejects(verify(open(), data.length - 23));
  const start = 26, next = start + chunkSize + 20, end = next + chunkSize + 20;
  const reordered = new Blob([file.slice(0, start), file.slice(next, end), file.slice(start, next), file.slice(end)]);
  await assert.rejects(verify((await archiveReader(reordered, "chunked-books"))(), data.length));
});

test("notebook notes and page bookmarks survive backup and reject invalid marks", () => {
  const d=newDesk();
  const createdAt="2026-01-01T00:00:00.000Z";
  const note={type:"note",id:"note",page:1,createdAt,color:"#f7d648",data:{x:.3,y:.7,text:"Margin"}};
  const bookmark={type:"bookmark",id:"ribbon",page:96,createdAt,color:"#b3262f",data:{}};
  d.notebook={x:1,y:0,visible:true,spread:0,pages:{},marks:[note,bookmark]};
  const copy=decodeDesks(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(copy.desks[0].state.notebook.marks,[note,bookmark]);
  for (const bad of [{...note,page:97},{...note,color:"red"},{...note,data:{...note.data,y:-1}},
    {...note,data:{...note.data,text:"x".repeat(5001)}},{...bookmark,id:"duplicate"}]) {
    assert.throws(()=>checkDesk({...d,notebook:{...d.notebook,marks:[bookmark,bad]}}));
  }
});

test("morning desk frames the book after extreme zoom and preserves independent notebook positions", () => {
  const d=takeBook(newDesk(),"garden",30,1);
  d.camera={x:-5.7,y:3.6,zoom:.06};
  d.notebook={x:2.7,y:-.61,spread:30,pages:{},visible:true};
  const area=morningBounds(d,[]);
  assert.deepEqual(area.constrain(d.camera),area.all);
  assert.ok(area.all.zoom>.5);
  assert.deepEqual(area.constrain(morningHome(d)),morningHome(d));
  assert.ok(morningBounds(d,[{x:9,y:5}]).all.zoom<area.all.zoom);
  assert.notEqual(morningPad(d).x,d.notebook.x);
  d.morning={origin:{x:0,y:0},pad:{x:1.4,y:-1}};
  const copy=decodeDesk(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(morningPad(copy),d.morning.pad);
  assert.deepEqual(copy.notebook,d.notebook);
  assert.throws(()=>checkDesk({...d,morning:{pad:{x:NaN,y:0}}}));
});

test("adding and exchanging stacked books keeps the same framing and surroundings", () => {
  let d=takeBook(newDesk(),"garden",30,1);
  d.notebook={x:2.36,y:0,spread:1,pages:{},visible:true};
  const first=morningHome(d);
  for(let i=1;i<=9;i++) {
    d=takeBook(d,"book"+i,2*i,1);
    const before=morningPlan(d);
    assert.deepEqual(morningHome(d),first);
    const next=exchangeMorningBooks(d,d.others[0].id,d.others[0].page);
    const after=morningPlan(next);
    assert.deepEqual(after.books.get(next.book.id),before.books.get(d.book.id));
    assert.deepEqual(after.props,before.props);
    assert.deepEqual(after.pad,before.pad);
    assert.deepEqual(morningHome(next),morningHome(d));
    assert.equal(after.books.size,i+1);
    assert.equal(after.books.get(next.book.id).scale,1);
    assert.ok(after.books.get(d.book.id).scale<1);
    assert.deepEqual(morningBounds(next,Object.values(after.props)).constrain(morningHome(next)),morningHome(next));
  }
});

test("exchanging a distant book leaves every other desk slot in place", () => {
  let d=newDesk();
  for(let i=0;i<6;i++) d=takeBook(d,"book"+i,2+i,1);
  d.notebook={x:2.36,y:0,visible:true,pages:{},spread:0};
  d.cards=[{id:"quote",bookId:"book2",title:"",author:"",page:1,quote:"a",color:"#f4b274",rects:[],x:0,y:0}];
  d.camera={x:-.32,y:-.16,zoom:.72};
  d.others[2].locked=true;
  d.others[2].morning={x:-4,y:.35,scale:.48,angle:-.08};
  assert.equal(exchangeMorningBooks(d,"absent",4),undefined);
  for(const manual of [false,true]){
    if(manual) d.morning={origin:{x:0,y:0},pile:{x:-2,y:.35}};
    const before=morningPlan(d);
    const next=exchangeMorningBooks(d,"book0",2);
    const after=morningPlan(next);
    assert.deepEqual(after.books.get("book0"),before.books.get("book5"));
    assert.deepEqual(after.books.get("book5"),before.books.get("book0"));
    for(const v of d.others.slice(1)) assert.deepEqual(after.books.get(v.id),before.books.get(v.id));
    assert.deepEqual(after.cards,before.cards);
    assert.deepEqual(after.pad,before.pad);
    assert.deepEqual(after.props,before.props);
    assert.deepEqual(next.camera,d.camera);
    assert.deepEqual(morningPlan(exchangeMorningBooks(next,"book5",7)),before);
    assert.equal(next.others[0].page,7);
  }
});

test("restoring an older archive keeps both current notebooks and imports a separate copy once", () => {
  const withText = (id,text) => ({...newDesk(id),notebook:{
    x:0,y:0,spread:0,visible:true,pages:{1:{text,ink:[]}}
  }});
  const archive=decodeDesks(withText("main","archived"));
  const local=decodeDesks({version:3,activeId:"other",desks:[
    {state:withText("main","edited")},{name:"Field notes",state:withText("other","new")}
  ]});
  const restored=decodeDesks(mergeDesks(local,archive,"My desk"));
  assert.equal(restored.activeId,"other");
  assert.deepEqual(restored.desks.map(d=>d.state.notebook.pages[1].text),["edited","new","archived"]);
  assert.equal(restored.desks[2].name,"My desk (2)");
  assert.deepEqual(mergeDesks(restored,archive,"My desk"),restored);
  assert.deepEqual(mergeDesks(null,archive,"My desk"),archive);
  assert.equal(local.desks.length,2);
});

test("explicit paragraph boundaries survive short EPUB pages even with a large heading", () => {
  const words=["Heading","Opening","words","Next"].map((t,line)=>({
    t,line,heading:line===0,first:line!==2,x:0,y:.1+line*.03,w:.2,h:line===0?.034:.026
  }));
  assert.deepEqual(paragraphs(words).map(b=>[b.heading,b.text]),
    [[true,"Heading"],[false,"Opening words"],[false,"Next"]]);
});

test("the cover fan leaves every centre exposed and room for paging at either edge", () => {
  for(const aspect of [1.2,1.6,1.94,2.4]) for(let n=1;n<=FAN_SIZE;n++){
    const slots=fanLayout(n,aspect,true);
    assert.equal(slots.length,n);
    assert.ok(Math.abs(slots[0].x+slots[n-1].x)<1e-9);
    assert.ok(Math.abs(slots[0].angle+slots[n-1].angle)<1e-9);
    for(const [i,slot] of slots.entries()){
      const extent=slot.width/2*(Math.cos(slot.angle)+1.42*Math.abs(Math.sin(slot.angle)));
      assert.ok(Math.abs(slot.x)+extent<.84);
      if(i>0){
        assert.ok(slot.x-slots[i-1].x>slot.width*.75);
        assert.ok(slot.angle<slots[i-1].angle);
      }
    }
  }
});

test("choosing a closed book opens its saved spread in one change and allows a direct return", () => {
  let desk = takeBook(newDesk(), "first", 128, 1.8);
  desk = takeBook(desk, "second", 32, 1.8);
  desk.others[0].closed = true;
  const next = exchangeMorningBooks(desk, "first", desk.others[0].page);
  assert.equal(next.book.id, "first");
  assert.equal(next.book.closed, false);
  assert.equal(next.book.page, 128);
  assert.equal(desk.others[0].closed, true);
  const back = exchangeMorningBooks(next, "second", next.others[0].page);
  assert.equal(back.book.closed, false);
  assert.equal(back.book.page, 32);
  assert.equal(back.others[0].page, 128);
});

test("morning layout separates books, diary and clippings without editing saved content", () => {
  let d=newDesk();
  d.notebook={x:2.36,y:0,spread:0,pages:{},visible:true};
  d.cards=Array.from({length:6},(_,i)=>({id:"q"+i,bookId:null,title:"",author:"",quote:"clip "+i,
    page:2,color:"#f4b274",rects:[],x:0,y:0}));
  for(let i=1;i<=10;i++){
    d=takeBook(d,"book"+i,2,1);
    const saved=structuredClone(d);
    const plan=morningPlan(d);
    assert.deepEqual(d,saved);
    const spots=[{...plan.books.get(d.book.id),w:1.11,h:.81},{...plan.pile,w:.49,h:.55},
      {...plan.pad,w:.71,h:.56},...Array.from(plan.cards.values(),p=>({...p,w:.445,h:.26}))];
    assert.equal(spots.length,9);
    for(const v of d.others){
      const p=plan.books.get(v.id);
      assert.ok(Math.abs(p.x-plan.pile.x)<.11 && Math.abs(p.y-plan.pile.y)<.07);
      assert.ok(p.height>=0 && p.height<.42);
    }
    for (const [index,p] of spots.entries()) for (const q of spots.slice(index+1)) {
      assert.ok(Math.abs(p.x-q.x)>=p.w+q.w || Math.abs(p.y-q.y)>=p.h+q.h);
    }
    assert.ok(plan.cards.get("q0").y<plan.pad.y);
  }
});

test("explicit morning moves and pins survive loading and leave classic positions intact", () => {
  const d=takeBook(takeBook(newDesk(),"fixed",12,1),"reading",2,1);
  d.notebook={x:4.72,y:0,spread:0,pages:{},visible:true};
  const pose={x:2.01,y:0,angle:.08,scale:.69};
  d.others[0]={...d.others[0],locked:true,morning:pose};
  const copy=decodeDesk(JSON.parse(JSON.stringify(d)));
  const plan=morningPlan(copy);
  assert.deepEqual(copy.others[0].morning,pose);
  assert.equal(copy.others[0].locked,true);
  assert.equal(copy.others[0].x,0);
  assert.equal(plan.books.get("fixed").x,plan.pile.x);
  assert.equal(plan.books.get("reading").x,0);
  const moved=decodeDesk({...copy,morning:{pile:{x:1.8,y:1.1}}});
  assert.equal(morningPlan(moved).books.get("fixed").x,1.8);
  assert.throws(()=>checkDesk({...d,morning:{pile:{x:NaN,y:1}}}));
  assert.throws(()=>checkDesk({...d,book:{...d.book,morning:{...pose,scale:0}}}));
});

test("morning drops near the diary take precedence over automatic card spacing", () => {
  const d=takeBook(newDesk(),"garden",2,1);
  d.notebook={x:2.36,y:0,spread:0,pages:{},visible:true};
  const clip={id:"auto",bookId:"garden",title:"Garden",author:"",quote:"Rose",page:2,
    color:"#8fd98a",rects:[],x:1.63,y:-.842};
  const morning={x:1.63,y:-.71};
  d.cards=[clip,{...clip,id:"manual",x:5,y:3,morning}];
  const copy=decodeDesk(JSON.parse(JSON.stringify(d)));
  const plan=morningPlan(copy);
  assert.deepEqual(plan.cards.get("manual"),morning);
  assert.notDeepEqual(plan.cards.get("auto"),{x:clip.x,y:clip.y});
  assert.notDeepEqual(morningPlan(copy,true).cards.get("manual"),morning);
  assert.deepEqual(copy.cards,d.cards);
});

test("gathering clippings preserves manual and classic positions until explicitly applied", () => {
  const d=takeBook(newDesk(),"garden",2,1);
  const card={id:"q",bookId:"garden",title:"Garden",author:"",quote:"Rose",page:2,
    color:"#f4b274",rects:[],x:7,y:1,morning:{x:.4,y:-1.4}};
  d.cards=[card];
  const copy=decodeDesk(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(morningPlan(copy).cards.get(card.id),card.morning);
  assert.notDeepEqual(morningPlan(copy,true).cards.get(card.id),card.morning);
  assert.deepEqual(copy.cards[0],card);
  assert.throws(()=>checkDesk({...d,cards:[{...card,morning:{x:0,y:Infinity}}]}));
});

test("only reading, not browsing the desk, saves library progress", () => {
  assert.equal(savesReadingPosition(true, true), false);
  assert.equal(savesReadingPosition(true, false), true);
  assert.equal(savesReadingPosition(false, false), true);
});

test("single desks migrate without losing their contents, named desks share only book IDs", () => {
  const old = { version:1, id:"main", camera:newDesk().camera, book:{id:"book",page:15} };
  const first = decodeDesk(old);
  const data = decodeDesks(old);
  assert.deepEqual(data, decodeDesks(first));
  assert.equal(data.activeId, "main");
  assert.deepEqual(data.desks[0].state, first);
  assert.equal(hasDeskContent(decodeDesks(newDesk())), false);
  data.desks.push({name:"Лекция о Достоевском",state:newDesk("lecture")});
  data.activeId = "lecture";
  assert.equal(hasDeskContent(data),true);
  data.desks[1].state = takeBook(data.desks[1].state,"book",2,1);
  const restored = decodeDesks(JSON.parse(JSON.stringify(mapDesks(data, d => remapDesk(d,new Map([["book","copy"]]))))));
  assert.equal(restored.activeId,"lecture");
  assert.deepEqual(restored.desks.map(d=>d.state.book.page),[15,2]);
  assert.deepEqual([...deskPositions(restored)],[["copy",15]]);
  assert.equal(restored.desks[1].name,"Лекция о Достоевском");
  for (const invalid of [
    {...data,activeId:"lost"}, {...data,desks:[data.desks[0],...data.desks]},
    {...data,desks:[{name:" ",state:first},data.desks[1]]},
    {...data,desks:[{state:{...first,camera:null}},data.desks[1]]},
    {...data,desks:[data.desks[0],{state:newDesk("lecture")}]},
  ]) assert.throws(()=>decodeDesks(invalid));
});

test("desk state is validated and reattached to the restored book ID", () => {
  const desk = decodeDesk({ version:1, id:"main", camera:newDesk().camera, book: { id:"old", page:15 } });
  checkDesk(desk);
  assert.equal(remapDesk(desk, new Map()).book, null);
  assert.deepEqual(remapDesk(desk, new Map([["old", "new"]])).book, { id: "new", page: 15, x:0, y:0 });
  for (const invalid of [null, { ...desk, version: 3 }, { ...desk, camera: { ...desk.camera, zoom: Infinity } },
    { ...desk, camera: { ...desk.camera, x: 20 } }, { ...desk, book: { id: "old", page: 0 } }])
    assert.throws(() => checkDesk(invalid));
});

test("cards and notebook citations keep a snapshot, page and exact source across restores", () => {
  const c={id:"src",bookId:"book",title:"Study",author:"A",page:7,quote:"Short passage",
    color:"#f7d648",rects:[[.15,.2,.3,.04]]};
  const d={...newDesk(),cards:[{...c,x:1.1,y:-.9}],
    notebook:{x:2,y:0,spread:0,visible:true,pages:{1:{text:"Notes",ink:[],citations:[{...c,id:"note"}]}}}};
  const mapped=remapDesk(decodeDesk(JSON.parse(JSON.stringify(d))),new Map([["book","restored"]]));
  checkDesk(mapped);
  assert.equal(mapped.cards[0].bookId,"restored");
  assert.deepEqual(mapped.notebook.pages[1].citations[0],{...c,id:"note",bookId:"restored"});
  const missing=remapDesk(d,new Map());
  assert.equal(missing.cards[0].bookId,null);
  assert.equal(missing.notebook.pages[1].citations[0].quote,c.quote);
  assert.equal(d.cards[0].bookId,"book");
  for (const patch of [{id:"note"},{x:Infinity},{quote:" "},{rects:[[0,0,0]]},{page:-3},{color:"invalid"}]) {
    assert.throws(()=>checkDesk({...d,cards:[{...d.cards[0],...patch}]}));
  }
});

test("notebook emphasis works across mixed runs, gaps, typing and independent toggles",()=>{
  const base=[{start:0,end:3,bold:true},{start:4,end:7,font:"literata",size:135,textColor:"#992233",bold:true}];
  assert.equal(selectionStyle(base,0,7).bold,false);
  let runs=formatRange(base,0,7,{bold:true});
  assert.equal(selectionStyle(runs,1,6).bold,true);
  runs=formatRange(runs,2,6,{underline:true,italic:true});
  assert.equal(selectionStyle(runs,0,7).bold,true);
  assert.equal(selectionStyle(runs,2,6).italic,true);
  assert.equal(selectionStyle(runs,6,6).underline,true);
  const inserted=editFormats(runs,"abc def","abc d!ef",5,5);
  assert.deepEqual(inserted.find(r=>r.start===4),{...base[1],end:7,underline:true,italic:true});
  runs=formatRange(runs,2,6,{italic:false});
  assert.equal(selectionStyle(runs,2,6).underline,true);
  runs=formatRange(runs,0,7,{underline:false,bold:false});
  assert.deepEqual(runs,[{start:4,end:7,font:"literata",size:135,textColor:"#992233"}]);
});

test("writing in blank notebook rows keeps entries in page order without padding",()=>{
  const last=placeText([],"","Last",0,0,{start:0,row:29,x:130});
  const top=placeText(last.positions,last.text,"TopLast",0,0,{start:0,row:1,x:30,separator:"after"});
  const mid=placeText(top.positions,top.text,"Top\nMiddleLast",4,4,{start:4,row:10,x:200,separator:"after"});
  assert.equal(mid.text,"Top\nMiddle\nLast");
  assert.deepEqual(mid.positions,[{start:0,row:1,x:30},{start:4,row:10,x:200},{start:11,row:29,x:130}]);
  assert.deepEqual(placeText(mid.positions,mid.text,top.text,4,11).positions,top.positions);
  const later=placeText(top.positions,top.text,top.text+"!",8,8,{start:8,row:29,x:10,separator:"before"});
  assert.equal(later.text,"Top\nLast\n!");
  assert.equal(later.advance,1);
  const leaf={text:mid.text,positions:mid.positions,ink:[]};
  const d={...newDesk(),notebook:{x:0,y:0,spread:0,visible:true,pages:{1:leaf}}};
  assert.deepEqual(decodeDesk(JSON.parse(JSON.stringify(d))).notebook.pages[1],leaf);
  for(const invalid of [{row:30},{start:2},{x:720},{start:-1},{x:NaN}]) {
    leaf.positions=[{start:0,row:1,x:30,...invalid}];
    assert.throws(()=>checkDesk(d));
  }
});

test("positioned notebook rows respect quotes and the bottom edge of the page",()=>{
  const slots=writingRows({text:"",ink:[],citations:[{box:{x:0,y:72,width:500,rows:3}}]});
  const lines=[{height:36,minY:72},{height:36,minY:10*36},{height:36,minY:29*36}];
  assert.deepEqual(writingOffsets(lines,slots),[5*36,10*36,29*36]);
  assert.equal(writingOffsets([...lines,36],slots),null);
});

test("standalone notebook marks survive storage and reject malformed flags",()=>{
  const leaf={text:"Три",ink:[],formats:[{start:0,end:1,bold:true},{start:1,end:2,italic:true},{start:2,end:3,underline:true}]};
  const desk={...newDesk(),notebook:{x:0,y:0,spread:0,visible:true,pages:{1:leaf}}};
  assert.deepEqual(decodeDesk(JSON.parse(JSON.stringify(desk))).notebook.pages[1],leaf);
  for(const value of [1,"yes",null,{},false]){
    leaf.formats[0].bold=value;
    assert.throws(()=>checkDesk(desk));
  }
});

test("heading sizes are independent of the font and ink and skip gaps in the page", () => {
  const base=[{start:0,end:9,font:"caveat",textColor:"#992233"}];
  const sized=formatRange(base,0,4,{size:175});
  assert.deepEqual(sized,[{...base[0],end:4,size:175},{...base[0],start:4}]);
  assert.deepEqual(formatRange(sized,0,4,{size:100}),base);
  assert.deepEqual(formatRange([],0,3,{size:100}),[]);
  assert.deepEqual(writingOffsets([63,49,36],[0,1,4,5,6]),[0,144,193]);
  assert.deepEqual(writingOffsets([36,63],[0,1,3,4]),[0,108]);
  assert.equal(writingOffsets([36,63],[0,1,3]),null);
  assert.deepEqual(fittingOffsets([36,63],[0,1,3]),[0]);
  const leaf={text:"Мой текст",ink:[],formats:[{start:0,end:3,size:135}]};
  const desk={...newDesk(),notebook:{x:0,y:0,spread:0,visible:true,pages:{1:leaf}}};
  checkDesk(desk);
  for(const size of [74,201,Infinity,100.4,"120",null]){
    leaf.formats[0].size=size;
    assert.throws(()=>checkDesk(desk));
  }
});

test("large quote lines reserve their height plus a source row on each page",()=>{
  const pad={x:0,y:0,spread:0,visible:true,pages:{}};
  const c={id:"x",bookId:"a",title:"Title",author:"A",page:1,quote:"Head middle end",color:"#ff9900",rects:[]};
  const plan=paginateCitation(pad,c,1,{x:0,y:27*36,width:720},["Head","middle","end"],()=>[],()=>false,[63,49,36]);
  assert.equal(plan.full,false);
  assert.deepEqual(plan.parts.map(p=>p.clip.box.rows),[3,4]);
  assert.deepEqual(plan.parts[1].clip.lines,["middle","end"]);
  const notebook=replaceCitation(pad,c.id,plan.parts);
  checkDesk({...newDesk(),notebook});
  notebook.pages[1].citations[0].lineHeights=[36];
  assert.throws(()=>checkDesk({...newDesk(),notebook}));
});

test("notebook formatting keeps independent fonts and ink on overlapping selections", () => {
  const font="marck",textColor="#23532d";
  const mixed=formatRange(formatRange([],1,5,{font}),3,9,{textColor});
  assert.deepEqual(mixed,[{start:1,end:3,font},{start:3,end:5,font,textColor},{start:5,end:9,textColor}]);
  const merged=formatRange(mixed,1,9,{font,textColor});
  assert.deepEqual(merged,[{start:1,end:9,font,textColor}]);
  const text="AкириллÉßñ...";
  const book={...newDesk(),notebook:{x:0,y:0,spread:0,visible:true,pages:{1:{text,ink:[],formats:mixed}}}};
  const restored=remapDesk(decodeDesk(JSON.parse(JSON.stringify(book))),new Map());
  assert.deepEqual(restored.notebook.pages[1].formats,mixed);
  for (const patch of [{start:-1},{end:50},{start:3},{end:1},{end:4},{textColor:"fff"},{font:"unknown"}]) {
    book.notebook.pages[1].formats=[{...mixed[0],...patch},...mixed.slice(1)];
    assert.throws(()=>checkDesk(book));
  }
});

test("edits shift, split and remove notebook formatting without changing adjacent text", () => {
  const ink={textColor:"#92243d"},font={font:"caveat"};
  const old="123abcd789",runs=[{start:3,end:7,...ink}];
  assert.deepEqual(editFormats(runs,old,"---"+old,0,0),[{start:6,end:10,...ink}]);
  assert.deepEqual(editFormats(runs,old,"123ab+cd789",5,5),[{start:3,end:8,...ink}]);
  assert.deepEqual(editFormats(runs,old,"123ab+cd789",5,5,font),[
    {start:3,end:5,...ink},{start:5,end:6,...font},{start:6,end:8,...ink}]);
  assert.deepEqual(editFormats(runs,old,"123789",3,7),[]);
  assert.deepEqual(editFormats(runs,old,"123абв789",3,7),[{start:3,end:6,...ink}]);
  assert.deepEqual(editFormats(runs,old,"123a789",4,7),[{start:3,end:4,...ink}]);
});

test("notebook excerpts align with writing rows and keep older excerpts stationary", () => {
  const clip={id:"first",bookId:"a",title:"Notes",author:"",quote:"One line",page:1,color:"#f7d648",rects:[]};
  const old=placedQuotes({citations:[clip,{...clip,id:"second"}]});
  assert.deepEqual(old.map(c=>c.box.y),[720,900]);
  const box=quoteBox({x:355,y:115},500,2);
  assert.deepEqual(box,{x:105,y:72,width:500,rows:2});
  assert.deepEqual(quoteBox({x:0,y:-1}),{x:0,y:0,width:500,rows:5});
  assert.deepEqual(quoteBox({x:999,y:1500}),{x:220,y:900,width:500,rows:5});
  const leaf={text:"Notes",ink:[],citations:[old[0],{...clip,id:"short",box}]};
  assert.equal(placedQuotes(leaf)[0].box.y,720);
  assert.deepEqual(writingRows(leaf).slice(0,4),[0,1,4,5]);
  assert.equal(writingRows(leaf).length,23);
  assert.equal(overlaps(box,{...box,y:144}),false);
  assert.equal(overlaps(box,{...box,y:108}),true);
  assert.equal(crossesBox(box,2,0,85,700,90),true);
  assert.equal(crossesBox(box,2,0,60,700,65),false);
  const desk={...newDesk(),notebook:{x:0,y:0,visible:true,spread:0,pages:{1:leaf}}};
  checkDesk(desk);
  const mapped=remapDesk(desk,new Map([["a","b"]]));
  assert.deepEqual(mapped.notebook.pages[1].citations[1].box,box);
  for (const bad of [{x:-1},{y:Infinity},{y:750},{rows:1},{rows:31},{width:NaN}]) {
    leaf.citations[1].box={...box,...bad};
    assert.throws(()=>checkDesk(desk));
  }
});

test("long citations carry every line across leaves, respect notes and restore as one source", () => {
  const lines=Array.from({length:71},(_,i)=>String(i+1));
  const c={id:"long",bookId:"book",title:"Study",author:"A",page:7,quote:lines.join(" "),
    color:"#f7d648",rects:[[.15,.2,.3,.04]]};
  const ink=[{color:"#000000",width:.01,points:[.5,.1]}];
  const pad={x:0,y:0,visible:true,spread:0,pages:{2:{text:"notes",ink:[]},3:{text:"",ink}}};
  const plan=paginateCitation(pad,c,1,{x:0,y:25*36,width:720},lines,()=>Array(6).fill(36),(_n,box)=>box.y<180);
  assert.equal(plan.full,false);
  assert.equal(plan.blocked,false);
  assert.deepEqual(plan.parts.map(({clip})=>clip.lines.length),[4,23,24,20]);
  assert.deepEqual(plan.parts.flatMap(({clip})=>clip.lines),lines);
  assert.deepEqual(plan.parts.map(({clip})=>clip.next),[2,3,4,undefined]);
  assert.equal(plan.parts[2].clip.box.y,180);
  const notebook=replaceCitation(pad,c.id,plan.parts);
  checkDesk({...newDesk(),notebook:{...notebook,font:"badscript",textColor:"#177A5b"}});
  for (const textColor of [null,42,"red","#abc","var(--ink)"])
    assert.throws(()=>checkDesk({...newDesk(),notebook:{...notebook,textColor}}));
  assert.throws(()=>checkDesk({...newDesk(),notebook:{...notebook,font:"unknown"}}));
  const state=decodeDesk(JSON.parse(JSON.stringify({...newDesk(),notebook})));
  const restored=remapDesk(state,new Map([["book","copy"]]));
  checkDesk(restored);
  assert.equal(restored.notebook.pages[3].citations[0].bookId,"copy");
  assert.equal(restored.notebook.pages[1].citations[0].quote,c.quote);
  const removed=replaceCitation(notebook,c.id,[]);
  assert.ok(Object.values(removed.pages).every(leaf=>!leaf.citations.length));
  assert.deepEqual(removed.pages[3].ink,ink);
  assert.equal(removed.pages[2].text,"notes");
  const moved=paginateCitation(notebook,c,2,{x:30,y:0,width:500},lines,()=>Array(6).fill(36),()=>false);
  const next=replaceCitation(notebook,c.id,moved.parts);
  assert.equal(next.pages[1].citations.length,0);
  assert.equal(next.pages[2].citations[0].box.width,500);
  checkDesk({...newDesk(),notebook:next});
  const full=paginateCitation(notebook,c,96,{x:0,y:0,width:720},lines,()=>[],()=>false);
  assert.ok(full.full);
  assert.equal(notebook.pages[96],undefined);
  delete state.notebook.pages[2];
  assert.throws(()=>checkDesk(state));
});

test("desk keeps ten distinct volumes, order, locked placement, pages and archived IDs", () => {
  let d = newDesk();
  for (let i=1;i<=10;i++) d = takeBook(d,"vol-"+i,i,1.7);
  checkDesk(d);
  const all = volumes(d);
  assert.equal(new Set(all.map(v=>v.x+","+v.y)).size,10);
  d.others[1].locked = true;
  const sorted = arrange(d,1.8);
  assert.deepEqual(sorted.others[1],d.others[1]);
  const selected = takeBook(sorted,"vol-1",1,1.5);
  assert.equal(selected.others.length,9);
  assert.equal(selected.book.id,"vol-1");
  assert.throws(()=>checkDesk({...selected, others:all}));
  const restored = remapDesk(selected,new Map(all.map(v=>[v.id,"new-"+v.id])));
  assert.equal(restored.book.id,"new-vol-1");
  assert.deepEqual(volumes(restored).map(v=>v.page),volumes(selected).map(v=>v.page));
});

test("BOOKWORM02 and the desk-aware archive use distinct readable headers", async () => {
  for (const withDesk of [false, true]) {
    const writer = await archiveWriter("desk-test", withDesk);
    const meta = { count: 1, ...(withDesk ? { desk: newDesk() } : {}) };
    await writer.json(meta);
    const file = writer.finish();
    assert.equal(await file.slice(0, 10).text(), withDesk ? "BOOKWORM03" : "BOOKWORM02");
    const reader = (await archiveReader(file, "desk-test"))();
    assert.equal(reader.withDesk, withDesk);
    assert.deepEqual(await reader.json(), meta);
    reader.finish();
  }
});

test("the original BOOKWORM01 writer's single-record books remain readable", async () => {
  const fixture = Buffer.from("Qk9PS1dPUk0wMXgI6ago+bi5XSNT/K+dxeEAAAAb1SevNVbIcH3U2NYEWbhBbckWt4qpNtuSiqonAAAAEzgN1P9AspuBf6GAlrAUwIv+quc=", "base64");
  const reader = (await archiveReader(new Blob([fixture]), "test-legacy"))();
  assert.deepEqual(await reader.json(), { count: 1 });
  assert.deepEqual(await Array.fromAsync(reader.parts(3)), [new Uint8Array([1, 3, 7])]);
  reader.finish();
});

test("the edge contains one leaf for each pair of pages including an odd last page", () => {
  for (const pages of [1, 2, 3, 7, 33, 34, 35, 300, 1025]) {
    const total = Math.ceil(pages / 2);
    const first = pageStacks(pages, 0);
    assert.equal(first.thL, 0);
    assert.equal(first.right, total);
    for (let page = 1; page <= pages; page++) {
      const turned = Math.floor(page / 2);
      const { left, right, thL, thR } = pageStacks(pages, turned);
      assert.equal(left, turned);
      assert.equal(right, total - turned);
      assert.ok(Math.abs(thL + thR - first.thR) < 1e-10);
      assert.ok(Math.abs(thL / first.thR - turned / total) < 1e-10);
      if (page === pages) assert.equal(right, pages % 2);
    }
  }
  assert.equal(pageStacks(34, 17).thR, 0);
});

test("the same lifted leaf is counted once during hover, forward and backward turns", () => {
  const turning = pageStacks(34, 1, [{ dir: 1, t: 0.5, leaves: 1 }]);
  assert.equal(turning.left, 0);
  assert.equal(turning.right, 16);
  assert.deepEqual(pageStacks(34, 0, [], 1), turning);
  assert.deepEqual(pageStacks(34, 1, [], -1), turning);
  assert.deepEqual(pageStacks(34, 0, [{ dir: -1, t: 0.5, leaves: 1 }]), turning);
});

test("long jumps keep the full page range and transfer only the leaves between the two spreads", () => {
  for (const [from, target] of [[0, 17], [17, 0], [4, 14], [13, 2], [1, 2], [7, 6]]) {
    const dir = Math.sign(target - from);
    const batches = turnBatches(from, target);
    assert.equal(batches.length, Math.min(6, Math.abs(target - from)));
    let cursor = from;
    for (const batch of batches) {
      const next = cursor + dir * batch.leaves;
      assert.equal(batch.frontPage, Math.min(cursor, next) * 2 + 1);
      assert.equal(batch.backPage, Math.max(cursor, next) * 2);
      cursor = next;
    }
    assert.equal(cursor, target);
    let lastLeft = from;
    for (let i = 0; i <= 20; i++) {
      const t = dir === 1 ? i / 20 : 1 - i / 20;
      const active = batches.map(({ leaves }) => ({ dir, leaves, t }));
      const { left, right } = pageStacks(34, target, active);
      assert.equal(left + right + active.length, 17);
      assert.ok(left >= 0 && right >= 0);
      assert.ok(dir * (left - lastLeft) >= 0);
      if (i === 0) assert.equal(left, from - (dir < 0 ? active.length : 0));
      if (i === 20) assert.equal(left, target - (dir > 0 ? active.length : 0));
      lastLeft = left;
    }
  }
});

test("an empty inside cover stays flat, without an artificial page block", () => {
  for (const open of [0, 0.25, 1]) {
    for (const s of [0, 0.1, 0.5, 1]) {
      assert.equal(pageHeight(s, 0, 0.5, open), 0);
      assert.equal(pageBow(s, open, 0), 0);
    }
  }
});

test("page blocks meet at the binding and fold flat at either end of a book", () => {
  for (const left of [0.012, 0.091, 0.17]) {
    const right = 0.182 - left;
    const closed = hinge(left, right, 0);
    assert.equal(Math.abs(closed.x), 0);
    assert.equal(closed.front, left);
    assert.equal(closed.back, right);
    const opened = hinge(left, right, 1);
    assert.ok(Math.abs(opened.front - opened.back) < 1e-10);
    assert.equal(opened.x + gutterX(right, left, 1), 0);
    for (let i = 0; i <= 72; i++) {
      const s = i / 72;
      assert.equal(pageBow(s, 0, left), 0);
      assert.equal(pageSpan(s, left, 0), s);
      assert.equal(pageHeight(s, left, 0.5, 0), left);
      assert.ok(pageHeight(s, left, -0.5, 1) >= 0);
      if (i) assert.ok(pageSpan(s, left, 1) > pageSpan((i - 1) / 72, left, 1));
    }
  }
});

test("grabbing a flying page preserves progress and a drag works in both directions", () => {
  for (const t of [0, 0.2, 0.5, 0.69, 1]) {
    assert.ok(Math.abs(dragTurn(t, 0, 0.9) - t) < 1e-9);
    assert.ok(dragTurn(t, 0.1, 0.9) >= t);
    assert.ok(dragTurn(t, -0.1, 0.9) <= t);
    assert.equal(dragTurn(t, 2, 0), 1);
    assert.equal(dragTurn(t, -2, 0), 0);
  }
});

test("master and group switches preserve individual levels and mute both effects and ambience", () => {
  const s = sanitize({ volume: 0.5, ambience: "rain", mix: {
    flip: { level: 0.3, muted: true }, highlight: { level: 0.8 }, rain: { level: 0.4 },
  } });
  assert.equal(soundLevel(s, "flip"), 0);
  assert.equal(soundLevel(s, "open"), 0.5);
  assert.equal(soundLevel(s, "rain"), 0.2);
  assert.equal(soundLevel(s, "fire"), 0);
  assert.equal(soundLevel(s, "underline"), 0.5);
  assert.equal(soundLevel(s, "highlight"), 0.4);
  assert.equal(soundLevel({ ...s, toolSound: false }, "highlight"), 0);
  for (const channel of SOUND_CHANNELS) {
    assert.equal(soundLevel({ ...s, audioEnabled: false }, channel), 0);
    assert.equal(soundLevel({ ...s, volume: 0 }, channel), 0);
  }
  const saved = sanitize(JSON.parse(JSON.stringify(s)));
  saved.mix.flip.muted = false;
  assert.equal(soundLevel(saved, "flip"), 0.15);
});

test("legacy settings and malformed levels are safe", () => {
  assert.equal(soundLevel(sanitize({ sound: false }), "pen"), 0);
  const s = sanitize({ sound: false, toolSound: true, volume: 3, mix: {
    pen: { level: -1 }, pencil: { level: NaN },
  } });
  assert.equal(soundLevel(s, "open"), 0);
  assert.equal(soundLevel(s, "pen"), 0);
  assert.equal(soundLevel(s, "pencil"), 1);
});

test("book map preserves facing pages and covers every sheet once, including partial spreads", () => {
  for (const count of [1, 2, 15, 16, 17, 32, 99, 10000]) {
    const seen = [];
    for (let page = 1; page <= count;) {
      const { first, last, spreads } = mapBlock(page, count);
      assert.equal(first, page);
      assert.ok(spreads.length <= 8);
      assert.equal(mapBlock(last, count).first, first);
      for (const pair of spreads) {
        if (pair.length === 2) assert.equal(pair[0] % 2, 0);
        else assert.ok(pair[0] === 1 || pair[0] === count);
        seen.push(...pair);
      }
      page = last + 1;
    }
    assert.deepEqual(seen, Array.from({ length: count }, (_, i) => i + 1));
  }
});

function setup(send) {
  const disk = new Map(), status = [];
  const queue = new Outbox({
    put: async edit => disk.set(edit.key, edit),
    remove: async key => disk.delete(key),
  }, send, failed => status.push(failed));
  return { queue, disk, status };
}

test("failed progress survives retry and newer progress wins during a slow save", async () => {
  let release;
  const sent = [];
  const { queue, disk, status } = setup(async edit => {
    sent.push(edit.value);
    if (sent.length === 1) throw Error("offline");
    if (sent.length === 2) await new Promise(resolve => { release = resolve; });
  });
  const page = value => queue.add({ key: "page", value });
  page(45);
  await tick();
  assert.equal(status.at(-1), true);
  assert.equal(disk.get("page").value, 45);
  queue.retry();
  await tick();
  page(46);
  page(47);
  await tick();
  assert.equal(disk.get("page").value, 47);
  release();
  await tick();
  assert.deepEqual(sent, [45, 45, 47]);
  assert.equal(disk.size, 0);
  assert.equal(status.at(-1), false);
});

test("a remote snapshot cannot undo a failed edit or resurrect a pending deletion", async () => {
  const { queue, disk } = setup(async () => { throw Error("offline"); });
  queue.add({ key: "a", value: { id: "a", color: "red" } });
  queue.add({ key: "b", value: null });
  await tick();
  assert.deepEqual(overlay([{ id: "a" }, { id: "b" }, { id: "c" }], disk.values()),
    [{ id: "a", color: "red" }, { id: "c" }]);
});

const book = { id: crypto.randomUUID(), title: "Demo", pageCount: 20 };
const hash = await fingerprint(new Uint8Array([1, 2, 3]));
const marks = Object.entries({
  bookmark: { label: "Map" }, note: { x: .1, y: .2, text: "Check" },
  pen: { points: [[.1,.1],[.2,.2]], width: .01 }, pencil: { points: [[0,0]] },
  underline: { rects: [[0,.1,.3,.1]] }, highlight: { rects: [[.2,.2,.2,.2]], quote: "Hi" },
}).map(([type, data]) => ({ type, data, color: "#bb1122", page: 3, id: crypto.randomUUID(), createdAt: new Date().toISOString() }));
const copy = await backup(book, hash, 12, marks);

test("annotation filters combine type and trash without changing the remaining order", () => {
  const deleted = { ...marks[0], id: crypto.randomUUID(), deletedAt: new Date().toISOString() };
  const annotations = [...marks, deleted];
  assert.deepEqual(filterAnnotations(annotations), annotations.slice(0, -1));
  assert.deepEqual(filterAnnotations(annotations, "note"), [marks[1]]);
  assert.deepEqual(filterAnnotations(annotations, "bookmark"), [marks[0]]);
  assert.deepEqual(filterAnnotations(annotations, "all", true), [deleted]);
  assert.deepEqual(filterAnnotations(annotations, "highlight", true), []);
  assert.deepEqual(filterAnnotations(annotations, "pen", true), []);
});

test("round-trip every mark type, reimport after rename and preserve conflicts", async () => {
  const raw = JSON.stringify(copy);
  assert.deepEqual(await restore(raw, book, hash, []), { additions: copy.annotations, page: 12, conflicts: 0 });
  const other = { ...book, id: crypto.randomUUID(), title: "Renamed" };
  const { additions } = await restore(raw, other, hash, []);
  assert.equal(additions[0].id, marks[0].id);
  additions[0].color = "#000000";
  assert.deepEqual(await restore(raw, other, hash, additions), { additions: [], page: 12, conflicts: 1 });
});

test("reject mismatched books, corrupt geometry, unsupported versions and duplicate IDs", async () => {
  for (const change of [{ sha256: "wrong" }, { version: 2 }, { page: 0 }, { annotations: [...marks, marks[0]] },
    { annotations: [...marks, { ...marks[2], id: crypto.randomUUID(), data: { points: [[0,9]] } }] }])
    await assert.rejects(restore(JSON.stringify({ ...copy, ...change }), book, hash, []));
});

test("focus follows the chosen column, a raster figure, or the tap on a blank page", () => {
  const words = Array.from({ length: 10 }, (_, i) => [.08, .54].map(x =>
    ({ x, y: .4 + .02 * i, w: .38, h: .018 }))).flat();
  assert.ok(regionAt(words, undefined, .3, .5).x < .35);
  assert.ok(regionAt(words, undefined, .7, .5).x > .65);
  const mask = new Uint8Array(40000);
  for (let y = 50; y < 100; y++) mask.fill(1, y * 200 + 30, y * 200 + 90);
  const figure = regionAt([], mask, .25, .32);
  assert.equal(figure.height, .25);
  assert.equal(figure.x, .3);
  assert.equal(regionAt([], undefined, .23, .7).x, .23);
});

test("a second device cannot erase a concurrent edit or overwrite it on retry", () => {
  const base = copy.annotations[1];
  const a = { ...base, updatedAt: "2030-01-01T00:00:01Z", data: { ...base.data, text: "A" } };
  const b = { ...a, data: { ...base.data, text: "B" } };
  const remove = { ...base, deletedAt: "2030-01-01T00:00:02Z", updatedAt: "2030-01-01T00:00:02Z" };
  assert.equal(resolveWrite(base, a, [base.updatedAt]), "write");
  assert.equal(resolveWrite(a, b, [base.updatedAt]), "copy");
  assert.equal(resolveWrite(a, remove, [base.updatedAt]), "rejected");
  assert.equal(resolveWrite(remove, b, [base.updatedAt]), "draft");
  assert.equal(resolveWrite(a, a, [base.updatedAt]), "skip");
  assert.equal(resolveWrite(a, remove, [a.updatedAt]), "write");
});

test("checksum catches valid-looking edits, legacy files still load, tombstones never delete on import", async () => {
  await assert.rejects(restore(JSON.stringify({ ...copy, page: 11 }), book, hash, []));
  const legacy = { format: "bookworm", version: 1, title: book.title, bookId: book.id,
    pageCount: 20, page: 12, sha256: hash, annotations: marks };
  assert.deepEqual((await restore(JSON.stringify(legacy), book, hash, [])).additions, copy.annotations);
  const deleted = { ...marks[0], deletedAt: new Date().toISOString() };
  const raw = JSON.stringify(await backup(book, hash, 2, [deleted]));
  assert.deepEqual(await restore(raw, book, hash, marks), { additions: [], page: 2, conflicts: 1 });
  assert.equal((await restore(raw, book, hash, [])).additions[0].deletedAt, deleted.deletedAt);
  for (const invalid of [[marks[0], marks[0]], [{ ...marks[1], data: { x: 9, y: 1, text: "x" } }]]) {
    await assert.rejects(restore(JSON.stringify(await backup(book, hash, 1, invalid)), book, hash, []));
  }
});

test("reverse selections preserve surrounding text", () => {
  assert.deepEqual(textAnchor("before a b after".split(" ").map(t => ({ t })), 2, 1),
    { prefix: "before", quote: "a b", suffix: "after" });
});

test("editor retains opening revision despite a remote snapshot and equal device clocks", () => {
  const opened = copy.annotations[1];
  const remote = revise(opened, { ...opened, data: { ...opened.data, text: "remote" } });
  const mine = { ...revise(opened, opened), updatedAt: remote.updatedAt };
  assert.notEqual(versionOf(remote), versionOf(mine));
  assert.equal(resolveWrite(remote, mine, [versionOf(opened)]), "copy");
  assert.equal(resolveWrite(remote, revise(opened, null), [versionOf(opened)]), "rejected");
  const removed = revise(remote, null);
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)], true), "write");
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)], true), "rejected");
});

test("a rejected queued deletion schedules reconciliation after overlay removal", async () => {
  const { queue } = setup(async () => "rejected");
  const results = [];
  queue.onSettled = (edit, result) => results.push([queue.pending.has(edit.key), result]);
  queue.add({ key: marks[1].id, value: revise(marks[1], null), bases: [marks[1].createdAt] });
  await tick();
  assert.deepEqual(results, [[false, "rejected"]]);
});

test("page history survives reload, branches after back and keeps recent pages unique", () => {
  const trail = new ReadingTrail(500, 1, null);
  for (const page of [2, 3, 12, 3]) trail.visit(page);
  assert.deepEqual(trail.recent, [3, 12, 2, 1]);
  assert.equal(trail.move(-1), 12);
  const restored = new ReadingTrail(500, 12, JSON.stringify(trail));
  assert.equal(restored.move(1), 3);
  restored.move(-1);
  restored.visit(8);
  assert.equal(restored.move(1), undefined);
  assert.equal(restored.move(-1), 12);
  for (let n = 30; n < 150; n++) restored.visit(n);
  assert.equal(restored.pages.length, 60);
  assert.equal(restored.recent.length, 10);
  assert.equal(restored.current, 149);
});

test("pace is per page and ignores jumps, quick flips and long pauses", () => {
  const trail = new ReadingTrail(20, 5, null);
  trail.sample(1, 1);
  trail.sample(25, 4);
  trail.sample(301, 1);
  trail.sample(30, 1);
  trail.sample(60, 2);
  assert.equal(trail.minutes(20), null);
  trail.sample(180, 1);
  assert.equal(trail.minutes(20), 8);
  assert.equal(trail.minutes(9), 3);
  assert.equal(new ReadingTrail(20, 5, JSON.stringify(trail)).minutes(20), 8);
});

test("a synced page takes precedence over local resume and broken storage is ignored", () => {
  const trail = new ReadingTrail(20, 5, null);
  trail.visit(5, "text");
  trail.setAnchor({ page: 5, block: 4, fraction: .35 });
  const saved = JSON.stringify(trail);
  assert.deepEqual(new ReadingTrail(20, 5, saved).anchor, trail.anchor);
  assert.equal(new ReadingTrail(20, 5, saved).view, "text");
  assert.equal(new ReadingTrail(20, 9, saved).view, "book");
  assert.equal(new ReadingTrail(20, 9, saved).current, 9);
  assert.deepEqual(new ReadingTrail(20, 7, "{").pages, [7]);
  assert.deepEqual(new ReadingTrail(20, 7, '{"count":20,"pages":[0,90],"cursor":0}').pages, [7]);
});
