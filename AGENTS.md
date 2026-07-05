# AGENTS.md — 超級瑪莉 2D 復刻版

> Codex（及其他讀 AGENTS.md 的工具）開此專案會自動載入本檔。
> 本專案的完整 agent 指南等同 [`CLAUDE.md`](CLAUDE.md)，完整技術交接在 [`HANDOFF.md`](HANDOFF.md)。
> **接手任何修改前，先把 `HANDOFF.md` 全部讀完。** 下面是絕不能踩的紅線（與 CLAUDE.md 同步，改一個要一起改）。

## 專案一句話
超級瑪莉風格 2D 平台遊戲，24 關。純 vanilla JS + Canvas 2D，零依賴零建置，開 `index.html` 即玩。
核心檔：`index.html`（外殼+觸控鈕）、`levels.js`（純資料層，關卡擴充改這）、`game.js`（引擎）。

## 🚨 紅線（每條都是 v1 開發時真實事故）
1. **物理極限=關卡設計法律**：跳高 4 格（從地面只能上第 9 列）、坑洞空格 ≤5、坑洞正上方第 7~8 列不可有實心磚。改關卡後必跑 `node tools/validate-levels.js`。
2. **別亂動物理常數**（MAXRUN/JUMPV/重力）：24 關全按現值設計。
3. **快取號**：每次改版 index.html 的 `levels.js?v=N`、`game.js?v=N` 都 +1。目前 v1。
4. **存檔 key**：改存檔結構時 `SAVEKEY`（現 `mario2d_v1`）必須換。
5. **速度上限要硬 clamp**（「超速慢慢扣」曾淨加速到 11px/幀）。
6. **美術**：原創向量繪製，勿貼圖片、勿用任天堂素材。

## 改動後必做
`node --check levels.js game.js` → `node tools/validate-levels.js` → `node tools/server.js 8766` 實測（console：`validateLevels()`、`testAllLevels()`、實玩）→ `?v=` +1 → `git add -A && git commit && git push origin main` → 確認上線。
gh CLI 在 `C:\Program Files\GitHub CLI\gh.exe`（不在 PATH）。
