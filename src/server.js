import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { AdapterRegistry } from './adapters/registry.js';
import { RoundEngine } from './engine/round-engine.js';
import { SessionManager } from './engine/session-manager.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..');
const PORT = process.env.PORT || 3000;

// Init
const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json({ limit: '5mb' }));
app.use(express.static(join(PROJECT_ROOT, 'public'), {
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
}));

const registry = new AdapterRegistry();
registry.loadFromFile(join(PROJECT_ROOT, 'adapters.json'));

let engine = null;
let session = null;

// REST API

// Get available adapters
app.get('/api/adapters', async (req, res) => {
  const availability = await registry.checkAvailability();
  const adapters = registry.getAll().map(a => ({
    id: a.id,
    name: a.name,
    enabled: a.enabled,
    available: availability[a.id] || false,
    timeout: a.timeout,
  }));
  res.json(adapters);
});

// Get role templates
app.get('/api/roles', (req, res) => {
  const rolesDir = join(PROJECT_ROOT, 'roles');
  try {
    const files = readdirSync(rolesDir).filter(f => f.endsWith('.json'));
    const roles = files.map(f => {
      const data = JSON.parse(readFileSync(join(rolesDir, f), 'utf-8'));
      return { id: data.id, name: data.name };
    });
    res.json(roles);
  } catch {
    res.json([]);
  }
});

// Get session history
app.get('/api/history', (req, res) => {
  const indexPath = join(PROJECT_ROOT, 'sessions', 'index.json');
  try {
    const index = JSON.parse(readFileSync(indexPath, 'utf-8'));
    res.json(index.reverse());
  } catch {
    res.json([]);
  }
});

// Get specific session
app.get('/api/sessions/:id', (req, res) => {
  const id = req.params.id;
  // Strict ID validation: only allow timestamp_slug format
  if (id.includes('..') || id.includes('/') || id.includes('\\')) {
    return res.status(400).json({ error: 'Invalid session ID' });
  }
  const sessionsRoot = join(PROJECT_ROOT, 'sessions');
  const sessionPath = join(sessionsRoot, id, 'session.json');
  // Ensure resolved path is under sessions/
  if (!resolve(sessionPath).startsWith(resolve(sessionsRoot))) {
    return res.status(403).json({ error: 'Access denied' });
  }
  try {
    const data = JSON.parse(readFileSync(sessionPath, 'utf-8'));
    res.json(data);
  } catch {
    res.status(404).json({ error: 'Session not found' });
  }
});

// Export session markdown
app.get('/api/sessions/:id/export', (req, res) => {
  const id = req.params.id;
  if (id.includes('..') || id.includes('/') || id.includes('\\')) {
    return res.status(400).json({ error: 'Invalid session ID' });
  }
  const mdPath = join(PROJECT_ROOT, 'sessions', id, 'session.md');
  try {
    const md = readFileSync(mdPath, 'utf-8');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${id}.md"`);
    res.send(md);
  } catch {
    res.status(404).json({ error: 'Session not found' });
  }
});

// Get engine state
app.get('/api/state', (req, res) => {
  if (!engine) {
    res.json({ state: 'idle' });
    return;
  }
  res.json(engine.getState());
});

