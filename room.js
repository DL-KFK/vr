// VR-режим хабу: ті самі матеріали дугою навколо користувача (WebXR + three.js).
// enter(hub, mode): mode = 'immersive-vr' | 'immersive-ar' | 'preview' (звичайне вікно, миша — для перевірки на ПК).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const R = 2.4, CW = 0.6, CH = 0.42, GAP = 0.07, COLS = 6, ROWS = 2, PER = COLS * ROWS;
const STEP = (CW + GAP) / R;                       // кут між колонками
const ROW_Y = [0.22, -0.27];                       // висота рядів відносно очей
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

let H, renderer, scene, camera, session, root, cardsG, uiG, detailG, wrap, rays = [], hovered = null;
let state = { subject: '', page: 0 }, targets = [], openItem = null;
const tmpM = new THREE.Matrix4(), rc = new THREE.Raycaster();

export function enter(hub, mode) {
  H = hub;
  // requestSession має йти першим, ще в межах натискання кнопки
  const sp = mode === 'preview' ? Promise.resolve(null)
    : navigator.xr.requestSession(mode, { optionalFeatures: ['local-floor', 'hand-tracking'] });
  return sp.then(s => { session = s; build(mode); });
}

/* ---------- canvas-панелі ---------- */
function panel(w, h, draw, ppm = 1000) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * ppm); c.height = Math.round(h * ppm);
  const ctx = c.getContext('2d'); draw(ctx, c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}
function rr(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = stroke[1]; ctx.strokeStyle = stroke[0]; ctx.stroke(); }
}
function wrapText(ctx, text, x, y, maxW, lh, maxLines) {
  const words = String(text || '').split(/\s+/); let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const t = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(t).width > maxW && line) {
      if (n === maxLines - 1) { while (ctx.measureText(line + '…').width > maxW) line = line.slice(0, -1); ctx.fillText(line + '…', x, y + n * lh); return n + 1; }
      ctx.fillText(line, x, y + n * lh); n++; line = words[i];
    } else line = t;
  }
  if (line) { ctx.fillText(line, x, y + n * lh); n++; }
  return n;
}
function place(m, ang, y, r = R) {
  m.position.set(Math.sin(ang) * r, y, -Math.cos(ang) * r);
  m.lookAt(0, y, 0);
}
function button(w, h, label, opts = {}) {
  const m = panel(w, h, (ctx, W, Hh) => {
    rr(ctx, 4, 4, W - 8, Hh - 8, Hh * 0.28, opts.bg || '#1f2940', [opts.border || '#3a4a70', 4]);
    ctx.fillStyle = opts.color || '#eef2fb'; ctx.font = `700 ${Math.round(Hh * 0.42)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, W / 2, Hh / 2 + 2);
  });
  m.userData.action = opts.action; return m;
}

/* ---------- картки ---------- */
function cardMesh(x) {
  const T = H.TYPES[x.type], S = H.STATUS[x.st];
  const m = panel(CW, CH, (ctx, W, Hh) => {
    rr(ctx, 6, 6, W - 12, Hh - 12, 34, '#171f31', ['#2b3754', 5]);
    const g = ctx.createLinearGradient(0, 0, W, 170); g.addColorStop(0, T.color); g.addColorStop(1, '#1a2236');
    ctx.save(); ctx.beginPath(); ctx.roundRect(6, 6, W - 12, 170, [34, 34, 0, 0]); ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.font = `110px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(T.icon, W / 2, 95);
    rr(ctx, 22, 22, 92, 72, 18, 'rgba(10,14,24,.85)');
    ctx.fillStyle = '#fff'; ctx.font = `800 46px ${FONT}`; ctx.fillText(String(x.n), 68, 60);
    if (x.st !== 'ok') {
      ctx.font = `700 24px ${FONT}`; const t = S.label, tw = ctx.measureText(t).width + 30;
      rr(ctx, W - 22 - tw, 26, tw, 42, 21, 'rgba(10,14,24,.85)');
      ctx.fillStyle = { 's-part': '#f5b942', 's-bad': '#ff6b6b', 's-new': '#b5bfd6' }[S.cls] || '#3ccf8e';
      ctx.fillText(t, W - 22 - tw / 2, 48);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#eef2fb'; ctx.font = `700 40px ${FONT}`;
    wrapText(ctx, x.title, 32, 236, W - 64, 48, 3);
    ctx.fillStyle = '#9aa7c4'; ctx.font = `28px ${FONT}`;
    ctx.fillText(`${x.subject} · ${H.TNAME[x.type]}`, 32, Hh - 32);
  });
  m.userData.action = () => showDetail(x, m);
  return m;
}

/* ---------- побудова сцени ---------- */
function build(mode) {
  wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:50;background:#0b1020';
  document.body.appendChild(wrap);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: mode === 'immersive-ar' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  wrap.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
  root = new THREE.Group(); scene.add(root);

  if (mode !== 'immersive-ar') {
    scene.background = new THREE.Color('#0b1020');
    const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec3 p; void main(){float t=clamp(p.y*.5+.5,0.,1.);gl_FragColor=vec4(mix(vec3(.02,.03,.06),vec3(.10,.16,.32),pow(t,1.6)),1.);}'
    }));
    scene.add(sky);
    const grid = new THREE.GridHelper(30, 60, 0x18223a, 0x18223a); grid.position.y = -1.45; scene.add(grid);
  }
  cardsG = new THREE.Group(); uiG = new THREE.Group(); detailG = new THREE.Group();
  root.add(cardsG, uiG, detailG);

  for (let i = 0; i < 2; i++) {
    const ctl = renderer.xr.getController(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0x8fb0ff, transparent: true, opacity: .8 }));
    line.scale.z = 3; ctl.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dot.visible = false; scene.add(dot);
    ctl.addEventListener('select', () => { const h = ctl.userData.hit; if (h) activate(h); });
    ctl.addEventListener('connected', e => { ctl.visible = e.data.targetRayMode !== 'gaze'; });
    scene.add(ctl); rays.push({ ctl, line, dot });
  }

  layout();

  if (session) {
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    renderer.xr.setSession(session);
    session.addEventListener('end', onEnd);
  } else preview();
  renderer.setAnimationLoop(frame);
}

