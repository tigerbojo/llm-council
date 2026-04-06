// State
let ws = null;
let adapters = [];
let selectedModels = [];
let currentState = 'idle';

// DOM refs
const topicInput = document.getElementById('topic-input');
const roundsInput = document.getElementById('rounds-input');
const roleSelect = document.getElementById('role-select');
const chairSelect = document.getElementById('chair-select');
const modelCheckboxes = document.getElementById('model-checkboxes');
const panelsContainer = document.getElementById('panels-container');
const synthesisPanel = document.getElementById('synthesis-panel');
const synthesisContent = document.getElementById('synthesis-content');
const statusBadge = document.getElementById('status-badge');
const fileDrop = document.getElementById('file-drop');
const fileInput = document.getElementById('file-input');
const fileName = document.getElementById('file-name');

const btnStart = document.getElementById('btn-start');
const btnNext = document.getElementById('btn-next');
const btnIntervene = document.getElementById('btn-intervene');
const btnSynthesize = document.getElementById('btn-synthesize');
const btnCancel = document.getElementById('btn-cancel');
const btnExport = document.getElementById('btn-export');
const btnNew = document.getElementById('btn-new');
const btnHistory = document.getElementById('btn-history');

let currentSessionId = null;

let fileContents = null;

// Init
async function init() {
  await loadAdapters();
  await loadRoles();
  connectWS();
}

async function loadAdapters() {
  const res = await fetch('/api/adapters');
  adapters = await res.json();

  modelCheckboxes.innerHTML = '';
  chairSelect.innerHTML = '';

  for (const a of adapters) {
    // Checkbox
    const div = document.createElement('div');
    div.className = `model-check ${a.available ? '' : 'unavailable'} ${a.available && a.enabled ? 'checked' : ''}`;
    div.dataset.id = a.id;
    div.innerHTML = `<span class="dot"></span> ${a.name}`;

    if (a.available) {
      div.addEventListener('click', () => toggleModel(div, a.id));
    }
    modelCheckboxes.appendChild(div);

    if (a.available && a.enabled) {
      selectedModels.push(a.id);
    }

    // Chair option
    if (a.available) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      chairSelect.appendChild(opt);
    }
  }
}

async function loadRoles() {
  const res = await fetch('/api/roles');
  const roles = await res.json();
  for (const r of roles) {
    const opt = document.createElement('option');
    opt.value = r.id;
    opt.textContent = r.name;
    roleSelect.appendChild(opt);
  }
}

function toggleModel(div, id) {
  if (div.classList.contains('unavailable')) return;

  if (div.classList.contains('checked')) {
    div.classList.remove('checked');
    selectedModels = selectedModels.filter(m => m !== id);
  } else {
    if (selectedModels.length >= 6) return;
    div.classList.add('checked');
    selectedModels.push(id);
  }
}

// WebSocket
function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    handleMessage(msg);
  };

  ws.onclose = () => {
    setTimeout(connectWS, 2000);
  };
}

function send(action, data = {}) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ action, ...data }));
  }
}

// Message handlers
function handleMessage(msg) {
  switch (msg.type) {
    case 'connected':
      setStatus(msg.state?.state || 'idle');
      break;

    case 'session:created':
      createPanels(msg.models);
      synthesisPanel.hidden = true;
      synthesisContent.textContent = '';
      currentSessionId = null; // Will be set from history later
      setStatus('running');
      updateButtons('running');
      break;

    case 'round:start':
      for (const id of msg.models) {
        setModelStatus(id, 'thinking', '思考中...');
      }
      break;

    case 'model:start':
      setModelStatus(msg.model, 'thinking', '思考中...');
      break;

    case 'model:done':
      setModelStatus(msg.model, 'done', `${(msg.durationMs / 1000).toFixed(1)}s`);
      appendRoundContent(msg.model, msg.round, msg.text, msg.durationMs);
      break;

    case 'model:error':
      setModelStatus(msg.model, 'error', msg.type || 'error');
      appendRoundError(msg.model, msg.round, msg.error);
      break;

    case 'round:done':
      setStatus('round_done');
      updateButtons('round_done');
      break;

    case 'synthesis:start':
      setStatus('synthesizing');
      updateButtons('synthesizing');
      break;

    case 'synthesis:done':
      synthesisPanel.hidden = false;
      synthesisContent.innerHTML = renderMarkdown(msg.text);
      setStatus('done');
      updateButtons('done');
      break;

    case 'synthesis:error':
      setStatus('error');
      break;

    case 'cancelled':
      setStatus('idle');
      updateButtons('idle');
      break;

    case 'error':
      console.error('Server error:', msg.error);
      setStatus('error');
      break;
  }
}