// WebSocket: real-time events
function broadcast(type, data) {
  const msg = JSON.stringify({ type, ...data });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  // Send current state on connect
  ws.send(JSON.stringify({
    type: 'connected',
    state: engine ? engine.getState() : { state: 'idle' },
  }));

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    switch (msg.action) {
      case 'start': {
        // Guard: reject if already running
        if (engine && (engine.state === 'running' || engine.state === 'synthesizing')) {
          broadcast('error', { error: '討論進行中，請先取消再開始新討論' });
          break;
        }
        const { topic, adapterIds, roleId, maxRounds, chairId, fileContents } = msg;
        // Clean project path: strip quotes, validate exists
        let projectPath = msg.projectPath?.replace(/^["']|["']$/g, '') || null;
        if (projectPath && !existsSync(projectPath)) {
          broadcast('error', { error: `專案路徑不存在: ${projectPath}` });
          break;
        }

        let role = null;
        if (roleId) {
          try {
            role = JSON.parse(readFileSync(join(PROJECT_ROOT, 'roles', `${roleId}.json`), 'utf-8'));
          } catch {}
        }

        engine = new RoundEngine(registry);
        session = new SessionManager();

        // Wire events to WebSocket broadcast
        engine.on('round:start', (d) => broadcast('round:start', d));
        engine.on('model:start', (d) => broadcast('model:start', d));
        engine.on('model:done', (d) => broadcast('model:done', d));
        engine.on('model:error', (d) => broadcast('model:error', d));
        engine.on('round:done', (d) => {
          session.saveRound(d);
          broadcast('round:done', d);
        });
        engine.on('synthesis:start', (d) => broadcast('synthesis:start', d));
        engine.on('synthesis:done', (d) => {
          session.saveSynthesis(d);
          broadcast('synthesis:done', d);
        });
        engine.on('synthesis:error', (d) => broadcast('synthesis:error', d));

        try {
          engine.configure({ topic, role, fileContents, chairId, maxRounds, adapterIds, projectPath });
          session.createSession(topic, engine.activeAdapters, role);
          broadcast('session:created', {
            topic,
            models: engine.activeAdapters.map(a => ({ id: a.id, name: a.name })),
            maxRounds,
            chairId,
          });

          // Run first round automatically
          await engine.runRound();

          // If maxRounds > 1 and auto mode, continue rounds
          if (maxRounds > 1) {
            for (let i = 1; i < maxRounds; i++) {
              if (engine.state === 'done') break;
              await engine.runRound();
            }
          }

          // Auto synthesize if all rounds done and not already synthesized
          if (engine.state === 'round_done') {
            await engine.synthesize();
          }
        } catch (err) {
          broadcast('error', { error: err.message });
        }
        break;
      }

      case 'next-round': {
        if (!engine || engine.state !== 'round_done') {
          broadcast('error', { error: 'No active discussion or round not complete' });
          break;
        }
        try {
          await engine.runRound(msg.moderatorComment || null);
        } catch (err) {
          broadcast('error', { error: err.message });
        }
        break;
      }

      case 'intervene': {
        if (!engine || engine.state !== 'round_done') {
          broadcast('error', { error: 'No active discussion or round not complete' });
          break;
        }
        try {
          await engine.runRound(msg.comment);
        } catch (err) {
          broadcast('error', { error: err.message });
        }
        break;
      }

      case 'synthesize': {
        if (!engine) {
          broadcast('error', { error: 'No active discussion' });
          break;
        }
        try {
          await engine.synthesize();
        } catch (err) {
          broadcast('error', { error: err.message });
        }
        break;
      }

      case 'retry': {
        // Retry a specific failed model in the latest round
        if (!engine || !msg.modelId) {
          broadcast('error', { error: 'No active discussion or model ID missing' });
          break;
        }
        try {
          const adapter = engine.registry.get(msg.modelId);
          if (!adapter) { broadcast('error', { error: `Model ${msg.modelId} not found` }); break; }

          const lastRound = engine.rounds[engine.rounds.length - 1];
          if (!lastRound) { broadcast('error', { error: 'No round to retry' }); break; }

          const prompt = engine._buildPrompt(adapter, lastRound.number, lastRound.moderatorComment);
          broadcast('model:start', { round: lastRound.number, model: adapter.id });

          const result = await adapter.execute(prompt);
          // Replace error with success in round data
          lastRound.errors = lastRound.errors.filter(e => e.model !== msg.modelId);
          lastRound.responses.push(result);
          session?.saveRound && session._save();
          broadcast('model:done', { round: lastRound.number, ...result });
        } catch (err) {
          broadcast('model:error', { round: engine.rounds.length, model: msg.modelId, name: msg.modelId, error: err.message, type: err.type || 'error' });
        }
        break;
      }

      case 'cancel': {
        if (engine) {
          engine.cancel();
          broadcast('cancelled', {});
        }
        break;
      }
    }
  });
});

// Cleanup on exit
process.on('SIGINT', () => {
  registry.killAll();
  server.close();
  process.exit(0);
});

server.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n🎤 LLM Council running at ${url}\n`);

  // Auto-open browser
  const open = process.platform === 'win32' ? 'start' :
               process.platform === 'darwin' ? 'open' : 'xdg-open';
  import('child_process').then(cp => {
    cp.exec(`${open} ${url}`);
  });
});
