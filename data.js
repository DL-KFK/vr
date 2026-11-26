/* Спільні дані хабу: джерело списку, розбір таблиці, типи й статуси, спеціальні посилання.
   Підключається в index.html і view.html. */
/* ===== Налаштування =====
   SHEET_CSV — посилання на Google-таблицю, опубліковану як CSV
   (Файл → Поділитися → Опублікувати в інтернеті → CSV). Порожньо — береться materials.json поруч. */
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQznX9UXPQtTPvhOkOgQc3iViKQti80N5cuvypgMpB6bquJzJImwrKq-fs4Oi-fby3f62DjRbqXGDq3/pub?gid=1171261909&single=true&output=csv';

const TYPES = {
  'відео 360': {icon:'🎬', color:'#7b3fe4', how:'Відео з YouTube на окулярах відкривається в додатку YouTube: запустіть відео й натисніть значок окулярів (VR) у плеєрі. Відео з інших сайтів — розгорніть на весь екран і повертайте голову.'},
  'тур':       {icon:'🧭', color:'#1f8a70', how:'Шукайте на сторінці кнопку «VR» або значок окулярів. Переміщення — наведіть контролер на стрілку чи точку й натисніть курок.'},
  'webxr':     {icon:'🥽', color:'#c2410c', how:'Натисніть на сторінці кнопку «Enter VR» / «VR» і дозвольте доступ у вікні браузера. Вихід — кнопка Meta на контролері.'},
  '3d-модель': {icon:'🧊', color:'#0e7490', how:'Відкрийте модель і натисніть значок окулярів (VR) унизу вікна перегляду.'},
  'фото 360':  {icon:'📷', color:'#0f766e', how:'Відкривається в переглядачі хабу: натисніть «🥽 Увійти у VR». У VR подивіться вниз — там кнопки «До лаунчера» і «Вийти з VR».'},
  'панорама':  {icon:'🖼', color:'#8a6d1f', how:'VR-режиму в цієї панорами немає (Google Street View його не дає). Роздивляйтеся у великому вікні, перетягуючи курком; кнопка «⛶ На весь екран» розгортає панораму на всю панель браузера.'},
  'ar':        {icon:'📦', color:'#9333ea', how:'Модель з AR-бібліотеки коледжу. Натисніть «View in your space» — модель з\'явиться у вашій кімнаті (змішана реальність). Поставити — курком на підлогу чи стіл; повертати й переміщувати — затиснувши курок. Вихід — кнопка Meta, після цього ви повернетеся на сторінку з кнопкою «До лаунчера».'},
  'інше':      {icon:'🌐', color:'#475569', how:''}
};
const TNAME={'відео 360':'Відео 360°','тур':'Панорамний тур','webxr':'WebXR','3d-модель':'3D-модель','фото 360':'Фото 360°','панорама':'Панорама (без VR)','ar':'AR-модель','інше':'Інше'};
const STATUS = {
  ok:   {cls:'s-ok',   label:'✓ працює'},
  part: {cls:'s-part', label:'◐ частково'},
  bad:  {cls:'s-bad',  label:'✕ не працює'},
  new:  {cls:'s-new',  label:'не перевірено'}
};
const LS = {get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};


/* ---------- data ---------- */
function parseCSV(t){
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<t.length;i++){const c=t[i];
    if(q){ if(c=='"'){ if(t[i+1]=='"'){f+='"';i++} else q=false } else f+=c }
    else if(c=='"') q=true;
    else if(c==','){row.push(f);f=''}
    else if(c=='\n'||c=='\r'){ if(c=='\r'&&t[i+1]=='\n')i++; row.push(f);rows.push(row);row=[];f='' }
    else f+=c;
  }
  if(f!==''||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()!==''));
}
const COLS = {embed:['вбудовування','вбудувати','embed','iframe'],n:['№','номер','n'],title:['назва'],url:['посилання','url','адреса'],subject:['предмет'],type:['тип'],desc:['опис'],howto:['як увійти у vr','як увійти','інструкція'],checked:['перевірено','дата перевірки'],status:['статус'],set:['підбірка','підбірки'],by:['хто приніс','викладач']};
function fromCSV(t){
  const rows=parseCSV(t); if(!rows.length) return [];
  const h=rows[0].map(x=>x.trim().toLowerCase());
  const idx={}; for(const k in COLS){ idx[k]=h.findIndex(x=>COLS[k].includes(x)) }
  return rows.slice(1).map(r=>{const o={};for(const k in idx)o[k]=idx[k]>=0?(r[idx[k]]||'').trim():'';return o});
}
function normType(t){t=(t||'').toLowerCase().trim();
  if(/відео|video|360/.test(t)&&!/тур/.test(t))return 'відео 360';
  if(/(^|[^a-z])ar([^a-z]|$)|доповнен/.test(t))return 'ar';
  if(/без\s*vr|street|вулиц|2d/.test(t))return 'панорама';
  if(/фото|photo|сфер|equirect/.test(t))return 'фото 360';
  if(/тур|панорам|tour/.test(t))return 'тур';
  if(/webxr|xr|гра|симуля/.test(t))return 'webxr';
  if(/3d|модел/.test(t))return '3d-модель';
  return 'інше';}
/* «Перевірено»: дата або «так» — перевірено; порожньо, «ні», «-» — ще ні */
function isChecked(c){c=(c||'').trim().toLowerCase();return !!c&&!/^(ні|нi|no|нет|-|—|false|0)$/.test(c)}
function normStatus(s,checked){s=(s||'').trim().toLowerCase();
  if(/не\s*прац|^ні$|bad|✕/.test(s))return 'bad';
  if(/частк|part|◐/.test(s))return 'part';
  if(/прац|^так$|ok|✓|\+/.test(s))return 'ok';
  if(!s&&isChecked(checked))return 'ok';
  return 'new';}
