#!/usr/bin/env node

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { AdapterRegistry } from './adapters/registry.js';
import { RoundEngine } from './engine/round-engine.js';
import { SessionManager } from './engine/session-manager.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..');

// Parse CLI args
const args = process.argv.slice(2);
if (args.length === 0) {
  console.log('Usage: node src/cli.js "your topic" [--rounds N] [--role tech|business|review] [--models claude,codex,gemini]');
  process.exit(1);
}

const topic = args[0];
let maxRounds = 2;
let roleId = null;
let modelIds = null;

for (let i = 1; i < args.length; i++) {
  if (args[i] === '--rounds' && args[i + 1]) {
    maxRounds = parseInt(args[i + 1], 10);
    i++;
  } else if (args[i] === '--role' && args[i + 1]) {
    const roleMap = { tech: 'tech-discussion', business: 'business-decision', review: 'code-review' };
    roleId = roleMap[args[i + 1]] || args[i + 1];
    i++;
  } else if (args[i] === '--models' && args[i + 1]) {
    modelIds = args[i + 1].split(',');
    i++;
  }
}

// Load role template
let role = null;
if (roleId) {
  try {
    const rolePath = join(PROJECT_ROOT, 'roles', `${roleId}.json`);
    role = JSON.parse(readFileSync(rolePath, 'utf-8'));
    console.log(`📋 角色模板: ${role.name}`);
  } catch {
    console.warn(`⚠ 找不到角色模板: ${roleId}，使用預設模式`);
  }
}

// Init
const registry = new AdapterRegistry();
registry.loadFromFile(join(PROJECT_ROOT, 'adapters.json'));

// Check availability
console.log('\n🔍 檢查模型可用性...');
const availability = await registry.checkAvailability();
for (const [id, available] of Object.entries(availability)) {
  const adapter = registry.get(id);
  console.log(`  ${available ? '✅' : '❌'} ${adapter.name} (${id})`);
}

const engine = new RoundEngine(registry);
const session = new SessionManager();

// Wire up events
engine.on('round:start', ({ round, models }) => {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`🔄 第 ${round} 輪開始 — 參與模型: ${models.join(', ')}`);
  console.log('='.repeat(60));
});

engine.on('model:start', ({ round, model }) => {
  console.log(`\n⏳ [${model}] 思考中...`);
});

engine.on('model:done', ({ round, model, name, text, durationMs }) => {
  console.log(`\n✅ [${name}] (${(durationMs / 1000).toFixed(1)}s)`);
  console.log('-'.repeat(40));
  console.log(text);
  console.log('-'.repeat(40));
});

engine.on('model:error', ({ round, model, name, error }) => {
  console.log(`\n❌ [${name}] 失敗: ${error}`);
});

engine.on('round:done', (roundData) => {
  session.saveRound(roundData);
  const ok = roundData.responses.length;
  const fail = roundData.errors.length;
  console.log(`\n📊 第 ${roundData.number} 輪完成: ${ok} 成功, ${fail} 失敗`);
});

engine.on('synthesis:start', ({ chair }) => {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`🎯 主席綜合中 (${chair || 'auto'})...`);
  console.log('='.repeat(60));
});

engine.on('synthesis:done', (result) => {
  session.saveSynthesis(result);
  console.log(`\n✅ 主席綜合完成 (${result.name}, ${(result.durationMs / 1000).toFixed(1)}s)`);
  console.log('-'.repeat(40));
  console.log(result.text);
  console.log('-'.repeat(40));
});

// Configure and run
try {
  engine.configure({
    topic,
    role,
    chairId: modelIds?.[0] || 'claude',
    maxRounds,
    adapterIds: modelIds,
  });

  const models = engine.activeAdapters.map(a => a.name);
  session.createSession(topic, engine.activeAdapters, role);

  console.log(`\n🎤 議題: ${topic}`);
  console.log(`📌 參與模型: ${models.join(', ')}`);
  console.log(`🔄 討論輪數: ${maxRounds}`);
  console.log(`🎯 主席: ${engine.chairId}`);

  // Run all rounds
  for (let i = 0; i < maxRounds; i++) {
    await engine.runRound();
  }

  // Chair synthesis
  if (engine.state !== 'done') {
    await engine.synthesize();
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`✅ 討論完成！`);
  console.log(`📁 紀錄已存: ${session.currentSession.dir}`);
  console.log('='.repeat(60));

} catch (err) {
  console.error(`\n💥 錯誤: ${err.message}`);
  process.exit(1);
} finally {
  registry.killAll();
}