function setStatus(state) {
  currentState = state;
  statusBadge.textContent = state;
  statusBadge.className = '';
  if (state === 'running' || state === 'synthesizing') statusBadge.className = 'running';
  else if (state === 'done') statusBadge.className = 'done';
  else if (state === 'error') statusBadge.className = 'error';
}

function updateButtons(state) {
  btnStart.disabled = state === 'running' || state === 'synthesizing';
  btnNext.disabled = state !== 'round_done';
  btnIntervene.disabled = state !== 'round_done';
  btnSynthesize.disabled = state !== 'round_done';
  btnCancel.disabled = state !== 'running' && state !== 'synthesizing';
  btnExport.disabled = state !== 'done' && state !== 'round_done';
}

// Panel management
function createPanels(models) {
  panelsContainer.innerHTML = '';
  panelsContainer.className = `cols-${Math.min(models.length, 3)}`;
  if (models.length === 4) panelsContainer.className = 'cols-4';
  if (models.length === 5) panelsContainer.className = 'cols-5';
  if (models.length >= 6) panelsContainer.className = 'cols-6';

  for (const m of models) {
    const panel = document.createElement('div');
    panel.className = 'model-panel';
    panel.id = `panel-${m.id}`;
    panel.innerHTML = `
      <div class="model-panel-header">
        <span>${m.name}</span>
        <span class="model-status" id="status-${m.id}">waiting</span>
      </div>
      <div class="model-panel-body" id="body-${m.id}"></div>
    `;
    panelsContainer.appendChild(panel);
  }
}

function setModelStatus(modelId, state, label) {
  const el = document.getElementById(`status-${modelId}`);
  if (!el) return;
  el.textContent = label;
  el.className = `model-status ${state}`;
}

function appendRoundContent(modelId, round, text, durationMs) {
  const body = document.getElementById(`body-${modelId}`);
  if (!body) return;

  const block = document.createElement('div');
  block.className = 'round-block';
  block.innerHTML = `
    <div class="round-label">Round ${round}</div>
    <div class="round-text">${renderMarkdown(text)}</div>
    <div class="round-duration">${(durationMs / 1000).toFixed(1)}s</div>
  `;
  body.appendChild(block);
  body.scrollTop = body.scrollHeight;
}

function appendRoundError(modelId, round, error) {
  const body = document.getElementById(`body-${modelId}`);
  if (!body) return;

  const block = document.createElement('div');
  block.className = 'round-block';
  block.innerHTML = `
    <div class="round-label">Round ${round}</div>
    <div class="error-text">${escapeHtml(error)}</div>
    <button class="btn retry-btn" onclick="retryModel('${modelId}')">重試</button>
  `;
  body.appendChild(block);
}

function retryModel(modelId) {
  send('retry', { modelId });
  setModelStatus(modelId, 'thinking', '重試中...');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderMarkdown(text) {
  let html = escapeHtml(text);
  // Headers
  html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');
  // Bold + italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Horizontal rules
  html = html.replace(/^---$/gm, '<hr>');
  // List items
  html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
  html = html.replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>');
  // Paragraphs (double newline)
  html = html.replace(/\n\n/g, '</p><p>');
  html = '<p>' + html + '</p>';
  // Clean up empty paragraphs
  html = html.replace(/<p>\s*<\/p>/g, '');
  // Wrap consecutive <li> in <ul>
  html = html.replace(/(<li>.*?<\/li>(\s*<li>.*?<\/li>)*)/gs, '<ul>$1</ul>');
  return html;
}

// File handling
fileDrop.addEventListener('click', () => fileInput.click());
fileDrop.addEventListener('dragover', (e) => { e.preventDefault(); fileDrop.classList.add('dragover'); });
fileDrop.addEventListener('dragleave', () => fileDrop.classList.remove('dragover'));
fileDrop.addEventListener('drop', (e) => {
  e.preventDefault();
  fileDrop.classList.remove('dragover');
  handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));

function handleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    fileContents = e.target.result;
    fileName.textContent = file.name;
    fileName.hidden = false;
    fileDrop.querySelector('span').textContent = file.name;
  };
  reader.readAsText(file);
}

