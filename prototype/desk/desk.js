import * as T from "three";
import {assets,surface,tools,closed,opened,slip,notebook,shelfBoard,ink,release} from "./objects.js";
const books = [
  {title:"География чтения", pages:[
    [18,"Знакомая строка","Закройте книгу. Вспомните, где на развороте находилось важное для вас предложение.","Иногда место вспоминается раньше слов.","Верхний угол, заметка карандашом, край рисунка. Всё это помогает начать поиск."],
    [20,"На полях","К чему возвращается читатель, когда снова открывает книгу?","Пометка сохраняет и вопрос, который мы задали тексту.","Ответ может встретиться через несколько глав."],
    [22,"Второе чтение","На этот раз я сперва заметил сноску. Она меняет смысл предыдущей главы.","Первое впечатление стоит записать отдельно.","Так становится видно, как менялось понимание текста."]
  ]},
  {title:"Дневник наблюдений", pages:[
    [42,"У окна","Я помнил страницу почти целиком. Наверху стояла таблица, справа виднелся след карандаша.","Сама фраза оказалась на другом листе.","Я проверил по книге и исправил свою запись."],
    [44,"В библиотеке","Взял другое издание и не сразу нашёл нужное место. Нумерация изменилась.","Я узнал абзац по слову «пристань».","В следующий раз оставлю в тетради и первые слова."],
    [46,"Вечером","Отложил обе книги и попробовал воспроизвести доводы по памяти.","Два наблюдения я по ошибке приписал одному автору.","Проверил записи, разложил цитаты рядом."]
  ]},
  {title:"Искусство заметки", pages:[
    [64,"Чужая речь","Выпишите одно предложение. Рядом оставьте место для собственной мысли.","Граница между цитатой и пересказом должна быть видна.","Не забудьте записать страницу."],
    [66,"Сравнение","Разместите рядом две записи, сделанные в разное время.","В чём расходятся авторы?","Сохраните вопрос, даже если пока не знаете ответа."],
    [68,"После чтения","Просмотрите выписки и составьте из них короткий план.","Дайте каждому пункту своё название.","В конце проверьте, на что опирается каждый вывод."]
  ]}
];
const $=s=>document.querySelector(s), canvas=$("#world"), dialog=$("dialog"),panel=$("#panel");
const key="bookworm-table-prototype-3d-v2";
const newBook=(i,x,y,open=false)=>({type:"book",i,p:0,x,y,open,marks:[]});
function start(name,example=false){
  const main=newBook(0,0,0,true);
  const pad={type:"pad",x:4.86,y:.14,text:example?"Можно ли доверять памяти о месте?\n\nСравнить два источника.":"",entries:[]};
  const objects=[main,pad];
  if(example){
    const first=books[0].pages[0][2].split(" ").length;
    main.marks.push({p:0,side:0,start:first,end:first+books[0].pages[0][3].split(" ").length-1});
    objects.push(newBook(1,-4.68,1.06),{type:"card",x:-4.69,y:-1.74,i:1,p:0,side:0,src:"Дневник наблюдений · с. 42",quote:books[1].pages[0][3],note:"А если издание другое?"});
  }
  return {name,objects,active:0,view:{x:0,y:0,size:13.9}};
}
let db={tables:[start("Мой стол",true)],current:0};
try{db=JSON.parse(localStorage.getItem(key))||db}catch{}
let desk=db.tables[db.current],shelf=false,focus=false,tool=false,selected=null,previous=null;
let renderer,camera,ray,scene,marker,gesture,timer,ghost;
const groups=new Map(),world=new T.Group(),store=new T.Group(),pens=new T.Group();
const lowMotion=matchMedia("(prefers-reduced-motion: reduce)");

