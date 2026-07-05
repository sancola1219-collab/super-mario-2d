'use strict';
/* =====================================================================
   game.js — 引擎 v2（三國版）。系統索引見 HANDOFF.md §4。
   改物理常數前先看 HANDOFF §3（關卡是照跳躍極限設計的，亂改會全毀）。
   v2 新增：可選武將(CHARS)+專屬招式、每關鎮守武將BOSS(BOSSES)、
   三國化美術（多層視差背景/銅錢/軍旗/城樓）、跳躍加強(跳高5格)。
   ===================================================================== */
const VER = 'v2';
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
const SAVEKEY = 'mario2d_v1'; // v2 只新增 char 欄位（向下相容），沿用同 key 保留玩家進度
let SV = { unlocked: 1, cleared: {}, best: {}, mute: 0, char: 0 };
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
  slash() { tone(1200, 200, 0.12, 'sawtooth', 0.08) },
  dash() { tone(500, 1100, 0.14, 'square', 0.08) },
  roar() { tone(120, 60, 0.5, 'sawtooth', 0.16); tone(90, 45, 0.5, 'square', 0.12, 0.05) },
  hit() { tone(400, 150, 0.12, 'square', 0.12) },
  bossdie() { const n = [392, 330, 262, 196]; n.forEach((f, i) => tone(f, f * 0.9, 0.18, 'triangle', 0.12, i * 0.12)) },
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
  if (KEYJ.includes(e.code)) { inp.a = 1; inp.jbuf = 8; }
  if (KEYB.includes(e.code)) inp.b = 1;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (scene === 'play' && !clearing) paused = !paused; }
});
addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') inp.l = 0;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') inp.r = 0;
  if (KEYJ.includes(e.code)) inp.a = 0;
  if (KEYB.includes(e.code)) inp.b = 0;
});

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
bindBtn('cA', () => { inp.a = 1; inp.jbuf = 8; }, () => inp.a = 0);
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
let scene = 'title';          // title / hero(選武將) / select / play / clear / over / ending
let paused = false, sceneT = 0;
let curIdx = 0, grid = [], lvW = 0, goal = { x: 0, y: 12 }, startPos = { x: 3, y: 11 };
let ents = [], plats = [], balls = [], parts = [], texts = [], bumps = [], slashes = [], roars = [];
let camX = 0, timeLeft = 300, coins = 0, lives = 3, score = 0, lvScore = 0;
let cp = null, shakeT = 0;
let clearing = 0, clearT = 0, frameN = 0;
const SOLID = new Set(['#', '=', '?', 'M', 'U', 'S', '|', 'V', '*', 'X']);

const p = { x: 0, y: 0, w: 18, h: 26, vx: 0, vy: 0, face: 1, power: 0, chr: 0, cd: 0, dashT: 0, onG: false, onPlat: null, coyote: 0, inv: 0, star: 0, dead: 0, deathT: 0, anim: 0 };

function cellAt(tx, ty) {
  if (tx < 0 || tx >= lvW) return '#';
  if (ty < 0 || ty >= ROWS) return '.';
  return grid[ty][tx];
}
function isSolid(tx, ty) { return SOLID.has(cellAt(tx, ty)); }

function parseLevel(idx) {
  const L = LEVELS[idx];
  lvW = Math.max(...L.map.map(r => r.length));
  grid = []; ents = []; plats = []; balls = []; parts = []; texts = []; bumps = []; slashes = []; roars = [];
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
  // 鎮守武將 BOSS：在終點左側 4~18 格內找可站立面生成
  const bs = BOSSES[idx];
  if (bs) {
    // BOSS 身寬 34px 橫跨兩格：站立與淨空檢查必須涵蓋 cx 與 cx+1 兩欄、x 不可往左偏，
    // 否則終點前有樓梯的關卡會把 BOSS 生在階梯裡（v2 實測 6 關卡牆）
    let placed = false;
    for (let dx = 4; dx <= 18 && !placed; dx++) {
      const cx = goal.x - dx; if (cx < 2) break;
      for (let ty = Math.max(2, goal.y - 3); ty < ROWS; ty++) {
        const stand = isSolid(cx, ty) || isSolid(cx + 1, ty);
        const clear = !isSolid(cx, ty - 1) && !isSolid(cx, ty - 2) &&
                      !isSolid(cx + 1, ty - 1) && !isSolid(cx + 1, ty - 2);
        if (stand && clear) {
          ents.push({ k: 'W', x: cx * TILE, y: ty * TILE - 46, w: 34, h: 46, vx: 0, vy: 0, hp: bs.hp, maxhp: bs.hp, name: bs.n, inv: 0, t: 0, chg: 0, dir: -1 });
          placed = true; break;
        }
      }
    }
  }
}

