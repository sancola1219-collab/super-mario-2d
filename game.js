'use strict';
/* =====================================================================
   game.js — 引擎。系統索引見 HANDOFF.md §4。
   改物理常數前先看 HANDOFF §3（關卡是照跳躍極限設計的，亂改會全毀）。
   ===================================================================== */
const VER = 'v1';
const TILE = 32, ROWS = 15;

/* ---------- 畫布與縮放 ---------- */
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
let DPR = 1, SCALE = 1, VW = 960, OFFX = 0; // 邏輯視野寬、置中偏移（邏輯高固定 480）
let lastW = -1, lastH = -1, lastDPR = -1;
function resize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  lastW = innerWidth; lastH = innerHeight; lastDPR = devicePixelRatio || 1;
  DPR = Math.min(2, devicePixelRatio || 1);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
  SCALE = h / 480;
  const lw = w / SCALE;
  VW = Math.min(1280, lw);
  OFFX = (lw - VW) / 2;
}
addEventListener('resize', resize); resize();

/* ---------- 存檔 ---------- */
const SAVEKEY = 'mario2d_v1';
let SV = { unlocked: 1, cleared: {}, best: {}, mute: 0 };
try { const s = JSON.parse(localStorage.getItem(SAVEKEY)); if (s && s.unlocked) SV = Object.assign(SV, s); } catch (e) { }
function save() { try { localStorage.setItem(SAVEKEY, JSON.stringify(SV)); } catch (e) { } }

/* ---------- 音效（WebAudio 合成，無檔案） ---------- */
let AC = null;
function ac() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f0, f1, d, type = 'square', v = 0.1, delay = 0) {
  if (SV.mute) return; const a = ac(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(Math.max(1, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02);
}
const sfx = {
  jump() { tone(300, 620, 0.16, 'square', 0.08) },
  coin() { tone(1400, 2100, 0.11, 'square', 0.07) },
  stomp() { tone(280, 110, 0.12, 'triangle', 0.14) },
  brick() { tone(220, 60, 0.16, 'sawtooth', 0.1) },
  thud() { tone(150, 90, 0.08, 'square', 0.08) },
  power() { tone(400, 900, 0.12); tone(600, 1300, 0.14, 'square', 0.08, 0.1) },
  grow() { for (let i = 0; i < 5; i++) tone(300 + i * 120, 340 + i * 120, 0.07, 'square', 0.06, i * 0.05) },
  hurt() { tone(500, 160, 0.25, 'sawtooth', 0.09) },
  die() { tone(600, 80, 0.7, 'triangle', 0.12) },
  kick() { tone(700, 300, 0.09, 'square', 0.1) },
  spring() { tone(200, 900, 0.2, 'square', 0.09) },
  fire() { tone(900, 300, 0.1, 'sawtooth', 0.07) },
  oneup() { for (let i = 0; i < 6; i++) tone(500 + i * 160, 520 + i * 160, 0.09, 'square', 0.06, i * 0.07) },
  clear() { const n = [523, 659, 784, 1046, 1318, 1568]; n.forEach((f, i) => tone(f, f, 0.14, 'square', 0.08, i * 0.11)) },
  cp() { tone(660, 990, 0.15, 'square', 0.07) },
};

/* ---------- 輸入 ---------- */
const inp = { l: 0, r: 0, a: 0, b: 0, jbuf: 0, bEdge: 0, _pb: 0 };
const KEYJ = ['ArrowUp', 'KeyW', 'Space', 'KeyK', 'KeyZ'], KEYB = ['ShiftLeft', 'ShiftRight', 'KeyJ', 'KeyX'];
addEventListener('keydown', e => {
  ac();
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') inp.l = 1;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') inp.r = 1;
  if (KEYJ.includes(e.code)) { inp.a = 1; inp.jbuf = 6; if (scene !== 'play') uiKey('a'); }
  if (KEYB.includes(e.code)) inp.b = 1;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (scene === 'play' && !clearing) paused = !paused; }
});
addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') inp.l = 0;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') inp.r = 0;
  if (KEYJ.includes(e.code)) inp.a = 0;
  if (KEYB.includes(e.code)) inp.b = 0;
});
function uiKey(k) { } // 選單目前用滑鼠/觸控，保留鉤子

// 觸控按鍵（index.html 的 DOM）
function bindBtn(id, on, off) {
  const el = document.getElementById(id); if (!el) return;
  const dn = e => { e.preventDefault(); ac(); on(); el.classList.add('on'); };
  const up = e => { e.preventDefault(); off(); el.classList.remove('on'); };
  el.addEventListener('pointerdown', dn); el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
}
bindBtn('cL', () => inp.l = 1, () => inp.l = 0);
bindBtn('cR', () => inp.r = 1, () => inp.r = 0);
bindBtn('cA', () => { inp.a = 1; inp.jbuf = 6; }, () => inp.a = 0);
bindBtn('cB', () => inp.b = 1, () => inp.b = 0);
if (matchMedia('(pointer:coarse)').matches) document.getElementById('ctl').classList.add('show');

// 畫面點擊 → UI 按鈕
let uiHits = [];
cv.addEventListener('pointerdown', e => {
  ac();
  const x = e.clientX / SCALE - OFFX, y = e.clientY / SCALE;
  for (let i = uiHits.length - 1; i >= 0; i--) {
    const h = uiHits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { h.fn(); return; }
  }
});

/* ---------- 關卡執行期狀態 ---------- */
let scene = 'title';          // title / select / play / clear / over / ending
let paused = false, sceneT = 0;
let curIdx = 0, grid = [], lvW = 0, qmeta = {}, goal = { x: 0, y: 12 }, startPos = { x: 3, y: 11 };
let ents = [], plats = [], balls = [], parts = [], texts = [], bumps = [];
let camX = 0, timeLeft = 300, coins = 0, lives = 3, score = 0, lvScore = 0;
let cp = null;                // 中繼點 {x,y}
let clearing = 0, clearT = 0, frameN = 0;
const SOLID = new Set(['#', '=', '?', 'M', 'U', 'S', '|', 'V', '*', 'X']);

const p = { x: 0, y: 0, w: 18, h: 26, vx: 0, vy: 0, face: 1, power: 0, onG: false, onPlat: null, coyote: 0, inv: 0, star: 0, dead: 0, deathT: 0, anim: 0 };

function cellAt(tx, ty) {
  if (tx < 0 || tx >= lvW) return '#';
  if (ty < 0 || ty >= ROWS) return '.';
  return grid[ty][tx];
}
function isSolid(tx, ty) { return SOLID.has(cellAt(tx, ty)); }