function layout() {
  cardsG.clear(); uiG.clear(); targets = [];
  const all = H.items();
  const subjects = [...new Set(all.map(x => x.subject))].sort((a, b) => a.localeCompare(b, 'uk'));
  const list = all.filter(x => !state.subject || x.subject === state.subject);
  const pages = Math.max(1, Math.ceil(list.length / PER));
  state.page = Math.min(state.page, pages - 1);
  const slice = list.slice(state.page * PER, state.page * PER + PER);
  const cols = Math.min(COLS, Math.max(1, Math.ceil(slice.length / ROWS)));

  // заголовок
  const title = panel(1.5, 0.15, (ctx, W, Hh) => {
    ctx.fillStyle = '#eef2fb'; ctx.font = `800 64px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🥽 VR-лабораторія', W / 2, 52);
    ctx.fillStyle = '#9aa7c4'; ctx.font = `30px ${FONT}`;
    ctx.fillText(`${list.length} матеріалів${pages > 1 ? ` · сторінка ${state.page + 1} з ${pages}` : ''} · наведіть промінь і натисніть курок`, W / 2, 118);
  });
  place(title, 0, 0.82); uiG.add(title);

  // фільтр за предметом
  const chips = ['', ...subjects];
  const cw = 0.26, cg = 0.03, total = chips.length * cw + (chips.length - 1) * cg;
  chips.forEach((s, i) => {
    const sel = state.subject === s;
    const b = button(cw, 0.085, s || 'Усі', { bg: sel ? '#5b8cff' : '#1f2940', border: sel ? '#5b8cff' : '#3a4a70',
      action: () => { state.subject = s; state.page = 0; layout(); } });
    const off = -total / 2 + cw / 2 + i * (cw + cg);
    place(b, off / R, 0.58); uiG.add(b); targets.push(b);
  });

  // картки дугою
  slice.forEach((x, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const ang = (col - (cols - 1) / 2) * STEP;
    const m = cardMesh(x); place(m, ang, ROW_Y[row]); m.userData.ang = ang;
    cardsG.add(m); targets.push(m);
  });
  if (!slice.length) {
    const e = panel(1.2, 0.2, (ctx, W, Hh) => { ctx.fillStyle = '#9aa7c4'; ctx.font = `40px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('Перевірених матеріалів ще немає', W / 2, 110); });
    place(e, 0, 0); cardsG.add(e);
  }

  // гортання і вихід
  const edge = ((cols - 1) / 2) * STEP + (CW / 2 + 0.2) / R;
  if (pages > 1) {
    const prev = button(0.16, 0.16, '◀', { action: () => { state.page = (state.page - 1 + pages) % pages; layout(); } });
    const next = button(0.16, 0.16, '▶', { action: () => { state.page = (state.page + 1) % pages; layout(); } });
    place(prev, -edge, -0.02); place(next, edge, -0.02); uiG.add(prev, next); targets.push(prev, next);
  }
  const exit = button(0.42, 0.1, '✕ Вийти з VR', { bg: '#2a1620', border: '#6b2b3b', action: leave });
  place(exit, 0, -0.62); uiG.add(exit); targets.push(exit);
}