const pad=()=>desk.objects.find(o=>o.type==="pad");
const active=()=>desk.objects.find(o=>o.type==="book"&&o.i===desk.active);
function tell(text){
  clearTimeout(timer);$("#msg").textContent=text;
  timer=setTimeout(()=>$("#msg").textContent="",3100);
}
function save(){try{localStorage.setItem(key,JSON.stringify(db))}catch{tell("Изменения пока только в памяти вкладки")}}
function frame(){renderer.render(scene,camera)}
function bounds(o){
  if(o.type==="card")return [2.65,1.7];
  if(o.type==="pad")return [3.05,4.1];
  return o.open?[6.23,4.5]:[2.38,3.25];
}
function overlaps(a,b,gap=.12){
  const [w,h]=bounds(a),[u,v]=bounds(b);
  return Math.abs(a.x-b.x)<(w+u)/2+gap&&Math.abs(a.y-b.y)<(h+v)/2+gap;
}
function free(o,x,y){
  const spot=(x,y)=>{o.x=x;o.y=y;return !desk.objects.some(j=>j!==o&&overlaps(o,j))};
  if(spot(x,y))return;
  for(let radius=1;radius<160;radius++){
    for(let n=0;n<24;n++){
      const a=n*Math.PI/12;
      if(spot(x+Math.cos(a)*radius*.5,y+Math.sin(a)*radius*.5))return;
    }
  }
}
function makeObject(o){
  const g=groups.get(o)||new T.Group();
  if(groups.has(o))release(g);
  if(o.type==="book"){
    if(o.open)opened(g,books[o.i],o);else closed(g,books[o.i],o.i);
  }else if(o.type==="pad")notebook(g,o);
  else slip(g,o);
  g.rotation.z=o.type==="card"?-.046:o.type==="pad"?-.036:o.open?0:.093;
  g.position.set(o.x,o.y,0);g.userData.item=o;
  groups.set(o,g);world.add(g);return g;
}
function rebuild(){
  release(world);groups.clear();desk.objects.forEach(makeObject);
}
function fit(list=desk.objects){
  let l=Infinity,r=-Infinity,t=-Infinity,b=Infinity;
  for(const o of list){
    const [w,h]=bounds(o);
    l=Math.min(l,o.x-w/2);r=Math.max(r,o.x+w/2);
    t=Math.max(t,o.y+h/2);b=Math.min(b,o.y-h/2);
  }
  return {x:(l+r)/2,y:(t+b)/2,size:Math.max((r-l)*1.12,(t-b)*innerWidth/Math.max(180,innerHeight-194)*1.1,5)};
}
let flight=0;
function look(animate=false){
  const target=shelf?{x:0,y:0,size:Math.max(9.4,5.3*innerWidth/(innerHeight-180))}:focus?fit([active()]):desk.view;

  const size=Math.max(target.size,shelf||focus?0:4.8*innerWidth/Math.max(innerHeight-160,210));
  const z=size/2/Math.tan(camera.fov*Math.PI/360)/camera.aspect;
  const tilt=shelf?.035:focus?.025:.146;
  const dest=new T.Vector3(target.x,target.y-z*Math.sin(tilt),z*Math.cos(tilt));
  const from=camera.position.clone(),start=camera.rotation.x, stamp=performance.now();
  cancelAnimationFrame(flight);
  const run=now=>{
    const t=animate&&!lowMotion.matches?Math.min(1,Math.max(0,(now-stamp)/240)):1;
    const e=1-(1-t)**3;
    camera.position.lerpVectors(from,dest,e);
    camera.rotation.x=start+(tilt-start)*e;frame();
    if(t<1)flight=requestAnimationFrame(run);
  };
  run(stamp);
}
function ui(){
  $("#name").textContent=shelf?"Выберите книгу":desk.name+" ▾";
  $("#name").disabled=shelf;$("#shelf").disabled=shelf;$("#items").disabled=shelf;
  $("#home").disabled=shelf;$("#tools").hidden=shelf;$("#shelfbar").hidden=!shelf;
  const o=active(),p=books[o.i].pages[o.p][0];
  $("#number").textContent=p+" · "+(p+1);
  $("#read").textContent=focus?"К столу":"Читать";
  $("#prev").disabled=!o.p;
  $("#next").disabled=o.p===books[o.i].pages.length-1;
  $("#marker").setAttribute("aria-pressed",String(tool));
  $("#extract").hidden=!selected;$("#back").hidden=!previous;
  $("#hint").textContent=shelf?"Нажмите на переплёт, чтобы взять книгу с полки":selected?(focus?"Нажмите «Выписать» и выберите место":"Тяните выделение на стол или в блокнот"):tool?"Проведите по словам маркером":focus?"":"Двигайте стол за свободное место, книгу за корешок";
  world.visible=pens.visible=!shelf;store.visible=shelf;
  for(const [obj,g] of groups)g.visible=!focus||obj===o;
  pens.visible=!shelf&&!focus&&!desk.objects.some(o=>o.type!=="pad"&&o.y< -2.1&&Math.abs(o.x-4.6)<2.5);
}
function update(animate=false){ui();look(animate);save()}
function resize(){
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  if(shelf)showShelf();else {ui();look()}
}
function showShelf(){
  shelf=true;release(store);shelfBoard(store);
  books.forEach((b,i)=>{
    const g=new T.Group();g.userData.shelfId=i;closed(g,b,i);
    g.position.set((i-1)*2.91,0,.09);
    store.add(g);
  });
  update();
}
function take(i,move=true){
  shelf=false;focus=false;selected=null;tool=false;
  let obj=desk.objects.find(o=>o.type==="book"&&o.i===i);
  const old=active();
  if(!obj){
    obj=newBook(i,0,0,true);
    free(obj,old.x,old.y-5);desk.objects.push(obj);makeObject(obj);
  }else if(!obj.open){
    obj.open=true;free(obj,obj.x,obj.y);makeObject(obj);
  }
  desk.active=i;
  if(move)desk.view=fit(old===obj?[obj]:[old,obj]);
  update(true);return obj;
}
function turn(by){
  const o=active();const p=o.p+by;

  if(p<0||p>=books[o.i].pages.length)return;
  o.p=p;selected=null;makeObject(o);update();
}
function hit(x,y){
  ray.setFromCamera({x:2*x/innerWidth-1,y:1-2*y/innerHeight},camera);
  const ground=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1)),new T.Vector3());
  const pool=shelf?[store]:[...groups.values()].filter(g=>g.visible);
  if(!shelf&&!focus&&pens.visible)pool.push(marker);
  const point=ray.intersectObjects(pool,true)[0];
  let node=point?.object;
  while(node&&!node.userData.item&&node.userData.shelfId===undefined&&node!==marker)node=node.parent;
  const o=node?.userData.item,pg=point?.object.userData.words?point.object:null;
  let word=-1;
  if(pg){
    const u=point.uv.x*800,v=(1-point.uv.y)*1120;
    word=pg.userData.words.findIndex(a=>u>=a.x-7&&u<=a.x+a.w+7&&v>=a.y-41&&v<=a.y+14);
  }
  return {x,y,ground,o,pg,word,uv:point?.uv,book:node?.userData.shelfId,pen:node===marker};
}
function payload(o,pg,m){
  const {words}=pg.userData;
  const quote=words.slice(m.start,m.end+1).map(a=>a.text).join(" ");
  const data=books[o.i];
  return {type:"card",i:o.i,p:o.p,side:m.side,quote,note:"",src:data.title+" · с. "+(data.pages[o.p][0]+m.side)};
}
function append(c){
  pad().entries.push({...c});makeObject(pad());selected=null;tool=false;
  tell("Выписка добавлена в блокнот");ui();frame();save();
}
function drop(c,spot){
  if(spot?.o===pad()){append(c);return}
  const object={...c};
  free(object,spot?.ground.x??active().x-1.9,spot?.ground.y??active().y-3.58);
  desk.objects.push(object);makeObject(object);
  selected=null;tool=false;focus=false;
  const projected=groups.get(object).position.clone().project(camera);
  if(!spot||spot.o||Math.abs(projected.x)>.78||Math.abs(projected.y)>.63)desk.view=fit([active(),object]);
  update(true);tell("Выписка на столе. Нажмите на неё, чтобы дописать мысль");
}
function resetSelection(){tool=false;selected=null;ui()}
function marking(g,h){
  if(h.pg===g.pg&&h.word>=0)g.end=h.word;
  const m={p:g.o.p,side:g.pg.userData.side,start:Math.min(g.word,g.end),end:Math.max(g.word,g.end)};
  return m;
}
function refreshPage(g,preview){
  const list=g.o.marks.filter(m=>m.p===g.o.p);
  ink(g.pg,preview?[{...preview,preview:true},...list]:list);frame();
}
function clearGesture(){
  const g=gesture;
  if(ghost){scene.remove(ghost);release(ghost);ghost=null}
  if(g?.kind==="mark")refreshPage(g);
  if(g?.kind==="move")groups.get(g.o).position.set(g.o.x,g.o.y,0);
  gesture=null;frame();
}
function down(e){
  if(!e.isPrimary||gesture)return;
  const pan=e.button===1&&!focus&&!shelf;
  if(e.button!==0&&!pan)return;
  canvas.setPointerCapture(e.pointerId);
  const h=hit(e.clientX,e.clientY);
  const {o,pg,word}=h;
  gesture={...h,pointer:e.pointerId,kind:"click",end:word,view:{...desk.view}};
  if(pan){gesture.kind="pan";return}
  if(shelf||h.pen)return;
  if(!o){gesture.kind=focus?"ignore":"pan";return}
  if(o.type==="book"&&o.open){
    if(o.i!==desk.active){desk.active=o.i;selected=null;ui();save()}
    const m=pg&&o.marks.find(m=>m.p===o.p&&m.side===pg.userData.side&&m.start<=word&&word<=m.end);
    if(m){gesture.kind="extract";gesture.card=payload(o,pg,m)}
    else if(pg&&word>=0&&tool)gesture.kind="mark";
    else if(!focus&&(!pg||h.uv.y>.92||Math.abs(h.ground.x-o.x)<.19))gesture.kind="move";
    else gesture.kind="leaf";
  }else gesture.kind="move";
}
function move(e){
  const h=hit(e.clientX,e.clientY),g=gesture;
  if(!g||g.pointer!==e.pointerId){
    canvas.style.cursor=h.pg&&tool?"text":h.pg||h.pen||h.book!==undefined?"pointer":focus?"default":"grab";return;
  }
  if(!g.moved&&Math.hypot(h.x-g.x,h.y-g.y)<5)return;
  g.moved=true;
  if(g.kind==="pan"){
    const step=g.view.size/innerWidth;
    desk.view.x=T.MathUtils.clamp(g.view.x-(h.x-g.x)*step,-52,52);
    desk.view.y=T.MathUtils.clamp(g.view.y+(h.y-g.y)*step,-52,52);
    look();
  }else if(g.kind==="move"){
    groups.get(g.o).position.set(g.o.x+h.ground.x-g.ground.x,g.o.y+h.ground.y-g.ground.y,.49);frame();
  }else if(g.kind==="mark"||g.kind==="extract"){
    if(g.kind==="mark"){
      const m=marking(g,h);refreshPage(g,m);g.card=payload(g.o,g.pg,m);
    }
    if(h.o!==g.o&&!focus){
      if(!ghost){ghost=new T.Group();slip(ghost,g.card);ghost.scale.setScalar(.58);scene.add(ghost)}
      ghost.position.set(h.ground.x,h.ground.y,.55);
      ghost.visible=true;
      $("#hint").textContent=h.o===pad()?"Отпустите, чтобы добавить в блокнот":"Отпустите, чтобы оставить карточку";
    }else if(ghost)ghost.visible=false;
    frame();
  }
}
function up(e){
  if(gesture?.pointer!==e.pointerId)return;
  const g=gesture;gesture=null;
  if(ghost){scene.remove(ghost);release(ghost);ghost=null;frame()}
  if(!g)return;
  const h=hit(e.clientX,e.clientY);
  if(shelf){if(g.book!==undefined&&!g.moved)take(g.book);return}
  if(g.kind==="pan"){save();return}
  if(g.pen){toggleMarker();return}
  const o=g.o;
  if(!o)return;
  if(g.kind==="move"){
    if(!g.moved){
      if(o.type==="pad")editPad();
      else if(o.type==="card")editCard(o);
      else if(!o.open)take(o.i);
      else {desk.active=o.i;update()}
      return;
    }
    const group=groups.get(o),x=group.position.x,y=group.position.y;
    const onPad=o.type==="card"&&Math.abs(h.ground.x-pad().x)<1.5&&Math.abs(h.ground.y-pad().y)<2;
    if(onPad)append(o);else free(o,x,y);
    group.position.set(o.x,o.y,0);frame();save();return;
  }
  if(g.kind==="leaf"){
    const dx=h.x-g.x;
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(h.y-g.y))turn(dx<0?1:-1);
    else if(!g.moved&&g.pg){
      const side=g.pg.userData.side;
      if((side===0)&&g.uv.x<.16)turn(-1);
      else if((side===1)&&g.uv.x>.84)turn(1);
      else if(!focus){focus=true;update(true)}
    }
    return;
  }
  if(g.kind==="mark"||g.kind==="extract"){
    if(g.kind==="mark"){
      const m=marking(g,h);
      o.marks.push(m);g.card=payload(o,g.pg,m);refreshPage(g);
    }
    selected=g.card;tool=false;
    if(g.moved&&h.o!==o&&!focus)drop(selected,h);else {ui();save()}
  }
}
function toggleMarker(){
  tool=!tool;selected=null;ui();
}
function pop(title){
  panel.replaceChildren();const h=document.createElement("h2");h.textContent=title;panel.append(h);
  if(!dialog.open)dialog.showModal();
}
function line(text){
  const p=document.createElement("p");p.textContent=text;panel.append(p);
}
function button(text,action){
  const b=document.createElement("button");b.textContent=text;
  b.onclick=()=>{dialog.close();action()};panel.append(b);
}
function field(obj,k,multi=true){
  const el=document.createElement(multi?"textarea":"input");
  el.value=obj[k];el.setAttribute("aria-label",multi?"Моя запись":"Название стола");
  if(!multi)el.maxLength=45;
  else el.oninput=()=>{obj[k]=el.value;makeObject(obj);frame();save()};
  panel.append(el);return el;
}
function source(c){
  if(c.i===undefined)return;
  button("К источнику · с. "+(books[c.i].pages[c.p][0]+c.side),()=>{
    const old=active(),ref=desk.objects.find(o=>o.type==="book"&&o.i===c.i);
    previous={id:old.i,view:{...desk.view},focus,ref,at:ref?.p,x:ref.x,y:ref.y,open:ref.open};
    const o=take(c.i,false);o.p=c.p;makeObject(o);focus=true;update(true);
  });
}
function editPad(){
  const o=pad();
  pop("Блокнот");field(o,"text");
  button("Готово",()=>{});
  if(!o.entries.length)line("Выписки с указанием источника появятся здесь.");
  [...o.entries].reverse().forEach(c=>{
    line([c.quote&&"«"+c.quote+"»",c.src,c.note].filter(Boolean).join("  "));source(c);
  });
}
function editCard(o){
  pop(o.src||"Карточка");if(o.quote)line("«"+o.quote+"»");
  field(o,"note");
  button("Готово",()=>{});button("В блокнот",()=>append(o));source(o);
  button("Убрать",()=>{
    if(!confirm("Убрать карточку? Выделение и записи в блокноте останутся."))return;
    desk.objects=desk.objects.filter(j=>j!==o);rebuild();update();
  });
}
function chooseTable(i){
  db.current=i;desk=db.tables[i];focus=false;shelf=false;selected=null;previous=null;tool=false;
  rebuild();update();
}
$("#name").onclick=()=>{
  pop("Письменный стол");
  const title=field(desk,"name",false);
  button("Переименовать",()=>{desk.name=title.value.trim()||desk.name;update()});
  button("＋ Другой стол",()=>{
    pop("Новый стол");const input=field({name:"Стол "+(db.tables.length+1)},"name",false);
    input.select();
    button("Создать",()=>{
      const d=start(input.value.trim()||"Новый стол");db.tables.push(d);chooseTable(db.tables.length-1);
    });
  });
  db.tables.forEach((t,i)=>{if(t!==desk)button(t.name,()=>chooseTable(i))});
};
$("#items").onclick=()=>{
  pop("На столе");
  for(const o of desk.objects){
    const title=o.type==="book"?books[o.i].title:o.type==="pad"?"Блокнот":(o.note||o.quote||"Карточка").slice(0,26);
    button(title,()=>{
      if(o.type==="book"){take(o.i,false);focus=true;update(true)}
      else if(o.type==="pad")editPad();else editCard(o);
    });
  }
  button("＋ Чистая карточка",()=>{
    const o={type:"card",note:""};free(o,desk.view.x,desk.view.y);
    desk.objects.push(o);makeObject(o);focus=false;desk.view=fit(desk.objects);update();editCard(o);
  });
  if(desk.objects.filter(o=>o.type==="book"&&o.open).length>1)button("Закрыть книгу «"+books[active().i].title+"»",()=>{
    const o=active();o.open=false;makeObject(o);
    desk.active=desk.objects.find(o=>o.type==="book"&&o.open).i;focus=false;selected=null;update();
  });
};
$("#shelf").onclick=showShelf;
$("#cancel").onclick=()=>{shelf=false;update()};
$("#marker").onclick=toggleMarker;
$("#extract").onclick=()=>{
  pop("Куда поместить выписку?");line(selected.quote);
  button("На стол",()=>drop(selected));button("В блокнот",()=>append(selected));
};
$("#home").onclick=()=>{
  focus=false;desk.view=fit();resetSelection();update(true);
};
$("#read").onclick=()=>{focus=!focus;update(true)};
$("#prev").onclick=()=>turn(-1);$("#next").onclick=()=>turn(1);
$("#back").onclick=()=>{
  const p=previous;previous=null;
  if(p.ref){Object.assign(p.ref,{p:p.at,x:p.x,y:p.y,open:p.open});makeObject(p.ref)}
  desk.active=p.id;desk.view=p.view;focus=p.focus;resetSelection();update(true);
};
$("#help").onclick=()=>{
  pop("Как читать за столом");
  line("＋ открывает полку. Выберите обложку. Чтобы переместить том, тяните за корешок или верхнюю кромку. По дереву перемещается камера. Колесо над столом меняет масштаб. Удерживайте среднюю кнопку мыши для обзора поверх предметов.");
  line("Листайте горизонтальным жестом или стрелками. «Читать» приближает активную книгу и блокирует стол. Esc возвращает обзор.");
  line("Включите маркер (H), проведите по словам. Тяните жёлтую фразу на дерево или на блокнот. Можно нажать на неё и выбрать «Выписать». Нажмите на бумагу для записи.");
  line("Демо Three.js с тремя вымышленными книгами. Название сверху открывает меню столов. Пробные записи сохраняются в этом браузере без пароля. Данные Bookworm не используются.");
  button("Сбросить пример",()=>{if(confirm("Удалить все пробные столы этого макета?")){db.tables=[start("Мой стол",true)];chooseTable(0)}});
};
function init(img){
  renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  camera=new T.PerspectiveCamera(31,1,.05,260);
  scene=new T.Scene();ray=new T.Raycaster();
  surface(scene,img);scene.add(world,store,pens);marker=tools(pens);
  rebuild();ui();resize();$("#msg").textContent="";
  canvas.onmousedown=e=>{if(e.button===1)e.preventDefault()};
  canvas.onpointerdown=down;canvas.onpointermove=move;canvas.onpointerup=up;
  canvas.onpointercancel=()=>{clearGesture();ui()};
  window.addEventListener("blur",canvas.onpointercancel);
  canvas.onwheel=e=>{
    e.preventDefault();
    if(focus||shelf||gesture||hit(e.clientX,e.clientY).o)return;
    if(e.deltaX&&!e.ctrlKey){
      const step=desk.view.size/innerWidth;
      desk.view.x=T.MathUtils.clamp(desk.view.x+e.deltaX*step,-52,52);
      desk.view.y=T.MathUtils.clamp(desk.view.y-e.deltaY*step,-52,52);look();save();return;
    }
    const anchor=hit(e.clientX,e.clientY).ground;
    desk.view.size=T.MathUtils.clamp(desk.view.size*Math.exp(.001*e.deltaY),5,60);
    look();const after=hit(e.clientX,e.clientY).ground;
    desk.view.x=T.MathUtils.clamp(desk.view.x+anchor.x-after.x,-52,52);
    desk.view.y=T.MathUtils.clamp(desk.view.y+anchor.y-after.y,-52,52);look();save();
  };
  window.onresize=resize;
  window.onkeydown=e=>{
    if(dialog.open||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==="Escape"&&gesture){clearGesture();ui();return}
    if(gesture)return;
    if(e.key==="Escape"){
      if(shelf)shelf=false;
      else if(tool||selected)resetSelection();
      else focus=false;
      update(true);return;
    }
    if(shelf)return;
    if(e.code==="KeyH")toggleMarker();
    if(e.key==="ArrowLeft")turn(-1);
    if(e.key==="ArrowRight")turn(1);
  };
}
assets().then(init).catch(err=>{console.error(err);$("#msg").textContent="Не удалось открыть 3D-стол. Проверьте поддержку WebGL 2 и файлы макета."});