function parseLevel(idx) {
  const L = LEVELS[idx];
  lvW = Math.max(...L.map.map(r => r.length));
  grid = []; ents = []; plats = []; balls = []; parts = []; texts = []; bumps = []; qmeta = {};
  for (let y = 0; y < ROWS; y++) {
    const row = new Array(lvW).fill('.');
    const src = L.map[y] || '';
    for (let x = 0; x < lvW; x++) {
      const c = src[x] || '.';
      switch (c) {
        case '@': startPos = { x, y }; break;
        case 'G': goal = { x, y }; break;
        case 'C': ents.push({ k: 'C', x: x * TILE + 4, y: (y + 1) * TILE - 48, w: 8, h: 48, on: false }); break;
        case 'E': ents.push({ k: 'E', x: x * TILE + 3, y: (y + 1) * TILE - 24, w: 26, h: 24, vx: -0.7, vy: 0, sq: 0 }); break;
        case 'T': ents.push({ k: 'T', x: x * TILE + 3, y: (y + 1) * TILE - 26, w: 26, h: 26, vx: -0.6, vy: 0, st: 0, kcd: 0 }); break;
        case 'F': ents.push({ k: 'F', x: x * TILE + 3, y: y * TILE, w: 26, h: 22, x0: x * TILE + 3, y0: y * TILE, vx: 0.6, t: (x * 7) % 60 }); break;
        case 'J': ents.push({ k: 'J', x: x * TILE + 2, y: (y + 1) * TILE - 16, w: 28, h: 16, anim: 0 }); break;
        case 'm': { const q = { k: 'm', x: x * TILE - 29, y: y * TILE + 10, w: 90, h: 12, x0: x * TILE - 29, y0: y * TILE + 10, rng: 64, t: 0, dx: 0, dy: 0 }; ents.push(q); plats.push(q); break; }
        case 'v': { const q = { k: 'v', x: x * TILE - 29, y: y * TILE + 10, w: 90, h: 12, x0: x * TILE - 29, y0: y * TILE + 10, rng: 56, t: 0, dx: 0, dy: 0 }; ents.push(q); plats.push(q); break; }
        case 'D': { const q = { k: 'D', x: x * TILE, y: y * TILE + 10, w: 32, h: 12, x0: x * TILE, y0: y * TILE + 10, st: 0, trig: 0, timer: 0, vy: 0, gone: 0, resp: 0, dx: 0, dy: 0 }; ents.push(q); plats.push(q); break; }
        case 'V':
          row[x] = 'V';
          ents.push({ k: 'P', x: (x + 1) * TILE, topY: y * TILE, w: 26, h: 42, t: (x * 13) % 120, off: 0 });
          break;
        case '*': row[x] = '*'; ents.push({ k: 'B', cx: x * TILE + 16, cy: y * TILE + 16, a: (x % 7) * 0.9 }); break;
        default: row[x] = c;
      }
    }
    grid.push(row);
  }
}

function placePlayer(atCp) {
  const s = (atCp && cp) ? cp : startPos;
  p.x = s.x * TILE + 6; p.y = (s.y + 1) * TILE - p.h;
  p.vx = 0; p.vy = 0; p.face = 1; p.onG = false; p.onPlat = null;
  p.dead = 0; p.inv = 90; p.star = 0;
  camX = Math.max(0, p.x - VW * 0.4);
}
function startLevel(idx, keepCp) {
  curIdx = idx; parseLevel(idx);
  if (!keepCp) { cp = null; lvScore = 0; }
  timeLeft = LEVELS[idx].time; clearing = 0; clearT = 0; paused = false;
  if (!keepCp) coins = coins; // 金幣跨關累計
  placePlayer(keepCp);
  scene = 'play'; sceneT = 0;
}

/* ---------- 物理 ---------- */
function physX(o) {
  o.x += o.vx; let hit = 0;
  const y0 = (o.y / TILE) | 0, y1 = ((o.y + o.h - 1) / TILE) | 0;
  if (o.vx > 0) {
    const tx = ((o.x + o.w) / TILE) | 0;
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tx, ty)) { o.x = tx * TILE - o.w - 0.01; hit = 1; break; }
  } else if (o.vx < 0) {
    const tx = (o.x / TILE) | 0;
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tx, ty)) { o.x = (tx + 1) * TILE + 0.01; hit = -1; break; }
  }
  return hit;
}
function physY(o, doBump) {
  const prevBot = o.y + o.h;
  o.y += o.vy; let land = 0;
  const x0 = (o.x / TILE) | 0, x1 = ((o.x + o.w - 1) / TILE) | 0;
  if (o.vy >= 0) {
    const ty = ((o.y + o.h) / TILE) | 0;
    for (let tx = x0; tx <= x1; tx++) {
      const c = cellAt(tx, ty);
      if (SOLID.has(c) || (c === '-' && o.vy > 0 && prevBot <= ty * TILE + 6)) {
        o.y = ty * TILE - o.h - 0.01; o.vy = 0; land = 1; break;
      }
    }
  } else {
    const ty = (o.y / TILE) | 0; let bx = -1, ov = 0;
    for (let tx = x0; tx <= x1; tx++) if (isSolid(tx, ty)) {
      const l = Math.max(o.x, tx * TILE), r = Math.min(o.x + o.w, (tx + 1) * TILE);
      if (r - l > ov) { ov = r - l; bx = tx; }
    }
    if (bx >= 0) { o.y = (ty + 1) * TILE + 0.01; o.vy = 0; land = -1; if (doBump) bumpBlock(bx, ty); }
  }
  return land;
}
function overlap(a, b, s = 0) {
  return a.x + s < b.x + b.w && a.x + a.w - s > b.x && a.y + s < b.y + b.h && a.y + a.h - s > b.y;
}

/* ---------- 磚塊/問號磚 ---------- */
function bumpBlock(tx, ty) {
  const c = cellAt(tx, ty);
  if (c === '?' || c === 'M' || c === 'U' || c === 'S') {
    grid[ty][tx] = 'X';
    bumps.push({ tx, ty, t: 0 });
    if (c === '?') { addCoin(); parts.push({ k: 'coinpop', x: tx * TILE + 16, y: ty * TILE - 8, t: 0 }); }
    else {
      let sub = 'star';
      if (c === 'M') sub = p.power === 0 ? 'mush' : 'flower';
      if (c === 'U') sub = 'oneup';
      ents.push({ k: 'pow', sub, x: tx * TILE + 3, y: ty * TILE - 2, w: 26, h: 26, vx: 0, vy: 0, rise: 30, ry: ty * TILE - 28 });
      sfx.power();
    }
  } else if (c === '=') {
    if (p.power > 0) {
      grid[ty][tx] = '.'; score += 50; sfx.brick();
      for (let i = 0; i < 4; i++) parts.push({ k: 'shard', x: tx * TILE + 16, y: ty * TILE + 16, vx: (i % 2 ? 2 : -2) * (0.6 + Math.random()), vy: -5 - (i > 1 ? 2 : 0), t: 0 });
    } else { bumps.push({ tx, ty, t: 0 }); sfx.thud(); }
  } else sfx.thud();
}
function addCoin() {
  coins++; score += 200; sfx.coin();
  if (coins >= 100) { coins -= 100; lives++; sfx.oneup(); addText('1UP!', p.x, p.y - 20, '#7fff5a'); }
}
function addText(s, x, y, col) { texts.push({ s, x, y, t: 0, col: col || '#fff' }); }

