# LLM Council

> 不用再截圖貼來貼去了。讓 AI 自己吵。

LLM Council 是一個本地工具，讓多個 LLM CLI（Claude Code、Codex、Gemini）進行結構化的圓桌討論。每個模型都能看到其他人的回應並辯論。你當主持人。

![LLM Council](./docs/screenshot.png)

## 為什麼需要這個

你手上有好幾個 AI 模型，各有各的強項和盲點。但要比較它們的意見，就得在不同視窗之間截圖、複製、貼上。LLM Council 自動化這個流程：

1. 你輸入一個議題
2. 所有模型各自獨立回應（第 1 輪）
3. 每個模型看到其他人說了什麼，進行辯論（第 2 輪以後）
4. 主席模型自動綜合共識、分歧、行動項目

## 功能

- **圓桌辯論** -- Claude Code、Codex、Gemini（或任何 CLI 模型）互相討論
- **交叉回應** -- 模型看到彼此的回應並逐一點評
- **主席綜合** -- 自動產生附引用的結論報告
- **專案 context** -- 指定本地專案目錄，所有模型都能讀取實際程式碼
- **角色模板** -- 技術架構、商業決策、Code Review（或自訂）
- **主持人控制** -- 隨時介入、補充、加輪次、取消
- **自動存檔** -- 每次討論自動存為 JSON + Markdown
- **歷史搜尋** -- 瀏覽和搜尋過去的討論紀錄
- **失敗重試** -- 單一模型逾時可以只重跑那一個
- **匯出** -- 一鍵匯出 Markdown
- **可擴充** -- 透過設定檔新增模型，不用改程式碼

## 快速開始

### 前置需求

至少安裝以下 2 個 CLI 工具：

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) -- `claude`
- [OpenAI Codex](https://github.com/openai/codex) -- `codex`
- [Gemini CLI](https://github.com/google-gemini/gemini-cli) -- `gemini`

### 安裝與啟動

```bash
git clone https://github.com/tigerbojo/llm-council.git
cd llm-council
npm install
npm start
```

瀏覽器會自動開啟 `http://localhost:3000`。

### CLI 模式

```bash
npm run cli -- "React vs Vue 哪個適合小型專案" --rounds 2 --role tech
```

## 使用方式

1. **專案路徑**（選填）-- 輸入本地專案目錄，讓模型讀取你的程式碼
2. **議題** -- 描述你想討論的內容
3. **選擇模型** -- 勾選要參與的模型（2-6 個）
4. **角色模板** -- 選擇討論風格，或留空
5. **輪數** -- 設定辯論幾輪
6. **開始** -- 按下按鈕，看它們互相辯論

### 角色模板

| 模板 | 適用場景 |
|------|---------|
| 技術架構討論 | 系統設計、技術選型、架構審查 |
| 商業決策 | 市場分析、成本效益、策略規劃 |
| Code Review | 程式碼品質、安全性、效能、可維護性 |
| 自訂 | 編輯 `roles/` 裡的 JSON 檔建立你自己的模板 |

## 新增模型

編輯 `adapters.json`，不需要改程式碼：

```json
{
  "id": "your-model",
  "name": "Your Model",
  "command": "your-cli",
  "args": ["-p", "{prompt}"],
  "parser": "raw",
  "timeout": 120000,
  "enabled": true
}
```

如果模型有特殊的輸出格式，在 `src/parsers/` 新增一個 parser plugin。

## 架構

```
瀏覽器 (localhost:3000)
    |
    | WebSocket
    v
Node.js Server (Express + WS)
    |
    |-- Round Engine（狀態機）
    |-- Prompt Composer（角色 + 議題 + 交叉回應）
    |-- Session Manager（自動存檔 JSON + Markdown）
    |-- Adapter Registry（設定檔驅動）
    |
    v  child_process.spawn
  [claude]  [codex]  [gemini]  [...]
```

## 專案結構

```
llm-council/
  adapters.json       # 模型設定
  src/
    server.js         # Express + WebSocket 伺服器
    cli.js            # CLI 入口
    adapters/         # Adapter 基礎類 + 註冊中心
    parsers/          # 輸出解析器（raw、codex-jsonl）
    engine/           # 討論引擎、Prompt 組裝、Session 管理
  roles/              # 角色模板 JSON 檔
  public/             # 前端（HTML/CSS/JS）
  sessions/           # 自動存檔的討論紀錄
```

## 授權

MIT

## 貢獻

歡迎 PR。如果你新增了對其他 LLM CLI 的支援，請附上 `adapters.json` 設定和必要的 parser。