// Button handlers
btnStart.addEventListener('click', () => {
  const topic = topicInput.value.trim();
  if (!topic) { topicInput.focus(); return; }
  if (selectedModels.length < 2) { alert('請至少選擇 2 個模型'); return; }

  send('start', {
    topic,
    adapterIds: selectedModels,
    roleId: roleSelect.value || null,
    maxRounds: parseInt(roundsInput.value, 10),
    chairId: chairSelect.value || selectedModels[0],
    fileContents,
    projectPath: document.getElementById('project-path').value.trim().replace(/^["']|["']$/g, '') || null,
  });
});

btnNext.addEventListener('click', () => {
  send('next-round');
});

btnIntervene.addEventListener('click', () => {
  document.getElementById('intervene-modal').hidden = false;
  document.getElementById('intervene-input').focus();
});

document.getElementById('btn-intervene-submit').addEventListener('click', () => {
  const comment = document.getElementById('intervene-input').value.trim();
  if (!comment) return;
  document.getElementById('intervene-modal').hidden = true;
  document.getElementById('intervene-input').value = '';
  send('intervene', { comment });
});

document.getElementById('btn-intervene-cancel').addEventListener('click', () => {
  document.getElementById('intervene-modal').hidden = true;
});

btnSynthesize.addEventListener('click', () => {
  send('synthesize');
});

btnCancel.addEventListener('click', () => {
  send('cancel');
});

btnExport.addEventListener('click', async () => {
  // Fetch latest history to get session ID
  const res = await fetch('/api/history');
  const history = await res.json();
  if (history.length === 0) return;
  const latestId = history[0].id;
  window.open(`/api/sessions/${latestId}/export`, '_blank');
});

btnNew.addEventListener('click', () => {
  topicInput.value = '';
  fileContents = null;
  fileName.hidden = true;
  fileDrop.querySelector('span').textContent = '拖放檔案或點擊選擇';
  panelsContainer.innerHTML = '';
  synthesisPanel.hidden = true;
  synthesisContent.textContent = '';
  setStatus('idle');
  updateButtons('idle');
  topicInput.focus();
});

// History
btnHistory.addEventListener('click', async () => {
  const res = await fetch('/api/history');
  const history = await res.json();
  const list = document.getElementById('history-list');
  list.innerHTML = '';

  for (const item of history) {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
      <div>
        <div class="history-topic">${escapeHtml(item.topic)}</div>
        <div class="history-meta">${item.models.join(', ')} · ${item.rounds} 輪${item.hasSynthesis ? ' · 已綜合' : ''}</div>
      </div>
      <div class="history-meta">${new Date(item.createdAt).toLocaleString('zh-TW')}</div>
    `;
    div.addEventListener('click', () => loadSession(item.id));
    list.appendChild(div);
  }

  document.getElementById('history-modal').hidden = false;
});

document.getElementById('btn-history-close').addEventListener('click', () => {
  document.getElementById('history-modal').hidden = true;
});

document.getElementById('history-search').addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase();
  const items = document.querySelectorAll('.history-item');
  items.forEach(item => {
    const topic = item.querySelector('.history-topic').textContent.toLowerCase();
    item.style.display = topic.includes(q) ? '' : 'none';
  });
});

async function loadSession(id) {
  const res = await fetch(`/api/sessions/${id}`);
  const session = await res.json();

  document.getElementById('history-modal').hidden = true;

  // Reconstruct panels
  createPanels(session.models);

  for (const round of session.rounds) {
    for (const resp of round.responses) {
      setModelStatus(resp.model, 'done', `${(resp.durationMs / 1000).toFixed(1)}s`);
      appendRoundContent(resp.model, round.number, resp.text, resp.durationMs);
    }
    if (round.errors) {
      for (const err of round.errors) {
        setModelStatus(err.model, 'error', 'error');
        appendRoundError(err.model, round.number, err.error);
      }
    }
  }

  if (session.synthesis) {
    synthesisPanel.hidden = false;
    synthesisContent.innerHTML = renderMarkdown(session.synthesis.text);
  }

  topicInput.value = session.topic;
  setStatus('done');
  updateButtons('done');
}

// Modal: close on backdrop click or Esc
document.querySelectorAll('.modal').forEach(modal => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal').forEach(m => m.hidden = true);
  }
});

// Init
init();