function placePlayer(atCp) {
  const s = (atCp && cp) ? cp : startPos;
  p.x = s.x * TILE + 6; p.y = (s.y + 1) * TILE - p.h;
  p.vx = 0; p.vy = 0; p.face = 1; p.onG = false; p.onPlat = null;
  p.dead = 0; p.inv = 90; p.star = 0; p.cd = 0; p.dashT = 0; p.chr = SV.char || 0;
  camX = Math.max(0, p.x - VW * 0.4);
}
function startLevel(idx, keepCp) {
  curIdx = idx; parseLevel(idx);
  if (!keepCp) { cp = null; lvScore = 0; }
  timeLeft = LEVELS[idx].time; clearing = 0; clearT = 0; paused = false; shakeT = 0;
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
      let sub = 'seal'; // 玉璽=無敵
      if (c === 'M') sub = p.power === 0 ? 'bun' : 'pouch'; // 包子=變大, 錦囊=招式強化
      if (c === 'U') sub = 'tablet'; // 令牌=1UP
      ents.push({ k: 'pow', sub, x: tx * TILE + 3, y: ty * TILE - 2, w: 26, h: 26, vx: 0, vy: 0, rise: 30 });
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

/* ---------- 玩家（v2：跳高5格、武將招式） ---------- */
const MAXWALK = 2.8, MAXRUN = 4.5, JUMPV = -12, GHOLD = 0.45, GCUT = 0.95, GFALL = 0.75;
function chr() { return CHARS[p.chr] || CHARS[0]; }
function setPower(n) {
  const nh = n > 0 ? 50 : 26;
  if (nh !== p.h) { p.y -= (nh - p.h); p.h = nh; }
  p.power = n;
}
function hurt() {
  if (p.inv > 0 || p.star > 0 || p.dashT > 0 || p.dead || clearing) return;
  if (p.power > 0) { setPower(0); p.inv = 120; sfx.hurt(); }
  else die();
}
function die() {
  if (p.dead || clearing) return;
  p.dead = 1; p.deathT = 0; p.vy = -10; sfx.die();
}
function useSkill() {
  const c = chr(), up = p.power === 2;
  if (p.cd > 0) return;
  if (p.chr === 0) { // 趙雲：龍膽突刺
    p.dashT = up ? 20 : 14; p.cd = up ? 60 : c.cd; sfx.dash();
  } else if (p.chr === 1) { // 關羽：青龍斬
    slashes.push({ t: 0, dir: p.face, big: up });
    p.cd = up ? 34 : c.cd; sfx.slash();
  } else if (p.chr === 2) { // 張飛：燕人咆哮
    const R = up ? 175 : 130, cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    roars.push({ x: cx, y: cy, t: 0, R });
    for (const e of ents) {
      if (e.gone || e.dying) continue;
      const ex = (e.x !== undefined ? e.x + (e.w || 0) / 2 : e.cx), ey = (e.y !== undefined ? e.y + (e.h || 0) / 2 : e.cy);
      if (Math.hypot(ex - cx, ey - cy) > R) continue;
      if (e.k === 'E' || e.k === 'F' || e.k === 'T') { killEnemy(e, 200, ex > cx ? 3 : -3); }
      else if (e.k === 'P' && e.off > 4) killEnemy(e, 200);
      else if (e.k === 'W') dmgBoss(e);
    }
    p.cd = up ? 190 : c.cd; shakeT = 14; sfx.roar();
  } else { // 諸葛亮：火計連弩
    if (balls.length < (up ? 4 : 2)) {
      const vys = up ? [-1.1, 0, 1.1] : [0];
      for (const vy of vys) balls.push({ x: p.face > 0 ? p.x + p.w : p.x - 12, y: p.y + 8, w: 12, h: 7, vx: 7 * p.face, vy });
      p.cd = c.cd; sfx.fire();
    }
  }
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
  if (p.onPlat && !p.onPlat.gone) { p.x += p.onPlat.dx; p.y += p.onPlat.dy; }
  const prevBot = p.y + p.h;

  if (clearing) { updateClear(); return; }
  const c = chr();
  if (p.cd > 0) p.cd--;

  inp.bEdge = inp.b && !inp._pb; inp._pb = inp.b;
  if (inp.bEdge) useSkill();

  if (p.dashT > 0) { // 突刺：定速直線、無敵、不受重力
    p.dashT--;
    p.vx = 9.5 * p.face; p.vy = 0;
    if (physX(p)) p.dashT = 0;
    parts.push({ k: 'trail', x: p.x + p.w / 2, y: p.y + p.h - 6, t: 0 });
  } else {
    const dir = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    const max = (inp.b ? MAXRUN : MAXWALK) * c.spd;
    if (dir) {
      p.vx += dir * (p.onG ? 0.28 : 0.16); p.face = dir;
      // 硬上限（「超速就慢慢扣」會淨加速到 11px/幀，關卡斷距全被跳過）
      if (p.vx > max) p.vx = max;
      if (p.vx < -max) p.vx = -max;
      if (p.onG) p.anim += Math.abs(p.vx) * 0.06;
    } else if (p.onG) { p.vx *= 0.8; if (Math.abs(p.vx) < 0.12) p.vx = 0; }

    p.coyote = p.onG ? 8 : p.coyote - 1;
    if (inp.jbuf > 0) inp.jbuf--;
    if (inp.jbuf > 0 && p.coyote > 0) { p.vy = JUMPV * c.jmp; p.onG = false; p.onPlat = null; p.coyote = 0; inp.jbuf = 0; sfx.jump(); }
    if (p.vy < 0) p.vy += inp.a ? GHOLD : GCUT;
    else p.vy = Math.min(12, p.vy + GFALL);

    physX(p);
  }
  const land = physY(p, true);
  p.onG = land === 1;
  if (land === 1) p.onPlat = null;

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

  for (const j of ents) {
    if (j.k !== 'J') continue;
    if (p.vy >= 0 && overlap(p, j, 2) && prevBot <= j.y + 12) {
      p.y = j.y - p.h; p.vy = -18; p.onG = false; j.anim = 10; sfx.spring();
    }
  }

  // 尖刺 / 岩漿 / 銅錢
  const x0 = (p.x / TILE) | 0, x1 = ((p.x + p.w - 1) / TILE) | 0;
  const y0 = (p.y / TILE) | 0, y1 = ((p.y + p.h - 1) / TILE) | 0;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const cc = cellAt(tx, ty);
    if (cc === 'o') { grid[ty][tx] = '.'; addCoin(); parts.push({ k: 'spark', x: tx * TILE + 16, y: ty * TILE + 16, t: 0 }); }
    else if (cc === '^') {
      const r = { x: tx * TILE + 6, y: ty * TILE + 12, w: 20, h: 20 };
      if (overlap(p, r)) hurt();
    } else if (cc === '~') {
      if (p.y + p.h > ty * TILE + 8) die();
    }
  }

  for (const cpt of ents) {
    if (cpt.k === 'C' && !cpt.on && overlap(p, cpt, -6)) {
      cpt.on = true; cp = { x: (cpt.x / TILE) | 0, y: ((cpt.y + cpt.h) / TILE) - 1 };
      sfx.cp(); addText('中繼點！', cpt.x - 10, cpt.y - 10, '#8ff');
    }
  }

  if (p.inv > 0) p.inv--;
  if (p.star > 0) p.star--;
  if (p.y > ROWS * TILE + 60) die();

  // 終點軍旗：鎮守武將還活著就不能過
  const bossAlive = ents.some(e => e.k === 'W' && !e.dying && !e.gone);
  if (p.x + p.w > goal.x * TILE - 16 && bossAlive) {
    p.x = goal.x * TILE - 16 - p.w;
    if (frameN % 75 === 0) addText('擊敗鎮守武將才能奪旗！', p.x - 40, p.y - 26, '#ffd21f');
  } else if (p.x + p.w > goal.x * TILE + 8) startClear();
}
function startClear() {
  if (clearing) return;
  clearing = 1; clearT = 0; sfx.clear();
  const bonus = Math.max(0, Math.ceil(timeLeft)) * 5;
  score += bonus; lvScore = bonus;
}
function updateClear() {
  clearT++;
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
function dmgBoss(e) {
  if (e.inv > 0 || e.dying) return;
  e.hp--; e.inv = 36;
  if (e.hp <= 0) {
    e.dying = 1; e.vy = -8; score += 1500; shakeT = 18;
    addText('擊敗 ' + e.name + '！ +1500', e.x - 30, e.y - 20, '#ffd21f'); sfx.bossdie();
  } else { sfx.hit(); addText('!', e.x + e.w / 2, e.y - 14, '#ff8a8a'); }
}
// 玩家攻擊判定框（突刺=人前伸長矛、斬擊=面前大弧）
function attackRects() {
  const rs = [];
  if (p.dashT > 0) rs.push({ x: p.face > 0 ? p.x : p.x - 16, y: p.y - 2, w: p.w + 16, h: p.h + 4, boss: 1 });
  for (const s of slashes) {
    if (s.t < 2 || s.t > 11) continue;
    const w = s.big ? 62 : 46, h = s.big ? 62 : 52;
    rs.push({ x: s.dir > 0 ? p.x + p.w - 4 : p.x - w + 4, y: p.y + p.h / 2 - h / 2 - 4, w, h, boss: 1 });
  }
  return rs;
}
function updateEnts() {
  const atk = (scene === 'play' && !p.dead) ? attackRects() : [];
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
          if (land === 1) {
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
      case 'P': {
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
      case 'W': { // 鎮守武將
        if (e.inv > 0) e.inv--;
        e.t++;
        e.vy = Math.min(10, e.vy + 0.5);
        const dist = (p.x + p.w / 2) - (e.x + e.w / 2);
        const aggro = Math.abs(dist) < 430 && !p.dead;
        if (e.chg > 0) { e.chg--; e.vx = 2.7 * e.dir; }
        else if (aggro) {
          e.dir = dist > 0 ? 1 : -1;
          e.vx = 0.9 * e.dir;
          if (e.t % 240 === 200) { e.chg = 46; addText('喝啊！', e.x, e.y - 16, '#ff8a8a'); }
        } else e.vx = 0;
        if (physX(e)) { e.dir *= -1; e.chg = 0; }
        const land = physY(e, false);
        if (land === 1 && e.vx !== 0) { // 不走出懸崖
          const ah = e.vx > 0 ? ((e.x + e.w + 2) / TILE) | 0 : ((e.x - 2) / TILE) | 0;
          const ft = ((e.y + e.h + 4) / TILE) | 0;
          if (!isSolid(ah, ft) && cellAt(ah, ft) !== '-') { e.x -= e.vx; e.vx = 0; e.chg = 0; }
        }
        break;
      }
      case 'pow': {
        if (e.rise > 0) { e.rise--; e.y -= 1; break; }
        if (e.sub === 'bun' || e.sub === 'tablet') {
          if (e.vx === 0) e.vx = 1.4;
          e.vy = Math.min(9, e.vy + 0.45);
          if (physX(e)) e.vx *= -1;
          physY(e, false);
        } else if (e.sub === 'seal') {
          if (e.vx === 0) e.vx = 1.7;
          e.vy = Math.min(9, e.vy + 0.4);
          if (physX(e)) e.vx *= -1;
          if (physY(e, false) === 1) e.vy = -7.5;
        }
        if (e.y > 560) e.gone = 1;
        if (!p.dead && overlap(p, e, 2)) {
          e.gone = 1;
          if (e.sub === 'bun') { if (p.power === 0) { setPower(1); sfx.grow(); } score += 1000; addText('+1000', e.x, e.y - 10, '#ffd21f'); }
          else if (e.sub === 'pouch') { setPower(p.power === 0 ? 1 : 2); sfx.grow(); score += 1000; addText('招式強化！', e.x, e.y - 10, '#ff9a3d'); }
          else if (e.sub === 'seal') { p.star = 480; sfx.power(); score += 1000; addText('玉璽無敵！', e.x, e.y - 10, '#fff35a'); }
          else if (e.sub === 'tablet') { lives++; sfx.oneup(); addText('1UP!', e.x, e.y - 10, '#7fff5a'); }
        }
        break;
      }
    }
    // 玩家招式命中
    if (!e.gone && !e.dying && atk.length) {
      for (const r of atk) {
        if (e.k === 'E' && !e.sq && overlap(r, e)) { killEnemy(e, 200, r.x < e.x ? 2 : -2); sfx.kick(); break; }
        if (e.k === 'T' && overlap(r, e)) { killEnemy(e, 200, r.x < e.x ? 2 : -2); sfx.kick(); break; }
        if (e.k === 'F' && overlap(r, e)) { killEnemy(e, 200); sfx.kick(); break; }
        if (e.k === 'P' && e.off > 4) {
          const pr = { x: e.x - 12, y: e.topY - e.off, w: 24, h: e.off };
          if (overlap(r, pr)) { killEnemy(e, 200); break; }
        }
        if (e.k === 'W' && overlap(r, e)) { dmgBoss(e); break; }
      }
    }
  }
  // 玩家 vs 敵人
  if (!p.dead && !clearing) {
    for (const e of ents) {
      if (e.gone || e.dying) continue;
      if (e.k === 'E' && !e.sq) {
        if (overlap(p, e, 3)) {
          if (p.star > 0 || p.dashT > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) { e.sq = 1; score += 100; addText('+100', e.x, e.y - 10); p.vy = inp.a ? -11.5 : -8; sfx.stomp(); }
          else hurt();
        }
      } else if (e.k === 'T') {
        if (overlap(p, e, 3)) {
          if (p.star > 0 || p.dashT > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) {
            if (e.st === 0) { e.st = 1; e.vx = 0; score += 100; addText('+100', e.x, e.y - 10); }
            else if (e.st === 2) { e.st = 1; e.vx = 0; score += 100; }
            else { e.st = 2; e.vx = (p.x + p.w / 2 < e.x + e.w / 2) ? 6 : -6; e.kcd = 12; sfx.kick(); }
            p.vy = inp.a ? -11.5 : -8; sfx.stomp();
          }
          else if (e.st === 1) { e.st = 2; e.vx = (p.x + p.w / 2 < e.x + e.w / 2) ? 6 : -6; e.kcd = 12; sfx.kick(); }
          else if (e.st === 2 && e.kcd <= 0) hurt();
          else if (e.st === 0) hurt();
        }
      } else if (e.k === 'F') {
        if (overlap(p, e, 3)) {
          if (p.star > 0 || p.dashT > 0) { killEnemy(e, 200, p.face * 2); sfx.kick(); }
          else if (p.vy > 1 && p.y + p.h - e.y < 16) { killEnemy(e, 200); p.vy = inp.a ? -11.5 : -8; sfx.stomp(); }
          else hurt();
        }
      } else if (e.k === 'P') {
        if (e.off > 6) {
          const r = { x: e.x - 12, y: e.topY - e.off, w: 24, h: e.off };
          if (overlap(p, r)) { if (p.star > 0) killEnemy(e, 200); else hurt(); }
        }
      } else if (e.k === 'B') {
        // 6顆×14px：臂長84，第9列錨點往下掃可刮到站立小隻；5顆×13只到369，走過去不痛不癢
        for (let i = 1; i <= 6; i++) {
          const bx = e.cx + Math.cos(e.a) * i * 14, by = e.cy + Math.sin(e.a) * i * 14;
          const nx = Math.max(p.x, Math.min(bx, p.x + p.w)), ny = Math.max(p.y, Math.min(by, p.y + p.h));
          if ((bx - nx) ** 2 + (by - ny) ** 2 < 49) { hurt(); break; }
        }
      } else if (e.k === 'W') {
        if (overlap(p, e, 3)) {
          if (p.star > 0) dmgBoss(e);
          else if (p.vy > 1 && p.y + p.h - e.y < 18) { dmgBoss(e); p.vy = inp.a ? -12 : -9; sfx.stomp(); }
          else hurt();
        }
      }
    }
  }
  ents = ents.filter(e => !e.gone);
}

/* ---------- 火矢（諸葛亮） ---------- */
function updateBalls() {
  for (const b of balls) {
    // 重力要極小：0.12 在 150px、0.045 在 300px 就墜到敵人腳下（實測擦腳而過打不中）
    b.vy = Math.min(1.2, b.vy + 0.015);
    if (physX(b)) { b.gone = 1; parts.push({ k: 'poof', x: b.x + 6, y: b.y + 3, t: 0 }); }
    b.y += b.vy;
    if (isSolid(((b.x + 6) / TILE) | 0, ((b.y + 3) / TILE) | 0)) { b.gone = 1; parts.push({ k: 'poof', x: b.x + 6, y: b.y + 3, t: 0 }); }
    if (b.y > 540 || b.x < camX - 60 || b.x > camX + VW + 60) b.gone = 1;
    if (!b.gone) for (const e of ents) {
      if (e.gone || e.dying) continue;
      if ((e.k === 'E' && !e.sq) || e.k === 'T' || e.k === 'F') {
        if (overlap(b, e, 0)) { killEnemy(e, 200, b.vx > 0 ? 2 : -2); sfx.kick(); b.gone = 1; parts.push({ k: 'poof', x: b.x, y: b.y, t: 0 }); break; }
      } else if (e.k === 'P' && e.off > 6) {
        const r = { x: e.x - 12, y: e.topY - e.off, w: 24, h: e.off };
        if (overlap(b, r)) { killEnemy(e, 200); b.gone = 1; break; }
      } else if (e.k === 'W') {
        if (overlap(b, e, 0)) { dmgBoss(e); b.gone = 1; parts.push({ k: 'poof', x: b.x, y: b.y, t: 0 }); break; }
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
  texts = texts.filter(t => t.t < 70);
  for (const s of slashes) s.t++;
  slashes = slashes.filter(s => s.t < 14);
  for (const r of roars) r.t++;
  roars = roars.filter(r => r.t < 22);
  for (const q of parts) {
    q.t++;
    if (q.k === 'shard') { q.vy += 0.4; q.x += q.vx; q.y += q.vy; }
    if (q.k === 'coinpop') q.y -= 2.5;
  }
  parts = parts.filter(q => q.t < 40);
  if (shakeT > 0) shakeT--;
  const target = p.x + p.w / 2 - VW * 0.42;
  if (!isFinite(camX)) camX = Math.max(0, target); // NaN 會自我傳染，這裡自動復原
  camX += (target - camX) * 0.12;
  camX = Math.max(0, Math.min(lvW * TILE - VW, camX));
}

/* ======================================================================
   繪圖（v2 細膩化：多層視差、陰影、立體磚、銅錢、軍旗、城樓）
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
function txtO(s, x, y, size, col, align = 'center') { // 帶描邊的字（細膩感）
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.font = '700 ' + size + 'px "Microsoft JhengHei",system-ui,sans-serif';
  ctx.lineWidth = Math.max(2, size / 8); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineJoin = 'round';
  ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
}
function button(x, y, w, h, label, fn, col = '#3a86ff', size = 18) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.28)'; rr(x + 2, y + 4, w, h, 12); ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, col); g.addColorStop(1, shade(col, -28));
  ctx.fillStyle = g; rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; rr(x, y, w, h, 12); ctx.stroke();
  txt(label, x + w / 2, y + h / 2 + 1, size, '#fff', 'center');
  ctx.restore();
  uiHits.push({ x, y, w, h, fn });
}
function shade(hex, amt) { // 顏色加深/加亮
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function shadow(cx, cy, w) { // 腳底橢圓陰影
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(cx, cy, w, 4, 0, 0, 7); ctx.fill();
}

function drawBG(w) {
  const W = WORLDS[w];
  const g = ctx.createLinearGradient(0, 0, 0, 480);
  g.addColorStop(0, W.sky[0]); g.addColorStop(1, W.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  const c0 = camX * 0.12, c1 = camX * 0.25, c2 = camX * 0.5;
  const wrap = (v, span) => ((v % span) + span) % span;
  if (W.deco === 'hills') {
    // 遠山（水墨感兩層）
    ctx.fillStyle = 'rgba(90,130,170,.35)';
    for (let i = 0; i < 5; i++) {
      const cx = wrap(i * 380 - c0, VW + 500) - 250;
      ctx.beginPath(); ctx.moveTo(cx - 180, 480); ctx.lineTo(cx, 170 + (i % 2) * 50); ctx.lineTo(cx + 180, 480); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(70,150,90,.3)';
    for (let i = 0; i < 5; i++) {
      const cx = wrap(i * 430 - c1, VW + 600) - 300;
      ctx.beginPath(); ctx.arc(cx, 500, 170 + (i % 2) * 60, Math.PI, 0); ctx.fill();
    }
    // 雲（柔邊三球）
    for (let i = 0; i < 6; i++) {
      const cx = wrap(i * 340 - c1, VW + 400) - 200, cy = 55 + (i % 3) * 44;
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.arc(cx + 22, cy - 9, 24, 0, 7); ctx.arc(cx + 48, cy, 18, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(200,225,255,.5)'; ctx.beginPath(); ctx.arc(cx + 22, cy + 8, 26, 0, Math.PI); ctx.fill();
    }
    // 飄落葉
    ctx.fillStyle = 'rgba(120,190,80,.6)';
    for (let i = 0; i < 8; i++) {
      const lx = wrap(i * 167 + frameN * 0.4 - c2, VW + 60) - 30;
      const ly = (i * 97 + frameN * (0.5 + i % 3 * 0.2)) % 500;
      ctx.beginPath(); ctx.ellipse(lx, ly, 3.5, 1.8, (frameN * 0.05 + i), 0, 7); ctx.fill();
    }
  } else if (W.deco === 'cave') {
    ctx.fillStyle = 'rgba(70,90,140,.35)';
    for (let i = 0; i < 9; i++) {
      const cx = wrap(i * 250 - c1, VW + 300) - 150;
      ctx.beginPath(); ctx.moveTo(cx - 12, 40); ctx.lineTo(cx + 12, 40); ctx.lineTo(cx, 130 + (i % 3) * 45); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(40,55,90,.5)';
    for (let i = 0; i < 6; i++) {
      const cx = wrap(i * 360 - c0, VW + 400) - 200;
      ctx.beginPath(); ctx.moveTo(cx - 140, 480); ctx.lineTo(cx, 240); ctx.lineTo(cx + 140, 480); ctx.closePath(); ctx.fill();
    }
    // 水晶光點 + 滴水
    for (let i = 0; i < 14; i++) {
      const cx = wrap(i * 163 - c2, VW + 200) - 100;
      const tw = 0.4 + Math.abs(Math.sin(frameN * 0.04 + i * 1.7)) * 0.6;
      ctx.fillStyle = 'rgba(140,220,255,' + tw * 0.5 + ')';
      ctx.fillRect(cx, (i * 97) % 380 + 40, 3, 3);
    }
    ctx.fillStyle = 'rgba(140,200,255,.5)';
    for (let i = 0; i < 4; i++) {
      const dx = wrap(i * 331 - c2, VW + 100) - 50;
      const dy = (frameN * 3 + i * 173) % 520;
      ctx.fillRect(dx, dy, 2, 6);
    }
  } else if (W.deco === 'sky') {
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    for (let i = 0; i < 8; i++) {
      const cx = wrap(i * 260 - c1, VW + 400) - 200, cy = 50 + (i % 4) * 92;
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.arc(cx + 20, cy - 8, 22, 0, 7); ctx.arc(cx + 44, cy, 18, 0, 7); ctx.fill();
    }
    // 遠處山峰（雲海下）
    ctx.fillStyle = 'rgba(120,150,200,.3)';
    for (let i = 0; i < 5; i++) {
      const cx = wrap(i * 400 - c0, VW + 500) - 250;
      ctx.beginPath(); ctx.moveTo(cx - 150, 480); ctx.lineTo(cx, 320); ctx.lineTo(cx + 150, 480); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.fillRect(-OFFX - 2, 436, VW + OFFX * 2 + 4, 44);
    // 風的線條
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const wx = wrap(i * 260 - frameN * (2 + i % 3), VW + 200) - 100;
      const wy = 90 + (i * 137) % 300;
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 30, wy - 6, wx + 60, wy); ctx.stroke();
    }
  } else { // castle 皇城
    ctx.fillStyle = 'rgba(90,60,100,.45)';
    for (let i = 0; i < 6; i++) {
      const cx = wrap(i * 320 - c1, VW + 400) - 200;
      ctx.fillRect(cx, 90, 52, 400);
      ctx.beginPath(); ctx.moveTo(cx - 10, 96); ctx.lineTo(cx + 26, 60); ctx.lineTo(cx + 62, 96); ctx.closePath(); ctx.fill();
      const lg = 0.35 + Math.abs(Math.sin(frameN * 0.03 + i)) * 0.3;
      ctx.fillStyle = 'rgba(255,190,80,' + lg + ')';
      ctx.fillRect(cx + 18, 150, 16, 22);
      ctx.fillStyle = 'rgba(90,60,100,.45)';
    }
    // 上升火星
    for (let i = 0; i < 10; i++) {
      const ex = wrap(i * 137 - c2 + Math.sin(frameN * 0.02 + i) * 20, VW + 80) - 40;
      const ey = 480 - ((frameN * (1 + i % 3 * 0.5) + i * 210) % 500);
      ctx.fillStyle = 'rgba(255,' + (120 + i * 10) + ',60,.55)';
      ctx.fillRect(ex, ey, 3, 3);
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
      const g = ctx.createLinearGradient(x, y, x, y + TILE);
      g.addColorStop(0, shade(W.ground, 14)); g.addColorStop(1, shade(W.ground, -22));
      ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
      if (w === 1 || w === 3) { // 石磚（洞窟/皇城）
        ctx.strokeStyle = 'rgba(0,0,0,.32)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE / 2);
        ctx.strokeRect(x + 0.5, y + TILE / 2, TILE / 2, TILE / 2 - 1);
        ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x + 1, y + 1, TILE - 2, 3);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.14)';
        ctx.fillRect(x + 6, y + 15, 5, 4); ctx.fillRect(x + 20, y + 23, 5, 4); ctx.fillRect(x + 13, y + 8, 4, 3);
      }
      if (top && w !== 3 && w !== 1) { // 草皮
        ctx.fillStyle = shade(W.top, -20); ctx.fillRect(x, y + 8, TILE, 4);
        ctx.fillStyle = W.top; ctx.fillRect(x, y, TILE, 9);
        ctx.fillStyle = shade(W.top, 40); ctx.fillRect(x, y, TILE, 3);
        // 草叢
        ctx.fillStyle = W.top;
        ctx.beginPath(); ctx.moveTo(x + 5, y); ctx.lineTo(x + 8, y - 5); ctx.lineTo(x + 11, y);
        ctx.moveTo(x + 20, y); ctx.lineTo(x + 23, y - 6); ctx.lineTo(x + 26, y); ctx.fill();
      } else if (top) {
        ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y, TILE, 3);
      }
      break;
    }
    case '=': {
      const g = ctx.createLinearGradient(x, y, x, y + TILE);
      g.addColorStop(0, shade(W.brick, 18)); g.addColorStop(1, shade(W.brick, -24));
      ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,.38)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 11); ctx.lineTo(x + 32, y + 11);
      ctx.moveTo(x, y + 22); ctx.lineTo(x + 32, y + 22);
      ctx.moveTo(x + 16, y); ctx.lineTo(x + 16, y + 11);
      ctx.moveTo(x + 8, y + 11); ctx.lineTo(x + 8, y + 22);
      ctx.moveTo(x + 24, y + 11); ctx.lineTo(x + 24, y + 22);
      ctx.moveTo(x + 16, y + 22); ctx.lineTo(x + 16, y + 32);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x + 1, y + 1, TILE - 2, 3);
      break;
    }
    case '?': case 'M': case 'U': case 'S': {
      const pul = 0.7 + Math.sin(frameN * 0.12) * 0.3;
      const g = ctx.createLinearGradient(x, y, x, y + TILE);
      g.addColorStop(0, '#f5c04a'); g.addColorStop(1, '#c8862a');
      ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = `rgba(255,235,140,${pul * 0.55})`; ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = '#8a5a14';
      [[4, 4], [24, 4], [4, 24], [24, 24]].forEach(([dx, dy]) => ctx.fillRect(x + dx, y + dy, 4, 4));
      txtO('?', x + 16, y + 17, 19, '#fff8e0');
      break;
    }
    case 'X': {
      ctx.fillStyle = w === 3 ? '#4a4a55' : '#8a6038'; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = 'rgba(0,0,0,.2)';
      ctx.beginPath(); ctx.moveTo(x + 8, y + 10); ctx.lineTo(x + 14, y + 20); ctx.lineTo(x + 10, y + 26); ctx.stroke();
      break;
    }
    case '|': case 'V': { // 瞭望塔（石造城樓）
      const capped = c === 'V' || !'|V'.includes(cellAt(tx, ty - 1));
      const left = !'|V'.includes(cellAt(tx - 1, ty));
      const g = ctx.createLinearGradient(x, y, x + TILE, y);
      g.addColorStop(0, '#9a9284'); g.addColorStop(0.5, '#b8b0a0'); g.addColorStop(1, '#7a7264');
      ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + (left ? 6.5 : 22.5), TILE - 1, 16);
      if (!capped && left) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 24, y + 8, 6, 14); } // 箭窗
      if (capped) { // 城垛
        ctx.fillStyle = '#8a8274';
        ctx.fillRect(x - (left ? 3 : 0), y, TILE + 3, 6);
        for (let i = 0; i < 2; i++) ctx.fillRect(x + 3 + i * 16, y - 6, 10, 7);
        ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(x - (left ? 3 : 0), y, TILE + 3, 2);
      }
      break;
    }
    case '-': {
      if (w === 2) { // 雲板
        ctx.fillStyle = '#ffffff'; rr(x - 1, y + 2, TILE + 2, 11, 6); ctx.fill();
        ctx.fillStyle = 'rgba(180,210,240,.7)'; rr(x + 2, y + 8, TILE - 4, 5, 3); ctx.fill();
      } else { // 木棧板
        ctx.fillStyle = '#a3703c'; rr(x, y + 2, TILE, 10, 3); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 3, y + 9, TILE - 6, 3);
        ctx.fillStyle = '#5c3a1a'; ctx.fillRect(x + 4, y + 4, 2, 2); ctx.fillRect(x + 26, y + 4, 2, 2);
      }
      break;
    }
    case '~': {
      const surf = cellAt(tx, ty - 1) !== '~';
      const g = ctx.createLinearGradient(x, y, x, y + TILE);
      g.addColorStop(0, '#f06018'); g.addColorStop(1, '#b02808');
      ctx.fillStyle = g; ctx.fillRect(x, y, TILE, TILE);
      if (surf) {
        ctx.fillStyle = '#ffab3a';
        const o = Math.sin(frameN * 0.08 + tx) * 3;
        ctx.fillRect(x, y, TILE, 7);
        ctx.beginPath(); ctx.arc(x + 8, y + o + 3, 4, 0, 7); ctx.arc(x + 24, y - o + 3, 4, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,150,.8)';
        ctx.fillRect(x + ((frameN / 3 + tx * 7) | 0) % 28, y + 2, 3, 2);
      }
      break;
    }
    case '^': {
      const g = ctx.createLinearGradient(x, y + 10, x, y + 32);
      g.addColorStop(0, '#dfe4ec'); g.addColorStop(1, '#8a92a2');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y + 32); ctx.lineTo(x + 8, y + 9); ctx.lineTo(x + 16, y + 32);
      ctx.moveTo(x + 16, y + 32); ctx.lineTo(x + 24, y + 9); ctx.lineTo(x + 32, y + 32);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 8, y + 9); ctx.lineTo(x + 8, y + 30); ctx.moveTo(x + 24, y + 9); ctx.lineTo(x + 24, y + 30); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x, y + 29, TILE, 3);
      break;
    }
    case 'o': { // 銅錢
      const s = Math.abs(Math.sin(frameN * 0.09 + tx * 0.8));
      const rw = 10 * Math.max(0.22, s);
      ctx.save(); ctx.translate(x + 16, y + 16);
      ctx.fillStyle = '#e8b83a';
      ctx.beginPath(); ctx.ellipse(0, 0, rw, 11, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#9a7215'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, rw, 11, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = '#9a7215'; // 方孔
      ctx.fillRect(-rw * 0.32, -3.4, rw * 0.64, 6.8);
      ctx.fillStyle = 'rgba(255,255,220,.8)';
      ctx.beginPath(); ctx.ellipse(-rw * 0.4, -5, rw * 0.24, 2.6, -0.6, 0, 7); ctx.fill();
      ctx.restore();
      break;
    }
    case '*': {
      ctx.fillStyle = '#3a3a44'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#666'; ctx.fillRect(x + 11, y + 11, 10, 10);
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x + 16, y + 16, 3.5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3);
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
  // 終點軍旗（漢）
  const gx = goal.x * TILE + 14 - camX, gtop = (goal.y - 7) * TILE, gbot = (goal.y + 1) * TILE;
  ctx.fillStyle = '#6a5138'; ctx.fillRect(gx - 9, gbot - 8, 22, 8);
  ctx.fillStyle = '#8a6a48'; ctx.fillRect(gx - 6, gbot - 12, 16, 5);
  const pg = ctx.createLinearGradient(gx, 0, gx + 5, 0);
  pg.addColorStop(0, '#e8e0d0'); pg.addColorStop(1, '#a89880');
  ctx.fillStyle = pg; ctx.fillRect(gx, gtop, 5, gbot - gtop - 8);
  ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(gx + 2, gtop - 5, 6, 0, 7); ctx.fill();
  // 旗面（飄動）
  const wav = Math.sin(frameN * 0.08) * 4;
  ctx.fillStyle = clearing ? '#ffd21f' : '#c8281e';
  ctx.beginPath();
  ctx.moveTo(gx, gtop + 4);
  ctx.quadraticCurveTo(gx - 20, gtop + 10 + wav, gx - 40, gtop + 8 + wav);
  ctx.lineTo(gx - 38, gtop + 34 + wav * 0.6);
  ctx.quadraticCurveTo(gx - 18, gtop + 34, gx, gtop + 38);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
  txtO('漢', gx - 20, gtop + 21 + wav * 0.7, 17, '#ffe9b0');
}

function drawEnts(w) {
  for (const e of ents) {
    const x = e.x - camX;
    if (e.k !== 'B' && (x < -140 || x > VW + 140)) continue;
    if (e.dying) { ctx.save(); ctx.translate(x + (e.w || 26) / 2, e.y + (e.h || 24) / 2); ctx.scale(1, -1); drawEnemyBody(e, -(e.w || 26) / 2, -(e.h || 24) / 2, w); ctx.restore(); continue; }
    switch (e.k) {
      case 'E': case 'T': case 'F': case 'W':
        if (e.k !== 'F') shadow(x + e.w / 2, e.y + e.h + 2, e.w * 0.45);
        drawEnemyBody(e, x, e.y, w); break;
      case 'P': { // 伏兵箭手（從瞭望塔升起）
        if (e.off > 1) {
          const px = e.x - camX, top = e.topY - e.off;
          ctx.fillStyle = '#caa36a'; ctx.beginPath(); ctx.arc(px, top + 10, 9, 0, 7); ctx.fill(); // 頭
          ctx.fillStyle = '#8a5a2a'; ctx.beginPath(); ctx.arc(px, top + 5, 9, Math.PI, 0); ctx.fill(); // 斗笠
          ctx.fillStyle = '#5c4028'; ctx.fillRect(px - 7, top + 18, 14, e.off - 16 > 0 ? Math.min(22, e.off - 16) : 0);
          ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 2; // 弓
          ctx.beginPath(); ctx.arc(px + (e.x > p.x ? -10 : 10), top + 16, 8, -1.2, 1.2); ctx.stroke();
          ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(px + (e.x > p.x ? -3 : 3), top + 9, 1.6, 0, 7); ctx.fill();
        }
        break;
      }
      case 'B': { // 流星錘
        const cx = e.cx - camX;
        ctx.strokeStyle = 'rgba(60,60,70,.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, e.cy);
        ctx.lineTo(cx + Math.cos(e.a) * 84, e.cy + Math.sin(e.a) * 84); ctx.stroke();
        for (let i = 1; i <= 6; i++) {
          const bx = cx + Math.cos(e.a) * i * 14, by = e.cy + Math.sin(e.a) * i * 14;
          if (i < 6) {
            ctx.fillStyle = i % 2 ? '#ff9a2a' : '#ffd21f';
            ctx.beginPath(); ctx.arc(bx, by, 5.5, 0, 7); ctx.fill();
          } else { // 末端狼牙錘
            ctx.fillStyle = '#4a4a55';
            ctx.beginPath(); ctx.arc(bx, by, 8, 0, 7); ctx.fill();
            ctx.fillStyle = '#ff7a2a';
            for (let k = 0; k < 4; k++) {
              const aa = e.a + k * Math.PI / 2;
              ctx.beginPath(); ctx.arc(bx + Math.cos(aa) * 8, by + Math.sin(aa) * 8, 2.5, 0, 7); ctx.fill();
            }
          }
        }
        break;
      }
      case 'm': case 'v': case 'D': {
        if (e.gone) break;
        let yy = e.y;
        if (e.k === 'D' && e.st === 0 && e.trig) yy += Math.sin(e.timer * 1.4) * 1.5;
        const g = ctx.createLinearGradient(0, yy, 0, yy + e.h);
        if (e.k === 'D') { g.addColorStop(0, '#d98a5e'); g.addColorStop(1, '#9a5030'); }
        else { g.addColorStop(0, '#f2ecd8'); g.addColorStop(1, '#c2b898'); }
        ctx.fillStyle = g; rr(x, yy, e.w, e.h, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 1.5; rr(x, yy, e.w, e.h, 6); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,.15)';
        for (let i = 8; i < e.w - 6; i += 14) ctx.fillRect(x + i, yy + 3, 2, e.h - 6);
        break;
      }
      case 'J': {
        const sq = e.anim > 0 ? 6 : 0;
        ctx.fillStyle = '#777';
        ctx.beginPath(); ctx.moveTo(x + 6, e.y + 16); ctx.lineTo(x + 22, e.y + 16); ctx.lineTo(x + 18, e.y + 8 + sq); ctx.lineTo(x + 10, e.y + 8 + sq); ctx.closePath(); ctx.fill();
        const g = ctx.createLinearGradient(0, e.y + sq, 0, e.y + sq + 8);
        g.addColorStop(0, '#ff6b5e'); g.addColorStop(1, '#c8281e');
        ctx.fillStyle = g; rr(x, e.y + sq, 28, 8, 4); ctx.fill();
        break;
      }
      case 'C': {
        ctx.fillStyle = '#8a6a48'; ctx.fillRect(x, e.y, 5, e.h);
        ctx.fillStyle = e.on ? '#57c443' : '#9aa5b5';
        ctx.beginPath(); ctx.moveTo(x + 5, e.y + 2); ctx.lineTo(x + 28, e.y + 10); ctx.lineTo(x + 5, e.y + 18); ctx.closePath(); ctx.fill();
        if (e.on) txtO('蜀', x + 14, e.y + 10, 10, '#fff');
        break;
      }
      case 'pow': {
        const yy = e.y;
        shadow(x + 13, yy + 27, 10);
        if (e.sub === 'bun') { // 包子
          ctx.fillStyle = '#f7f0e0';
          ctx.beginPath(); ctx.arc(x + 13, yy + 15, 12, Math.PI, 0); ctx.fill();
          ctx.fillRect(x + 1, yy + 15, 24, 8);
          ctx.beginPath(); ctx.ellipse(x + 13, yy + 23, 12, 4, 0, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(180,140,90,.6)'; ctx.lineWidth = 1.5;
          for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(x + 13 + i * 6, yy + 6); ctx.quadraticCurveTo(x + 13 + i * 2, yy + 10, x + 13 + i * 1, yy + 12); ctx.stroke(); }
          ctx.fillStyle = '#d88'; ctx.beginPath(); ctx.arc(x + 13, yy + 5, 2, 0, 7); ctx.fill();
        } else if (e.sub === 'pouch') { // 錦囊
          ctx.fillStyle = '#e07a2a';
          ctx.beginPath(); ctx.moveTo(x + 13, yy + 4); ctx.quadraticCurveTo(x + 26, yy + 12, x + 22, yy + 22);
          ctx.quadraticCurveTo(x + 13, yy + 28, x + 4, yy + 22); ctx.quadraticCurveTo(x + 0, yy + 12, x + 13, yy + 4); ctx.fill();
          ctx.strokeStyle = '#8a4a12'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x + 8, yy + 8); ctx.quadraticCurveTo(x + 13, yy + 12, x + 18, yy + 8); ctx.stroke();
          txtO('錦', x + 13, yy + 17, 11, '#fff0d8');
        } else if (e.sub === 'seal') { // 玉璽
          const tw = 0.5 + Math.abs(Math.sin(frameN * 0.1)) * 0.5;
          ctx.fillStyle = 'rgba(255,240,150,' + tw * 0.4 + ')';
          ctx.beginPath(); ctx.arc(x + 13, yy + 14, 17, 0, 7); ctx.fill();
          const g = ctx.createLinearGradient(0, yy + 6, 0, yy + 26);
          g.addColorStop(0, '#ffe27a'); g.addColorStop(1, '#d8a020');
          ctx.fillStyle = g; rr(x + 3, yy + 12, 20, 13, 3); ctx.fill();
          ctx.fillStyle = '#e8c050'; ctx.beginPath(); ctx.arc(x + 13, yy + 9, 6, Math.PI, 0); ctx.fill();
          ctx.fillStyle = '#b8860b'; ctx.fillRect(x + 6, yy + 16, 14, 2); ctx.fillRect(x + 6, yy + 20, 14, 2);
        } else { // 令牌
          const g = ctx.createLinearGradient(0, yy + 2, 0, yy + 26);
          g.addColorStop(0, '#57c443'); g.addColorStop(1, '#2a8a2a');
          ctx.fillStyle = g; rr(x + 5, yy + 4, 16, 22, 4); ctx.fill();
          ctx.fillStyle = '#1a5a1a'; ctx.beginPath(); ctx.arc(x + 13, yy + 7, 2, 0, 7); ctx.fill();
          txtO('令', x + 13, yy + 17, 11, '#eaffea');
        }
        break;
      }
    }
  }
}
const FOECOL = ['#d8b23a', '#8a3a3a', '#3a5a9a', '#5a3a7a']; // 各世界敵軍主色（頭巾/盔）
function drawEnemyBody(e, x, y, w) {
  const fc = FOECOL[w];
  if (e.k === 'E') { // 敵兵（步卒）
    const sq = e.sq ? Math.min(1, e.sq / 6) : 0;
    const h = 24 - sq * 14; y = y + 24 - h;
    const step = Math.sin(frameN * 0.2 + e.x * 0.1) * 2;
    if (!e.sq) { // 腳
      ctx.fillStyle = '#4a3020';
      ctx.fillRect(x + 4, y + h - 5, 7, 5 + step * 0);
      ctx.fillRect(x + 15, y + h - 5, 7, 5);
    }
    ctx.fillStyle = '#7a6248'; // 布甲身體
    rr(x + 3, y + h - 16, 20, 12, 3); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + 3, y + h - 8, 20, 3);
    ctx.fillStyle = '#e8bd90'; // 頭
    ctx.beginPath(); ctx.arc(x + 13, y + 7, 8.5, 0, 7); ctx.fill();
    ctx.fillStyle = fc; // 頭巾/頭盔
    ctx.beginPath(); ctx.arc(x + 13, y + 5.5, 8.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(x + 4.5, y + 4, 17, 3);
    if (!e.sq) {
      ctx.fillStyle = '#222';
      const lx = e.vx < 0 ? -1.3 : 1.3;
      ctx.beginPath(); ctx.arc(x + 9 + lx, y + 9, 1.6, 0, 7); ctx.arc(x + 17 + lx, y + 9, 1.6, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 2; // 短矛
      const sx = e.vx < 0 ? x - 2 : x + 28;
      ctx.beginPath(); ctx.moveTo(sx, y + h - 2); ctx.lineTo(sx, y - 4); ctx.stroke();
      ctx.fillStyle = '#c0c8d8';
      ctx.beginPath(); ctx.moveTo(sx - 2.5, y - 4); ctx.lineTo(sx, y - 10); ctx.lineTo(sx + 2.5, y - 4); ctx.closePath(); ctx.fill();
    }
  } else if (e.k === 'T') { // 盾兵
    if (e.st === 0) {
      ctx.fillStyle = '#4a3020';
      ctx.fillRect(x + 5, y + 21, 7, 5); ctx.fillRect(x + 15, y + 21, 7, 5);
      ctx.fillStyle = '#5a7248'; rr(x + 4, y + 8, 18, 15, 3); ctx.fill();
      const hx = e.vx < 0 ? x + 4 : x + 22;
      ctx.fillStyle = '#e8bd90'; ctx.beginPath(); ctx.arc(hx, y + 7, 6, 0, 7); ctx.fill();
      ctx.fillStyle = fc; ctx.beginPath(); ctx.arc(hx, y + 5.5, 6, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + (e.vx < 0 ? -2 : 2), y + 7.5, 1.4, 0, 7); ctx.fill();
    }
    // 大圓盾（殼）
    const shx = e.st === 0 ? (e.vx < 0 ? x - 2 : x + 8) : x;
    const g = ctx.createRadialGradient(shx + 13, y + 14, 2, shx + 13, y + 14, 14);
    g.addColorStop(0, '#d8c890'); g.addColorStop(0.6, '#a08a50'); g.addColorStop(1, '#6a5830');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(shx + 13, y + 15, 12.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#4a3a1a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(shx + 13, y + 15, 12.5, 0, 7); ctx.stroke();
    ctx.fillStyle = '#4a3a1a'; ctx.beginPath(); ctx.arc(shx + 13, y + 15, 3.5, 0, 7); ctx.fill();
    for (let k = 0; k < 6; k++) {
      const aa = k / 6 * Math.PI * 2 + (e.st === 2 ? frameN * 0.3 : 0);
      ctx.beginPath(); ctx.arc(shx + 13 + Math.cos(aa) * 8, y + 15 + Math.sin(aa) * 8, 1.5, 0, 7); ctx.fill();
    }
  } else if (e.k === 'F') { // 信鴉
    const fl = Math.sin(frameN * 0.35) * 7;
    shadow(x + 13, ((e.y0 / TILE | 0) + 3) * TILE, 8);
    ctx.fillStyle = '#2a2a33';
    ctx.beginPath(); ctx.moveTo(x + 13, y + 10); ctx.quadraticCurveTo(x - 1, y + 2 + fl, x - 5, y + 8 + fl); ctx.quadraticCurveTo(x + 3, y + 12, x + 13, y + 12); ctx.closePath();
    ctx.moveTo(x + 13, y + 10); ctx.quadraticCurveTo(x + 27, y + 2 + fl, x + 31, y + 8 + fl); ctx.quadraticCurveTo(x + 23, y + 12, x + 13, y + 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a3a45'; ctx.beginPath(); ctx.ellipse(x + 13, y + 12, 9, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8862a'; // 喙
    ctx.beginPath(); ctx.moveTo(x + (e.vx < 0 ? 4 : 22), y + 10); ctx.lineTo(x + (e.vx < 0 ? -2 : 28), y + 12); ctx.lineTo(x + (e.vx < 0 ? 4 : 22), y + 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(x + (e.vx < 0 ? 9 : 17), y + 9, 1.8, 0, 7); ctx.fill();
  } else if (e.k === 'W') { // 鎮守武將
    if (e.inv > 0 && (frameN / 3 | 0) % 2) return;
    const fcW = FOECOL[w];
    const step = Math.abs(e.vx) > 0.1 ? Math.sin(frameN * 0.25) * 2 : 0;
    // 披風
    ctx.fillStyle = shade(fcW, -30);
    ctx.beginPath(); ctx.moveTo(x + 17 - e.dir * 6, y + 10);
    ctx.quadraticCurveTo(x + 17 - e.dir * 22, y + 26 + Math.sin(frameN * 0.1) * 3, x + 17 - e.dir * 16, y + 44);
    ctx.lineTo(x + 17 - e.dir * 4, y + 38); ctx.closePath(); ctx.fill();
    // 腳
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(x + 6, y + 40 + step, 9, 6); ctx.fillRect(x + 19, y + 40 - step, 9, 6);
    // 鎧甲
    const g = ctx.createLinearGradient(0, y + 14, 0, y + 42);
    g.addColorStop(0, shade(fcW, 30)); g.addColorStop(1, shade(fcW, -20));
    ctx.fillStyle = g; rr(x + 4, y + 14, 26, 27, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 4, y + 26); ctx.lineTo(x + 30, y + 26); ctx.moveTo(x + 4, y + 33); ctx.lineTo(x + 30, y + 33); ctx.stroke();
    ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(x + 17, y + 20, 2.5, 0, 7); ctx.fill(); // 護心鏡
    // 頭
    ctx.fillStyle = '#e8bd90'; ctx.beginPath(); ctx.arc(x + 17, y + 8, 8.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(x + 17 + e.dir * 3, y + 8, 1.8, 0, 7); ctx.fill();
    ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; // 濃眉
    ctx.beginPath(); ctx.moveTo(x + 14 + e.dir * 3, y + 5); ctx.lineTo(x + 20 + e.dir * 3, y + 6); ctx.stroke();
    // 盔+紅纓
    ctx.fillStyle = shade(fcW, -40);
    ctx.beginPath(); ctx.arc(x + 17, y + 6, 9, Math.PI, 0); ctx.fill();
    ctx.fillRect(x + 8, y + 4, 18, 3);
    ctx.fillStyle = '#e03a2a';
    ctx.beginPath(); ctx.moveTo(x + 17, y - 3); ctx.quadraticCurveTo(x + 22, y - 12, x + 26, y - 8);
    ctx.quadraticCurveTo(x + 21, y - 6, x + 19, y - 1); ctx.closePath(); ctx.fill();
    // 大戟
    const wx = x + 17 + e.dir * 16;
    ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(wx, y + 44); ctx.lineTo(wx, y - 8); ctx.stroke();
    ctx.fillStyle = '#c8d0e0';
    ctx.beginPath(); ctx.moveTo(wx - 3, y - 6); ctx.lineTo(wx, y - 16); ctx.lineTo(wx + 3, y - 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(wx + e.dir * 4, y - 2, 5, -1.5, 1.5); ctx.fill();
    // 名牌
    const label = WORLDS[w].foe + '・' + e.name;
    ctx.font = '700 12px "Microsoft JhengHei",sans-serif';
    const tw2 = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(x + 17 - tw2 / 2, y - 34, tw2, 17, 6); ctx.fill();
    txt(label, x + 17, y - 25, 12, '#ffe9b0', 'center');
    // 血條
    for (let i = 0; i < e.maxhp; i++) {
      ctx.fillStyle = i < e.hp ? '#e03a2a' : 'rgba(255,255,255,.25)';
      ctx.beginPath(); ctx.arc(x + 17 - (e.maxhp - 1) * 5 + i * 10, y - 42, 3.5, 0, 7); ctx.fill();
    }
  }
}

/* ---------- 主角（可選武將） ---------- */
function drawWarrior(ci, o) {
  // o: {x(中心),y(腳底),s,face,frame,air,big,dash}
  const C = CHARS[ci];
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.face < 0) ctx.scale(-1, 1);
  ctx.scale(o.s, o.s);
  const wob = o.air ? 0 : Math.sin(o.frame * 3) * 3;
  const mainC = o.flash ? '#ffd21f' : C.main, armC = o.flash ? '#7fff5a' : C.armor;
  // 披風（趙雲白/關羽綠/張飛黑/諸葛白袍無披風→羽扇袍）
  ctx.fillStyle = shade(o.flash ? '#7fff5a' : C.main, -35);
  ctx.beginPath(); ctx.moveTo(-4, -22);
  ctx.quadraticCurveTo(-14 - (o.dash ? 8 : 0), -12 + Math.sin(frameN * 0.15) * 2, -10 - (o.dash ? 6 : 0), -2);
  ctx.lineTo(-3, -8); ctx.closePath(); ctx.fill();
  // 腳
  ctx.fillStyle = '#3a2a1a';
  ctx.fillRect(-9, -6 + (o.air ? 0 : wob > 0 ? -2 : 0), 8, 6);
  ctx.fillRect(1, -6 + (o.air ? -2 : wob < 0 ? -2 : 0), 8, 6);
  // 戰袍+鎧甲
  ctx.fillStyle = mainC; rr(-8, -21, 16, 15, 3); ctx.fill();
  ctx.fillStyle = armC; rr(-8, -21, 16, 7, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; rr(-8, -21, 16, 15, 3); ctx.stroke();
  ctx.fillStyle = '#ffd21f'; ctx.fillRect(-8, -12, 16, 2.5); // 腰帶
  // 手
  ctx.fillStyle = '#ffcf9e';
  ctx.fillRect(-11, -19 + (o.air ? -4 : wob), 4, 8);
  ctx.fillRect(7, -19 + (o.air ? -4 : -wob), 4, 8);
  // 頭
  ctx.fillStyle = '#ffcf9e'; ctx.beginPath(); ctx.arc(0, -27, 8.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(3, -28.5, 1.6, 0, 7); ctx.fill();
  if (ci === 1) { // 關羽長髯
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath(); ctx.moveTo(-2, -23); ctx.quadraticCurveTo(1, -12, 4, -22); ctx.closePath(); ctx.fill();
  } else if (ci === 2) { // 張飛絡腮鬍
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath(); ctx.arc(0.5, -23.5, 5.5, -0.3, Math.PI + 0.3); ctx.fill();
  } else {
    ctx.fillStyle = '#5c3317'; ctx.fillRect(0, -24.5, 7, 2.4);
  }
  // 頭盔/冠
  if (ci === 3) { // 諸葛亮綸巾
    ctx.fillStyle = '#4a5a78';
    ctx.beginPath(); ctx.arc(0, -29, 8.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-3, -40, 6, 8);
    ctx.fillStyle = '#6a7a98'; ctx.fillRect(-8.5, -30.5, 17, 3);
  } else {
    ctx.fillStyle = armC;
    ctx.beginPath(); ctx.arc(0, -29, 9, Math.PI, 0); ctx.fill();
    ctx.fillRect(-2, -31, 12, 3.5);
    ctx.fillStyle = o.flash ? '#fff' : C.plume; // 盔纓
    ctx.beginPath(); ctx.moveTo(0, -37); ctx.quadraticCurveTo(6, -46, 11, -42);
    ctx.quadraticCurveTo(5, -40, 2, -34); ctx.closePath(); ctx.fill();
  }
  // 武器
  ctx.save();
  ctx.translate(9, -15);
  if (o.dash) ctx.rotate(1.2);
  if (ci === 0) { // 龍膽槍
    ctx.strokeStyle = '#b8b8c8'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -22); ctx.stroke();
    ctx.fillStyle = '#e8e8f5';
    ctx.beginPath(); ctx.moveTo(-3, -22); ctx.lineTo(0, -30); ctx.lineTo(3, -22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e03a2a'; ctx.fillRect(-2, -22, 4, 3);
  } else if (ci === 1) { // 青龍偃月刀
    ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -20); ctx.stroke();
    ctx.fillStyle = '#3aa06a';
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.quadraticCurveTo(12, -24, 10, -38);
    ctx.quadraticCurveTo(4, -30, 0, -30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(0, -20, 2.5, 0, 7); ctx.fill();
  } else if (ci === 2) { // 丈八蛇矛
    ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -24); ctx.stroke();
    ctx.strokeStyle = '#c8d0e0'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(-4, -28, 0, -32); ctx.quadraticCurveTo(4, -36, 0, -38); ctx.stroke();
  } else { // 白羽扇
    ctx.fillStyle = '#f5f5f0';
    ctx.beginPath(); ctx.moveTo(0, -2);
    for (let k = 0; k <= 5; k++) { const aa = -2.4 + k * 0.36; ctx.lineTo(Math.cos(aa) * 16, -2 + Math.sin(aa) * 16); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(150,150,140,.6)'; ctx.lineWidth = 1;
    for (let k = 1; k < 5; k++) { const aa = -2.4 + k * 0.36; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(Math.cos(aa) * 15, -2 + Math.sin(aa) * 15); ctx.stroke(); }
  }
  ctx.restore();
  ctx.restore();
}
function drawHero() {
  if (!p.dead && p.inv > 0 && p.dashT <= 0 && (frameN / 3 | 0) % 2) return;
  const flash = p.star > 0 && (frameN / 3 | 0) % 2;
  shadow(p.x + p.w / 2 - camX, p.y + p.h + 2, 9 * (p.power > 0 ? 1.3 : 1));
  drawWarrior(p.chr, {
    x: p.x + p.w / 2 - camX, y: p.y + p.h,
    s: p.power > 0 ? 1.35 : 1, face: p.face, frame: p.anim,
    air: !p.onG, dash: p.dashT > 0, flash
  });
}

function drawFx() {
  // 斬擊弧
  for (const s of slashes) {
    const prog = s.t / 13;
    const cx = (s.dir > 0 ? p.x + p.w + (s.big ? 30 : 22) : p.x - (s.big ? 30 : 22)) - camX;
    const cy = p.y + p.h / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(s.dir, 1);
    ctx.strokeStyle = 'rgba(120,255,180,' + (1 - prog) * 0.9 + ')';
    ctx.lineWidth = s.big ? 7 : 5;
    ctx.beginPath(); ctx.arc(-14, 0, s.big ? 34 : 26, -1.5 + prog * 1.4, -0.2 + prog * 1.6); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (1 - prog) * 0.7 + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-14, 0, (s.big ? 34 : 26) - 5, -1.4 + prog * 1.4, -0.3 + prog * 1.6); ctx.stroke();
    ctx.restore();
  }
  // 咆哮圈
  for (const r of roars) {
    const prog = r.t / 21;
    ctx.strokeStyle = 'rgba(255,180,80,' + (1 - prog) * 0.8 + ')';
    ctx.lineWidth = 6 - prog * 4;
    ctx.beginPath(); ctx.arc(r.x - camX, r.y, r.R * prog, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,180,' + (1 - prog) * 0.5 + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(r.x - camX, r.y, r.R * prog * 0.7, 0, 7); ctx.stroke();
  }
  // 火矢
  for (const b of balls) {
    const bx = b.x - camX;
    ctx.save(); ctx.translate(bx + 6, b.y + 3);
    ctx.rotate(Math.atan2(b.vy, b.vx));
    ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(4, 0); ctx.stroke();
    ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.arc(6, 0, 4.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(6, 0, 2.2, 0, 7); ctx.fill();
    ctx.restore();
  }
  for (const q of parts) {
    const x = q.x - camX;
    if (q.k === 'shard') { ctx.fillStyle = '#c2662d'; ctx.fillRect(x - 3, q.y - 3, 7, 7); }
    else if (q.k === 'coinpop') {
      ctx.fillStyle = '#e8b83a';
      ctx.beginPath(); ctx.ellipse(x, q.y, 7 * Math.abs(Math.sin(q.t * 0.4)) + 1, 9, 0, 0, 7); ctx.fill();
    } else if (q.k === 'trail') {
      ctx.fillStyle = 'rgba(140,200,255,' + Math.max(0, 0.5 - q.t * 0.05) + ')';
      ctx.beginPath(); ctx.arc(x, q.y, 8 - q.t * 0.5, 0, 7); ctx.fill();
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
    ctx.globalAlpha = Math.max(0, 1 - t.t / 70);
    txtO(t.s, t.x - camX, t.y, 15, t.col);
    ctx.globalAlpha = 1;
  }
}

function drawHUD() {
  const L = LEVELS[curIdx];
  const g = ctx.createLinearGradient(0, 0, 0, 36);
  g.addColorStop(0, 'rgba(10,12,24,.72)'); g.addColorStop(1, 'rgba(10,12,24,.35)');
  ctx.fillStyle = g;
  ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 36);
  txt(L.name, 12, 18, 15, '#fff');
  // 銅錢
  ctx.fillStyle = '#e8b83a'; ctx.beginPath(); ctx.arc(VW * 0.33, 18, 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#9a7215'; ctx.fillRect(VW * 0.33 - 2.5, 15.5, 5, 5);
  txt('×' + coins, VW * 0.33 + 11, 18, 14, '#ffd21f');
  txt('♥' + lives, VW * 0.46, 18, 15, '#ff6b6b', 'center');
  txt('分 ' + score, VW * 0.58, 18, 13, '#fff', 'center');
  txt('⏱' + Math.ceil(timeLeft), VW * 0.7, 18, 14, timeLeft < 60 ? '#ff6b6b' : '#fff', 'center');
  // 武將+招式CD
  const C = chr(), cdMax = p.power === 2 ? Math.max(1, C.cd * 0.72) : C.cd;
  const cdp = p.cd > 0 ? 1 - p.cd / cdMax : 1;
  ctx.fillStyle = 'rgba(255,255,255,.15)'; rr(VW * 0.78 - 8, 4, 96, 28, 8); ctx.fill();
  txt(C.n, VW * 0.78, 18, 13, '#ffe9b0');
  ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(VW * 0.78 + 58, 18, 9, 0, 7); ctx.stroke();
  ctx.strokeStyle = cdp >= 1 ? '#7fff5a' : '#ffd21f';
  ctx.beginPath(); ctx.arc(VW * 0.78 + 58, 18, 9, -Math.PI / 2, -Math.PI / 2 + cdp * Math.PI * 2); ctx.stroke();
  // 暫停
  const bx = VW - 40;
  ctx.fillStyle = 'rgba(255,255,255,.15)'; rr(bx, 4, 32, 28, 8); ctx.fill();
  txt('⏸', bx + 16, 19, 16, '#fff', 'center');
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
  ctx.save();
  if (shakeT > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 5);
  drawBG(w);
  drawLevelTiles(w);
  drawEnts(w);
  drawHero();
  drawFx();
  ctx.restore();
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
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txtO('三國超級瑪莉', VW / 2, 105, 58, '#ffe9b0');
  txtO('－ 蜀漢遠征・24 關 －', VW / 2, 158, 20, '#ffd21f');
  // 武將列隊
  const n = CHARS.length, sp = Math.min(110, (VW - 60) / n);
  for (let i = 0; i < n; i++) {
    const cx = VW / 2 + (i - (n - 1) / 2) * sp;
    drawWarrior(i, { x: cx, y: 285, s: 1.5, face: 1, frame: frameN * 0.04 + i, air: false });
    txtO(CHARS[i].n, cx, 305, 14, '#fff');
  }
  button(VW / 2 - 110, 330, 220, 56, '▶ 出征！', () => { scene = 'hero'; sceneT = 0; }, '#c8281e', 22);
  button(VW / 2 - 110, 398, 220, 44, SV.mute ? '🔇 音效：關' : '🔊 音效：開', () => { SV.mute = SV.mute ? 0 : 1; save(); }, '#748ffc', 17);
  txt('電腦：←→ 移動｜空白鍵 跳｜Shift 衝刺/招式', VW / 2, 464, 13, 'rgba(255,255,255,.92)', 'center');
}

function drawHeroSel() {
  drawBG(0);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txtO('選擇出戰武將', VW / 2, 36, 26, '#fff');
  button(10, 12, 74, 40, '← 封面', () => scene = 'title', '#748ffc', 15);
  const n = CHARS.length;
  const cw = Math.min(150, (VW - 40 - (n - 1) * 12) / n), chh = 275;
  const x0 = (VW - (cw * n + 12 * (n - 1))) / 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (cw + 12), y = 70;
    const sel = (SV.char || 0) === i;
    ctx.fillStyle = sel ? 'rgba(255,235,170,.95)' : 'rgba(255,255,255,.85)';
    rr(x, y, cw, chh, 14); ctx.fill();
    ctx.strokeStyle = sel ? '#c8281e' : 'rgba(0,0,0,.2)'; ctx.lineWidth = sel ? 4 : 2;
    rr(x, y, cw, chh, 14); ctx.stroke();
    drawWarrior(i, { x: x + cw / 2, y: y + 105, s: 1.6, face: 1, frame: frameN * 0.05, air: false });
    txt(CHARS[i].n, x + cw / 2, y + 132, 20, '#333', 'center');
    txt(CHARS[i].title, x + cw / 2, y + 152, 11, '#888', 'center');
    txt('【' + CHARS[i].skill + '】', x + cw / 2, y + 176, 13, '#c8281e', 'center');
    // 招式說明（自動換行成兩行內）
    const d = CHARS[i].desc;
    txt(d.slice(0, 7), x + cw / 2, y + 196, 11, '#666', 'center');
    if (d.length > 7) txt(d.slice(7), x + cw / 2, y + 210, 11, '#666', 'center');
    txt('速度 ' + '★'.repeat(Math.round(CHARS[i].spd * 3)) , x + cw / 2, y + 232, 10, '#999', 'center');
    txt('跳躍 ' + '★'.repeat(Math.round(CHARS[i].jmp * 3)), x + cw / 2, y + 246, 10, '#999', 'center');
    if (sel) txtO('✓ 出戰', x + cw / 2, y + 264, 13, '#c8281e');
    uiHits.push({ x, y, w: cw, h: chh, fn: () => { SV.char = i; save(); } });
  }
  button(VW / 2 - 110, 400, 220, 50, '⚔ 前往選關', () => scene = 'select', '#c8281e', 19);
}

function drawSelect() {
  drawBG(0);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txtO('選擇戰役', VW / 2, 34, 26, '#fff');
  button(10, 12, 74, 40, '← 武將', () => scene = 'hero', '#748ffc', 15);
  txt('出戰：' + chr().n, VW - 14, 32, 14, '#ffe9b0', 'right');
  const cell = Math.min(58, (VW - 60) / 6.5), gap = cell * 0.18;
  const gw = 6 * cell + 5 * gap;
  const gx0 = (VW - gw) / 2;
  for (let w = 0; w < 4; w++) {
    const y0 = 66 + w * (cell + gap + 26);
    txt(WORLDS[w].name + '（' + WORLDS[w].foe + '）', gx0, y0 + 8, 15, '#ffd21f');
    for (let i = 0; i < 6; i++) {
      const idx = w * 6 + i;
      const x = gx0 + i * (cell + gap), y = y0 + 16;
      const un = idx < SV.unlocked, cl = SV.cleared[idx];
      const g = ctx.createLinearGradient(0, y, 0, y + cell);
      if (un) { g.addColorStop(0, cl ? '#4ad45e' : '#5a9aff'); g.addColorStop(1, cl ? '#2a8a3a' : '#2a5ad8'); }
      else { g.addColorStop(0, 'rgba(130,130,140,.6)'); g.addColorStop(1, 'rgba(90,90,100,.6)'); }
      ctx.fillStyle = g; rr(x, y, cell, cell, 10); ctx.fill();
      if (un) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; rr(x, y, cell, cell, 10); ctx.stroke(); }
      txt(un ? String(idx + 1) : '🔒', x + cell / 2, y + cell / 2 - (cl ? 5 : 0), un ? 20 : 16, '#fff', 'center');
      if (cl) txt('★', x + cell / 2, y + cell - 12, 13, '#ffd21f', 'center');
      if (un) uiHits.push({ x, y, w: cell, h: cell, fn: () => { lives = 3; coins = 0; score = 0; setPower(0); startLevel(idx); } });
    }
  }
}

function drawClear() {
  drawPlayScene();
  drawOverlayPanel('🚩 攻克！', [
    LEVELS[curIdx].name + '（斬 ' + BOSSES[curIdx].n + '）',
    '時間獎勵 +' + lvScore + '　總分 ' + score,
  ], [
    ['▶ 下一戰', () => { startLevel(curIdx + 1); }],
    ['📋 回選關畫面', () => scene = 'select', '#748ffc'],
  ], '#37b24d');
}
function drawOver() {
  drawPlayScene();
  drawOverlayPanel('💀 敗北', [LEVELS[curIdx].name], [
    ['↻ 再次挑戰', () => { lives = 3; startLevel(curIdx, true); }],
    ['📋 回選關畫面', () => scene = 'select', '#748ffc'],
  ], '#e5322d');
}
function drawEnding() {
  drawBG(2);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 480);
  txtO('🎊 天下一統！', VW / 2, 120, 46, '#ffd21f');
  txt(chr().n + ' 攻克 24 座關隘、斬殺曹操，漢室復興！', VW / 2, 180, 19, '#fff', 'center');
  txt('最終分數：' + score, VW / 2, 230, 24, '#fff', 'center');
  for (let i = 0; i < 12; i++) {
    const a = sceneT * 0.02 + i;
    ctx.fillStyle = ['#ff6b6b', '#ffd21f', '#7fff5a', '#74c0fc'][i % 4];
    ctx.beginPath();
    ctx.arc(VW / 2 + Math.cos(a) * (140 + (i % 3) * 40), 200 + Math.sin(a * 1.3) * 120, 5, 0, 7);
    ctx.fill();
  }
  drawWarrior(SV.char || 0, { x: VW / 2, y: 320, s: 2, face: 1, frame: frameN * 0.05, air: false });
  button(VW / 2 - 110, 350, 220, 52, '📋 回選關畫面', () => scene = 'select', '#37b24d', 19);
}
function drawPlayScene() {
  const w = LEVELS[curIdx].world;
  drawBG(w); drawLevelTiles(w); drawEnts(w); drawHero(); drawFx();
}

function draw() {
  ctx.setTransform(DPR * SCALE, 0, 0, DPR * SCALE, DPR * SCALE * OFFX, 0);
  ctx.clearRect(-OFFX - 2, 0, VW + OFFX * 2 + 4, 481);
  uiHits = [];
  sceneT++;
  switch (scene) {
    case 'title': drawTitle(); break;
    case 'hero': drawHeroSel(); break;
    case 'select': drawSelect(); break;
    case 'play': drawPlay(); break;
    case 'clear': drawClear(); break;
    case 'over': drawOver(); break;
    case 'ending': drawEnding(); break;
  }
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
window.killBoss = () => { const b = ents.find(e => e.k === 'W'); if (b) { b.hp = 1; b.inv = 0; dmgBoss(b); } };
window.winLevel = () => { if (scene === 'play') { window.killBoss(); p.x = goal.x * TILE + 12; } }; // 要超過 goal.x*32+8 才會觸發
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
  if (BOSSES.length !== LEVELS.length) bad.push('BOSSES 數量=' + BOSSES.length + ' ≠ 關卡數');
  return bad.length ? bad : 'OK：' + LEVELS.length + ' 關結構完整';
};
window.testAllLevels = function () {
  const errs = [];
  for (let i = 0; i < LEVELS.length; i++) {
    try {
      curIdx = i; parseLevel(i); cp = null; timeLeft = LEVELS[i].time;
      placePlayer(false); clearing = 0; scene = 'play'; paused = false;
      if (!ents.some(e => e.k === 'W')) errs.push((i + 1) + ':' + LEVELS[i].name + ' → 沒生成鎮守武將');
      for (let f = 0; f < 180; f++) step();
      if (p.dead) errs.push((i + 1) + ':' + LEVELS[i].name + ' → 玩家原地站著竟然死了');
    } catch (e) { errs.push((i + 1) + ':' + LEVELS[i].name + ' → ' + e.message); }
  }
  scene = 'select'; paused = false; lives = 3;
  return errs.length ? errs : 'OK：' + LEVELS.length + ' 關模擬 180 幀無錯誤（含武將生成）';
};
console.log('三國超級瑪莉 ' + VER + '｜關卡 ' + LEVELS.length + '｜武將 ' + CHARS.length + '｜validateLevels()/testAllLevels() 可自我檢查');
