// 驗關腳本：結構檢查 + 粗略 BFS 可通關性
// v2 物理：跳高5格(160px)、助跑跳6格——本腳本刻意用較嚴的 v1 極限(上4格/跳6格)檢查，
// 通過=保證有餘裕；若未來想用滿 v2 極限設計關卡，把下面 BFS 的 4 改 5 即可。
// 用法：node tools/validate-levels.js（每次改 levels.js 之後必跑，見 HANDOFF §6）
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'levels.js'), 'utf8');
const sandbox = { console };
vm.createContext(sandbox);
const LEVELS = vm.runInContext(src + ';LEVELS', sandbox);

const SOLID = new Set(['#', '=', '?', 'M', 'U', 'S', '|', 'V', '*']);
let fail = 0;
for (let li = 0; li < LEVELS.length; li++) {
  const L = LEVELS[li];
  const probs = [];
  if (L.map.length !== 15) probs.push('列數=' + L.map.length);
  const W = Math.max(...L.map.map(r => r.length));
  const at = (x, y) => (y < 0 || y > 14 || x < 0 || x >= W) ? '.' : (L.map[y][x] || '.');
  let start = null, goal = null, cps = [];
  for (let y = 0; y < 15; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (c === '@') start = [x, y];
    if (c === 'G') goal = [x, y];
    if (c === 'C') cps.push([x, y]);
  }
  if (!start) probs.push('缺 @');
  if (!goal) probs.push('缺 G');
  if (goal && goal[0] > W - 4) probs.push('G 離右邊界太近(' + goal[0] + '/' + W + ')');

  if (start && goal) {
    // 可站格：空氣、下面一格是實心/單向板；或該格附近有 m/v/D/J 實體（視為橋）
    const stand = new Set(), key = (x, y) => x + ',' + y;
    const entAid = []; // [x,y] 平台/彈簧輔助點
    for (let y = 0; y < 15; y++) for (let x = 0; x < W; x++) {
      const c = at(x, y);
      if ('mvDJ'.includes(c)) entAid.push([x, y]);
      if (SOLID.has(c) || c === '^' || c === '~') continue;
      const b = at(x, y + 1);
      if (SOLID.has(b) || b === '-' || b === 'D') stand.add(key(x, y));
    }
    // 平台實體活動範圍 ±3 格內視為可站；彈簧(J)可彈到上方 4~9 格、水平 ±5 格
    for (const [ex, ey] of entAid) {
      const c = at(ex, ey);
      for (let dx = -3; dx <= 3; dx++) stand.add(key(ex + dx, ey - 1));
      if (c === 'J') for (let dx = -5; dx <= 5; dx++) for (let dy = 4; dy <= 9; dy++) stand.add(key(ex + dx, ey - dy));
    }
    // BFS：可站點之間，水平距離≤6 且目標高度不高於出發點4格（往下不限）
    const q = [[start[0], start[1]]], seen = new Set([key(start[0], start[1])]);
    stand.add(key(start[0], start[1]));
    let reached = false;
    while (q.length) {
      const [x, y] = q.shift();
      if (Math.abs(x - goal[0]) <= 6 && y >= goal[1] - 8) { reached = true; break; }
      for (let nx = x - 6; nx <= x + 6; nx++) for (let ny = 0; ny < 15; ny++) {
        const k = key(nx, ny);
        if (!stand.has(k) || seen.has(k)) continue;
        if (ny < y - 4) continue;                    // 跳不了那麼高
        if (Math.abs(nx - x) > 4 && ny < y - 2) continue; // 遠跳只能略高
        seen.add(k); q.push([nx, ny]);
      }
    }
    if (!reached) probs.push('粗略 BFS 走不到終點（檢查斷距>6格或落差>4格）');
    // 地面世界限定：坑洞正上方 7~9 列不可有實心磚（撞頭跳不過、磚面又太高跳不上 → 兩頭堵死）
    const groundCols = [...Array(W)].filter((_, x) => at(x, 14) === '#').length;
    if (groundCols > W * 0.5) {
      for (let x = 1; x < W - 1; x++) {
        if (at(x, 13) === '.' && at(x, 14) === '.') { // 坑洞
          // 第9列磚面(升128px<跳高142px)跳得上、算橋；第7~8列(升160px+)上不去又擋頭 → 死路
          for (let y = 7; y <= 8; y++) if (SOLID.has(at(x, y)))
            probs.push('坑洞上方低天花板 x=' + x + ',y=' + y + '（跳不過去）');
        }
      }
    }
    // 起點腳下要有地
    let ok = false;
    for (let y = start[1] + 1; y < 15; y++) if (SOLID.has(at(start[0], y))) { ok = true; break; }
    if (!ok) probs.push('@ 下方沒有地面');
  }
  if (probs.length) { fail++; console.log('❌ 第' + (li + 1) + '關 ' + L.name + '：' + probs.join('；')); }
  else console.log('✅ 第' + (li + 1) + '關 ' + L.name + '（寬 ' + W + '）');
}
console.log(fail ? '共 ' + fail + ' 關有問題' : '全部 ' + LEVELS.length + ' 關通過');