function ytId(u){const m=u.match(/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);return m?m[1]:''}
function prep(list){
  let auto=0; const used=new Set(list.map(x=>parseInt(x.n)).filter(Boolean));
  return list.filter(x=>x.url&&x.title).map(x=>{
    let n=parseInt(x.n); if(!n){do{auto++}while(used.has(auto)); n=auto; used.add(n)}
    const yt=ytId(x.url);
    return {...x,n,type:kfkAR(x)?'ar':(embedSrc(x)||/museum\.mincult\.gov\.ua\/virtual-tours/.test(x.url||''))?'панорама':panoSrc(x)?'фото 360':normType(x.type||(yt?'відео 360':'')),st:normStatus(x.status,x.checked),yt,
      subject:(x.subject||'Різне').trim(),sets:(x.set||'').split(/[;|]/).map(s=>s.trim()).filter(Boolean),
      url: yt && /shorts|embed|live/.test(x.url) ? 'https://www.youtube.com/watch?v='+yt : x.url};
  }).sort((a,b)=>a.n-b.n);
}

async function loadList(){
  let src='', list=null, err='';
  try{
    if(SHEET_CSV){const r=await fetch(SHEET_CSV,{cache:'no-store'});if(!r.ok)throw 0;list=fromCSV(await r.text());src='Google-таблиця'}
    else{const r=await fetch('materials.json',{cache:'no-store'});if(!r.ok)throw 0;list=await r.json();src='materials.json'}
    LS.set('vr_cache',{list,src,at:Date.now()});
  }catch(e){
    const c=LS.get('vr_cache',null);
    if(c){list=c.list;src=c.src;err='Немає зв’язку з джерелом — показано збережену копію від '+new Date(c.at).toLocaleString('uk-UA');}
    else{list=[];err='Не вдалося завантажити список матеріалів.';}
  }
  return {list,src,err};
}

/* YouTube-відео на Quest відкриваємо в додатку YouTube (у браузері немає повноекранного VR для 360°).
   Android intent-посилання; якщо додаток не встановлено — браузер відкриє browser_fallback_url. */
const IS_QUEST=/OculusBrowser|Quest/i.test(navigator.userAgent);
const YT_APP='com.google.android.apps.youtube.vr.oculus';
function appLink(x){
  if(!(IS_QUEST||/[?&]quest/.test(location.search))) return '';
  let u; try{u=new URL(x.url)}catch(e){return ''}
  if(!/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) return '';
  const path=x.yt?'/watch?v='+x.yt:u.pathname+u.search;   // відео, канал чи плейлист
  const web='https://www.youtube.com'+path;
  return 'intent://www.youtube.com'+path+'#Intent;scheme=https;package='+YT_APP+';S.browser_fallback_url='+encodeURIComponent(web)+';end';
}

/* Sketchfab відкриваємо в обгортці view.html: модель на весь екран, один дотик — і VR,
   а після виходу з VR видно кнопку «До лаунчера». Потрібне повне посилання з ідентифікатором моделі. */
function sketchfabUid(u){const m=String(u||'').match(/sketchfab\.com\/(?:3d-models\/[^\/?#]*-|models\/)([0-9a-f]{32})/i);return m?m[1]:''}
/* Панорами Google Street View: повноцінного VR Google не дає, тож показуємо їх в обгортці на весь екран.
   Береться колонка «Вбудовування» (посилання або весь код <iframe> з «Поділитися → Вбудувати карту»)
   або саме посилання, якщо це google.com/maps/embed. */
function embedSrc(x){let e=(x.embed||'').trim();const m=e.match(/src=["']([^"']+)["']/);if(m)e=m[1];
  if(!e&&/^https:\/\/www\.google\.com\/maps\/embed/.test(x.url||''))e=x.url;
  return /^https:\/\/www\.google\.com\/maps\/embed/.test(e)?e.replace(/&amp;/g,'&'):''}
/* Сферичні 360-фото (рівнокутна проєкція 2:1): посилання на файл зображення або сторінку файлу на Wikimedia Commons.
   Показуємо у власному WebXR-переглядачі pano.html. Сайт із файлом має дозволяти показ в іншому переглядачі (CORS):
   Wikimedia Commons і файли в теці pano цього репозиторію — так. */
function panoSrc(x){const u=String(x.url||'');
  let m=u.match(/commons\.wikimedia\.org\/wiki\/(?:File|Файл):([^?#]+)/i);if(m)return{kind:'commons',file:decodeURIComponent(m[1]).replace(/_/g,' ')};
  m=u.match(/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i);if(m)return{kind:'commons',file:decodeURIComponent(m[1]).replace(/_/g,' ')};
  if(/\.(jpe?g|png|webp)(\?|#|$)/i.test(u))return{kind:'img',url:u};
  return null}
/* AR-бібліотека коледжу (kfk.sumdu.edu.ua/ar): сторінки <model-viewer> з режимом WebXR AR — показуємо в обгортці. */
function kfkAR(x){return /kfk\.sumdu\.edu\.ua\/ar\//.test(x.url||'')}
function wrapLink(x){if(panoSrc(x))return 'pano.html?n='+x.n;return kfkAR(x)||sketchfabUid(x.url)||/skfb\.ly\//.test(x.url)||embedSrc(x)?'view.html?n='+x.n:''}
