[English](./README.md) | [繁體中文](./README.zh-TW.md)

# LLM Council

> Stop copy-pasting between AI windows. Let them debate each other.

LLM Council is a local tool that orchestrates multiple LLM CLIs (Claude Code, Codex, Gemini) into a structured roundtable discussion. Each model sees the others' responses and argues back. You moderate.

![LLM Council](./docs/screenshot.png)

## Why

You have access to multiple AI models. Each has different strengths and blind spots. But comparing their opinions means copy-pasting screenshots between windows. LLM Council automates that loop:

1. You input a topic
2. All models respond independently (Round 1)
3. Each model sees what others said and debates (Round 2+)
4. A chair model synthesizes consensus, disagreements, and action items

## Features

- **Roundtable debates** across Claude Code, Codex, Gemini (or any CLI-based LLM)
- **Cross-review** -- models see and critique each other's responses
- **Chair synthesis** -- auto-generated consensus with citations
- **Project context** -- point to a local codebase and all models read the actual files
- **Role templates** -- tech architecture, business decision, code review (or custom)
- **Moderator controls** -- intervene, redirect, add rounds, cancel anytime
- **Auto-save** -- every discussion saved as JSON + Markdown
- **History search** -- browse and search past discussions
- **Retry failed models** -- if one model times out, retry just that one
- **Export** -- one-click Markdown export
- **Extensible** -- add new models via config file, no code changes

## Quick Start

### Prerequisites

At least 2 of these CLI tools installed:

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) -- `claude`
- [OpenAI Codex](https://github.com/openai/codex) -- `codex`
- [Gemini CLI](https://github.com/google-gemini/gemini-cli) -- `gemini`

### Install & Run

```bash
git clone https://github.com/tigerbojo/llm-council.git
cd llm-council
npm install
npm start
```

Browser opens automatically at `http://localhost:3000`.

### CLI Mode

```bash
npm run cli -- "React vs Vue for small projects" --rounds 2 --role tech
```

## Usage

1. **Project Path** (optional) -- enter a local directory path so models can read your codebase
2. **Topic** -- describe what you want to discuss
3. **Select Models** -- check which models to include (2-6)
4. **Role Template** -- pick a discussion style or leave blank
5. **Rounds** -- set how many rounds of debate
6. **Start** -- hit the button and watch them argue

### Role Templates

| Template | Best For |
|----------|---------|
| Tech Architecture | System design, tech stack decisions, architecture review |
| Business Decision | Market analysis, cost-benefit, strategic planning |
| Code Review | Code quality, security, performance, maintainability |
| Custom | Edit JSON files in `roles/` to create your own |

## Adding New Models

Edit `adapters.json` -- no code changes needed:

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

For models with special output formats, add a parser plugin in `src/parsers/`.

## Architecture

```
Browser (localhost:3000)
    |
    | WebSocket
    v
Node.js Server (Express + WS)
    |
    |-- Round Engine (state machine)
    |-- Prompt Composer (role + topic + peer responses)
    |-- Session Manager (auto-save JSON + Markdown)
    |-- Adapter Registry (config-driven)
    |
    v  child_process.spawn
  [claude]  [codex]  [gemini]  [...]
```

## Project Structure

```
llm-council/
  adapters.json       # Model configurations
  src/
    server.js         # Express + WebSocket server
    cli.js            # CLI entry point
    adapters/         # Adapter base class + registry
    parsers/          # Output parsers (raw, codex-jsonl)
    engine/           # Round engine, prompt composer, session manager
  roles/              # Role template JSON files
  public/             # Frontend (HTML/CSS/JS)
  sessions/           # Auto-saved discussion records
```

## License

MIT

## Contributing

PRs welcome. If you add support for a new LLM CLI, please include the `adapters.json` config and a parser if needed.
