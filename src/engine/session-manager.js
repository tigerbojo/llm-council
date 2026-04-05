import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..', '..');
const SESSIONS_DIR = join(PROJECT_ROOT, 'sessions');

// Patterns to redact from logs
const SECRET_PATTERNS = [
  /(?:api[_-]?key|token|secret|password|credential)[=:]\s*["']?[\w\-\.]+["']?/gi,
  /sk-[a-zA-Z0-9]{20,}/g,
  /AIza[a-zA-Z0-9_-]{35}/g,
];

function redactSecrets(text) {
  let result = text;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, '[REDACTED]');
  }
  return result;
}

export class SessionManager {
  constructor(sessionsDir = SESSIONS_DIR) {
    this.sessionsDir = sessionsDir;
    this.currentSession = null;
  }

  createSession(topic, models, role) {
    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const slug = topic.slice(0, 30).replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-').replace(/-+/g, '-');
    const dirName = `${timestamp}_${slug}`;
    const sessionDir = join(this.sessionsDir, dirName);

    mkdirSync(sessionDir, { recursive: true });

    this.currentSession = {
      id: dirName,
      dir: sessionDir,
      topic,
      models: models.map(m => ({ id: m.id, name: m.name })),
      role: role ? { id: role.id, name: role.name } : null,
      rounds: [],
      synthesis: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this._save();
    return this.currentSession;
  }

  saveRound(roundData) {
    if (!this.currentSession) return;

    const sanitized = {
      ...roundData,
      responses: roundData.responses.map(r => ({
        ...r,
        text: r.text ? redactSecrets(r.text) : null,
        raw: undefined, // Don't save raw output
      })),
    };

    this.currentSession.rounds.push(sanitized);
    this.currentSession.updatedAt = new Date().toISOString();
    this._save();
  }

  saveSynthesis(synthesisResult) {
    if (!this.currentSession) return;

    this.currentSession.synthesis = {
      model: synthesisResult.model,
      name: synthesisResult.name,
      text: redactSecrets(synthesisResult.text),
      durationMs: synthesisResult.durationMs,
    };
    this.currentSession.updatedAt = new Date().toISOString();
    this._save();
  }

  _save() {
    if (!this.currentSession) return;

    // Save JSON
    const jsonPath = join(this.currentSession.dir, 'session.json');
    writeFileSync(jsonPath, JSON.stringify(this.currentSession, null, 2), 'utf-8');

    // Save Markdown
    const mdPath = join(this.currentSession.dir, 'session.md');
    writeFileSync(mdPath, this._toMarkdown(), 'utf-8');

    // Update index
    this._updateIndex();
  }

  _toMarkdown() {
    const s = this.currentSession;
    let md = `# LLM Council 討論紀錄\n\n`;
    md += `- **議題**: ${s.topic}\n`;
    md += `- **時間**: ${s.createdAt}\n`;
    md += `- **參與模型**: ${s.models.map(m => m.name).join(', ')}\n`;
    if (s.role) md += `- **角色模板**: ${s.role.name}\n`;
    md += '\n---\n\n';

    for (const round of s.rounds) {
      md += `## 第 ${round.number} 輪\n\n`;

      for (const resp of round.responses) {
        md += `### ${resp.name}\n`;
        md += `*耗時: ${(resp.durationMs / 1000).toFixed(1)}s*\n\n`;
        md += `${resp.text}\n\n`;
      }

      if (round.errors?.length > 0) {
        for (const err of round.errors) {
          md += `### ${err.name} (失敗)\n`;
          md += `*錯誤: ${err.error}*\n\n`;
        }
      }

      if (round.moderatorComment) {
        md += `### 主持人\n${round.moderatorComment}\n\n`;
      }

      md += '---\n\n';
    }

    if (s.synthesis) {
      md += `## 主席綜合 (${s.synthesis.name})\n\n`;
      md += `${s.synthesis.text}\n`;
    }

    return md;
  }

  _updateIndex() {
    const indexPath = join(this.sessionsDir, 'index.json');
    let index = [];

    if (existsSync(indexPath)) {
      try {
        index = JSON.parse(readFileSync(indexPath, 'utf-8'));
      } catch { index = []; }
    }

    const entry = {
      id: this.currentSession.id,
      topic: this.currentSession.topic,
      models: this.currentSession.models.map(m => m.id),
      role: this.currentSession.role?.id || null,
      rounds: this.currentSession.rounds.length,
      hasSynthesis: !!this.currentSession.synthesis,
      createdAt: this.currentSession.createdAt,
      updatedAt: this.currentSession.updatedAt,
    };

    const existing = index.findIndex(e => e.id === entry.id);
    if (existing >= 0) {
      index[existing] = entry;
    } else {
      index.push(entry);
    }

    writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf-8');
  }
}
