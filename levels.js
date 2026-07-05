'use strict';
/* =====================================================================
   levels.js — 純資料層：世界主題 + 24 關卡
   ---------------------------------------------------------------------
   ★ 關卡用「積木函式」拼出 15 列的字元地圖（每格 = 32px）。
   ★ y 座標：0=最上面，14=最下面。地面世界的地表在 y=13（站立面 y=12）。
   ★ 跳躍物理極限（改 game.js 常數前先看 HANDOFF §3）：
       - 往上最多跳 4 格
       - 水平跳距：走路 ≤4 格、助跑 ≤6 格（設計關卡不要超過！）
   ---------------------------------------------------------------------
   字元圖例（game.js parseLevel 讀取）：
   .  空氣          #  實心地面/石塊    =  磚塊(大隻可頂碎)
   ?  問號磚(金幣)  M  問號磚(蘑菇/花)  U  問號磚(1UP)   S  問號磚(星星)
   o  金幣          -  單向雲板(可跳上) |  水管(實心)     V  水管口+食人花
   ~  岩漿(即死)    ^  尖刺(受傷)       *  火棒方塊(旋轉火球)
   E  走路菇菇怪    T  烏龜(踩=殼)      F  飛行蝙蝠
   m  左右移動平台  v  上下移動平台     D  落下平台(踩了會掉,4秒重生)
   J  彈簧          C  中繼點(死了從這復活)
   @  玩家起點      G  終點旗桿
   ---------------------------------------------------------------------
   新增關卡：複製一個 L(...) 區塊，改名字/世界/秒數/寬度，用積木函式拼。
   拼完務必跑驗關腳本（HANDOFF §6），並在瀏覽器 console 用
   dumpLevel(關卡編號-1) 印出 ASCII 圖檢查。
   ===================================================================== */

// ---- 世界主題（顏色給 game.js 繪圖用；三國戰役分區）----
const WORLDS = [
  { name: '黃巾之亂', foe: '黃巾軍', sky: ['#6db3f2', '#d8efff'], ground: '#a8683a', top: '#4fc23a', brick: '#c2662d', deco: 'hills' },
  { name: '西涼險道', foe: '西涼軍', sky: ['#0e1523', '#26364f'], ground: '#41506e', top: '#5f7398', brick: '#54688e', deco: 'cave' },
  { name: '雲棧天險', foe: '曹魏軍', sky: ['#7ecbff', '#effaff'], ground: '#caa05e', top: '#66d455', brick: '#d8944e', deco: 'sky' },
  { name: '魏王皇城', foe: '魏王親衛', sky: ['#1c0f22', '#40203c'], ground: '#5c5c68', top: '#8b8b97', brick: '#7d5a5a', deco: 'castle' },
];

// ---- 可選武將（主角）----
const CHARS = [
  { n: '趙雲', title: '常山趙子龍', skill: '龍膽突刺', desc: '向前突刺，突進中無敵', spd: 1.0, jmp: 1.0, cd: 90, main: '#3a6fd8', armor: '#dfe6f5', plume: '#e8e8f0' },
  { n: '關羽', title: '美髯公', skill: '青龍斬', desc: '青龍偃月刀橫掃前方', spd: 0.95, jmp: 1.0, cd: 48, main: '#2e7d46', armor: '#d9c48f', plume: '#c23b2e' },
  { n: '張飛', title: '燕人翼德', skill: '燕人咆哮', desc: '怒吼震殺周圍敵人', spd: 0.92, jmp: 1.05, cd: 260, main: '#5e3a9e', armor: '#3a3a44', plume: '#e8b23a' },
  { n: '諸葛亮', title: '臥龍先生', skill: '火計連弩', desc: '發射火矢，可連發', spd: 1.05, jmp: 0.98, cd: 18, main: '#f0f0f0', armor: '#cfd8e8', plume: '#3a86ff' },
];