/* ---------- картка-деталі ---------- */
function showDetail(x, card) {
  openItem = x; detailG.clear();
  const T = H.TYPES[x.type], S = H.STATUS[x.st], how = x.howto || T.how;
  const ang = card.userData.ang || 0, r = 1.7;
  const p = panel(1.15, 0.72, (ctx, W, Hh) => {
    rr(ctx, 6, 6, W - 12, Hh - 12, 40, '#171f31', ['#5b8cff', 6]);
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#9aa7c4'; ctx.font = `30px ${FONT}`;
    ctx.fillText(`№ ${x.n} · ${x.subject} · ${T.icon} ${H.TNAME[x.type]} · ${S.label}`, 48, 74);
    ctx.fillStyle = '#eef2fb'; ctx.font = `800 50px ${FONT}`;
    let y = 140 + (wrapText(ctx, x.title, 48, 140, W - 96, 60, 2) - 1) * 60;
    if (x.desc) { ctx.fillStyle = '#d5dcec'; ctx.font = `34px ${FONT}`; y += 64; y += (wrapText(ctx, x.desc, 48, y, W - 96, 44, 3) - 1) * 44; }
    if (how) {
      y += 40; const bh = Math.min(Hh - y - 30, 230);
      rr(ctx, 40, y, W - 80, bh, 20, '#1f2940'); ctx.fillStyle = '#5b8cff'; ctx.fillRect(40, y, 10, bh);
      ctx.fillStyle = '#eef2fb'; ctx.font = `700 32px ${FONT}`; ctx.fillText('🥽 Як увійти у VR на сайті', 72, y + 50);
      ctx.fillStyle = '#d5dcec'; ctx.font = `30px ${FONT}`; wrapText(ctx, how, 72, y + 96, W - 150, 40, 3);
    }
  });
  place(p, ang, 0.05, r); detailG.add(p);
  const app = H.appLink ? H.appLink(x) : '';
  const back = button(0.32, 0.12, '← Назад', { action: closeDetail });
  if (app) {
    const openApp = button(0.58, 0.12, '▶ У додатку YouTube', { bg: '#5b8cff', border: '#5b8cff', action: () => go(x, app) });
    const openWeb = button(0.34, 0.12, 'У браузері', { action: () => go(x) });
    place(openApp, ang - 0.38 / r, -0.4, r); place(openWeb, ang + 0.1 / r, -0.4, r); place(back, ang + 0.47 / r, -0.4, r);
    detailG.add(openApp, openWeb, back);
  } else {
    const wrap = H.wrapLink ? H.wrapLink(x) : '';
    const open = button(0.42, 0.12, '▶ Відкрити', { bg: '#5b8cff', border: '#5b8cff', action: () => go(x, wrap || undefined) });
    place(open, ang - 0.2 / r, -0.4, r); place(back, ang + 0.2 / r, -0.4, r);
    detailG.add(open, back);
  }
  cardsG.visible = false; uiG.visible = false;
}
function closeDetail() { openItem = null; detailG.clear(); cardsG.visible = true; uiG.visible = true; }

