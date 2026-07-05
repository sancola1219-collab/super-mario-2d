# CLAUDE.md — 超級瑪莉 2D 復刻版

> Claude Code 開此專案會自動載入本檔。**接手任何修改前，先完整讀 [`HANDOFF.md`](HANDOFF.md)**
> （完整技術交接：物理紅線、關卡積木、系統索引、地雷清單、測試與發布流程）。
> 本檔只列「絕不能踩」的紅線；細節一律以 HANDOFF.md 為準（若兩者衝突，以 HANDOFF.md 為對、並回頭修正本檔）。

## 專案一句話
三國題材超級瑪莉風格 2D 平台遊戲（v2），24 關（黃巾/西涼/雲棧/魏城）。4 位可選武將各有招式（B 鍵），每關終點有鎮守武將 BOSS（打倒才能奪旗）。**純 vanilla JS + Canvas 2D，零依賴、零建置**，開 `index.html` 即玩。手機觸控＋電腦鍵盤。美術全程式向量繪製、無圖片素材。

三個核心檔：`index.html`（外殼+觸控鈕）、`levels.js`（**純資料層**：關卡/武將CHARS/BOSSES，內容擴充改這）、`game.js`（引擎）。

## 🚨 紅線（每條都是開發時真實發生過的事故）
1. **物理極限=關卡設計法律**：關卡設計仍以「跳上第 9 列」為上限（第 8 列部分武將上不去，不可當必經路）、坑洞空格 ≤5、坑洞正上方第 7~8 列不可有實心磚（兩頭堵死）。改關卡後必跑 `node tools/validate-levels.js`。
2. **別亂動物理常數**（MAXRUN/JUMPV/重力/CHARS 倍率）：24 關全按現值設計，改了要全部重驗。
3. **快取號**：每次改版，index.html 的 `levels.js?v=N`、`game.js?v=N` 都要 **+1**。目前 v2。
4. **存檔 key**：改 SV 存檔結構時 `SAVEKEY`（現 `mario2d_v1`；加欄位可相容不用換）必須換。
5. **速度上限要硬 clamp**、投射物重力要先算彈道（火矢曾因重力太大 150px 內打不中人）。
6. **寬 >32px 的實體生成要檢查兩欄**（BOSS 曾生在樓梯裡 6 關卡牆）。
7. **美術**：原創向量繪製，勿貼圖片、勿用任天堂素材。

## 改動後必做（發布流程）
`node --check levels.js game.js` → `node tools/validate-levels.js` → 本機 `node tools/server.js 8766` 實測（console 跑 `validateLevels()` + `testAllLevels()` + 實玩改到的關）→ `?v=` +1 → `git add -A && git commit && git push origin main`（自動部署 GitHub Pages）→ 確認上線。

## 環境備忘
- gh CLI 在 `C:\Program Files\GitHub CLI\gh.exe`（不在 PATH）；帳號 sancola1219-collab。
- Repo：https://github.com/sancola1219-collab/super-mario-2d ｜ 遊玩：https://sancola1219-collab.github.io/super-mario-2d/
- `.nojekyll` 勿刪。