/* ---------- 玩家 ---------- */
const MAXWALK = 2.7, MAXRUN = 4.3, JUMPV = -11.4, GHOLD = 0.44, GCUT = 0.95, GFALL = 0.8;
function setPower(n) {
  const nh = n > 0 ? 50 : 26;
  if (nh !== p.h) { p.y -= (nh - p.h); p.h = nh; }
  p.power = n;
}
function hurt() {
  if (p.inv > 0 || p.star > 0 || p.dead || clearing) return;
  if (p.power > 0) { setPower(0); p.inv = 120; sfx.hurt(); }
  else die();
}
function die() {
  if (p.dead || clearing) return;
  p.dead = 1; p.deathT = 0; p.vy = -10; sfx.die();
}
function updatePlayer() {
  if (p.dead) {
    p.deathT++; p.vy = Math.min(12, p.vy + 0.5); p.y += p.vy;
    if (p.deathT > 100) {
      lives--;
      if (lives <= 0) { scene = 'over'; sceneT = 0; }
      else { setPower(0); parseLevel(curIdx); timeLeft = LEVELS[curIdx].time; placePlayer(true); }
    }
    return;
  }
  // 被移動平台載走
  if (p.onPlat && !p.onPlat.gone) { p.x += p.onPlat.dx; p.y += p.onPlat.dy; }
  const prevBot = p.y + p.h;

  if (clearing) { updateClear(); return; }

  const dir = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  const max = inp.b ? MAXRUN : MAXWALK;
  if (dir) {
    p.vx += dir * (p.onG ? 0.28 : 0.16); p.face = dir;
    // 硬上限（之前用「超速就慢慢扣」會淨加速到 11px/幀，關卡斷距全被跳過）
    if (p.vx > max) p.vx = max;
    if (p.vx < -max) p.vx = -max;
    if (p.onG) p.anim += Math.abs(p.vx) * 0.06;
  } else if (p.onG) { p.vx *= 0.8; if (Math.abs(p.vx) < 0.12) p.vx = 0; }

  p.coyote = p.onG ? 7 : p.coyote - 1;
  if (inp.jbuf > 0) inp.jbuf--;
  if (inp.jbuf > 0 && p.coyote > 0) { p.vy = JUMPV; p.onG = false; p.onPlat = null; p.coyote = 0; inp.jbuf = 0; sfx.jump(); }
  if (p.vy < 0) p.vy += inp.a ? GHOLD : GCUT;
  else p.vy = Math.min(12, p.vy + GFALL);

  // 火球（衝刺鍵的按下瞬間）
  inp.bEdge = inp.b && !inp._pb; inp._pb = inp.b;
  if (inp.bEdge && p.power === 2 && balls.length < 2) {
    balls.push({ x: p.face > 0 ? p.x + p.w : p.x - 10, y: p.y + 10, w: 10, h: 10, vx: 6.2 * p.face, vy: 0 });
    sfx.fire();
  }

  physX(p);
  const land = physY(p, true);
  p.onG = land === 1;
  if (land === 1) p.onPlat = null;

  // 移動平台落地
  if (!p.onG) {
    p.onPlat = null;
    for (const q of plats) {
      if (q.gone) continue;
      if (p.vy >= 0 && p.x + p.w > q.x + 2 && p.x < q.x + q.w - 2 &&
        prevBot <= q.y + 9 && p.y + p.h >= q.y - 2 && p.y + p.h <= q.y + 16) {
        p.y = q.y - p.h; p.vy = 0; p.onG = true; p.onPlat = q;
        if (q.k === 'D') q.trig = 1;
        break;
      }
    }
  }

  // 彈簧
  for (const j of ents) {
    if (j.k !== 'J') continue;
    if (p.vy >= 0 && overlap(p, j, 2) && prevBot <= j.y + 12) {
      p.y = j.y - p.h; p.vy = -17; p.onG = false; j.anim = 10; sfx.spring();
    }
  }

  // 尖刺 / 岩漿 / 金幣（掃玩家覆蓋的格子）
  const x0 = (p.x / TILE) | 0, x1 = ((p.x + p.w - 1) / TILE) | 0;
  const y0 = (p.y / TILE) | 0, y1 = ((p.y + p.h - 1) / TILE) | 0;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const c = cellAt(tx, ty);
    if (c === 'o') { grid[ty][tx] = '.'; addCoin(); parts.push({ k: 'spark', x: tx * TILE + 16, y: ty * TILE + 16, t: 0 }); }
    else if (c === '^') {
      const r = { x: tx * TILE + 6, y: ty * TILE + 12, w: 20, h: 20 };
      if (overlap(p, r)) hurt();
    } else if (c === '~') {
      if (p.y + p.h > ty * TILE + 8) { die(); }
    }
  }

  // 中繼點
  for (const c of ents) {
    if (c.k === 'C' && !c.on && overlap(p, c, -6)) {
      c.on = true; cp = { x: (c.x / TILE) | 0, y: ((c.y + c.h) / TILE) - 1 };
      sfx.cp(); addText('中繼點！', c.x - 10, c.y - 10, '#8ff');
    }
  }

  if (p.inv > 0) p.inv--;
  if (p.star > 0) p.star--;

  // 掉出畫面
  if (p.y > ROWS * TILE + 60) die();
  // 終點
  if (p.x + p.w > goal.x * TILE + 8) startClear();
}
function startClear() {
  if (clearing) return;
  clearing = 1; clearT = 0; sfx.clear();
  const bonus = Math.max(0, Math.ceil(timeLeft)) * 5;
  score += bonus; lvScore = bonus;
}
function updateClear() {
  clearT++;
  // 滑下旗桿 → 自動向右走
  if (clearT < 60) { p.vy = 0; p.vx = 0; const gy = (goal.y + 1) * TILE - p.h; if (p.y < gy) p.y = Math.min(gy, p.y + 4); }
  else if (clearT < 140) { p.vx = 2; p.face = 1; p.anim += 0.15; physX(p); p.vy = Math.min(8, p.vy + 0.6); physY(p, false); }
  else {
    SV.cleared[curIdx] = 1;
    SV.unlocked = Math.max(SV.unlocked, Math.min(LEVELS.length, curIdx + 2));
    SV.best[curIdx] = Math.max(SV.best[curIdx] || 0, score);
    save();
    scene = (curIdx === LEVELS.length - 1) ? 'ending' : 'clear'; sceneT = 0;
  }
}

