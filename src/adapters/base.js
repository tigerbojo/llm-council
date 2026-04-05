import { spawn } from 'child_process';
import { EventEmitter } from 'events';
import { tmpdir } from 'os';

export class BaseAdapter extends EventEmitter {
  constructor(config, parser) {
    super();
    this.id = config.id;
    this.name = config.name;
    this.command = config.command;
    this.args = config.args || [];
    this.timeout = config.timeout || 120000;
    this.enabled = config.enabled !== false;
    this.parser = parser;
    this._process = null;
  }

  async execute(prompt, options = {}) {
    const timeout = options.timeout || this.timeout;
    const startTime = Date.now();

    return new Promise((resolve, reject) => {
      // Use stdin for prompt delivery: safer than shell args on Windows,
      // avoids escaping issues, and prevents CLI from reading project context.
      const args = [...this.args];

      this._process = spawn(this.command, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: process.platform === 'win32',
        cwd: tmpdir(), // Neutral directory to avoid project context injection
      });

      // Send prompt via stdin
      this._process.stdin.write(prompt);
      this._process.stdin.end();

      let stdout = '';
      let stderr = '';

      this._process.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });

      this._process.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      // Timeout: SIGTERM → 3s → SIGKILL
      const timer = setTimeout(() => {
        this.kill();
        reject(new AdapterError(this.id, 'timeout', `Timed out after ${timeout}ms`));
      }, timeout);

      this._process.on('close', (code) => {
        clearTimeout(timer);
        this._process = null;
        const duration = Date.now() - startTime;

        if (code !== 0 && code !== null) {
          reject(new AdapterError(this.id, 'error', stderr || `Exited with code ${code}`));
          return;
        }

        try {
          const text = this.parser.parse(stdout);
          resolve({
            model: this.id,
            name: this.name,
            text,
            raw: stdout,
            durationMs: duration,
            status: 'ok',
          });
        } catch (err) {
          reject(new AdapterError(this.id, 'parse_error', err.message));
        }
      });

      this._process.on('error', (err) => {
        clearTimeout(timer);
        this._process = null;
        reject(new AdapterError(this.id, 'spawn_error', err.message));
      });
    });
  }

  kill() {
    if (!this._process) return;
    this._process.kill('SIGTERM');
    const forceTimer = setTimeout(() => {
      if (this._process) {
        try { this._process.kill('SIGKILL'); } catch {}
      }
    }, 3000);
    this._process.on('close', () => clearTimeout(forceTimer));
  }

  async check() {
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      const proc = spawn(cmd, [this.command], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 5000,
        windowsHide: true,
      });
      return new Promise((resolve) => {
        proc.on('close', (code) => resolve(code === 0));
        proc.on('error', () => resolve(false));
      });
    } catch {
      return false;
    }
  }
}

export class AdapterError extends Error {
  constructor(model, type, message) {
    super(`[${model}] ${type}: ${message}`);
    this.model = model;
    this.type = type;
  }
}