// ---- 每關鎮守武將（BOSS；打倒才能過關）----
const BOSSES = [
  { n: '鄧茂', hp: 2 }, { n: '程遠志', hp: 2 }, { n: '高升', hp: 2 }, { n: '張梁', hp: 3 }, { n: '張寶', hp: 3 }, { n: '張角', hp: 4 },
  { n: '華雄', hp: 3 }, { n: '李肅', hp: 3 }, { n: '胡軫', hp: 3 }, { n: '李傕', hp: 3 }, { n: '郭汜', hp: 3 }, { n: '呂布', hp: 5 },
  { n: '夏侯惇', hp: 3 }, { n: '夏侯淵', hp: 3 }, { n: '徐晃', hp: 4 }, { n: '張遼', hp: 4 }, { n: '許褚', hp: 4 }, { n: '司馬懿', hp: 5 },
  { n: '蔡瑁', hp: 4 }, { n: '張郃', hp: 4 }, { n: '曹仁', hp: 4 }, { n: '曹洪', hp: 4 }, { n: '典韋', hp: 5 }, { n: '曹操', hp: 6 },
];

// ---- 關卡積木（都在 15 列的字元畫布上作畫）----
function makeCanvas(w) {
  const rows = []; for (let y = 0; y < 15; y++) rows.push(new Array(w).fill('.'));
  return {
    rows, w,
    set(x, y, c) { if (x >= 0 && x < w && y >= 0 && y < 15) rows[y][x] = c; },
    hline(x0, x1, y, c) { for (let x = x0; x <= x1; x++) this.set(x, y, c); },
    vline(x, y0, y1, c) { for (let y = y0; y <= y1; y++) this.set(x, y, c); },
    rect(x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) this.hline(x0, x1, y, c); },
    // 地面（預設地表 y=13、厚 2 格）
    ground(x0, x1) { this.rect(x0, 13, x1, 14, '#'); },
    // 挖洞（掉下去死）
    pit(x0, x1) { this.rect(x0, 13, x1, 14, '.'); },
    // 岩漿池（挖洞後填岩漿）
    lava(x0, x1) { this.pit(x0, x1); this.rect(x0, 13, x1, 14, '~'); },
    // 浮島：厚 2 格的實心平台，預設頂在 y=11（天空世界主要地形）
    isl(x0, x1, y = 11) { this.rect(x0, y, x1, Math.min(14, y + 1), '#'); },
    // 一格厚的實心橋
    bridge(x0, x1, y) { this.hline(x0, x1, y, '#'); },
    plat(x0, x1, y) { this.hline(x0, x1, y, '-'); },      // 單向雲板
    bricks(x0, x1, y) { this.hline(x0, x1, y, '='); },
    coins(x0, x1, y) { this.hline(x0, x1, y, 'o'); },
    q(x, y, c = '?') { this.set(x, y, c); },
    // 樓梯：往右升，x 起點、h 階數（最高 h 格；玩家一次跳 4 格內都爬得上）
    stair(x, h) { for (let i = 0; i < h; i++) this.vline(x + i, 12 - i, 12, '#'); },
    stairD(x, h) { for (let i = 0; i < h; i++) this.vline(x + i, 12 - (h - 1 - i), 12, '#'); },
    // 水管：2 格寬、h 格高、座在地表 y=13 上；pir=true 頂端長食人花
    pipe(x, h, pir = false) {
      for (let i = 0; i < h; i++) { const y = 12 - i; this.set(x, y, '|'); this.set(x + 1, y, '|'); }
      if (pir) this.set(x, 13 - h, 'V');
    },
    spikes(x0, x1, y = 12) { this.hline(x0, x1, y, '^'); },
    ceil(x0, x1, y1 = 1) { this.rect(x0, 0, x1, y1, '#'); },   // 洞窟/城堡天花板
    ent(x, c, y = 11) { this.set(x, y, c); },                  // 敵人(會自己落地)
    mp(x, y) { this.set(x, y, 'm'); },
    vp(x, y) { this.set(x, y, 'v'); },
    fall(x0, x1, y) { this.hline(x0, x1, y, 'D'); },
    spring(x, y = 12) { this.set(x, y, 'J'); },
    fire(x, y) { this.set(x, y, '*'); },
    start(x, y = 11) { this.set(x, y, '@'); },
    check(x, y = 12) { this.set(x, y, 'C'); },
    goal(x, y = 12) { this.set(x, y, 'G'); },
  };
}
function L(name, world, time, w, fn) {
  const B = makeCanvas(w); fn(B);
  return { name, world, time, map: B.rows.map(r => r.join('')) };
}