/* ---------- 實體 ---------- */
function killEnemy(e, pts, fly) {
  e.dying = 1; e.vy = -6; e.vx = fly || 0; score += pts; addText('+' + pts, e.x, e.y - 10);
}
function updateEnts() {
  for (const e of ents) {
    if (e.dying) { e.vy = Math.min(10, e.vy + 0.5); e.y += e.vy; e.x += e.vx; if (e.y > 560) e.gone = 1; continue; }
    switch (e.k) {
      case 'E': {
        if (e.sq) { e.sq++; if (e.sq > 30) e.gone = 1; break; }
        e.vy = Math.min(10, e.vy + 0.5);
        if (physX(e)) e.vx *= -1;
        physY(e, false);
        if (e.y > 560) e.gone = 1;
        break;
      }
      case 'T': {
        if (e.kcd > 0) e.kcd--;
        e.vy = Math.min(10, e.vy + 0.5);
        if (e.st === 0) {
          if (physX(e)) e.vx *= -1;
          const land = physY(e, false);
          if (land === 1) { // 紅龜式：在邊緣回頭
            const ah = e.vx > 0 ? ((e.x + e.w + 2) / TILE) | 0 : ((e.x - 2) / TILE) | 0;
            const ft = ((e.y + e.h + 4) / TILE) | 0;
            if (!isSolid(ah, ft) && cellAt(ah, ft) !== '-') e.vx *= -1;
          }
        } else if (e.st === 1) { e.vx = 0; physY(e, false); }
        else {
          if (physX(e)) { e.vx *= -1; sfx.thud(); }
          physY(e, false);
          for (const o of ents) {
            if (o !== e && !o.dying && !o.gone && (o.k === 'E' || o.k === 'F' || (o.k === 'T' && o.st === 0)) && overlap(e, o, 2))
              { killEnemy(o, 200, e.vx > 0 ? 2 : -2); sfx.kick(); }
          }
        }
        if (e.y > 560) e.gone = 1;
        break;
      }
      case 'F': {
        e.t++;
        e.y = e.y0 + Math.sin(e.t * 0.045) * 36;
        e.x += e.vx;
        if (Math.abs(e.x - e.x0) > 72) e.vx *= -1;
        break;
      }
      case 'P': { // 食人花：玩家站附近就不出來
        const near = Math.abs((p.x + p.w / 2) - e.x) < 56 && e.off <= 0;
        e.t++;
        const cyc = e.t % 260;
        if (cyc < 100) { if (near) e.t--; e.off = 0; }
        else if (cyc < 130) e.off = (cyc - 100) / 30 * e.h;
        else if (cyc < 230) e.off = e.h;
        else e.off = (260 - cyc) / 30 * e.h;
        break;
      }
      case 'B': e.a += 0.032; break;
      case 'm': { const ox = e.x; e.t += 0.024; e.x = e.x0 + Math.sin(e.t) * e.rng; e.dx = e.x - ox; e.dy = 0; break; }
      case 'v': { const oy = e.y; e.t += 0.024; e.y = e.y0 + Math.sin(e.t) * e.rng; e.dy = e.y - oy; e.dx = 0; break; }
      case 'D': {
        e.dx = 0; e.dy = 0;
        if (e.gone) { e.resp--; if (e.resp <= 0) { e.gone = 0; e.st = 0; e.trig = 0; e.timer = 0; e.vy = 0; e.x = e.x0; e.y = e.y0; } break; }
        if (e.st === 0 && e.trig) { e.timer++; if (e.timer > 20) e.st = 1; }
        if (e.st === 1) { const oy = e.y; e.vy = Math.min(9, e.vy + 0.5); e.y += e.vy; e.dy = e.y - oy; if (e.y > 560) { e.gone = 1; e.resp = 240; if (p.onPlat === e) p.onPlat = null; } }
        break;
      }
      case 'J': if (e.anim > 0) e.anim--; break;
      case 'pow': {
        if (e.rise > 0) { e.rise--; e.y -= 1; break; }
        if (e.sub === 'mush' || e.sub === 'oneup') {
          if (e.vx === 0) e.vx = 1.4;
          e.vy = Math.min(9, e.vy + 0.45);
          if (physX(e)) e.vx *= -1;
          physY(e, false);
        } else if (e.sub === 'star') {
          if (e.vx === 0) e.vx = 1.7;
          e.vy = Math.min(9, e.vy + 0.4);
          if (physX(e)) e.vx *= -1;
          if (physY(e, false) === 1) e.vy = -7.5;
        }
        if (e.y > 560) e.gone = 1;
        // 撿取
        if (!p.dead && overlap(p, e, 2)) {
          e.gone = 1;
          if (e.sub === 'mush') { if (p.power === 0) { setPower(1); sfx.grow(); } score += 1000; addText('+1000', e.x, e.y - 10, '#ffd21f'); }
          else if (e.sub === 'flower') { setPower(p.power === 0 ? 1 : 2); sfx.grow(); score += 1000; addText('+1000', e.x, e.y - 10, '#ff9a3d'); }
          else if (e.sub === 'star') { p.star = 480; sfx.power(); score += 1000; addText('無敵！', e.x, e.y - 10, '#fff35a'); }
          else if (e.sub === 'oneup') { lives++; sfx.oneup(); addText('1UP!', e.x, e.y - 10, '#7fff5a'); }
        }
        break;
      }
    }
  }
  // 玩家 vs 敵人
  if (!p.dead && !clearing) {
    for (const e of ents) {
      if (e.gone || e.dying) continue;
      if (e.k === 'E' && !e.sq) {
        if (overlap(p, e, 3)) {
          if (p.star > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) { e.sq = 1; score += 100; addText('+100', e.x, e.y - 10); p.vy = inp.a ? -11 : -8; sfx.stomp(); }
          else hurt();
        }
      } else if (e.k === 'T') {
        if (overlap(p, e, 3)) {
          if (p.star > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) {
            if (e.st === 0) { e.st = 1; e.vx = 0; score += 100; addText('+100', e.x, e.y - 10); }
            else if (e.st === 2) { e.st = 1; e.vx = 0; score += 100; }
            else { e.st = 2; e.vx = (p.x + p.w / 2 < e.x + e.w / 2) ? 6 : -6; e.kcd = 12; sfx.kick(); }
            p.vy = inp.a ? -11 : -8; sfx.stomp();
          }
          else if (e.st === 1) { e.st = 2; e.vx = (p.x + p.w / 2 < e.x + e.w / 2) ? 6 : -6; e.kcd = 12; sfx.kick(); }
          else if (e.st === 2 && e.kcd <= 0) hurt();
          else if (e.st === 0) hurt();
        }
      } else if (e.k === 'F') {
        if (overlap(p, e, 3)) {
          if (p.star > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) { killEnemy(e, 200); p.vy = inp.a ? -11 : -8; sfx.stomp(); }
          else hurt();
        }
      } else if (e.k === 'P') {
        if (e.off > 6) {
          const r = { x: e.x - 12, y: e.topY - e.off, w: 24, h: e.off };
          if (overlap(p, r)) { if (p.star > 0) { killEnemy(e, 200); } else hurt(); }
        }
      } else if (e.k === 'B') {
        // 6顆×14px：臂長84，第9列錨點往下掃可刮到站立小隻(390px)；5顆×13只到369，小隻走過去不痛不癢
        for (let i = 1; i <= 6; i++) {
          const bx = e.cx + Math.cos(e.a) * i * 14, by = e.cy + Math.sin(e.a) * i * 14;
          const nx = Math.max(p.x, Math.min(bx, p.x + p.w)), ny = Math.max(p.y, Math.min(by, p.y + p.h));
          if ((bx - nx) ** 2 + (by - ny) ** 2 < 49) { hurt(); break; }
        }
      }
    }
  }
  ents = ents.filter(e => !e.gone);
}

/* ---------- 火球 ---------- */
function updateBalls() {
  for (const b of balls) {
    b.vy = Math.min(9, b.vy + 0.45);
    if (physX(b)) { b.gone = 1; parts.push({ k: 'poof', x: b.x + 5, y: b.y + 5, t: 0 }); }
    if (physY(b, false) === 1) b.vy = -4.6;
    if (b.y > 540 || b.x < camX - 60 || b.x > camX + VW + 60) b.gone = 1;
    if (!b.gone) for (const e of ents) {
      if (e.gone || e.dying) continue;
      if ((e.k === 'E' && !e.sq) || e.k === 'T' || e.k === 'F') {
        if (overlap(b, e, 0)) { killEnemy(e, 200, b.vx > 0 ? 2 : -2); sfx.kick(); b.gone = 1; parts.push({ k: 'poof', x: b.x, y: b.y, t: 0 }); break; }
      } else if (e.k === 'P' && e.off > 6) {
        const r = { x: e.x - 12, y: e.topY - e.off, w: 24, h: e.off };
        if (overlap(b, r)) { killEnemy(e, 200); b.gone = 1; break; }
      }
    }
  }
  balls = balls.filter(b => !b.gone);
}

/* ---------- 主更新 ---------- */
function step() {
  frameN++;
  if (scene !== 'play' || paused) return;
  if (!clearing && !p.dead) {
    timeLeft -= 1 / 60;
    if (timeLeft <= 0) { timeLeft = 0; die(); }
  }
  updateEnts();
  updatePlayer();
  updateBalls();
  for (const b of bumps) b.t++;
  bumps = bumps.filter(b => b.t < 14);
  for (const t of texts) { t.t++; t.y -= 0.6; }
  texts = texts.filter(t => t.t < 60);
  for (const q of parts) {
    q.t++;
    if (q.k === 'shard') { q.vy += 0.4; q.x += q.vx; q.y += q.vy; }
    if (q.k === 'coinpop') q.y -= 2.5;
  }
  parts = parts.filter(q => q.t < 40);
  // 攝影機
  const target = p.x + p.w / 2 - VW * 0.42;
  if (!isFinite(camX)) camX = Math.max(0, target); // NaN 會自我傳染，這裡自動復原
  camX += (target - camX) * 0.12;
  camX = Math.max(0, Math.min(lvW * TILE - VW, camX));
}

/* ======================================================================
   繪圖
   ====================================================================== */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function txt(s, x, y, size, col, align = 'left', bold = true) {
  ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.font = (bold ? '700 ' : '') + size + 'px "Microsoft JhengHei",system-ui,sans-serif';
  ctx.fillText(s, x, y);
}
function button(x, y, w, h, label, fn, col = '#3a86ff', size = 18) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.25)'; rr(x + 2, y + 3, w, h, 12); ctx.fill();
  ctx.fillStyle = col; rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; rr(x, y, w, h, 12); ctx.stroke();
  txt(label, x + w / 2, y + h / 2 + 1, size, '#fff', 'center');
  ctx.restore();
  uiHits.push({ x, y, w, h, fn });
}

