# 開發交接手冊（給下一位 AI／開發者）

> 本文件是《三國超級瑪莉 2D》的完整技術交接。**接手任何修改前，請先把本文件全部讀完**，特別是 §5 地雷清單（每條都是開發時真實發生過的問題）。
> 最後更新：2026-07-05（v2，三國化改版：可選武將+招式、每關鎮守武將BOSS、跳躍加強、畫面細膩化）
>
> **入口檔**：`CLAUDE.md`（Claude Code 自動載入）與 `AGENTS.md`（Codex 自動載入）是新模型進專案的「門」，只放紅線摘要並導向本文件。**紅線在三個檔都有，改其一要三處同步。** 本文件永遠是細節的唯一正解。

## 0. 一分鐘認識專案

- **遊玩**：https://sancola1219-collab.github.io/super-mario-2d/
- **Repo**：https://github.com/sancola1219-collab/super-mario-2d（分支 main，push 即自動部署 GitHub Pages）
- **本機**：`C:\Users\凱凱\Desktop\遊戲\超級瑪莉(復刻版)`
- 三國題材超級瑪莉風格 2D 平台遊戲，**24 關**（4 戰役 × 6 關：黃巾之亂/西涼險道/雲棧天險/魏王皇城）。
- **可選 4 位武將**（趙雲/關羽/張飛/諸葛亮）各有專屬招式（B 鍵，有冷卻）；**每關終點有鎮守武將 BOSS**（24 位歷代武將，打倒才能奪旗過關）。
- **純 vanilla JS + Canvas 2D，零依賴、零建置**，直接開 index.html 就能玩。
- 手機（螢幕虛擬按鍵：◀▶＋跳＋技）與電腦（鍵盤）都能玩；玩家（凱凱）主要分享給手機用戶，觸控優先。
- 美術全部程式向量繪製，**沒有任何圖片素材**（不得使用任天堂素材；敵人=三國敵兵原創設計）。

## 1. 檔案結構