const LEVELS = [

  /* ================= 世界 1：綠野草原 ================= */

  L('1-1 桃園出征', 0, 300, 120, B => {
    B.ground(0, 119); B.start(3);
    B.coins(10, 13, 8);
    B.q(16, 9); B.q(18, 9, 'M'); B.q(20, 9);
    B.pipe(26, 2);
    B.pit(31, 33);
    B.ent(37, 'E');
    B.bricks(42, 42, 9); B.q(43, 9); B.bricks(44, 44, 9);
    B.coins(41, 45, 5);
    B.ent(48, 'E'); B.ent(50, 'E');
    B.stair(53, 3); B.stairD(56, 3);
    B.coins(54, 57, 7);
    B.pit(63, 66);
    B.bricks(69, 69, 9); B.q(70, 9, 'M'); B.bricks(71, 71, 9);
    B.pipe(75, 3);
    B.ent(80, 'T');
    B.coins(84, 88, 8);
    B.pit(91, 93);
    B.ent(96, 'E'); B.ent(98, 'E');
    B.stair(103, 4);
    B.goal(112);
  }),

  L('1-2 大興山道', 0, 300, 130, B => {
    B.ground(0, 129); B.start(3);
    B.q(8, 9);
    B.bricks(14, 22, 8); B.coins(14, 22, 5); B.ent(18, 'E', 6);
    B.pit(24, 27); // 紅線：斷崖正上方不可放低於第7列的磚（撞頭跳不過、磚面又太高跳不上，兩頭堵死）
    B.ent(31, 'E');
    B.bricks(34, 40, 8); B.q(37, 8, 'M');
    B.pipe(45, 2);
    B.pit(49, 52);
    B.spring(55); B.coins(54, 56, 3);
    B.bricks(60, 66, 7); B.coins(60, 66, 4);
    B.ent(62, 'T'); B.ent(70, 'E');
    B.pit(74, 77);
    B.bricks(81, 87, 5); B.coins(81, 87, 2); B.bricks(80, 84, 9);
    B.q(90, 5, 'U'); B.bricks(88, 92, 9);
    B.ent(94, 'E'); B.ent(96, 'E');
    B.pipe(100, 3);
    B.pit(105, 108);
    B.stair(112, 4);
    B.goal(120);
  }),

  L('1-3 潁川烽火', 0, 300, 130, B => {
    B.ground(0, 129); B.start(3);
    B.pipe(10, 2); B.pipe(18, 3, true); B.pipe(26, 4);
    B.coins(14, 16, 8);
    B.pit(32, 34);
    B.pipe(38, 3, true);
    B.ent(44, 'E'); B.ent(46, 'E');
    B.q(50, 9); B.q(52, 9, 'M');
    B.pipe(57, 4, true);
    B.pit(63, 66); B.bricks(63, 66, 9);
    B.ent(71, 'T');
    B.pipe(76, 2); B.pipe(82, 4, true);
    B.coins(79, 80, 7);
    B.pit(88, 91);
    B.ent(95, 'E'); B.pipe(99, 3);
    B.coins(104, 108, 8);
    B.stair(112, 4);
    B.goal(120);
  }),

  L('1-4 廣宗丘陵', 0, 300, 140, B => {
    B.ground(0, 139); B.start(3);
    B.stair(10, 2); B.stairD(12, 2);
    B.ent(17, 'E');
    B.stair(22, 4); B.stairD(26, 4);
    B.coins(23, 28, 6);
    B.pit(33, 36);
    B.ent(40, 'F', 6);
    B.q(44, 9, 'M');
    B.stair(48, 3); B.stairD(51, 3);
    B.bricks(56, 60, 8); B.coins(56, 60, 5);
    B.ent(63, 'E'); B.ent(65, 'E');
    B.pit(68, 71);
    B.stair(75, 4); B.stairD(79, 4);
    B.coins(76, 81, 5);
    B.ent(86, 'T');
    B.q(92, 9, 'S');
    B.ent(98, 'E'); B.ent(100, 'E'); B.ent(102, 'E');
    B.pit(107, 110);
    B.stair(114, 4);
    B.goal(124);
  }),

  L('1-5 曲陽斷橋', 0, 300, 140, B => {
    B.ground(0, 139); B.start(3);
    B.pit(10, 15); B.mp(12, 9);
    B.coins(11, 14, 6);
    B.ent(19, 'E');
    B.pit(24, 29); B.mp(26, 9);
    B.q(33, 9, 'M');
    B.pit(38, 41);
    B.bricks(45, 49, 8); B.ent(47, 'E', 6);
    B.pit(53, 58); B.mp(55, 9);
    B.coins(63, 66, 8);
    B.ent(70, 'T');
    B.pit(75, 80); B.mp(77, 9); // 平台高度只能放 9：從地面(腳=416px)跳上第8列平台要升150px，超過最大跳高142px
    B.bricks(83, 87, 9); B.bricks(84, 84, 5); B.q(85, 5, 'U'); B.bricks(86, 86, 5);
    B.ent(92, 'E'); B.ent(94, 'E');
    B.pit(98, 103); B.mp(100, 9);
    B.stair(108, 4);
    B.goal(116);
  }),

  L('1-6 冀州決戰', 0, 300, 170, B => {
    B.ground(0, 169); B.start(3);
    B.ent(9, 'E');
    B.bricks(12, 13, 9); B.q(14, 9, 'M'); B.bricks(15, 16, 9);
    B.pit(20, 23);
    B.ent(27, 'T'); B.ent(30, 'E');
    B.pipe(34, 3, true);
    B.coins(38, 42, 8);
    B.pit(45, 48); B.fall(45, 48, 9);
    B.check(55);
    B.ent(58, 'F', 6);
    B.bricks(62, 68, 8); B.coins(62, 68, 5); B.ent(65, 'E', 6);
    B.pit(72, 76); B.fall(72, 76, 9);
    B.ent(81, 'E'); B.ent(83, 'E'); B.ent(85, 'T');
    B.q(89, 9); B.q(91, 9, 'M'); B.q(93, 9);
    B.pit(97, 102); B.mp(99, 9);
    B.spring(106); B.coins(105, 107, 3);
    B.bricks(110, 118, 6); B.coins(110, 118, 3);
    B.ent(112, 'E'); B.ent(115, 'E');
    B.pit(122, 125);
    B.pipe(129, 4, true);
    B.ent(134, 'E'); B.ent(136, 'E');
    B.pit(140, 144); B.fall(140, 144, 9);
    B.stair(150, 4);
    B.goal(158);
  }),

  /* ================= 世界 2：地底洞窟 ================= */

  L('2-1 汜水關道', 1, 300, 120, B => {
    B.ground(0, 119); B.start(3); B.ceil(0, 119, 1);
    B.vline(15, 2, 3, '#');
    B.ent(12, 'E');
    B.bricks(18, 22, 9); B.coins(18, 22, 6);
    B.pit(26, 28);
    B.pipe(32, 2);
    B.ent(37, 'E'); B.ent(39, 'E');
    B.q(43, 9, 'M');
    B.vline(46, 2, 6, '#');
    B.pit(50, 53); B.coins(50, 53, 8);
    B.ent(58, 'T');
    B.bricks(62, 63, 8); B.q(64, 8); B.bricks(65, 66, 8);
    B.pit(70, 72);
    B.ent(76, 'E');
    B.vline(80, 2, 5, '#');
    B.q(84, 9);
    B.stair(90, 3); B.stairD(93, 3);
    B.ent(99, 'E');
    B.pit(103, 106);
    B.stair(110, 3);
    B.goal(114);
  }),

  L('2-2 虎牢暗道', 1, 300, 130, B => {
    B.ground(0, 129); B.start(3); B.ceil(0, 129, 1);
    B.spikes(12, 13); B.coins(12, 13, 9);
    B.ent(18, 'E');
    B.spikes(24, 26); B.plat(23, 27, 9);
    B.q(32, 9, 'M');
    B.pit(36, 39);
    B.vline(43, 2, 6, '#');
    B.spikes(47, 48);
    B.ent(53, 'T');
    B.bricks(57, 63, 8); B.coins(57, 63, 5); B.ent(60, 'E', 6);
    B.spikes(68, 70); B.plat(67, 71, 9);
    B.pit(75, 78);
    B.ent(83, 'E'); B.ent(85, 'E');
    B.spikes(90, 92); B.plat(89, 93, 9);
    B.spring(96); B.coins(95, 97, 4);
    B.bricks(99, 103, 9); B.q(101, 6, 'U');
    B.ent(108, 'E');
    B.pit(112, 115);
    B.stair(119, 3);
    B.goal(124);
  }),

  L('2-3 熔岩礦坑', 1, 300, 130, B => {
    B.ground(0, 129); B.start(3); B.ceil(0, 129, 1);
    B.lava(14, 17); B.coins(14, 17, 9);
    B.ent(22, 'E');
    B.lava(27, 32); B.mp(29, 9);
    B.q(37, 9, 'M');
    B.lava(42, 45);
    B.lava(49, 58); B.bridge(51, 52, 10); B.bridge(55, 56, 10); B.coins(49, 58, 7);
    B.check(64);
    B.ent(68, 'T');
    B.lava(72, 79); B.mp(75, 9); B.coins(72, 79, 6);
    B.ent(84, 'E'); B.ent(86, 'E');
    B.q(90, 9); B.q(92, 9, 'S');
    B.lava(96, 100); B.fall(96, 100, 9);
    B.ent(105, 'F', 6);
    B.lava(109, 112);
    B.stair(117, 3);
    B.goal(122);
  }),

  L('2-4 長安地宮', 1, 300, 130, B => {
    B.ground(0, 129); B.start(3); B.ceil(0, 129, 1);
    B.plat(10, 14, 10); B.plat(16, 20, 7); B.coins(16, 20, 5);
    B.ent(18, 'E');
    B.bricks(24, 28, 9);
    B.pit(32, 35); B.plat(32, 35, 9);
    B.ent(40, 'T');
    B.vline(45, 2, 7, '#');
    B.plat(50, 53, 9); B.plat(55, 58, 6); B.coins(55, 58, 3);
    B.plat(60, 64, 9); B.q(62, 6, 'U');
    B.pit(68, 71);
    B.ent(76, 'E'); B.ent(78, 'E');
    B.plat(82, 86, 8); B.ent(84, 'F', 5);
    B.lava(90, 94); B.mp(92, 9);
    B.check(99);
    B.spikes(104, 106); B.plat(103, 107, 9);
    B.ent(112, 'E');
    B.pit(116, 119);
    B.stair(123, 3);
    B.goal(126);
  }),

  L('2-5 郿塢險道', 1, 300, 140, B => {
    B.ground(0, 139); B.start(3); B.ceil(0, 139, 1);
    B.lava(12, 17); B.fall(12, 17, 9);
    B.ent(22, 'E');
    B.lava(27, 34); B.fall(27, 30, 9); B.mp(32, 8);
    B.q(39, 9, 'M');
    B.spikes(44, 45);
    B.lava(50, 57); B.fall(50, 53, 9); B.fall(55, 57, 10); // 第一段從地面起跳，只能放第9列（同上：150px>142px 跳不上）
    B.check(63);
    B.ent(67, 'T'); B.ent(70, 'E');
    B.lava(74, 82); B.mp(76, 9); B.fall(79, 82, 8); B.coins(74, 82, 5);
    B.ent(88, 'F', 6);
    B.lava(92, 97); B.fall(92, 97, 9);
    B.q(102, 9, 'S');
    B.lava(107, 111); B.fall(107, 111, 9);
    B.ent(116, 'E'); B.ent(118, 'E');
    B.stair(124, 4);
    B.goal(132);
  }),

  L('2-6 西涼深淵', 1, 300, 170, B => {
    B.ground(0, 169); B.start(3); B.ceil(0, 169, 1);
    B.ent(10, 'E');
    B.spikes(15, 17); B.plat(14, 18, 9);
    B.lava(22, 26); B.mp(24, 9);
    B.bricks(29, 30, 9); B.q(31, 9, 'M'); B.bricks(32, 33, 9);
    B.pit(38, 41);
    B.ent(46, 'E'); B.ent(48, 'T');
    B.vline(53, 2, 6, '#');
    B.lava(57, 64); B.bridge(60, 61, 10); B.coins(57, 64, 7);
    B.ent(69, 'F', 6);
    B.check(74);
    B.spikes(79, 81); B.plat(78, 82, 9);
    B.bricks(86, 92, 8); B.coins(86, 92, 5); B.ent(89, 'E', 6);
    B.lava(97, 104); B.fall(97, 100, 9); B.mp(102, 8);
    B.bricks(107, 111, 9); B.q(109, 5, 'U');
    B.ent(116, 'E'); B.ent(118, 'E'); B.ent(120, 'E');
    B.lava(125, 130); B.fall(125, 130, 9);
    B.spring(135); B.coins(134, 136, 3);
    B.spikes(141, 143); B.plat(140, 144, 9);
    B.ent(149, 'T');
    B.lava(153, 157); B.mp(155, 9);
    B.stair(158, 4);
    B.goal(166);
  }),

  /* ================= 世界 3：雲上天空（沒有整片地面，掉下去就死） ================= */

  L('3-1 雲棧初行', 2, 250, 130, B => {
    B.isl(0, 10); B.start(3);
    B.isl(14, 20); B.coins(15, 19, 8);
    B.isl(24, 28, 10); B.ent(26, 'E', 8);
    B.isl(32, 38); B.q(35, 7, 'M');
    B.plat(42, 45, 9);
    B.isl(49, 55); B.ent(52, 'E', 9); B.coins(49, 55, 7);
    B.plat(59, 62, 8);
    B.isl(66, 74); B.ent(69, 'T', 9); B.q(71, 7);
    B.isl(78, 82, 9);
    B.plat(86, 89, 7);
    B.isl(93, 100); B.ent(96, 'E', 9); B.ent(98, 'E', 9); B.coins(93, 100, 6);
    B.isl(104, 108, 10);
    B.isl(112, 124); B.goal(118, 10);
  }),

  L('3-2 風之棧橋', 2, 250, 140, B => {
    B.isl(0, 8); B.start(3);
    B.mp(12, 10); B.isl(18, 22);
    B.mp(25, 9); B.isl(30, 34); B.coins(30, 34, 8);
    B.mp(38, 8); B.isl(43, 47); B.ent(45, 'E', 9);
    B.mp(51, 9); B.mp(56, 8); B.isl(61, 66); B.q(63, 7, 'M');
    B.mp(70, 9); B.isl(75, 79); B.ent(77, 'T', 9); B.coins(75, 79, 6);
    B.mp(83, 8); B.isl(88, 93); B.ent(90, 'F', 6);
    B.mp(97, 9); B.mp(102, 8); B.isl(107, 112); B.q(109, 7, 'S');
    B.mp(116, 9); B.isl(121, 132); B.goal(126, 10);
  }),

  L('3-3 飛雲彈跳', 2, 250, 130, B => {
    B.isl(0, 8); B.start(3);
    B.isl(12, 18); B.spring(14, 10);
    B.isl(20, 26, 5); B.coins(20, 26, 3); B.ent(23, 'E', 3);
    B.isl(30, 36); B.q(33, 7, 'M');
    B.isl(40, 44, 9); B.spring(42, 8);
    B.isl(47, 53, 3); B.coins(48, 52, 1);
    B.isl(48, 54); // 低路（不搭彈簧也能走）
    B.isl(58, 64); B.ent(60, 'T', 9);
    B.isl(68, 72, 8);
    B.isl(76, 82); B.spring(78, 10); B.coins(76, 82, 4);
    B.isl(86, 92, 6); B.ent(88, 'F', 3); B.q(90, 3, 'U');
    B.isl(96, 104); B.ent(99, 'E', 9); B.ent(101, 'E', 9);
    B.isl(108, 112, 9);
    B.isl(116, 128); B.goal(121, 10);
  }),

  L('3-4 鴉群亂舞', 2, 250, 140, B => {
    B.isl(0, 8); B.start(3);
    B.isl(12, 17); B.ent(19, 'F', 9);
    B.isl(21, 26); B.coins(22, 25, 8);
    B.isl(30, 35); B.ent(37, 'F', 8);
    B.isl(39, 44); B.q(41, 7, 'M');
    B.isl(48, 52, 9); B.ent(54, 'F', 7);
    B.isl(56, 61); B.ent(58, 'E', 9);
    B.plat(65, 68, 8);
    B.isl(72, 78); B.ent(80, 'F', 9);
    B.isl(82, 87); B.coins(82, 87, 6); B.ent(84, 'T', 9);
    B.isl(91, 95, 9); B.ent(97, 'F', 7);
    B.isl(99, 104, 9);
    B.isl(108, 114); B.ent(110, 'F', 5); B.q(112, 6, 'S');
    B.isl(118, 130); B.goal(123, 10);
  }),

  L('3-5 雲端疾馳', 2, 250, 160, B => {
    B.isl(0, 20); B.start(3); B.coins(8, 16, 9);
    B.isl(26, 44); B.ent(30, 'E', 9); B.ent(34, 'E', 9); B.coins(36, 42, 8);
    // 斷距紅線：空 5 格 = 助跑極限（45幀滯空×4.3px/幀≈193px≈6格邊到邊），空 6 格必死
    B.isl(50, 66); B.ent(55, 'T', 9); B.q(60, 7, 'M');
    B.isl(72, 88); B.coins(74, 86, 8); B.ent(78, 'E', 9); B.ent(82, 'E', 9);
    B.isl(94, 110); B.ent(99, 'F', 7); B.q(105, 7, 'S');
    B.isl(116, 130); B.ent(120, 'E', 9);
    B.isl(136, 152); B.goal(144, 10);
  }),

  L('3-6 天空關隘', 2, 250, 170, B => {
    B.isl(0, 10); B.start(3);
    B.isl(14, 40); B.bricks(20, 26, 8); B.q(23, 8, 'M'); B.coins(20, 26, 5);
    B.ent(30, 'T', 9); B.ent(34, 'E', 9);
    B.isl(45, 50, 9);
    B.isl(54, 80); B.bricks(58, 64, 7); B.bricks(68, 74, 7); B.coins(58, 74, 4);
    B.ent(60, 'T', 9); B.ent(70, 'E', 9); B.ent(66, 'F', 4);
    B.check(77, 10);
    B.mp(84, 9); B.isl(89, 94, 9);
    B.isl(98, 124); B.bricks(102, 108, 8); B.q(105, 8); B.q(120, 8, 'U');
    B.ent(110, 'T', 9); B.ent(114, 'E', 9); B.ent(118, 'E', 9);
    B.mp(129, 8); B.isl(134, 140, 7); B.coins(134, 140, 5);
    B.isl(144, 166); B.ent(148, 'T', 9); B.bricks(152, 155, 8);
    B.goal(160, 10);
  }),

  /* ================= 世界 4：魔王城堡 ================= */

  L('4-1 許昌城門', 3, 250, 130, B => {
    B.ground(0, 129); B.start(3); B.ceil(0, 129, 1);
    B.fire(14, 9);
    B.coins(18, 20, 9);
    B.lava(24, 27);
    B.ent(32, 'E');
    B.fire(38, 9);
    B.q(43, 9, 'M');
    B.lava(48, 53); B.mp(50, 9);
    B.ent(58, 'T');
    B.fire(64, 8); B.coins(62, 66, 3);
    B.lava(70, 73);
    B.ent(78, 'E'); B.ent(80, 'E');
    B.fire(86, 9);
    B.lava(91, 95); B.fall(91, 95, 9);
    B.q(100, 9);
    B.ent(105, 'E');
    B.stair(110, 3);
    B.goal(116);
  }),

  L('4-2 熔金之橋', 3, 250, 140, B => {
    B.ground(0, 139); B.start(3); B.ceil(0, 139, 1);
    B.lava(10, 34);
    B.bridge(10, 15, 10); B.bridge(19, 24, 10); B.bridge(28, 33, 10);
    B.ent(21, 'E', 8);
    B.fire(38, 9);
    B.ent(43, 'T');
    B.lava(47, 60); B.bridge(47, 51, 10); B.mp(54, 9); B.bridge(57, 60, 10);
    B.check(66);
    B.fire(72, 8);
    B.lava(76, 88); B.fall(76, 79, 9); B.bridge(82, 84, 10); B.fall(86, 88, 9);
    B.q(93, 9, 'M');
    B.ent(98, 'E'); B.ent(100, 'E');
    B.lava(104, 116); B.bridge(104, 108, 10); B.fire(110, 6); B.bridge(110, 115, 10);
    B.stair(122, 3);
    B.goal(128);
  }),

  L('4-3 天牢迴廊', 3, 250, 140, B => {
    B.ground(0, 139); B.start(3); B.ceil(0, 139, 2);
    B.spikes(12, 14); B.plat(11, 15, 9);
    B.pipe(20, 2, true);
    B.ent(26, 'E');
    B.rect(31, 3, 34, 6, '#');
    B.spikes(38, 40); B.plat(37, 41, 9);
    B.fire(46, 9);
    B.pipe(51, 3, true);
    B.q(57, 9, 'M');
    B.lava(62, 66); B.mp(64, 9);
    B.check(71);
    B.spikes(76, 79); B.plat(75, 80, 9);
    B.ent(85, 'T');
    B.rect(89, 3, 92, 7, '#');
    B.pipe(97, 2, true);
    B.ent(103, 'E'); B.ent(105, 'E');
    B.spikes(110, 112); B.plat(109, 113, 9);
    B.fire(118, 9);
    B.lava(123, 126);
    B.stair(130, 3);
    B.goal(135);
  }),

  L('4-4 機關甬道', 3, 250, 120, B => {
    B.ground(0, 119); B.start(3); B.ceil(0, 119, 1);
    B.lava(10, 16); B.mp(13, 9);
    B.fire(21, 8);
    B.ent(26, 'T');
    B.lava(30, 38); B.mp(32, 9); B.mp(36, 8);
    B.q(43, 9, 'M');
    B.fire(48, 9); B.fire(52, 7);
    B.check(58);
    B.lava(62, 72); B.fall(62, 65, 9); B.mp(68, 8);
    B.spikes(77, 79); B.plat(76, 80, 9);
    B.ent(85, 'E'); B.ent(87, 'E');
    B.fire(92, 8);
    B.lava(96, 102); B.mp(99, 9);
    B.q(107, 9, 'S');
    B.stair(110, 3);
    B.goal(115);
  }),

  L('4-5 銅雀前哨', 3, 250, 150, B => {
    B.ground(0, 149); B.start(3); B.ceil(0, 149, 1);
    B.ent(9, 'E');
    B.fire(14, 9);
    B.lava(19, 24); B.fall(19, 24, 9);
    B.pipe(29, 2, true);
    B.spikes(35, 37); B.plat(34, 38, 9);
    B.ent(43, 'T'); B.ent(46, 'E');
    B.fire(51, 8); B.coins(49, 53, 3);
    B.lava(57, 64); B.bridge(57, 60, 10); B.mp(62, 9);
    B.check(70);
    B.q(74, 9, 'M');
    B.fire(79, 9); B.fire(83, 7);
    B.lava(88, 96); B.fall(88, 91, 9); B.mp(94, 8);
    B.ent(101, 'E'); B.ent(103, 'E'); B.ent(105, 'T');
    B.spikes(110, 112); B.plat(109, 113, 9);
    B.pipe(118, 3, true);
    B.lava(123, 128); B.mp(125, 9);
    B.fire(133, 8);
    B.stair(138, 4);
    B.goal(145);
  }),

  L('4-6 魏王決戰', 3, 300, 180, B => {
    B.ground(0, 179); B.start(3); B.ceil(0, 179, 1);
    B.ent(9, 'E');
    B.fire(14, 9);
    B.lava(18, 26); B.bridge(18, 21, 10); B.fall(23, 26, 9);
    B.spikes(31, 33); B.plat(30, 34, 9);
    B.ent(39, 'T'); B.ent(42, 'E');
    B.fire(47, 9);
    B.q(52, 9, 'M');
    B.lava(56, 66); B.mp(58, 9); B.bridge(61, 63, 10); B.mp(65, 8);
    B.check(72);
    B.fire(77, 8); B.fire(81, 6);
    B.pipe(86, 3, true);
    B.ent(92, 'E'); B.ent(94, 'E');
    B.lava(99, 110); B.fall(99, 102, 9); B.mp(105, 8); B.fall(108, 110, 9);
    B.q(115, 9, 'S');
    B.spikes(120, 123); B.plat(119, 124, 9);
    B.ent(129, 'T'); B.ent(132, 'T');
    B.fire(137, 9); B.fire(141, 7);
    B.check(147);
    B.lava(151, 160); B.mp(153, 9); B.mp(157, 8);
    B.ent(163, 'E'); B.ent(165, 'E');
    B.stair(167, 4);
    B.goal(174);
  }),
];

// 除錯用：console 印出某關的 ASCII 圖（dumpLevel(0) = 第 1 關）
function dumpLevel(i) {
  const L = LEVELS[i];
  console.log(L.name + '  寬=' + L.map[0].length);
  L.map.forEach((r, y) => console.log(String(y).padStart(2) + '|' + r));
}