function drawBG(w) {
  const W = WORLDS[w];
  const g = ctx.createLinearGradient(0, 0, 0, 480);
  g.addColorStop(0, W.sky[0]); g.addColorStop(1, W.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  const c1 = camX * 0.25, c2 = camX * 0.5;
  if (W.deco === 'hills') {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 340 - c1) % (VW + 400) + VW + 400) % (VW + 400) - 200;
      const cy = 60 + (i % 3) * 42;
      ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.arc(cx + 22, cy - 8, 24, 0, 7); ctx.arc(cx + 48, cy, 20, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(70,160,60,.5)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 420 - c2) % (VW + 600) + VW + 600) % (VW + 600) - 300;
      ctx.beginPath(); ctx.arc(cx, 480, 150 + (i % 2) * 60, Math.PI, 0); ctx.fill();
    }
  } else if (W.deco === 'cave') {
    ctx.fillStyle = 'rgba(120,140,190,.14)';
    for (let i = 0; i < 10; i++) {
      const cx = ((i * 230 - c1) % (VW + 300) + VW + 300) % (VW + 300) - 150;
      ctx.beginPath(); ctx.moveTo(cx, 40); ctx.lineTo(cx + 16, 40); ctx.lineTo(cx + 8, 120 + (i % 3) * 40); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(140,220,255,.25)';
    for (let i = 0; i < 14; i++) {
      const cx = ((i * 163 - c2) % (VW + 200) + VW + 200) % (VW + 200) - 100;
      ctx.fillRect(cx, (i * 97) % 380 + 40, 3, 3);
    }
  } else if (W.deco === 'sky') {
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 260 - c1) % (VW + 400) + VW + 400) % (VW + 400) - 200;
      const cy = 50 + (i % 4) * 90;
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.arc(cx + 20, cy - 7, 22, 0, 7); ctx.arc(cx + 44, cy, 18, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(-OFFX - 2, 440, VW + OFFX * 2 + 4, 40);
  } else { // castle
    ctx.fillStyle = 'rgba(120,90,130,.25)';
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 300 - c1) % (VW + 400) + VW + 400) % (VW + 400) - 200;
      ctx.fillRect(cx, 60, 44, 420);
      ctx.fillStyle = 'rgba(255,190,80,.35)';
      ctx.fillRect(cx + 14, 120, 16, 24);
      ctx.fillStyle = 'rgba(120,90,130,.25)';
    }
  }
}

function drawTile(tx, ty, c, w) {
  const W = WORLDS[w];
  let x = tx * TILE - camX, y = ty * TILE;
  for (const b of bumps) if (b.tx === tx && b.ty === ty) y -= Math.sin(b.t / 14 * Math.PI) * 8;
  switch (c) {
    case '#': {
      const top = cellAt(tx, ty - 1) !== '#';
      ctx.fillStyle = W.ground; ctx.fillRect(x, y, TILE, TILE);
      if (w === 3) { // 城堡石磚
        ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE / 2);
        ctx.strokeRect(x + 0.5, y + TILE / 2, TILE / 2, TILE / 2 - 1);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.12)';
        ctx.fillRect(x + 6, y + 14, 5, 4); ctx.fillRect(x + 20, y + 22, 5, 4);
      }
      if (top && w !== 3) {
        ctx.fillStyle = W.top; ctx.fillRect(x, y, TILE, 10);
        ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x, y, TILE, 3);
      }
      break;
    }
    case '=': {
      ctx.fillStyle = W.brick; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 11); ctx.lineTo(x + 32, y + 11);
      ctx.moveTo(x, y + 22); ctx.lineTo(x + 32, y + 22);
      ctx.moveTo(x + 16, y); ctx.lineTo(x + 16, y + 11);
      ctx.moveTo(x + 8, y + 11); ctx.lineTo(x + 8, y + 22);
      ctx.moveTo(x + 24, y + 11); ctx.lineTo(x + 24, y + 22);
      ctx.moveTo(x + 16, y + 22); ctx.lineTo(x + 16, y + 32);
      ctx.stroke();
      break;
    }
    case '?': case 'M': case 'U': case 'S': {
      const pul = 0.75 + Math.sin(frameN * 0.12) * 0.25;
      ctx.fillStyle = '#e8a33d'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = `rgba(255,220,90,${pul})`; ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      txt('?', x + 16, y + 17, 20, '#7a4a10', 'center');
      break;
    }
    case 'X': {
      ctx.fillStyle = w === 3 ? '#4a4a55' : '#9a6a3a'; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
      break;
    }
    case '|': case 'V': {
      const capped = c === 'V' || cellAt(tx, ty - 1) === '.' || !'|V'.includes(cellAt(tx, ty - 1));
      const left = cellAt(tx - 1, ty) !== '|' && cellAt(tx - 1, ty) !== 'V';
      ctx.fillStyle = '#2e9e3e'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x + (left ? 4 : 0), y, 8, TILE);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + TILE - 5, y, 5, TILE);
      if (capped) {
        ctx.fillStyle = '#227a30';
        ctx.fillRect(x - (left ? 3 : 0), y, TILE + 3, 8);
      }
      break;
    }
    case '-': {
      ctx.fillStyle = w === 2 ? '#ffffff' : '#c9924e';
      rr(x, y + 2, TILE, 10, 5); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(x + 3, y + 8, TILE - 6, 3);
      break;
    }
    case '~': {
      const surf = cellAt(tx, ty - 1) !== '~';
      ctx.fillStyle = '#e04a12'; ctx.fillRect(x, y, TILE, TILE);
      if (surf) {
        ctx.fillStyle = '#ff8a2a';
        const o = Math.sin(frameN * 0.08 + tx) * 3;
        ctx.fillRect(x, y, TILE, 8);
        ctx.beginPath(); ctx.arc(x + 8, y + o + 3, 4, 0, 7); ctx.arc(x + 24, y - o + 3, 4, 0, 7); ctx.fill();
      }
      break;
    }
    case '^': {
      ctx.fillStyle = '#b9c0cc';
      ctx.beginPath();
      ctx.moveTo(x, y + 32); ctx.lineTo(x + 8, y + 10); ctx.lineTo(x + 16, y + 32);
      ctx.moveTo(x + 16, y + 32); ctx.lineTo(x + 24, y + 10); ctx.lineTo(x + 32, y + 32);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x, y + 29, TILE, 3);
      break;
    }
    case 'o': {
      const s = Math.abs(Math.sin(frameN * 0.09 + tx * 0.8));
      ctx.fillStyle = '#ffd21f';
      ctx.beginPath(); ctx.ellipse(x + 16, y + 16, 9 * Math.max(0.25, s), 11, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x + 16, y + 16, 9 * Math.max(0.25, s), 11, 0, 0, 7); ctx.stroke();
      break;
    }
    case '*': {
      ctx.fillStyle = '#3a3a44'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#666'; ctx.fillRect(x + 12, y + 12, 8, 8);
      break;
    }
  }
}

function drawLevelTiles(w) {
  const x0 = Math.max(0, (camX / TILE | 0) - 1), x1 = Math.min(lvW - 1, ((camX + VW) / TILE | 0) + 1);
  for (let ty = 0; ty < ROWS; ty++) for (let tx = x0; tx <= x1; tx++) {
    const c = grid[ty][tx];
    if (c !== '.') drawTile(tx, ty, c, w);
  }
  // 終點旗桿
  const gx = goal.x * TILE + 14 - camX, gtop = (goal.y - 7) * TILE, gbot = (goal.y + 1) * TILE;
  ctx.fillStyle = '#2e6b2e'; ctx.fillRect(gx - 8, gbot - 10, 20, 10);
  ctx.fillStyle = '#d8d8d8'; ctx.fillRect(gx, gtop, 5, gbot - gtop - 6);
  ctx.fillStyle = '#f0f0f0'; ctx.beginPath(); ctx.arc(gx + 2, gtop - 4, 6, 0, 7); ctx.fill();
  ctx.fillStyle = clearing ? '#ffd21f' : '#e5322d';
  ctx.beginPath(); ctx.moveTo(gx, gtop + 6); ctx.lineTo(gx - 26, gtop + 16); ctx.lineTo(gx, gtop + 26); ctx.closePath(); ctx.fill();
}

