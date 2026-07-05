# AGENTS.md — 超級瑪莉 2D 復刻版

> Codex（及其他讀 AGENTS.md 的工具）開此專案會自動載入本檔。
> 本專案的完整 agent 指南等同 [`CLAUDE.md`](CLAUDE.md)，完整技術交接在 [`HANDOFF.md`](HANDOFF.md)。
> **接手任何修改前，先把 `HANDOFF.md` 全部讀完。** 下面是絕不能踩的紅線（與 CLAUDE.md 同步，改一個要一起改）。

## 專案一句話
三國題材超級瑪莉風格 2D 平台遊戲（v2），24 關。4 位可選武將各有招式，每關終點有鎮守武將 BOSS。純 vanilla JS + Canvas 2D，零依賴零建置，開 `index.html` 即玩。
核心檔：`index.html`（外殼+觸控鈕）、`levels.js`（純資料層：關卡/CHARS/BOSSES，內容擴充改這）、`game.js`（引擎）。

## 🚨 紅線（每條都是開發時真實事故）
1. **物理極限=關卡設計法律**：關卡設計以「跳上第 9 列」為上限（第 8 列部分武將上不去）、坑洞空格 ≤5、坑洞正上方第 7~8 列不可有實心磚。改關卡後必跑 `node tools/validate-levels.js`。
2. **別亂動物理常數**（MAXRUN/JUMPV/重力/CHARS 倍率）：24 關全按現值設計。
3. **快取號**：每次改版 index.html 的 `levels.js?v=N`、`game.js?v=N` 都 +1。目前 v2。
4. **存檔 key**：改存檔結構時 `SAVEKEY`（現 `mario2d_v1`；加欄位可相容不用換）必須換。
5. **速度上限要硬 clamp**；投射物重力要先算彈道（火矢曾 150px 內打不中人）。
6. **寬 >32px 的實體生成要檢查兩欄**（BOSS 曾生在樓梯裡）。
7. **美術**：原創向量繪製，勿貼圖片、勿用任天堂素材。

## 改動後必做
`node --check levels.js game.js` → `node tools/validate-levels.js` → `node tools/server.js 8766` 實測（console：`validateLevels()`、`testAllLevels()`、實玩）→ `?v=` +1 → `git add -A && git commit && git push origin main` → 確認上線。
gh CLI 在 `C:\Program Files\GitHub CLI\gh.exe`（不在 PATH）。