// Перехід і вихід: спершу завершуємо VR-сесію і чекаємо, поки браузер повернеться до звичайного вікна,
// і лише потім прибираємо сцену та переходимо на інший сайт. Якщо зробити це одразу, Quest лишає користувача
// в порожньому (білому) просторі переходу.
let pendingNav = null;
function go(x, url) {
  H.remember(x.n);
  url = url || x.url;
  // Наша власна сторінка, що вміє приймати VR (pano.html): якщо браузер підтримує перехід між VR-сторінками,
  // переходимо, не виходячи з VR. Інакше — спершу завершуємо сесію.
  if (session && /^pano\.html/.test(url) && navigator.xr && 'onsessiongranted' in navigator.xr) { location.href = url; return; }
  if (session) { pendingNav = url; session.end(); }
  else { cleanup(); location.href = url; }
}
function leave() { if (session) session.end(); else cleanup(); }
function onEnd() {
  if (renderer) renderer.setAnimationLoop(null);
  session = null;
  setTimeout(() => {
    cleanup();
    if (pendingNav) {
      const u = pendingNav; pendingNav = null;
      requestAnimationFrame(() => setTimeout(() => { location.href = u; }, 150));
    }
  }, 600);
}
function cleanup() {
  if (!renderer) return;
  renderer.setAnimationLoop(null); wrap.remove(); renderer.dispose();
  renderer = null; session = null; rays = []; removeEventListener('keydown', esc);
}
function activate(m) { if (m.userData.action) m.userData.action(); }

/* ---------- кадр: промені й наведення ---------- */
function interactables() { return openItem ? detailG.children.filter(c => c.userData.action) : targets; }
function setHover(m) {
  if (hovered === m) return;
  if (hovered) { hovered.scale.setScalar(1); }
  hovered = m; if (m) m.scale.setScalar(1.06);
}
function frame() {
  let any = null;
  const objs = interactables();
  for (const r of rays) {
    r.ctl.userData.hit = null; r.dot.visible = false;
    if (!session || !r.ctl.visible) continue;
    tmpM.identity().extractRotation(r.ctl.matrixWorld);
    rc.ray.origin.setFromMatrixPosition(r.ctl.matrixWorld);
    rc.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
    const hit = rc.intersectObjects(objs, false)[0];
    if (hit) { r.ctl.userData.hit = hit.object; any = any || hit.object; r.line.scale.z = hit.distance; r.dot.position.copy(hit.point); r.dot.visible = true; }
    else r.line.scale.z = 3;
  }
  if (session) setHover(any);
  renderer.render(scene, camera);
}

/* ---------- перегляд на ПК (без окулярів) ---------- */
let yaw = 0, pitch = 0;
function esc(e) { if (e.key === 'Escape') { openItem ? closeDetail() : cleanup(); } }
function preview() {
  const el = renderer.domElement, mouse = new THREE.Vector2();
  let down = null, moved = false;
  const look = () => { camera.rotation.set(pitch, yaw, 0, 'YXZ'); };
  look();
  const pick = e => {
    mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    rc.setFromCamera(mouse, camera); return rc.intersectObjects(interactables(), false)[0]?.object || null;
  };
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; moved = false; });
  el.addEventListener('pointermove', e => {
    if (down) {
      const dx = e.clientX - down[0], dy = e.clientY - down[1];
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      yaw += dx * 0.004; pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.004)); down = [e.clientX, e.clientY]; look();
    } else { const h = pick(e); setHover(h); el.style.cursor = h ? 'pointer' : 'grab'; }
  });
  el.addEventListener('pointerup', e => { if (!moved) { const h = pick(e); if (h) activate(h); } down = null; });
  addEventListener('keydown', esc);
  addEventListener('resize', () => { if (!renderer) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
}
