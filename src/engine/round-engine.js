import { EventEmitter } from 'events';
import { PromptComposer } from './prompt-composer.js';

const STATE = {
  IDLE: 'idle',
  RUNNING: 'running',
  ROUND_DONE: 'round_done',
  WAITING: 'waiting',
  SYNTHESIZING: 'synthesizing',
  DONE: 'done',
};

export class RoundEngine extends EventEmitter {
  constructor(registry) {
    super();
    this.registry = registry;
    this.composer = new PromptComposer();
    this.state = STATE.IDLE;
    this.rounds = [];
    this.topic = '';
    this.role = null;
    this.fileContents = null;
    this.chairId = null;
    this.maxRounds = 0;
    this.activeAdapters = [];
  }

  configure({ topic, role, fileContents, chairId, maxRounds, adapterIds, projectPath }) {
    this.topic = topic;
    this.role = role || null;
    this.fileContents = fileContents || null;
    this.chairId = chairId || null;
    this.maxRounds = maxRounds || 0; // 0 = manual control
    this.projectPath = projectPath || null;
    this.rounds = [];

    if (adapterIds) {
      this.activeAdapters = adapterIds
        .map(id => this.registry.get(id))
        .filter(a => a && a.enabled);
    } else {
      this.activeAdapters = this.registry.getEnabled();
    }

    if (this.activeAdapters.length < 2) {
      throw new Error('At least 2 enabled adapters are required for a discussion');
    }
    if (this.activeAdapters.length > 6) {
      throw new Error('Maximum 6 adapters per session');
    }
  }

  async runRound(moderatorComment = null) {
    const roundNumber = this.rounds.length + 1;
    this.state = STATE.RUNNING;
    this.emit('round:start', { round: roundNumber, models: this.activeAdapters.map(a => a.id) });

    const responses = [];
    const errors = [];

    // Build prompts for each adapter
    const tasks = this.activeAdapters.map(async (adapter) => {
      const prompt = this._buildPrompt(adapter, roundNumber, moderatorComment);

      this.emit('model:start', { round: roundNumber, model: adapter.id });

      try {
        const execOpts = this.projectPath ? { cwd: this.projectPath } : {};
        const result = await adapter.execute(prompt, execOpts);
        responses.push(result);
        this.emit('model:done', { round: roundNumber, ...result });
        return result;
      } catch (err) {
        const errorResult = {
          model: adapter.id,
          name: adapter.name,
          text: null,
          error: err.message,
          type: err.type || 'unknown',
          durationMs: 0,
          status: err.type || 'error',
        };
        errors.push(errorResult);
        this.emit('model:error', { round: roundNumber, ...errorResult });
        return errorResult;
      }
    });

    // Run all adapters in parallel
    await Promise.allSettled(tasks);

    const roundData = {
      number: roundNumber,
      responses,
      errors,
      moderatorComment,
      timestamp: new Date().toISOString(),
    };

    this.rounds.push(roundData);
    this.state = STATE.ROUND_DONE;
    this.emit('round:done', roundData);

    // Auto-continue if preset rounds
    if (this.maxRounds > 0 && roundNumber >= this.maxRounds) {
      return this.synthesize();
    }

    return roundData;
  }

  async synthesize() {
    this.state = STATE.SYNTHESIZING;
    this.emit('synthesis:start', { chair: this.chairId });

    const chairAdapter = this.chairId
      ? this.registry.get(this.chairId)
      : this.activeAdapters[0];

    if (!chairAdapter) {
      throw new Error('Chair adapter not found');
    }

    const prompt = this.composer.composeChairSynthesis(this.topic, this.rounds, this.role);

    try {
      const execOpts = this.projectPath ? { cwd: this.projectPath } : {};
      const result = await chairAdapter.execute(prompt, execOpts);
      this.state = STATE.DONE;
      this.emit('synthesis:done', result);
      return result;
    } catch (err) {
      this.state = STATE.DONE;
      this.emit('synthesis:error', { error: err.message });
      throw err;
    }
  }

  cancel() {
    this.registry.killAll();
    this.state = STATE.IDLE;
    this.emit('cancelled');
  }

  getState() {
    return {
      state: this.state,
      topic: this.topic,
      roundCount: this.rounds.length,
      maxRounds: this.maxRounds,
      models: this.activeAdapters.map(a => ({ id: a.id, name: a.name })),
      chairId: this.chairId,
    };
  }

  getRounds() {
    return this.rounds;
  }

  _buildPrompt(adapter, roundNumber, moderatorComment) {
    if (roundNumber === 1) {
      return this.composer.composeRound1(this.topic, this.role, this.fileContents, !!this.projectPath);
    }

    // For round 2+, include peer responses from previous round (exclude self)
    const prevRound = this.rounds[this.rounds.length - 1];
    const peerResponses = prevRound.responses.filter(r => r.model !== adapter.id);

    return this.composer.composeRound2Plus(
      this.topic,
      this.role,
      peerResponses,
      roundNumber,
      this.fileContents,
      moderatorComment,
    );
  }
}

export { STATE };