| 檔案 | 角色 |
|---|---|
| `index.html` | 外殼：CSS、觸控按鍵 DOM(#ctl: cL/cR/cB/cA)、載入 levels.js → game.js（**?v=N 快取號，每次改版必 +1**，目前 v1） |
| `levels.js` | **純資料層**：WORLDS(4戰役主題) + CHARS(4武將+招式參數) + BOSSES(24鎮守武將) + 24 關 LEVELS。用「積木函式」（makeCanvas 的 B.xxx）拼 15 列字元地圖。**擴充內容只改這裡** |
| `game.js` | 引擎（~1500 行）。物理、招式、敵人、BOSS、道具、場景、觸控、存檔、音效全在這 |
| `tools/server.js` | 本機靜態伺服器：`node tools/server.js 8766`（回 no-store 防快取） |
| `tools/validate-levels.js` | **驗關腳本**：`node tools/validate-levels.js`。改關卡後必跑（§6） |
| `.claude/launch.json` | 預覽伺服器設定（name=mario, port 8766） |
| `.nojekyll` | 防止 Pages 用 Jekyll 建置（勿刪，主專案曾因此疑似 404） |

## 2. ⚠️ 物理極限＝關卡設計紅線（最重要）

引擎常數（game.js，v2 加強跳躍）：`MAXWALK=2.8` `MAXRUN=4.5` `JUMPV=-12` `GHOLD=0.45`(按住跳) `GCUT=0.95`(放開) `GFALL=0.75` 彈簧 `-18`。每格 TILE=32px，畫面 15 列（y=0 頂、y=14 底），地面世界地表在 y=13（站立面腳底=416px）。
**武將另有倍率**：CHARS 的 `spd`(0.92~1.05, 乘移動上限) 與 `jmp`(0.98~1.05, 乘 JUMPV)。

由此推出的**硬限制**（levels.js 所有關卡都是照這些設計的，**改物理常數＝所有關卡重新驗證**）：

| 極限 | 數值(基準武將) | 設計規則 |
|---|---|---|
| 跳高 | ~154px ≈ 4.8 格（實測） | **關卡設計仍以「跳上第 9 列」(升128px)為上限**——第 8 列(升150px)只有高跳武將勉強上得去（諸葛亮 jmp0.98 只有 ~148px，上不去），不可當必經路線 |
| 助跑跳距 | ~200px ≈ 6 格(邊到邊) | 坑洞/斷崖**空格 ≤5**；空 6 格視武將可能必死。空 5 格已是極限跳，要給足助跑 |
| 走路跳距 | ~4 格 | 沒有助跑空間的地方，空格 ≤3 |
| 坑上低天花板 | — | **坑洞正上方第 7~8 列不可有實心磚**：撞頭跳不過 → 兩頭堵死（第 9 列可以，跳得上、算橋） |
| 彈簧 | 彈高 ~9-10 格 | 彈簧路線的目標平台放上方 4~9 格內 |
| 趙雲突刺 | 14幀×9.5px≈4.2格(無重力直線) | 設計密室/謎題時注意突刺可以無傷穿越 ≤4 格火棒/尖刺區 |

## 3. levels.js 資料層

- **CHARS**（4 武將）：`{n,title,skill,desc,spd,jmp,cd,main,armor,plume}`。cd=招式冷卻幀數；顏色給 drawWarrior 用。新增武將要同步在 game.js `useSkill()` 加招式分支、`drawWarrior()` 加武器繪製。
- **BOSSES**（24 鎮守武將，index=關卡）：`{n,hp}`。數量必須=關卡數（validateLevels 會查）。BOSS 由 parseLevel 自動生成在終點左側 4~18 格的可站面上，**不用**在地圖裡放字元。
- 每關 = `L(名字, 世界0~3, 秒數, 寬度, B => { ...積木呼叫... })`。
- 積木函式（都畫在 15 列字元畫布上）：`ground/pit/lava/isl/bridge/plat/bricks/coins/q/stair/stairD/pipe/spikes/ceil/ent/mp/vp/fall/spring/fire/start/check/goal`，定義與參數看 levels.js 開頭的 makeCanvas，檔頭注釋有完整字元圖例。
- 天空世界（world 2）**不鋪 ground**，用 `isl()` 浮島，掉下去就死。
- 規則細節：
  - `pipe(x,h,true)` 食人花只會放在**頂端左格**('V')，右格保持 '|'。不要自己放兩個 V（會生兩隻疊在一起）。
  - `goal(x,y)`／`check(x,y)`：地面世界用預設 y=12；浮島(isl 預設 y=11)上要傳 y=10。
  - 敵人 `ent(x,'E'/'T'/'F',y)`：E/T 會自己落地（預設 y=11 即可）；F 是飛行怪，y 就是巡邏中心高度。
- **新增關卡流程**：複製一個 L 區塊 → 照 §2 紅線拼 → `node tools/validate-levels.js` → 瀏覽器 `dumpLevel(編號-1)` 印 ASCII 目視 → `gotoLevel(編號-1)` 實玩。

## 4. game.js 系統地圖（用函式名搜尋）

- **關卡載入**：`parseLevel(idx)`（字元→grid + 生成 ents/plats + **自動生成鎮守武將 BOSS**；'@'起點 'G'終點）；`startLevel(idx, keepCp)`；`placePlayer(atCp)`
- **武將招式**：`useSkill()`（B 鍵 bEdge 觸發，冷卻 `p.cd`）——趙雲=突刺(`p.dashT`,無敵直線)、關羽=斬擊(`slashes[]`)、張飛=咆哮(`roars[]`,半徑即殺)、諸葛亮=火矢(`balls[]`)。命中判定框在 `attackRects()`。吃錦囊(power=2)強化：冷卻縮短/範圍加大/三連矢
- **鎮守武將 BOSS**（ents 的 `k:'W'`）：430px 內索敵、走向玩家、每 240 幀突進 46 幀；懸崖會回頭。傷害途徑=踩頭/招式/火矢/玉璽碰撞，`dmgBoss()` 扣 1 滴+36 幀無敵閃爍。死亡 +1500 分。**BOSS 活著時終點旗有閘門**（updatePlayer 內把玩家推回）
- **格子碰撞**：`grid[y][x]` 存字元；`SOLID` set 定義實心；`physX/physY(o)`（AABB 逐軸掃格）；單向板 '-' 只在下落且前一幀腳在上方時擋
- **頂磚**：`bumpBlock(tx,ty)`——問號磚(?/M/U/S→'X'用完)出金幣/道具，磚 '=' 大隻頂碎
- **玩家**：`updatePlayer()`；受傷 `hurt()`（大→小+無敵120幀；小→`die()`）；死亡重生會 **setPower(0)+parseLevel 重建整關**（實體全部重生，中繼點 cp 保留）
- **能力**：`p.power` 0小/1大/2火焰；`setPower(n)` 會調 hitbox 高(26/50)；火球=衝刺鍵按下瞬間(`inp.bEdge`)、場上最多 2 顆
- **敵人**：`updateEnts()` 內 switch——E 走路菇(走出懸崖)、T 龜(邊緣回頭；踩→殼 st1；碰殼→踢 st2 可連殺)、F 飛行(sin 波)、P 食人花(玩家近 56px 不出來)、B 火棒(6顆×14px 旋轉)、m/v 移動平台(sin 巡邏, 載人靠 p.onPlat+dx/dy)、D 落下平台(踩0.33秒落、4秒重生)、J 彈簧、C 中繼點、pow 道具
- **場景**：`scene` = title/select/play/clear/over/ending；UI 全部畫布立即模式，`uiHits[]` 每幀在 draw 重建、pointerdown 反向掃描（同主專案寫法）
- **輸入**：鍵盤(方向鍵/WASD+空白/Z跳+Shift/X衝刺火球)；觸控=index.html 的 DOM 按鈕 pointer events（`bindBtn`），`(pointer:coarse)` 才顯示
- **畫面縮放**：邏輯高固定 480、寬隨螢幕（VW，上限1280置中留黑邊）；`resize()` 由**每幀輪詢** w/h/DPR 觸發（見地雷4）
- **存檔**：`SAVEKEY='mario2d_v1'`，`SV={unlocked,cleared,best,mute}`。**改存檔結構必須換 key**
- **音效**：WebAudio 合成（`tone()`+`sfx.*`），無音檔；首次手勢才建 AudioContext（iOS 限制）
- **除錯工具**（console）：`gotoLevel(i)` `killBoss()` `winLevel()`(會先殺BOSS) `unlockAll()` `validateLevels()` `testAllLevels()` `dumpLevel(i)`

## 5. 地雷清單（全部是 v1 開發時真實發生的事）

1. **速度上限不能用「超速就慢慢扣」**：`+0.28/幀` 加速只被 `-0.2/幀` 拉回 → 淨加速到 11px/幀，所有斷距全被飛越。**必須硬 clamp**。為什麼重要：§2 的跳距紅線全建立在 4.3 上限之上。
2. **1-2 曾把磚橋蓋在坑洞正上方第 8 列** → 撞頭跳不過、磚面又跳不上，兩頭堵死（機器人 34 次死亡才發現）。已寫成 §2 紅線＋驗關腳本自動掃描。
3. **3-5 曾留 6 格空洞** → 超過助跑極限必死。驗關腳本 BFS 會抓（斷距>6 或落差>4）。
4. **載入時視窗尺寸可能是 0、DPR 會中途變**（手機網址列收合、拖去別的螢幕、預覽面板）→ 曾整個畫面黑掉。解法：`frame()` 每幀輪詢 innerWidth/innerHeight/devicePixelRatio 變了就 `resize()`，別只靠 resize 事件。
5. **camX 一旦 NaN 會自我傳染**（`camX += (target-camX)*0.12`）→ step 內有 `isFinite` 防呆自動復原。任何「上一幀值+增量」的變數都要防 NaN。
6. **死亡重生 = parseLevel 重建全部實體** → 在 console 測試時，重生前抓的實體參考會變孤兒（曾誤判 D 平台不會重生）。測試要重新 `find`。
7. **火棒臂長**：5顆×13px 最低只掃到離地 47px，小隻(高26)站著走過毫髮無傷、障礙形同虛設 → 改 6顆×14px（掃底刮到站立小隻頭頂）。調火棒時記得驗「站著走過會不會被打到」。
8. **背景分頁不跑 rAF**：無頭/背景測試時遊戲迴圈完全停擺，要用 console 手動 `step()` 推幀做確定性測試（`testAllLevels()` 就是這樣做的）。
9. **`winLevel()` 傳送要超過 `goal.x*32+8`**：判定是嚴格大於，貼齊放會差 2px 不觸發。
10. **快取號**：index.html 的 `levels.js?v=N`、`game.js?v=N` 每次發版 **+1**，否則玩家看到舊版（主專案曾被誤報成「沒改」）。
11. **測試腳本自己也會錯**：曾兩次因為把玩家放太遠（間距>玩家寬）、把磚的列數寫錯而誤判「遊戲有 bug」。先懷疑測試，再懷疑引擎——用座標算一遍再下結論。
12. 主角/敵人美術是**原創向量繪製**。玩家在主專案明確拒絕過照片貼圖；本專案也**不要**貼任何點陣圖或任天堂素材。
13. **（v2）投射物重力要極小**：火矢重力 0.12 時 150px 內就墜到敵人腳下、0.045 時 300px 墜過頭——實測擦腳而過打不中。現值 0.015，改前先算彈道（掉落=g×t²/2，t=距離/7）。
14. **（v2）BOSS 出生點掃描必須檢查兩欄**：BOSS 身寬 34px 橫跨兩格，只查單格會生在終點前的樓梯裡（曾 6 關卡牆）。同理任何寬>32px 的實體生成都要多欄檢查。
15. **（v2）預覽面板可能變成 0×0**：innerWidth/innerHeight=0 → canvas 1×1 → 截圖全黑。這不是遊戲 bug（每幀輪詢會在真視窗自動修正）；測試時先查 `cv.width`，必要時手動設 `DPR=1;SCALE=1;VW=960;cv.width=960;cv.height=480` 再 draw()。
16. **（v2）速度上限「超速慢慢扣」的教訓同樣適用招式**：突刺/衝刺類固定速度直接指定 `vx=常數`，不要用加速度累加。

## 6. 測試與發布流程（改動後必做）

```
1. node --check levels.js game.js
2. node tools/validate-levels.js          ← 24 關全過才繼續（結構+紅線+BFS 可通關）
3. node tools/server.js 8766 → 開 http://localhost:8766
4. 瀏覽器 console：
     validateLevels()   → 'OK：24 關結構完整'
     testAllLevels()    → 'OK：24 關模擬 180 幀無錯誤'
     gotoLevel(改到的關-1) 實際玩到過關（或 winLevel() 驗過關流程）
5. index.html 兩個 ?v= 都 +1
6. git add -A && git commit && git push origin main   （push 即自動部署）
7. 等 Pages build：& "C:\Program Files\GitHub CLI\gh.exe" api repos/sancola1219-collab/super-mario-2d/pages/builds/latest --jq .status  → 'built'
8. curl "https://sancola1219-collab.github.io/super-mario-2d/game.js?chk=隨機數" 抓新特徵字串確認上線
```

## 7. Roadmap／未實作構想

- 背景音樂（WebAudio 簡單旋律迴圈＋開關）；目前只有音效
- 新敵人：飛行龜（踩兩次）、砲台（定時射子彈）、刺龜（不能踩）
- 水中關卡（浮力物理＋游泳）——要新增世界主題與 '≈' 水格
- Boss 戰（4-6 終點前加大魔王，跳踩 3 次）
- 隱藏關/隱形磚、星星收集成就（每關 3 星）
- 手機按鍵位置自訂／大小調整
- 若加第 5 世界：LEVELS push 6 關即可，選關畫面的 4×6 grid 要改成動態列數

## 8. 給 AI 接手者的工作方式建議

1. 改**關卡** → 只動 levels.js，跑 §6 步驟 1-4。改**玩法** → game.js，先用 §4 函式名定位系統。
2. 改物理常數前停下來：§2 整表要重算、24 關要重新驗證，代價很大，優先用關卡設計解決。
3. 測試用 console 直接呼叫（`gotoLevel`、`step()` 手動推幀、直接改 `p.x/p.power`），比手玩快得多；但注意地雷 6、11。
4. 玩家溝通風格：需求常一次列很多點，喜歡逐項表格回報；重視「實際看得到的改變」，發版後提醒他重新整理（快取號已處理大半）。
5. 保持繁體中文 UI。