function drawEnts(w) {
  for (const e of ents) {
    const x = e.x - camX;
    if (e.k !== 'B' && (x < -120 || x > VW + 120)) continue;
    if (e.dying) { ctx.save(); ctx.translate(x + (e.w || 26) / 2, e.y + (e.h || 24) / 2); ctx.scale(1, -1); drawEnemyBody(e, -(e.w || 26) / 2, -(e.h || 24) / 2); ctx.restore(); continue; }
    switch (e.k) {
      case 'E': case 'T': case 'F': drawEnemyBody(e, x, e.y); break;
      case 'P': {
        if (e.off > 1) {
          const px = e.x - camX, top = e.topY - e.off;
          ctx.fillStyle = '#2e9e3e'; ctx.fillRect(px - 4, top + 12, 8, e.off - 8);
          ctx.fillStyle = '#e5322d'; ctx.beginPath(); ctx.arc(px, top + 8, 11, 0, 7); ctx.fill();
          ctx.fillStyle = '#fff';
          for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(px - 6 + i * 6, top + 4, 2.4, 0, 7); ctx.fill(); }
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(px, top + 13, 8, 3, 0, 0, 7); ctx.fill();
        }
        break;
      }
      case 'B': {
        const cx = e.cx - camX;
        for (let i = 1; i <= 6; i++) {
          const bx = cx + Math.cos(e.a) * i * 14, by = e.cy + Math.sin(e.a) * i * 14;
          ctx.fillStyle = i % 2 ? '#ff9a2a' : '#ffd21f';
          ctx.beginPath(); ctx.arc(bx, by, 6, 0, 7); ctx.fill();
        }
        break;
      }
      case 'm': case 'v': case 'D': {
        if (e.gone) break;
        let yy = e.y;
        if (e.k === 'D' && e.st === 0 && e.trig) yy += Math.sin(e.timer * 1.4) * 1.5;
        ctx.fillStyle = e.k === 'D' ? '#c96a4e' : '#e8e2d0';
        rr(x, yy, e.w, e.h, 6); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x + 4, yy + e.h - 4, e.w - 8, 3);
        break;
      }
      case 'J': {
        const sq = e.anim > 0 ? 6 : 0;
        ctx.fillStyle = '#888';
        ctx.fillRect(x + 4, e.y + 6 + sq, 20, 10 - sq);
        ctx.fillStyle = '#e5322d'; rr(x, e.y + sq, 28, 8, 3); ctx.fill();
        break;
      }
      case 'C': {
        ctx.fillStyle = '#a08050'; ctx.fillRect(x, e.y, 5, e.h);
        ctx.fillStyle = e.on ? '#7fff5a' : '#9aa5b5';
        ctx.beginPath(); ctx.moveTo(x + 5, e.y + 2); ctx.lineTo(x + 26, e.y + 10); ctx.lineTo(x + 5, e.y + 18); ctx.closePath(); ctx.fill();
        break;
      }
      case 'pow': {
        const yy = e.y;
        if (e.sub === 'mush' || e.sub === 'oneup') {
          ctx.fillStyle = e.sub === 'mush' ? '#e5322d' : '#37b24d';
          ctx.beginPath(); ctx.arc(x + 13, yy + 11, 13, Math.PI, 0); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(x + 6, yy + 6, 3.4, 0, 7); ctx.arc(x + 19, yy + 6, 3.4, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffe4c4'; ctx.fillRect(x + 5, yy + 11, 16, 12);
          ctx.fillStyle = '#333'; ctx.fillRect(x + 9, yy + 14, 2, 4); ctx.fillRect(x + 15, yy + 14, 2, 4);
        } else if (e.sub === 'flower') {
          ctx.fillStyle = '#2e9e3e'; ctx.fillRect(x + 11, yy + 12, 4, 12);
          ctx.fillStyle = '#ff7a2a';
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx.beginPath(); ctx.arc(x + 13 + Math.cos(a) * 7, yy + 7 + Math.sin(a) * 7, 4.5, 0, 7); ctx.fill(); }
          ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(x + 13, yy + 7, 5, 0, 7); ctx.fill();
        } else { // star
          ctx.fillStyle = '#ffd21f';
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 6 : 13;
            ctx.lineTo(x + 13 + Math.cos(a) * r, yy + 13 + Math.sin(a) * r);
          }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#333'; ctx.fillRect(x + 9, yy + 11, 2, 4); ctx.fillRect(x + 15, yy + 11, 2, 4);
        }
        break;
      }
    }
  }
}
function drawEnemyBody(e, x, y) {
  if (e.k === 'E') {
    const sq = e.sq ? Math.min(1, e.sq / 6) : 0;
    const h = 24 - sq * 14; y = y + 24 - h;
    ctx.fillStyle = '#a3552a';
    ctx.beginPath(); ctx.arc(x + 13, y + h - 10, 13, Math.PI, 0); ctx.fill();
    ctx.fillRect(x, y + h - 10, 26, 6);
    ctx.fillStyle = '#5c2f14';
    ctx.beginPath(); ctx.ellipse(x + 6, y + h - 2, 5, 3, 0, 0, 7); ctx.ellipse(x + 20, y + h - 2, 5, 3, 0, 0, 7); ctx.fill();
    if (!e.sq) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x + 8, y + 8, 3.6, 0, 7); ctx.arc(x + 18, y + 8, 3.6, 0, 7); ctx.fill();
      ctx.fillStyle = '#222';
      const lx = e.vx < 0 ? -1.2 : 1.2;
      ctx.beginPath(); ctx.arc(x + 8 + lx, y + 9, 1.7, 0, 7); ctx.arc(x + 18 + lx, y + 9, 1.7, 0, 7); ctx.fill();
    }
  } else if (e.k === 'T') {
    ctx.fillStyle = '#2f9e44';
    ctx.beginPath(); ctx.arc(x + 13, y + 16, 13, Math.PI * 0.95, Math.PI * 0.05); ctx.fill();
    ctx.fillRect(x, y + 15, 26, 7);
    ctx.fillStyle = '#d9f7be';
    ctx.fillRect(x + 2, y + 20, 22, 4);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 6); ctx.lineTo(x + 10, y + 18); ctx.moveTo(x + 18, y + 6); ctx.lineTo(x + 16, y + 18); ctx.stroke();
    if (e.st === 0) {
      const hx = e.vx < 0 ? x - 4 : x + 22;
      ctx.fillStyle = '#8ce99a';
      ctx.beginPath(); ctx.arc(hx + 4, y + 8, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + 4 + (e.vx < 0 ? -2 : 2), y + 7, 1.6, 0, 7); ctx.fill();
    }
  } else if (e.k === 'F') {
    const fl = Math.sin(frameN * 0.35) * 6;
    ctx.fillStyle = '#7048e8';
    ctx.beginPath(); ctx.moveTo(x + 13, y + 10); ctx.lineTo(x - 3, y + 4 + fl); ctx.lineTo(x + 5, y + 14); ctx.closePath();
    ctx.moveTo(x + 13, y + 10); ctx.lineTo(x + 29, y + 4 + fl); ctx.lineTo(x + 21, y + 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9775fa'; ctx.beginPath(); ctx.arc(x + 13, y + 11, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 10, y + 9, 2.6, 0, 7); ctx.arc(x + 16, y + 9, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x + 10, y + 10, 1.3, 0, 7); ctx.arc(x + 16, y + 10, 1.3, 0, 7); ctx.fill();
  }
}

function drawHero() {
  if (p.dead && (p.deathT / 4 | 0) % 2) { } // 死亡閃爍照畫
  if (!p.dead && p.inv > 0 && (frameN / 3 | 0) % 2) return; // 受傷無敵閃爍
  const big = p.power > 0, fire = p.power === 2;
  let capC = fire ? '#f0f0f0' : '#e5322d', shirtC = fire ? '#e5322d' : '#3a5fd8', skin = '#ffcf9e';
  if (p.star > 0 && (frameN / 3 | 0) % 2) { capC = '#ffd21f'; shirtC = '#7fff5a'; }
  const cx = p.x + p.w / 2 - camX, bot = p.y + p.h;
  ctx.save();
  ctx.translate(cx, bot);
  if (p.face < 0) ctx.scale(-1, 1);
  const s = big ? 1.35 : 1;
  ctx.scale(s, s);
  const wob = p.onG && Math.abs(p.vx) > 0.3 ? Math.sin(p.anim * 3) * 3 : 0;
  const air = !p.onG;
  // 腳
  ctx.fillStyle = '#6b3a1e';
  ctx.fillRect(-9, -6 + (air ? 0 : wob > 0 ? -2 : 0), 8, 6);
  ctx.fillRect(1, -6 + (air ? -2 : wob < 0 ? -2 : 0), 8, 6);
  // 身體（吊帶褲）
  ctx.fillStyle = shirtC; ctx.fillRect(-8, -20, 16, 14);
  ctx.fillStyle = fire ? '#c22' : '#2b47b8'; ctx.fillRect(-8, -13, 16, 8);
  // 手
  ctx.fillStyle = skin;
  ctx.fillRect(-11, -18 + (air ? -4 : wob), 4, 8);
  ctx.fillRect(7, -18 + (air ? -4 : -wob), 4, 8);
  // 頭
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -26, 8.5, 0, 7); ctx.fill();
  // 眼睛/鬍子
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(3, -27.5, 1.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#5c3317'; ctx.fillRect(0, -23.5, 7, 2.6);
  // 帽子
  ctx.fillStyle = capC;
  ctx.beginPath(); ctx.arc(0, -28, 9, Math.PI, 0); ctx.fill();
  ctx.fillRect(-2, -30, 13, 4);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-1, -31, 3.4, 0, 7); ctx.fill();
  txt('凱', -1, -30.6, 5, '#e5322d', 'center');
  ctx.restore();
}

function drawParts() {
  for (const q of parts) {
    const x = q.x - camX;
    if (q.k === 'shard') { ctx.fillStyle = '#c2662d'; ctx.fillRect(x - 3, q.y - 3, 7, 7); }
    else if (q.k === 'coinpop') {
      ctx.fillStyle = '#ffd21f';
      ctx.beginPath(); ctx.ellipse(x, q.y, 7 * Math.abs(Math.sin(q.t * 0.4)) + 1, 9, 0, 0, 7); ctx.fill();
    } else if (q.k === 'spark' || q.k === 'poof') {
      ctx.fillStyle = q.k === 'poof' ? 'rgba(255,150,60,.8)' : 'rgba(255,240,140,.9)';
      const r = q.k === 'poof' ? q.t * 0.8 : 3;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + q.t * 0.2;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * q.t, q.y + Math.sin(a) * q.t, r, 0, 7); ctx.fill();
      }
    }
  }
  for (const t of texts) {
    ctx.globalAlpha = Math.max(0, 1 - t.t / 60);
    txt(t.s, t.x - camX, t.y, 15, t.col, 'center');
    ctx.globalAlpha = 1;
  }
  for (const b of balls) {
    ctx.fillStyle = '#ff7a2a';
    ctx.beginPath(); ctx.arc(b.x + 5 - camX, b.y + 5, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd21f';
    ctx.beginPath(); ctx.arc(b.x + 5 - camX, b.y + 5, 3, 0, 7); ctx.fill();
  }
}

function drawHUD() {
  const L = LEVELS[curIdx];
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 34);
  txt(L.name, 12, 17, 15, '#fff');
  txt('🪙' + coins, VW * 0.36, 17, 15, '#ffd21f', 'center');
  txt('♥' + lives, VW * 0.5, 17, 15, '#ff6b6b', 'center');
  txt('分數 ' + score, VW * 0.66, 17, 14, '#fff', 'center');
  txt('⏱' + Math.ceil(timeLeft), VW * 0.8, 17, 15, timeLeft < 60 ? '#ff6b6b' : '#fff', 'center');
  // 暫停/音效
  const bx = VW - 40;
  ctx.fillStyle = 'rgba(255,255,255,.15)'; rr(bx, 4, 32, 26, 8); ctx.fill();
  txt('⏸', bx + 16, 18, 16, '#fff', 'center');
  uiHits.push({ x: bx - 6, y: 0, w: 44, h: 40, fn: () => { if (!clearing) paused = !paused; } });
}

function drawOverlayPanel(title, lines, btns, col) {
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  const w = Math.min(400, VW - 30), x = (VW - w) / 2;
  const h = 150 + lines.length * 26 + btns.length * 58;
  const y = (480 - h) / 2;
  ctx.fillStyle = '#fffdf5'; rr(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 4; rr(x, y, w, h, 18); ctx.stroke();
  txt(title, x + w / 2, y + 44, 28, col, 'center');
  lines.forEach((s, i) => txt(s, x + w / 2, y + 84 + i * 26, 16, '#555', 'center'));
  btns.forEach((b, i) => button(x + 30, y + 100 + lines.length * 26 + i * 58, w - 60, 46, b[0], b[1], b[2] || '#3a86ff'));
}

function drawPlay() {
  const w = LEVELS[curIdx].world;
  drawBG(w);
  drawLevelTiles(w);
  drawEnts(w);
  drawHero();
  drawParts();
  drawHUD();
  if (paused) {
    drawOverlayPanel('暫停', ['進度：' + LEVELS[curIdx].name], [
      ['▶ 繼續', () => paused = false],
      ['↻ 重新開始這關', () => { lives = 3; cp = null; startLevel(curIdx); }],
      [SV.mute ? '🔇 音效：關' : '🔊 音效：開', () => { SV.mute = SV.mute ? 0 : 1; save(); }],
      ['📋 回選關畫面', () => { scene = 'select'; paused = false; }],
    ], '#3a86ff');
  }
}

function drawTitle() {
  drawBG(0);
  ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txt('超級瑪莉', VW / 2, 120, 64, '#fff', 'center');
  ctx.strokeStyle = '#e5322d'; ctx.lineWidth = 2;
  txt('2D 復刻版', VW / 2, 175, 28, '#ffd21f', 'center');
  // 主角亮相
  ctx.save(); ctx.translate(VW / 2, 280); ctx.scale(2.2, 2.2);
  const fake = { x: -9, y: -26, w: 18, h: 26 };
  ctx.translate(0, 0);
  ctx.fillStyle = '#6b3a1e'; ctx.fillRect(-9, -6, 8, 6); ctx.fillRect(1, -6, 8, 6);
  ctx.fillStyle = '#3a5fd8'; ctx.fillRect(-8, -20, 16, 14);
  ctx.fillStyle = '#2b47b8'; ctx.fillRect(-8, -13, 16, 8);
  ctx.fillStyle = '#ffcf9e'; ctx.fillRect(-11, -18, 4, 8); ctx.fillRect(7, -18, 4, 8);
  ctx.fillStyle = '#ffcf9e'; ctx.beginPath(); ctx.arc(0, -26, 8.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(3, -27.5, 1.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#5c3317'; ctx.fillRect(0, -23.5, 7, 2.6);
  ctx.fillStyle = '#e5322d'; ctx.beginPath(); ctx.arc(0, -28, 9, Math.PI, 0); ctx.fill(); ctx.fillRect(-2, -30, 13, 4);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-1, -31, 3.4, 0, 7); ctx.fill();
  ctx.restore();
  button(VW / 2 - 110, 330, 220, 56, '▶ 開始遊戲', () => { scene = 'select'; sceneT = 0; }, '#e5322d', 22);
  button(VW / 2 - 110, 398, 220, 44, SV.mute ? '🔇 音效：關' : '🔊 音效：開', () => { SV.mute = SV.mute ? 0 : 1; save(); }, '#748ffc', 17);
  txt('電腦：←→ 移動｜空白鍵 跳｜Shift 衝刺/火球', VW / 2, 462, 13, 'rgba(255,255,255,.9)', 'center');
}

function drawSelect() {
  drawBG(0);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txt('選擇關卡', VW / 2, 34, 26, '#fff', 'center');
  button(10, 12, 74, 40, '← 封面', () => scene = 'title', '#748ffc', 15);
  const cell = Math.min(58, (VW - 60) / 6.5), gap = cell * 0.18;
  const gw = 6 * cell + 5 * gap;
  const gx0 = (VW - gw) / 2;
  for (let w = 0; w < 4; w++) {
    const y0 = 66 + w * (cell + gap + 26);
    txt(WORLDS[w].name, gx0, y0 + 8, 15, '#ffd21f');
    for (let i = 0; i < 6; i++) {
      const idx = w * 6 + i;
      const x = gx0 + i * (cell + gap), y = y0 + 16;
      const un = idx < SV.unlocked, cl = SV.cleared[idx];
      ctx.fillStyle = un ? (cl ? '#37b24d' : '#3a86ff') : 'rgba(120,120,130,.6)';
      rr(x, y, cell, cell, 10); ctx.fill();
      if (un) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; rr(x, y, cell, cell, 10); ctx.stroke(); }
      txt(un ? String(idx + 1) : '🔒', x + cell / 2, y + cell / 2 - (cl ? 5 : 0), un ? 20 : 16, '#fff', 'center');
      if (cl) txt('★', x + cell / 2, y + cell - 12, 13, '#ffd21f', 'center');
      if (un) uiHits.push({ x, y, w: cell, h: cell, fn: () => { lives = 3; coins = 0; score = 0; setPower(0); startLevel(idx); } });
    }
  }
}

function drawClear() {
  drawPlayScene();
  drawOverlayPanel('🎉 過關！', [
    LEVELS[curIdx].name,
    '時間獎勵 +' + lvScore + '　總分 ' + score,
  ], [
    ['▶ 下一關', () => { startLevel(curIdx + 1); }],
    ['📋 回選關畫面', () => scene = 'select', '#748ffc'],
  ], '#37b24d');
}
function drawOver() {
  drawPlayScene();
  drawOverlayPanel('💀 遊戲結束', [LEVELS[curIdx].name], [
    ['↻ 再挑戰這關', () => { lives = 3; startLevel(curIdx, true); }],
    ['📋 回選關畫面', () => scene = 'select', '#748ffc'],
  ], '#e5322d');
}
function drawEnding() {
  drawBG(2);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txt('🎊 恭喜全破！', VW / 2, 130, 46, '#ffd21f', 'center');
  txt('24 關全部通過，你就是真正的勇者！', VW / 2, 190, 20, '#fff', 'center');
  txt('最終分數：' + score, VW / 2, 240, 24, '#fff', 'center');
  for (let i = 0; i < 12; i++) {
    const a = sceneT * 0.02 + i;
    ctx.fillStyle = ['#ff6b6b', '#ffd21f', '#7fff5a', '#74c0fc'][i % 4];
    ctx.beginPath();
    ctx.arc(VW / 2 + Math.cos(a) * (140 + (i % 3) * 40), 200 + Math.sin(a * 1.3) * 120, 5, 0, 7);
    ctx.fill();
  }
  button(VW / 2 - 110, 320, 220, 52, '📋 回選關畫面', () => scene = 'select', '#37b24d', 19);
}
function drawPlayScene() { // clear/over 背後那層
  const w = LEVELS[curIdx].world;
  drawBG(w); drawLevelTiles(w); drawEnts(w); drawHero(); drawParts();
}

function draw() {
  ctx.setTransform(DPR * SCALE, 0, 0, DPR * SCALE, DPR * SCALE * OFFX, 0);
  ctx.clearRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 481);
  uiHits = [];
  sceneT++;
  switch (scene) {
    case 'title': drawTitle(); break;
    case 'select': drawSelect(); break;
    case 'play': drawPlay(); break;
    case 'clear': drawClear(); break;
    case 'over': drawOver(); break;
    case 'ending': drawEnding(); break;
  }
  // 上下黑邊（超寬螢幕）
  if (OFFX > 0) {
    ctx.fillStyle = '#000';
    ctx.fillRect(-OFFX - 2, 0, OFFX, 480); ctx.fillRect(VW, 0, OFFX + 2, 480);
  }
}

/* ---------- 主迴圈 ---------- */
let last = 0, acc = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  // 每幀輪詢尺寸與 DPR：手機網址列收合、跨螢幕拖動、瀏覽器縮放時 resize 事件不可靠
  if (innerWidth !== lastW || innerHeight !== lastH || (devicePixelRatio || 1) !== lastDPR) resize();
  if (!last) last = ts;
  acc += Math.min(100, ts - last); last = ts;
  let n = 0;
  while (acc >= 16.667 && n < 4) { step(); acc -= 16.667; n++; }
  draw();
}
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden && scene === 'play') paused = true; });

/* ---------- 除錯/測試工具（HANDOFF §6 會用到） ---------- */
window.gotoLevel = i => { lives = 3; coins = 0; startLevel(i); };
window.winLevel = () => { if (scene === 'play') { p.x = goal.x * TILE + 12; } }; // 要超過 goal.x*32+8 才會觸發
window.unlockAll = () => { SV.unlocked = LEVELS.length; save(); };
window.validateLevels = function () {
  const bad = [];
  LEVELS.forEach((L, i) => {
    const probs = [];
    if (L.map.length !== 15) probs.push('列數=' + L.map.length);
    let hasStart = false, hasGoal = false;
    L.map.forEach(r => { if (r.includes('@')) hasStart = true; if (r.includes('G')) hasGoal = true; });
    if (!hasStart) probs.push('缺@'); if (!hasGoal) probs.push('缺G');
    if (probs.length) bad.push((i + 1) + ':' + L.name + ' → ' + probs.join(','));
  });
  return bad.length ? bad : 'OK：' + LEVELS.length + ' 關結構完整';
};
window.testAllLevels = function () {
  const savedScene = scene; const errs = [];
  for (let i = 0; i < LEVELS.length; i++) {
    try {
      curIdx = i; parseLevel(i); cp = null; timeLeft = LEVELS[i].time;
      placePlayer(false); clearing = 0; scene = 'play'; paused = false;
      for (let f = 0; f < 180; f++) step();
      if (p.dead) errs.push((i + 1) + ':' + LEVELS[i].name + ' → 玩家原地站著竟然死了');
    } catch (e) { errs.push((i + 1) + ':' + LEVELS[i].name + ' → ' + e.message); }
  }
  scene = 'select'; paused = false; lives = 3;
  return errs.length ? errs : 'OK：' + LEVELS.length + ' 關模擬 180 幀無錯誤';
};
console.log('超級瑪莉 2D ' + VER + '｜關卡數 ' + LEVELS.length + '｜validateLevels() / testAllLevels() 可自我檢查');
