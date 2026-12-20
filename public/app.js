const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playChime(type = 'send') {
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator ? audioCtx.createOscillator() : null;
    const gain = audioCtx.createGain();
    if (!osc) return;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (type === 'send') {
      osc.frequency.setValueAtTime(400, now);
      osc.frequency.exponentialRampToValueAtTime(750, now + 0.1);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (type === 'done') {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  } catch {}
}

const STORAGE_KEY = 'f0undr_ai_threads';
const ACTIVE_KEY = 'f0undr_ai_active_id';
const MODEL_STORAGE_KEY = 'f0undr_ai_model';
const TONE_STORAGE_KEY = 'f0undr_tone';
const MEMORY_STORAGE_KEY = 'f0undr_memories';

const MODELS = {
  'kortex-1': {
    name: 'Kortex 1',
    icon: '⚡',
    badge: 'by f0undr',
    tier: 'Kortex 1 • Reasoning',
    placeholder: 'Ask f0undr AI anything, search the web, or write code...',
    disclaimer: 'f0undr AI may make mistakes. Please verify critical medical, legal, or financial information.'
  },
  'aura-1': {
    name: 'Aura 1',
    icon: '✨',
    badge: 'by f0undr',
    tier: 'Aura 1 • Conversational',
    placeholder: 'Ask f0undr AI anything, brainstorm, or create documents...',
    disclaimer: 'f0undr AI may make mistakes. Please verify critical medical, legal, or financial information.'
  },
  'verdant-1': {
    name: 'Verdant 1',
    icon: '🌿',
    badge: 'by f0undr',
    tier: 'Verdant 1 • Earth & Science',
    placeholder: 'Ask f0undr AI about science, ecology, or simulations...',
    disclaimer: 'f0undr AI may make mistakes. Please verify critical medical, legal, or financial information.'
  }
};

const TONES = {
  casual: { name: 'Casual', icon: '💬' },
  direct: { name: 'Direct', icon: '⚡' },
  expert: { name: 'Expert', icon: '🎓' },
  eli5: { name: 'ELI5', icon: '👶' },
  'legal-guardian': { name: 'Legal Guardian', icon: '⚖️' },
  'seo-architect': { name: 'Open SEO', icon: '🌐' },
  'code-reviewer': { name: 'Code Reviewer', icon: '🛠️' }
};

let currentModel = localStorage.getItem(MODEL_STORAGE_KEY) || 'kortex-1';
if (!MODELS[currentModel]) currentModel = 'kortex-1';

let currentTone = localStorage.getItem(TONE_STORAGE_KEY) || 'casual';
if (!TONES[currentTone]) currentTone = 'casual';

let memories = [];
function loadMemories() {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    memories = raw ? JSON.parse(raw) : [];
  } catch {
    memories = [];
  }
  updateMemoryBadge();
}

function saveMemories() {
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memories));
  } catch {}
  updateMemoryBadge();
}

function updateMemoryBadge() {
  const badge = document.getElementById('memoryCountBadge');
  if (badge) badge.textContent = String(memories.length);
}

function showMemoryToast(fact = '') {
  let toast = document.getElementById('memoryToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'memoryToast';
    toast.className = 'memory-toast-chip';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<span>🧠</span> <span>Remembered: <em>${escapeHtml(fact)}</em></span>`;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3800);
}

window.showToast = function(message, type = 'info') {
  let container = document.getElementById('appToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'appToastContainer';
    container.className = 'app-toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `app-toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
};

function formatTimeAgo(timestamp) {
  if (!timestamp) return 'Just now';
  const now = Date.now();
  const time = typeof timestamp === 'number' ? timestamp : new Date(timestamp).getTime();
  const diffMs = now - time;
  if (isNaN(diffMs) || diffMs < 60000) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  const d = new Date(time);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

window.isLiveSearchActive = false;
window.toggleWebSearch = function() {
  window.isLiveSearchActive = !window.isLiveSearchActive;
  const btn = document.getElementById('webSearchToggleBtn');
  if (btn) {
    btn.classList.toggle('active', window.isLiveSearchActive);
    btn.setAttribute('aria-pressed', window.isLiveSearchActive ? 'true' : 'false');
    btn.title = window.isLiveSearchActive
      ? 'Live Web Search: Active (Searching verified sources)'
      : 'Live Web Search: Off (Neural fast mode)';
  }
  window.showToast(
    window.isLiveSearchActive
      ? '🌐 Live Web Search: ENABLED (Real-time verified news & web grounding)'
      : '🌐 Live Web Search: DISABLED (Fast offline neural mode)',
    window.isLiveSearchActive ? 'success' : 'info'
  );
};

let threads = [];
let activeThreadId = null;
let isStreaming = false;
let latestCanvasCode = '';
let activeUtterance = null;
let currentSpeechBtn = null;

const sidebar = document.getElementById('sidebar');
const collapseSidebarBtn = document.getElementById('collapseSidebarBtn');
const openSidebarBtn = document.getElementById('openSidebarBtn');
const newChatBtn = document.getElementById('newChatBtn');
const chatHistoryList = document.getElementById('chatHistoryList');

const messagesContainer = document.getElementById('messagesContainer');
const welcomeHero = document.getElementById('welcomeHero');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const voiceInputBtn = document.getElementById('voiceInputBtn');
const disclaimerText = document.querySelector('.disclaimer-text');
const userTier = document.querySelector('.user-tier');

const modelPickerContainer = document.getElementById('modelPickerContainer');
const modelSelectorBtn = document.getElementById('modelSelectorBtn');
const currentModelIcon = document.getElementById('currentModelIcon');
const currentModelName = document.getElementById('currentModelName');

const tonePickerContainer = document.getElementById('tonePickerContainer');
const toneSelectorBtn = document.getElementById('toneSelectorBtn');
const currentToneIcon = document.getElementById('currentToneIcon');
const currentToneName = document.getElementById('currentToneName');

const canvasWorkspace = document.getElementById('canvasWorkspace');
const canvasIframe = document.getElementById('canvasIframe');
const toggleCanvasBtn = document.getElementById('toggleCanvasBtn');
const closeCanvasBtn = document.getElementById('closeCanvasBtn');
const refreshCanvasBtn = document.getElementById('refreshCanvasBtn');

const memoryModal = document.getElementById('memoryModal');
const memoryItemsList = document.getElementById('memoryItemsList');

function applyModelUI(modelKey) {
  currentModel = modelKey;
  localStorage.setItem(MODEL_STORAGE_KEY, modelKey);
  const cfg = MODELS[modelKey] || MODELS['kortex-1'];

  if (currentModelIcon) currentModelIcon.textContent = cfg.icon;
  if (currentModelName) currentModelName.textContent = cfg.name;
  if (chatInput) chatInput.placeholder = cfg.placeholder;
  const disclaimerPrimary = document.querySelector('.disclaimer-primary');
  if (disclaimerPrimary) {
    disclaimerPrimary.textContent = `${cfg.name} by f0undr. Built from first principles with zero API keys. Verify sensitive facts.`;
  } else if (disclaimerText) {
    disclaimerText.textContent = cfg.disclaimer;
  }
  if (userTier) userTier.textContent = cfg.tier;

  document.querySelectorAll('.model-option').forEach((opt) => {
    opt.classList.toggle('active', opt.dataset.model === modelKey);
  });
}

window.selectModel = function(modelKey) {
  applyModelUI(modelKey);
  modelPickerContainer?.classList.remove('open');
};

modelSelectorBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  tonePickerContainer?.classList.remove('open');
  modelPickerContainer?.classList.toggle('open');
});

function applyToneUI(toneKey) {
  currentTone = toneKey;
  localStorage.setItem(TONE_STORAGE_KEY, toneKey);
  const cfg = TONES[toneKey] || TONES.casual;

  if (currentToneIcon) currentToneIcon.textContent = cfg.icon;
  if (currentToneName) currentToneName.textContent = cfg.name;

  document.querySelectorAll('.tone-option').forEach((opt) => {
    opt.classList.toggle('active', opt.dataset.tone === toneKey);
  });
}

window.selectTone = function(toneKey) {
  applyToneUI(toneKey);
  tonePickerContainer?.classList.remove('open');
};

toneSelectorBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  modelPickerContainer?.classList.remove('open');
  tonePickerContainer?.classList.toggle('open');
});

document.addEventListener('click', (e) => {
  if (modelPickerContainer && !modelPickerContainer.contains(e.target)) {
    modelPickerContainer.classList.remove('open');
  }
  if (tonePickerContainer && !tonePickerContainer.contains(e.target)) {
    tonePickerContainer.classList.remove('open');
  }
});

window.toggleMemoryModal = function(forceOpen = null) {
  if (forceOpen === false) {
    memoryModal?.classList.remove('open');
  } else if (forceOpen === true) {
    renderMemoriesList();
    memoryModal?.classList.add('open');
  } else {
    const willOpen = !memoryModal?.classList.contains('open');
    if (willOpen) renderMemoriesList();
    memoryModal?.classList.toggle('open');
  }
};

window.closeMemoryModal = function(e) {
  if (e) e.stopPropagation();
  memoryModal?.classList.remove('open');
};

function renderMemoriesList() {
  if (!memoryItemsList) return;
  if (!memories.length) {
    memoryItemsList.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px 0;">No memories stored yet. Mention <em>"Remember that..."</em> in any conversation to save a fact.</div>';
    return;
  }

  memoryItemsList.innerHTML = memories.map((m, idx) => `
    <div class="memory-item">
      <span class="memory-item-text">${escapeHtml(m)}</span>
      <button class="memory-delete-btn" onclick="deleteMemory(${idx})" title="Delete memory">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>
  `).join('');
}

window.deleteMemory = function(idx) {
  memories.splice(idx, 1);
  saveMemories();
  renderMemoriesList();
};

window.clearAllMemories = function() {
  memories = [];
  saveMemories();
  renderMemoriesList();
};

/* =========================================================================
   20-POINT COMPLIANCE, LOCAL-FIRST EXPORT & DATA PURGE (SHIELDS 1-20)
   ========================================================================= */

const COOKIE_CONSENT_KEY = 'f0undr_cookie_consent';
const cookieConsentBanner = document.getElementById('cookieConsentBanner');
const legalModal = document.getElementById('legalModal');
const exportModal = document.getElementById('exportModal');
const apiKeysModal = document.getElementById('apiKeysModal');

window.openApiKeysModal = function() {
  if (window.innerWidth <= 1024) toggleSidebarMobile(false);
  const origin = window.location.origin || 'https://ai.f0undrteam.site';
  const endpointLabel = document.getElementById('apiEndpointLabel');
  if (endpointLabel) {
    endpointLabel.textContent = `${origin}/v1`;
  }
  const codeEx = document.getElementById('apiCodeExample');
  if (codeEx) {
    codeEx.textContent = `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${origin}/v1",\n    api_key="f0undr-kortex-••••••••••••••••••••••••"  # Copy your key above\n)\n\nresponse = client.chat.completions.create(\n    model="kortex-1",\n    messages=[{"role": "user", "content": "Explain quantum computing in 3 sentences."}]\n)\nprint(response.choices[0].message.content)`;
  }
  apiKeysModal?.classList.add('open');
};

window.closeApiKeysModal = function(e) {
  if (e) e.stopPropagation();
  apiKeysModal?.classList.remove('open');
};

window.toggleRevealKey = function(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isPass = input.type === 'password';
  input.type = isPass ? 'text' : 'password';
  if (btn) {
    btn.textContent = isPass ? '🔒 Hide' : '👁️ Reveal';
  }
};

window.copyApiKey = function(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const valToCopy = input.dataset.raw || input.value;
  navigator.clipboard.writeText(valToCopy).then(() => {
    if (btn) {
      const originalText = btn.textContent;
      btn.textContent = '✓ Copied!';
      setTimeout(() => { btn.textContent = originalText; }, 2000);
    }
    window.showToast?.('✓ API Key copied to clipboard!', 'success');
  }).catch(() => {
    window.showToast?.('⚠️ Could not copy to clipboard.', 'error');
  });
};

window.checkCookieConsent = function() {
  try {
    const consent = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!consent && cookieConsentBanner) {
      cookieConsentBanner.style.display = 'flex';
    }
  } catch {}
};

window.acceptAllCookies = function() {
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify({ necessary: true, telemetry: false, date: Date.now() }));
    if (cookieConsentBanner) cookieConsentBanner.style.display = 'none';
    closeLegalModal();
  } catch {}
};

window.declineNonEssentialCookies = function() {
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify({ necessary: true, telemetry: false, declined: true, date: Date.now() }));
    if (cookieConsentBanner) cookieConsentBanner.style.display = 'none';
    closeLegalModal();
  } catch {}
};

window.openLegalModal = function(tabName = 'privacy') {
  if (window.innerWidth <= 1024) toggleSidebarMobile(false);
  if (legalModal) {
    switchLegalTab(tabName);
    legalModal.classList.add('open');
  }
};

window.closeLegalModal = function(e) {
  if (e) e.stopPropagation();
  legalModal?.classList.remove('open');
};

window.switchLegalTab = function(tabName) {
  document.querySelectorAll('.legal-tab-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  document.querySelectorAll('.legal-tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });
};

window.openExportModal = function() {
  if (window.innerWidth <= 1024) toggleSidebarMobile(false);
  exportModal?.classList.add('open');
};

window.closeExportModal = function(e) {
  if (e) e.stopPropagation();
  exportModal?.classList.remove('open');
};

window.exportCurrentChat = function(format = 'markdown') {
  const currentThread = getActiveThread();
  if (!currentThread || !currentThread.messages || !currentThread.messages.length) {
    window.showToast?.('⚠️ No messages to export in the current conversation.', 'warning');
    return;
  }

  const cleanTitle = (currentThread.title || 'f0undr AI Conversation').trim();
  const fileSafeTitle = cleanTitle.replace(/[^a-zA-Z0-9_-]/g, '_');

  if (format === 'pdf') {
    let html = `<h1>${escapeHtml(cleanTitle)}</h1>`;
    html += `<p style="color:#64748b; font-size:10pt; margin-bottom:18px;">Exported from f0undr AI (${escapeHtml(currentModel)}) on ${new Date().toLocaleString()}</p>`;
    currentThread.messages.forEach((m) => {
      const isUser = m.role === 'user';
      const roleName = isUser ? 'User' : (m.model || currentModel || 'f0undr AI');
      const badgeColor = isUser ? '#3b82f6' : '#10b981';
      html += `
        <div style="margin-bottom:20px; page-break-inside:avoid;">
          <div style="font-weight:700; color:${badgeColor}; font-size:10.5pt; margin-bottom:4px; text-transform:uppercase; letter-spacing:0.04em;">
            ${escapeHtml(roleName)}
          </div>
          <div style="font-size:11pt; line-height:1.6;">
            ${renderMarkdown(cleanFollowUps(m.content))}
          </div>
        </div>
      `;
    });
    window.exportAsPDF(cleanTitle, html);
    closeExportModal();
    window.showToast?.('✓ Exported conversation as PDF!', 'success');
    return;
  }

  if (format === 'doc') {
    let html = `<h1>${escapeHtml(cleanTitle)}</h1>`;
    html += `<p style="color:#64748b; font-size:10pt; margin-bottom:18pt;">Exported from f0undr AI (${escapeHtml(currentModel)}) on ${new Date().toLocaleString()}</p>`;
    currentThread.messages.forEach((m) => {
      const isUser = m.role === 'user';
      const roleName = isUser ? 'User' : (m.model || currentModel || 'f0undr AI');
      const badgeColor = isUser ? '#1e40af' : '#065f46';
      html += `
        <div style="margin-bottom:18pt;">
          <div style="font-weight:bold; color:${badgeColor}; font-size:11pt; margin-bottom:4pt;">
            ${escapeHtml(roleName)}:
          </div>
          <div style="font-size:11pt; line-height:1.5;">
            ${renderMarkdown(cleanFollowUps(m.content))}
          </div>
        </div>
      `;
    });
    window.exportAsWordDoc(cleanTitle, html);
    closeExportModal();
    window.showToast?.('✓ Exported conversation as Word (.doc)!', 'success');
    return;
  }

  let blob, filename;

  if (format === 'markdown') {
    let md = `# ${currentThread.title || 'f0undr AI Conversation'}\n\n`;
    md += `*Exported from f0undr AI (${currentModel}) on ${new Date().toLocaleString()}*\n\n---\n\n`;
    currentThread.messages.forEach((m) => {
      const role = m.role === 'user' ? '🧑 **User**' : `🤖 **${m.model || 'f0undr AI'}**`;
      md += `### ${role}\n\n${m.content}\n\n`;
      if (m.sources && m.sources.length) {
        md += `**Verified Sources:**\n`;
        m.sources.forEach((s) => {
          md += `- [${s.title || s.domain}](${s.url})\n`;
        });
        md += `\n`;
      }
      md += `---\n\n`;
    });
    blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    filename = `f0undr_${fileSafeTitle}.md`;
  } else {
    blob = new Blob([JSON.stringify(currentThread, null, 2)], { type: 'application/json;charset=utf-8' });
    filename = `f0undr_${fileSafeTitle}.json`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  closeExportModal();
  window.showToast?.(`✓ Exported conversation as ${format.toUpperCase()}!`, 'success');
};

window.exportAllChatsJSON = function() {
  const data = {
    exportedAt: new Date().toISOString(),
    engine: 'f0undr AI / Kortex 1',
    threads,
    memories
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `f0undr_all_conversations_${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  closeExportModal();
  window.showToast?.('✓ Full chat backup downloaded as JSON!', 'success');
};

window.confirmPurgeAllData = function() {
  const ok = confirm('⚠️ Are you sure you want to permanently delete all conversations, memories, and preferences from this device? This action cannot be undone.');
  if (!ok) return;

  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(MEMORY_STORAGE_KEY);
    localStorage.removeItem(MODEL_STORAGE_KEY);
    localStorage.removeItem(TONE_STORAGE_KEY);
    localStorage.removeItem(COOKIE_CONSENT_KEY);
  } catch {}

  threads = [];
  memories = [];
  currentThread = createNewThread();
  threads = [currentThread];
  saveThreads();

  renderSidebarHistory();
  renderActiveThread();
  renderMemoriesList();
  applyModelUI('kortex-1');
  applyToneUI('casual');

  closeLegalModal();
  closeMemoryModal();
  closeExportModal();

  alert('✓ All conversations, memories, and local settings have been permanently deleted from your browser.');
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeLegalModal();
    closeExportModal();
    closeApiKeysModal();
    toggleMemoryModal(false);
    modelPickerContainer?.classList.remove('open');
    tonePickerContainer?.classList.remove('open');
  }
});

function stripMarkdownForSpeech(md = '') {
  return md
    .replace(/\[FOLLOW_UPS:[\s\S]*?\]/gi, '')
    .replace(/```[\s\S]*?```/g, ' [Code block omitted] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+(.*$)/gm, '$1. ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\|[^\n]+\|/g, ' ')
    .replace(/^\s*[-*]\s+/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let activeAudioEl = null;

window.toggleSpeech = function(btn, textArg) {
  const resetBtn = (targetBtn) => {
    if (!targetBtn) return;
    targetBtn.classList.remove('speaking');
    targetBtn.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      </svg>
      <span>Listen</span>
    `;
  };

  if (activeAudioEl) {
    try { activeAudioEl.pause(); } catch {}
    activeAudioEl = null;
  }
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
  }

  if (currentSpeechBtn) {
    const prevBtn = currentSpeechBtn;
    resetBtn(prevBtn);
    currentSpeechBtn = null;
    if (prevBtn === btn) return;
  }

  let raw = typeof textArg === 'string' && textArg.trim() ? textArg : '';
  if (!raw) {
    const row = btn.closest('.message-row');
    const prose = row?.querySelector('.bot-prose');
    raw = prose ? prose.innerText : '';
  }

  const plainText = stripMarkdownForSpeech(raw);
  if (!plainText) return;

  currentSpeechBtn = btn;
  btn.classList.add('speaking');
  btn.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="6" y="4" width="4" height="16"></rect>
      <rect x="14" y="4" width="4" height="16"></rect>
    </svg>
    <span>Stop</span>
  `;
  window.showToast?.('🔊 Speaking response aloud...', 'info');

  const finishPlayback = () => {
    resetBtn(btn);
    if (currentSpeechBtn === btn) currentSpeechBtn = null;
  };

  const playServerTtsFallback = () => {
    const snippet = plainText.slice(0, 195);
    const audio = new Audio(`/api/tts?text=${encodeURIComponent(snippet)}`);
    activeAudioEl = audio;
    audio.onended = () => {
      activeAudioEl = null;
      finishPlayback();
    };
    audio.onerror = () => {
      activeAudioEl = null;
      window.showToast?.('⚠️ Audio playback blocked by browser.', 'warning');
      finishPlayback();
    };
    audio.play().catch(() => {
      activeAudioEl = null;
      window.showToast?.('⚠️ Audio playback blocked by browser.', 'warning');
      finishPlayback();
    });
  };

  const voices = ('speechSynthesis' in window) ? window.speechSynthesis.getVoices() : [];
  if ('speechSynthesis' in window && voices.length > 0) {
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    } catch {}
    const utter = new SpeechSynthesisUtterance(plainText);
    utter.rate = 1.02;
    utter.pitch = 1.0;
    const naturalEn = voices.find((v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Samantha') || v.name.includes('Zira') || v.name.includes('David')));
    if (naturalEn) utter.voice = naturalEn;
    utter.onend = finishPlayback;
    utter.onerror = (e) => {
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) {
        finishPlayback();
      } else {
        playServerTtsFallback();
      }
    };
    activeUtterance = utter;
    window.speechSynthesis.speak(utter);
  } else {
    playServerTtsFallback();
  }
};

window.copyMessageText = function(btn) {
  const row = btn.closest('.message-row');
  const prose = row?.querySelector('.bot-prose');
  const text = prose ? prose.innerText : '';
  navigator.clipboard.writeText(text).then(() => {
    const span = btn.querySelector('span');
    const prev = span ? span.textContent : 'Copy';
    if (span) span.textContent = 'Copied!';
    window.showToast?.('✓ Response copied to clipboard!', 'success');
    setTimeout(() => {
      if (span) span.textContent = prev;
    }, 2000);
  }).catch(() => {
    window.showToast?.('⚠️ Could not copy to clipboard.', 'error');
  });
};

let currentScreenCapture = null;
let currentScreenText = '';

window.startScreenCapture = async function() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    window.showToast?.('⚠️ Screen sharing is not supported on this browser or mobile device.', 'warning');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always', displaySurface: 'monitor' },
      audio: false
    });

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();

    await new Promise((resolve) => setTimeout(resolve, 300));

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / (video.videoWidth || 1600));
    canvas.width = (video.videoWidth || 1280) * scale;
    canvas.height = (video.videoHeight || 720) * scale;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    stream.getTracks().forEach((track) => track.stop());

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    currentScreenCapture = { dataUrl, timestamp: Date.now() };

    const previewBar = document.getElementById('screenPreviewBar');
    const previewThumb = document.getElementById('screenPreviewThumb');
    const ocrStatus = document.getElementById('screenOcrStatus');

    if (previewBar && previewThumb) {
      previewThumb.src = dataUrl;
      previewBar.style.display = 'flex';
      if (ocrStatus) ocrStatus.textContent = 'Extracting visible screen text...';
    }

    window.showToast?.('📸 Screen snapshot captured! Ready to analyze.', 'success');

    if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
      window.Tesseract.recognize(dataUrl, 'eng')
        .then(({ data: { text } }) => {
          currentScreenText = (text || '').trim();
          if (ocrStatus) {
            const count = currentScreenText ? currentScreenText.split(/\s+/).length : 0;
            ocrStatus.textContent = count > 0 ? `✓ ${count} words recognized from screen` : '✓ Screen frame ready';
          }
        })
        .catch(() => {
          currentScreenText = 'Screen captured without OCR text.';
          if (ocrStatus) ocrStatus.textContent = '✓ Screen frame ready';
        });
    } else {
      currentScreenText = 'Screen frame captured.';
      if (ocrStatus) ocrStatus.textContent = '✓ Screen frame ready';
    }

    chatInput.focus();
    if (!chatInput.value.trim()) {
      chatInput.placeholder = 'Ask anything about what is on your screen...';
    }
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      window.showToast?.('ℹ️ Screen capture cancelled or permission denied.', 'info');
    } else {
      window.showToast?.(`⚠️ Screen capture failed: ${err.message || 'unknown error'}`, 'error');
      console.error(err);
    }
  }
};

window.clearScreenCapture = function() {
  currentScreenCapture = null;
  currentScreenText = '';
  const previewBar = document.getElementById('screenPreviewBar');
  if (previewBar) previewBar.style.display = 'none';
  const cfg = MODELS[currentModel] || MODELS['kortex-1'];
  chatInput.placeholder = cfg.placeholder;
};

window.viewScreenFull = function(dataUrl) {
  const win = window.open('');
  if (win) {
    win.document.write(`<html><head><title>Screen Capture Preview</title><style>body{margin:0;background:#0a0a0c;display:flex;align-items:center;justify-content:center;height:100vh;}img{max-width:98vw;max-height:98vh;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,0.8);}</style></head><body><img src="${dataUrl}" alt="Full Screen Capture" /></body></html>`);
  }
};

let activeLiveStream = null;
let liveSessionTimer = null;
let liveSessionExpiresAt = null;
let liveContinuousSpeech = null;

window.toggleContinuousLiveSession = function() {
  if (activeLiveStream) {
    window.stopContinuousLiveSession();
  } else {
    window.startContinuousLiveSession(60);
  }
};

window.startContinuousLiveSession = async function(minutes = 60) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    window.showToast?.('⚠️ Live Copilot screen streaming is not supported on this device/browser.', 'warning');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always', displaySurface: 'monitor' },
      audio: false
    });

    activeLiveStream = stream;
    liveSessionExpiresAt = Date.now() + minutes * 60 * 1000;

    const hud = document.getElementById('jarvisLiveHud');
    const hudVideo = document.getElementById('liveHudVideo');
    const liveBtn = document.getElementById('liveCopilotBtn');

    if (hud && hudVideo) {
      hudVideo.srcObject = stream;
      hud.style.display = 'flex';
    }
    if (liveBtn) liveBtn.classList.add('active');

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        window.stopContinuousLiveSession();
      };
    }

    if (liveSessionTimer) clearInterval(liveSessionTimer);
    liveSessionTimer = setInterval(() => {
      const remainingMs = liveSessionExpiresAt - Date.now();
      if (remainingMs <= 0) {
        window.stopContinuousLiveSession();
        return;
      }
      const totalSec = Math.floor(remainingMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      const timerElem = document.getElementById('liveHudTimer');
      if (timerElem) {
        timerElem.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }
    }, 1000);

    startLiveContinuousSpeech();

    window.showToast?.('🖥️ Live Copilot active — watching screen & listening.', 'success');

    if ('speechSynthesis' in window) {
      const intro = new SpeechSynthesisUtterance('Live Copilot activated. I am watching your screen and listening for the next hour.');
      intro.rate = 1.05;
      window.speechSynthesis.speak(intro);
    }
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      window.showToast?.('ℹ️ Screen sharing permission was cancelled or not granted.', 'info');
    } else {
      window.showToast?.(`⚠️ Live Copilot error: ${err.message || 'Could not start screen capture'}`, 'error');
      console.error(err);
    }
  }
};

window.stopContinuousLiveSession = function() {
  if (activeLiveStream) {
    activeLiveStream.getTracks().forEach((t) => t.stop());
    activeLiveStream = null;
  }
  if (liveSessionTimer) {
    clearInterval(liveSessionTimer);
    liveSessionTimer = null;
  }
  if (liveContinuousSpeech) {
    try { liveContinuousSpeech.stop(); } catch {}
    liveContinuousSpeech = null;
  }

  const hud = document.getElementById('jarvisLiveHud');
  const liveBtn = document.getElementById('liveCopilotBtn');
  if (hud) hud.style.display = 'none';
  if (liveBtn) liveBtn.classList.remove('active');

  const hudVideo = document.getElementById('liveHudVideo');
  if (hudVideo) hudVideo.srcObject = null;
  window.showToast?.('Live Copilot session ended.', 'info');
};

function startLiveContinuousSpeech() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return;

  try {
    const recognizer = new SpeechRec();
    recognizer.continuous = true;
    recognizer.interimResults = false;
    recognizer.lang = 'en-US';

    recognizer.onresult = async (event) => {
      const last = event.results[event.results.length - 1];
      if (last && last.isFinal) {
        const query = last[0].transcript.trim();
        if (query && !isStreaming) {
          const statusElem = document.getElementById('liveHudStatus');
          if (statusElem) statusElem.textContent = `Processing: "${query}"`;
          chatInput.value = query;
          chatForm.dispatchEvent(new Event('submit'));
        }
      }
    };

    recognizer.onerror = () => {};
    recognizer.onend = () => {
      if (activeLiveStream) {
        try { recognizer.start(); } catch {}
      }
    };

    recognizer.start();
    liveContinuousSpeech = recognizer;
  } catch {}
}

window.captureCurrentLiveFrame = function() {
  const hudVideo = document.getElementById('liveHudVideo');
  if (!hudVideo || !hudVideo.videoWidth) return null;

  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / (hudVideo.videoWidth || 1600));
  canvas.width = hudVideo.videoWidth * scale;
  canvas.height = hudVideo.videoHeight * scale;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(hudVideo, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
};

window.triggerLiveAnalysis = async function() {
  const frame = window.captureCurrentLiveFrame();
  if (!frame) return;

  currentScreenCapture = { dataUrl: frame, timestamp: Date.now() };
  chatInput.value = 'Inspect my screen, explain what is happening, and tell me what actions or next steps to take.';
  chatForm.dispatchEvent(new Event('submit'));
};

if (voiceInputBtn) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    voiceInputBtn.addEventListener('click', () => {
      window.showToast?.('⚠️ Speech recognition requires Chrome, Edge, or Safari with microphone permissions enabled.', 'warning');
    });
  } else {
    const recognizer = new SpeechRec();
    recognizer.continuous = false;
    recognizer.interimResults = true;
    recognizer.lang = 'en-US';

    let isListening = false;

    voiceInputBtn.addEventListener('click', () => {
      if (!isListening) {
        try {
          recognizer.start();
        } catch (e) {
          window.showToast?.('⚠️ Microphone error: ' + (e.message || 'Could not start'), 'error');
        }
      } else {
        recognizer.stop();
      }
    });

    recognizer.onstart = () => {
      isListening = true;
      voiceInputBtn.classList.add('listening');
      chatInput.placeholder = 'Listening... Speak now';
      window.showToast?.('🎙️ Microphone active — listening...', 'info');
    };

    recognizer.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join('');
      chatInput.value = transcript;
      chatInput.style.height = 'auto';
      chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
    };

    recognizer.onend = () => {
      isListening = false;
      voiceInputBtn.classList.remove('listening');
      const cfg = MODELS[currentModel] || MODELS['kortex-1'];
      chatInput.placeholder = cfg.placeholder;
      if (chatInput.value.trim()) {
        chatInput.focus();
      }
    };

    recognizer.onerror = (e) => {
      isListening = false;
      voiceInputBtn.classList.remove('listening');
      const cfg = MODELS[currentModel] || MODELS['kortex-1'];
      chatInput.placeholder = cfg.placeholder;
      if (e.error === 'not-allowed') {
        window.showToast?.('⚠️ Microphone permission blocked. Allow mic access in your browser settings.', 'error');
      } else if (e.error !== 'no-speech') {
        window.showToast?.(`⚠️ Microphone issue: ${e.error || 'speech recognition failed'}`, 'error');
      }
    };
  }
}

function loadThreads() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    threads = raw ? JSON.parse(raw) : [];
  } catch {
    threads = [];
  }
  activeThreadId = localStorage.getItem(ACTIVE_KEY);
  if (!threads.length) {
    createNewThread();
  } else if (!threads.some((t) => t.id === activeThreadId)) {
    activeThreadId = threads[0].id;
    localStorage.setItem(ACTIVE_KEY, activeThreadId);
  }
}

function saveThreads() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    if (activeThreadId) localStorage.setItem(ACTIVE_KEY, activeThreadId);
  } catch {}
}

function generateSmartTitle(rawText = '', excludeId = null) {
  let clean = (rawText || '')
    .replace(/^(?:in\s+(?:one|a|two|three|\d+)\s+sentences?\s*,?\s*|briefly\s*,?\s*|quickly\s*,?\s*)+/i, '')
    .replace(/^(?:can\s+you\s+|could\s+you\s+|please\s+|hey\s+(?:ai|kortex|aura|verdant)\s*,?\s*)+/i, '')
    .replace(/^(?:tell\s+me\s+(?:about\s+)?|what\s+(?:is|are)\s+(?:the\s+)?(?:capital\s+of\s+)?|who\s+(?:is|are|was)\s+|explain\s+(?:to\s+me\s+)?|how\s+(?:do\s+i|to)\s+|search\s+(?:the\s+web\s+)?(?:for\s+)?|give\s+me\s+)/i, '')
    .replace(/\s+and\s+(?:one|a|some)\s+facts?\s+about\s+it.*$/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
  if (!clean) clean = rawText.trim() || 'New Chat';
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (clean.length > 32) {
    clean = clean.slice(0, 30).replace(/\s+\S*$/, '') + '…';
  }
  const existing = new Set(threads.filter((t) => t.id !== excludeId).map((t) => t.title));
  if (!existing.has(clean)) return clean;
  let n = 2;
  while (existing.has(`${clean} (${n})`)) n++;
  return `${clean} (${n})`;
}

function getActiveThread() {
  let found = threads.find((t) => t.id === activeThreadId);
  if (!found) {
    found = createNewThread();
  }
  return found;
}

function createNewThread() {
  const id = 'chat_' + Date.now();
  const newThread = {
    id,
    title: 'New chat',
    messages: [],
    model: currentModel,
    updatedAt: Date.now()
  };
  threads.unshift(newThread);
  activeThreadId = id;
  saveThreads();
  renderSidebarHistory();
  renderActiveThread();
  return newThread;
}

function deleteThread(id, event) {
  if (event) event.stopPropagation();
  threads = threads.filter((t) => t.id !== id);
  if (activeThreadId === id) {
    if (threads.length) {
      activeThreadId = threads[0].id;
    } else {
      createNewThread();
      return;
    }
  }
  saveThreads();
  renderSidebarHistory();
  renderActiveThread();
}
window.deleteThread = deleteThread;

function switchThread(id) {
  if (isStreaming) return;
  activeThreadId = id;
  saveThreads();
  renderSidebarHistory();
  renderActiveThread();
  if (window.innerWidth <= 1024) {
    toggleSidebarMobile(false);
  }
}
window.switchThread = switchThread;

function renderSidebarHistory() {
  if (!chatHistoryList) return;
  chatHistoryList.innerHTML = '<div class="history-section-title">Recent Chats</div>';
  threads.forEach((t) => {
    const item = document.createElement('div');
    item.className = 'history-item' + (t.id === activeThreadId ? ' active' : '');
    item.onclick = () => switchThread(t.id);

    const timeAgo = formatTimeAgo(t.updatedAt || t.createdAt || (t.id ? parseInt(t.id.replace(/[^0-9]/g, '')) : Date.now()));

    const left = document.createElement('div');
    left.className = 'history-item-left';
    left.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
      </svg>
      <div class="history-item-content">
        <span class="history-item-title">${escapeHtml(t.title || 'New chat')}</span>
        <span class="history-item-time">${timeAgo}</span>
      </div>
    `;

    const delBtn = document.createElement('button');
    delBtn.className = 'history-delete-btn';
    delBtn.title = 'Delete conversation';
    delBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
    `;
    delBtn.onclick = (e) => deleteThread(t.id, e);

    item.appendChild(left);
    item.appendChild(delBtn);
    chatHistoryList.appendChild(item);
  });
}

function renderActiveThread() {
  messagesContainer.innerHTML = '';
  const current = getActiveThread();
  if (!current.messages.length) {
    if (welcomeHero) {
      welcomeHero.style.display = 'block';
      messagesContainer.appendChild(welcomeHero);
    }
    toggleCanvas(false);
    return;
  }

  if (welcomeHero) welcomeHero.style.display = 'none';

  current.messages.forEach((msg) => {
    if (msg.role === 'user') {
      const row = document.createElement('div');
      row.className = 'message-row user';
      let imgHtml = '';
      if (msg.image) {
        imgHtml = `<div class="user-screen-thumb"><img src="${msg.image}" alt="Captured Screen" onclick="viewScreenFull('${msg.image}')" /><span class="screen-badge">🖥️ Screen</span></div>`;
      }
      row.innerHTML = `<div class="user-bubble">${imgHtml}<div>${escapeHtml(msg.content)}</div></div>`;
      messagesContainer.appendChild(row);
    } else if (msg.role === 'assistant') {
      const row = document.createElement('div');
      row.className = 'message-row';

      const avatar = document.createElement('div');
      avatar.className = 'bot-avatar';
      const mKey = msg.model || current.model || currentModel;
      avatar.textContent = MODELS[mKey]?.icon || '⚡';

      const content = document.createElement('div');
      content.className = 'bot-content';

      if (msg.thought) {
        const thoughtBox = document.createElement('details');
        thoughtBox.className = 'thought-box';
        thoughtBox.innerHTML = `
          <summary class="thought-summary">
            <span>🧠</span>
            <span>Thought Process</span>
          </summary>
          <div class="thought-content">${escapeHtml(msg.thought)}</div>
        `;
        content.appendChild(thoughtBox);
      }

      const artifactHtml = renderClaudeArtifactCard(msg.content);
      if (artifactHtml) {
        const artWrap = document.createElement('div');
        artWrap.innerHTML = artifactHtml;
        content.appendChild(artWrap.firstElementChild);
      }

      const textDiv = document.createElement('div');
      textDiv.className = 'bot-prose';
      textDiv.innerHTML = renderMarkdown(cleanFollowUps(msg.content));
      content.appendChild(textDiv);

      const followUps = extractFollowUps(msg.content);
      if (followUps.length) {
        const pillBox = document.createElement('div');
        pillBox.className = 'follow-up-container';
        pillBox.innerHTML = followUps.map((fu) => `
          <button class="follow-up-pill" onclick="askQuick(\`${escapeQuote(fu)}\`)">
            <span>💡</span>
            <span>${escapeHtml(fu)}</span>
          </button>
        `).join('');
        content.appendChild(pillBox);
      }

      if (msg.sources && msg.sources.length) {
        content.appendChild(createSourcesContainerElement(msg.sources));
      }

      const actionsRow = document.createElement('div');
      actionsRow.className = 'bot-actions-row';
      actionsRow.innerHTML = renderBotActionsRowHTML(cleanFollowUps(msg.content));
      content.appendChild(actionsRow);

      row.appendChild(avatar);
      row.appendChild(content);
      messagesContainer.appendChild(row);
    }
  });

  scrollToBottom();
}

window.toggleSidebarMobile = function(forceOpen = null) {
  const isCollapsed = sidebar.classList.contains('collapsed');
  const shouldOpen = forceOpen !== null ? forceOpen : isCollapsed;
  const backdrop = document.getElementById('sidebarBackdrop');

  if (shouldOpen) {
    sidebar.classList.remove('collapsed');
    backdrop?.classList.remove('hidden');
    if (openSidebarBtn) openSidebarBtn.style.display = 'none';
  } else {
    sidebar.classList.add('collapsed');
    backdrop?.classList.add('hidden');
    if (openSidebarBtn) openSidebarBtn.style.display = 'flex';
  }
};

collapseSidebarBtn?.addEventListener('click', () => toggleSidebarMobile(false));
openSidebarBtn?.addEventListener('click', () => toggleSidebarMobile(true));

newChatBtn?.addEventListener('click', () => {
  if (isStreaming) return;
  createNewThread();
  if (window.innerWidth <= 1024) toggleSidebarMobile(false);
  chatInput.focus();
});

const CANVAS_DEFAULT_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {
      margin: 0; padding: 32px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #111418; color: #e2e8f0;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      min-height: 85vh; text-align: center;
      box-sizing: border-box;
    }
    .badge {
      display: inline-flex; align-items: center; gap: 6px;
      background: rgba(16,185,129,0.15); color: #10b981;
      border: 1px solid rgba(16,185,129,0.3); padding: 5px 14px;
      border-radius: 999px; font-size: 12px; font-weight: 600; margin-bottom: 16px;
    }
    h2 { font-size: 20px; margin: 0 0 10px; color: #fff; font-weight: 700; }
    p { font-size: 13.5px; color: #94a3b8; max-width: 420px; line-height: 1.6; margin: 0 0 24px; }
    .features-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 10px; max-width: 460px; width: 100%; margin-bottom: 24px; text-align: left;
    }
    .feat-card {
      background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 12px;
    }
    .feat-title { font-size: 12.5px; font-weight: 600; color: #10b981; margin-bottom: 4px; }
    .feat-desc { font-size: 11.5px; color: #64748b; line-height: 1.4; }
  </style>
</head>
<body>
  <div class="badge">⚡ Canvas Interactive Sandbox</div>
  <h2>Ready for Interactive Artifacts</h2>
  <p>Ask Kortex, Aura, or Verdant to design a web tool, interactive calculator, simulation, or visualization and it will run live right here.</p>
  <div class="features-grid">
    <div class="feat-card">
      <div class="feat-title">📊 Live HTML & Apps</div>
      <div class="feat-desc">Calculators, interactive forms, UI prototypes</div>
    </div>
    <div class="feat-card">
      <div class="feat-title">📈 Visual Analytics</div>
      <div class="feat-desc">Dynamic charts, timelines, and data viewers</div>
    </div>
    <div class="feat-card">
      <div class="feat-title">📄 Document Preview</div>
      <div class="feat-desc">Formatted executive reports, tables, specs</div>
    </div>
    <div class="feat-card">
      <div class="feat-title">💾 One-Click Export</div>
      <div class="feat-desc">Download as PDF, Word (.doc), or HTML</div>
    </div>
  </div>
</body>
</html>`;

function toggleCanvas(forceOpen = null) {
  const isOpen = forceOpen !== null ? forceOpen : !canvasWorkspace.classList.contains('open');
  canvasWorkspace.classList.toggle('open', isOpen);
  if (isOpen && (!canvasIframe.srcdoc || canvasIframe.srcdoc === 'about:blank')) {
    if (latestCanvasCode) {
      runInCanvas(latestCanvasCode);
    } else {
      canvasIframe.srcdoc = CANVAS_DEFAULT_HTML;
    }
  }
}

toggleCanvasBtn?.addEventListener('click', () => toggleCanvas());
closeCanvasBtn?.addEventListener('click', () => toggleCanvas(false));
refreshCanvasBtn?.addEventListener('click', () => {
  if (latestCanvasCode) runInCanvas(latestCanvasCode);
});

window.runInCanvas = function(htmlCode) {
  latestCanvasCode = htmlCode;
  toggleCanvas(true);

  const polyfill = `
  <script>
  (function() {
    var _store = {};
    window.localStorage = {
      getItem: function(k) { return _store[k] || null; },
      setItem: function(k, v) { _store[k] = String(v); },
      removeItem: function(k) { delete _store[k]; },
      clear: function() { _store = {}; }
    };
  })();
  <\/script>`;

  const preparedHtml = htmlCode.includes('<head>')
    ? htmlCode.replace('<head>', '<head>' + polyfill)
    : polyfill + htmlCode;

  canvasIframe.srcdoc = preparedHtml;
};

window.copyCode = function(btn) {
  const wrapper = btn.closest('.code-block-wrapper');
  if (!wrapper) return;
  const codeEl = wrapper.querySelector('pre code');
  const codeText = codeEl ? codeEl.textContent : '';
  navigator.clipboard.writeText(codeText).then(() => {
    const span = btn.querySelector('span');
    const prev = span ? span.textContent : 'Copy';
    if (span) span.textContent = 'Copied!';
    btn.style.color = '#10b981';
    setTimeout(() => {
      if (span) span.textContent = prev;
      btn.style.color = '';
    }, 2000);
  });
};

chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.dispatchEvent(new Event('submit'));
  }
});

window.askQuick = function(question) {
  chatInput.value = question;
  chatForm.dispatchEvent(new Event('submit'));
};

function appendUserMessage(text, image = null) {
  if (welcomeHero) welcomeHero.style.display = 'none';

  const row = document.createElement('div');
  row.className = 'message-row user';
  let imgHtml = '';
  if (image) {
    imgHtml = `<div class="user-screen-thumb"><img src="${image}" alt="Captured Screen" onclick="viewScreenFull('${image}')" /><span class="screen-badge">🖥️ Screen</span></div>`;
  }
  row.innerHTML = `<div class="user-bubble">${imgHtml}<div>${escapeHtml(text)}</div></div>`;
  messagesContainer.appendChild(row);
  scrollToBottom();
}

function createBotMessageContainer(modelKey = currentModel) {
  const row = document.createElement('div');
  row.className = 'message-row';

  const avatar = document.createElement('div');
  avatar.className = 'bot-avatar';
  avatar.textContent = MODELS[modelKey]?.icon || '⚡';

  const content = document.createElement('div');
  content.className = 'bot-content';

  const statusPill = document.createElement('div');
  statusPill.className = 'status-pill';
  statusPill.innerHTML = '<span class="pulse-dot"></span><span class="status-text">Thinking</span>';

  const thoughtBox = document.createElement('details');
  thoughtBox.className = 'thought-box';
  thoughtBox.style.display = 'none';
  thoughtBox.innerHTML = `
    <summary class="thought-summary">
      <span>🧠</span>
      <span>Thought Process</span>
    </summary>
    <div class="thought-content"></div>
  `;

  const textDiv = document.createElement('div');
  textDiv.className = 'bot-prose';

  const actionsRow = document.createElement('div');
  actionsRow.className = 'bot-actions-row';
  actionsRow.style.display = 'none';

  content.appendChild(statusPill);
  content.appendChild(thoughtBox);
  content.appendChild(textDiv);
  content.appendChild(actionsRow);

  row.appendChild(avatar);
  row.appendChild(content);
  messagesContainer.appendChild(row);
  scrollToBottom();

  return { row, content, statusPill, thoughtBox, textDiv, actionsRow };
}

function createSourcesContainerElement(sources = []) {
  const sourcesBox = document.createElement('details');
  sourcesBox.className = 'sources-container';
  sourcesBox.innerHTML = `
    <summary class="sources-summary">
      <span>🔍</span>
      <span>Verified Sources (${sources.length})</span>
    </summary>
    <div class="sources-list">
      ${sources.map((s) => {
        let host = '';
        try { if (s.url) host = new URL(s.url).hostname.replace(/^www\./, ''); } catch {}
        if (!host && s.domain && s.domain.includes('.')) host = s.domain;
        const label = s.publisher || s.domain || s.title || host || 'Source';
        const href = s.url || '#';
        const faviconHtml = host
          ? `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=16" width="14" height="14" alt="" onerror="this.style.display='none'" />`
          : '<span>🔗</span>';
        return `
          <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="source-item-chip" title="${escapeHtml(s.title || label)}">
            ${faviconHtml}
            <span>${escapeHtml(label)}</span>
          </a>
        `;
      }).join('')}
    </div>
  `;
  return sourcesBox;
}

function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeQuote(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');
}

function cleanFollowUps(text = '') {
  return text.replace(/\[FOLLOW_UPS:[\s\S]*?\]/gi, '').trim();
}

function extractFollowUps(text = '') {
  const m = text.match(/\[FOLLOW_UPS:\s*(.*?)\]/i);
  if (!m || !m[1]) return [];
  return m[1]
    .split('|')
    .map((s) => s.replace(/^["'\s]+|["'\s]+$/g, '').trim())
    .filter(Boolean);
}

function renderMarkdown(md) {
  let html = escapeHtml(md);

  html = html.replace(/```([a-zA-Z0-9_-]+)?\n?([\s\S]*?)```/gi, (_, lang, code) => {
    const raw = code.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    const l = (lang || 'code').toLowerCase();
    const isHtmlApp = l === 'html' || raw.includes('<!DOCTYPE') || raw.includes('<canvas') || raw.includes('<table');

    const previewBtn = isHtmlApp
      ? `<button class="code-btn" onclick="runInCanvas(\`${escapeQuote(raw)}\`)">
           <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="10 8 16 12 10 16 10 8"></polygon></svg>
           <span>Run Canvas</span>
         </button>`
      : '';

    return `
      <div class="code-block-wrapper">
        <div class="code-header-bar">
          <span class="code-lang-label">${escapeHtml(l)}</span>
          <div class="code-actions">
            ${previewBtn}
            <button class="code-btn" onclick="copyCode(this)">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              <span>Copy</span>
            </button>
          </div>
        </div>
        <pre><code class="language-${escapeHtml(l)}">${code.trim()}</code></pre>
      </div>
    `;
  });

  html = html.replace(/\[ACTION_CARD:\s*([^|]+)\|\s*([^\]]+)\]/gi, (_, name, url) => {
    const cleanName = name.trim();
    const cleanUrl = url.trim().replace(/&amp;/g, '&');
    return `
      <div class="jarvis-action-card">
        <div class="jarvis-action-header">
          <div class="jarvis-pulse-ring">
            <span class="jarvis-pulse-dot"></span>
          </div>
          <span class="jarvis-badge">⚡ JARVIS ACTION</span>
          <span class="jarvis-status">ACTIVE</span>
        </div>
        <div class="jarvis-action-body">
          <div class="jarvis-action-info">
            <div class="jarvis-service-name">${cleanName}</div>
            <div class="jarvis-service-url">${cleanUrl}</div>
          </div>
          <a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="jarvis-launch-btn">
            <span>Launch ${cleanName}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
          </a>
        </div>
      </div>
    `;
  });

  html = html.replace(/^>\s*(.*?)$/gim, '<blockquote>$1</blockquote>');
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  html = html.replace(/((?:\|[^\n]+\|\r?\n)+)/g, (match) => {
    const lines = match.trim().split('\n');
    if (lines.length < 2) return match;
    const headerCols = lines[0].split('|').filter((c) => c.trim());
    let tableHtml = '<table><thead><tr>' + headerCols.map((c) => `<th>${c.trim()}</th>`).join('') + '</tr></thead><tbody>';

    for (let i = 2; i < lines.length; i++) {
      const cols = lines[i].split('|').filter((c) => c.trim());
      if (cols.length) {
        tableHtml += '<tr>' + cols.map((c) => `<td>${c.trim()}</td>`).join('') + '</tr>';
      }
    }
    tableHtml += '</tbody></table>';
    return tableHtml;
  });

  html = html.replace(/^\s*[\-\*]\s+(.*$)/gim, '<li>$1</li>');
  html = html.replace(/^\s*\d+\.\s+(.*$)/gim, '<li>$1</li>');
  html = html.replace(/((?:<li>.*?<\/li>\s*)+)/gim, '<ul>$1</ul>');
  html = html.replace(/\n\n/g, '<br/><br/>');

  return html;
}

/* =========================================================================
   CLAUDE-STYLE ARTIFACTS, PDF & DOCS GENERATION ENGINE
   ========================================================================= */

function extractDocTitle(text = '', fallback = 'f0undr Document') {
  if (!text) return fallback;
  const clean = cleanFollowUps(text);
  const h1Match = clean.match(/^#\s+([^\n\r]+)/m);
  if (h1Match && h1Match[1].trim()) return h1Match[1].replace(/[*_`#]/g, '').trim();
  const h2Match = clean.match(/^##\s+([^\n\r]+)/m);
  if (h2Match && h2Match[1].trim()) return h2Match[1].replace(/[*_`#]/g, '').trim();
  const boldMatch = clean.match(/^\*\*([^*\n\r]+)\*\*/m);
  if (boldMatch && boldMatch[1].trim()) return boldMatch[1].replace(/[*_`#]/g, '').trim();
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length && lines[0].length <= 70 && !lines[0].startsWith('```')) {
    return lines[0].replace(/[*_`#]/g, '').trim();
  }
  return fallback;
}

function shouldRenderArtifact(text = '') {
  if (!text) return false;
  const clean = cleanFollowUps(text);
  const words = clean.trim().split(/\s+/).length;
  const hasHeadings = /^#{1,3}\s+/m.test(clean);
  const hasHtmlOrApp = /```(?:html)?\s*(<!DOCTYPE|<table|<canvas|<svg|<html>)/i.test(clean);
  const hasDocKeywords = /\b(document|report|proposal|contract|agreement|guide|cheat\s*sheet|resume|cv|plan|essay|strategy|template|architecture|whitepaper|analysis)\b/i.test(clean);
  return (hasHeadings && words >= 70) || hasHtmlOrApp || (hasDocKeywords && words >= 50) || words >= 200;
}

function renderClaudeArtifactCard(cleanText = '') {
  if (!shouldRenderArtifact(cleanText)) return '';
  const current = getActiveThread();
  const title = extractDocTitle(cleanText, current?.title || 'f0undr AI Document');
  const words = cleanText.trim().split(/\s+/).length;
  const readTime = Math.max(1, Math.round(words / 190));
  const hasHtml = /```(?:html)?\s*(<!DOCTYPE|<table|<canvas|<svg|<html>)/i.test(cleanText);
  const hasTable = cleanText.includes('|---') || cleanText.includes('| ---');

  let icon = '📄';
  let typeLabel = 'Document';
  if (hasHtml) {
    icon = '⚡';
    typeLabel = 'Canvas Web App';
  } else if (hasTable) {
    icon = '📊';
    typeLabel = 'Structured Report';
  }

  return `
    <div class="claude-artifact-card" data-doc-title="${escapeHtml(title)}">
      <div class="artifact-card-header">
        <div class="artifact-card-left">
          <div class="artifact-card-badge-icon">${icon}</div>
          <div class="artifact-card-info">
            <div class="artifact-card-title">${escapeHtml(title)}</div>
            <div class="artifact-card-meta">
              <span class="artifact-type-tag">${typeLabel}</span>
              <span class="meta-separator">•</span>
              <span>${words.toLocaleString()} words</span>
              <span class="meta-separator">•</span>
              <span>${readTime} min read</span>
            </div>
          </div>
        </div>
        <div class="artifact-card-actions">
          <button class="artifact-action-btn primary" onclick="exportMessageDocument(this, 'pdf')" title="Download as publication-ready PDF">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="12" y1="18" x2="12" y2="12"></line>
              <line x1="9" y1="15" x2="15" y2="15"></line>
            </svg>
            <span>Download PDF</span>
          </button>
          <button class="artifact-action-btn" onclick="exportMessageDocument(this, 'doc')" title="Download editable Word document (.doc)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <span>Word Doc</span>
          </button>
          <button class="artifact-action-btn" onclick="exportMessageDocument(this, 'markdown')" title="Download Markdown file (.md)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
            <span>Markdown</span>
          </button>
          <button class="artifact-action-btn highlight" onclick="previewArtifactInCanvas(this)" title="Open in Canvas Sandbox">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="15" y1="3" x2="15" y2="21"></line>
            </svg>
            <span>Canvas</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderBotActionsRowHTML(cleanText = '') {
  return `
    <button class="msg-action-btn" onclick="toggleSpeech(this)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      </svg>
      <span>Listen</span>
    </button>
    <button class="msg-action-btn" onclick="copyMessageText(this)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
      <span>Copy</span>
    </button>
    <button class="msg-action-btn" onclick="exportMessageDocument(this, 'pdf')" title="Download as printable PDF">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="12" y1="18" x2="12" y2="12"></line>
        <line x1="9" y1="15" x2="15" y2="15"></line>
      </svg>
      <span>PDF</span>
    </button>
    <button class="msg-action-btn" onclick="exportMessageDocument(this, 'doc')" title="Download as Word doc (.doc)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="16" y1="13" x2="8" y2="13"></line>
        <line x1="16" y1="17" x2="8" y2="17"></line>
      </svg>
      <span>Word</span>
    </button>
    <button class="msg-action-btn" onclick="exportMessageDocument(this, 'markdown')" title="Download as Markdown file (.md)">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
      </svg>
      <span>MD</span>
    </button>
  `;
}

window.exportAsPDF = function(title = 'f0undr Document', htmlOrProse = '') {
  const docTitle = (title || 'f0undr Document').replace(/[^\w\s-]/g, '').trim() || 'f0undr Document';
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>${escapeHtml(docTitle)} - f0undr AI</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 20mm 18mm 20mm 18mm;
        }
        * { box-sizing: border-box; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.65;
          font-size: 11pt;
          margin: 0;
          padding: 0;
        }
        .doc-header {
          border-bottom: 2px solid #10b981;
          padding-bottom: 12px;
          margin-bottom: 24px;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
        }
        .doc-logo {
          font-size: 16pt;
          font-weight: 800;
          color: #064e3b;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .doc-meta {
          font-size: 9pt;
          color: #64748b;
          text-align: right;
          line-height: 1.4;
        }
        h1 {
          font-size: 22pt;
          font-weight: 800;
          color: #047857;
          margin: 0 0 16px 0;
          line-height: 1.25;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 8px;
        }
        h2 {
          font-size: 15pt;
          font-weight: 700;
          color: #1e293b;
          margin: 22px 0 10px 0;
          page-break-after: avoid;
        }
        h3 {
          font-size: 12.5pt;
          font-weight: 600;
          color: #334155;
          margin: 16px 0 6px 0;
          page-break-after: avoid;
        }
        p, ul, ol {
          margin: 0 0 12px 0;
        }
        ul, ol {
          padding-left: 24px;
        }
        li {
          margin-bottom: 5px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin: 16px 0;
          font-size: 10pt;
          page-break-inside: avoid;
        }
        th, td {
          border: 1px solid #cbd5e1;
          padding: 8px 12px;
          text-align: left;
        }
        th {
          background-color: #f1f5f9;
          font-weight: 700;
          color: #0f172a;
        }
        tr:nth-child(even) td {
          background-color: #f8fafc;
        }
        blockquote {
          border-left: 4px solid #10b981;
          background: #f0fdf4;
          margin: 14px 0;
          padding: 10px 16px;
          color: #166534;
          border-radius: 0 6px 6px 0;
          page-break-inside: avoid;
        }
        pre {
          background: #0f172a;
          color: #f8fafc;
          padding: 12px 16px;
          border-radius: 6px;
          font-family: Consolas, Menlo, Monaco, monospace;
          font-size: 9.5pt;
          line-height: 1.45;
          overflow-x: auto;
          page-break-inside: avoid;
          margin: 14px 0;
        }
        code {
          font-family: Consolas, Menlo, Monaco, monospace;
          font-size: 9.5pt;
          background: #f1f5f9;
          color: #0f172a;
          padding: 2px 5px;
          border-radius: 4px;
        }
        pre code {
          background: transparent;
          color: inherit;
          padding: 0;
        }
        .doc-footer {
          margin-top: 36px;
          border-top: 1px solid #e2e8f0;
          padding-top: 10px;
          display: flex;
          justify-content: space-between;
          font-size: 8.5pt;
          color: #94a3b8;
          page-break-inside: avoid;
        }
        @media print {
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      </style>
    </head>
    <body>
      <div class="doc-header">
        <div class="doc-logo">⚡ f0undr AI</div>
        <div class="doc-meta">
          <div><strong>Engine:</strong> ${currentModel || 'Kortex 1'}</div>
          <div><strong>Generated:</strong> ${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</div>
        </div>
      </div>
      <main>
        ${htmlOrProse}
      </main>
      <div class="doc-footer">
        <span>f0undr AI — Autonomous Intelligence &amp; Live Search</span>
        <span>https://ai.f0undrteam.site</span>
      </div>
    </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (err) {
      console.error('Print iframe error:', err);
    }
    setTimeout(() => {
      try { document.body.removeChild(iframe); } catch {}
    }, 2500);
  }, 350);
};

window.exportAsWordDoc = function(title = 'f0undr Document', htmlOrProse = '') {
  const docTitle = (title || 'f0undr Document').replace(/[^\w\s-]/g, '').trim() || 'f0undr Document';
  const wordHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset="utf-8">
      <title>${escapeHtml(docTitle)}</title>
      <!--[if gte mso 9]>
      <xml>
      <w:WordDocument>
        <w:View>Print</w:View>
        <w:Zoom>100</w:Zoom>
        <w:DoNotOptimizeForBrowser/>
      </w:WordDocument>
      </xml>
      <![endif]-->
      <style>
        @page Section1 {
          size: 8.5in 11.0in;
          margin: 1.0in 1.0in 1.0in 1.0in;
          mso-header-margin: 0.5in;
          mso-footer-margin: 0.5in;
          mso-paper-source: 0;
        }
        div.Section1 { page: Section1; }
        body {
          font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
          font-size: 11pt;
          line-height: 1.5;
          color: #1f2937;
        }
        h1 {
          font-size: 22pt;
          font-weight: bold;
          color: #064e3b;
          border-bottom: 2pt solid #10b981;
          padding-bottom: 6pt;
          margin-top: 16pt;
          margin-bottom: 10pt;
          mso-outline-level: 1;
        }
        h2 {
          font-size: 16pt;
          font-weight: bold;
          color: #111827;
          margin-top: 14pt;
          margin-bottom: 6pt;
          mso-outline-level: 2;
        }
        h3 {
          font-size: 13pt;
          font-weight: bold;
          color: #374151;
          margin-top: 10pt;
          margin-bottom: 4pt;
          mso-outline-level: 3;
        }
        p { margin: 0 0 8pt 0; }
        ul, ol { margin: 0 0 10pt 0; padding-left: 20pt; }
        li { margin-bottom: 4pt; }
        table {
          border-collapse: collapse;
          width: 100%;
          margin: 12pt 0;
          font-size: 10pt;
        }
        th, td {
          border: 1pt solid #cbd5e1;
          padding: 6pt 8pt;
          text-align: left;
        }
        th {
          background-color: #f1f5f9;
          font-weight: bold;
          color: #0f172a;
        }
        blockquote {
          border-left: 3.5pt solid #10b981;
          background-color: #f0fdf4;
          margin: 10pt 0;
          padding: 8pt 12pt;
          color: #166534;
          font-style: italic;
        }
        pre {
          background-color: #f8fafc;
          border: 1pt solid #e2e8f0;
          padding: 10pt;
          font-family: Consolas, 'Courier New', monospace;
          font-size: 9.5pt;
          margin: 10pt 0;
        }
        code {
          font-family: Consolas, monospace;
          font-size: 9.5pt;
          background-color: #f1f5f9;
          padding: 1pt 3pt;
        }
        .doc-footer-note {
          color: #94a3b8;
          font-size: 8.5pt;
          margin-top: 24pt;
          border-top: 1pt solid #e2e8f0;
          padding-top: 8pt;
        }
      </style>
    </head>
    <body>
      <div class="Section1">
        <div style="font-size:16pt; font-weight:bold; color:#064e3b; margin-bottom:12pt;">
          ⚡ f0undr AI — Document Export
        </div>
        ${htmlOrProse}
        <div class="doc-footer-note">
          Exported from f0undr AI (${currentModel || 'Kortex 1'}) on ${new Date().toLocaleString()} • https://ai.f0undrteam.site
        </div>
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${docTitle}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

window.exportAsMarkdown = function(title = 'f0undr Document', mdText = '') {
  const docTitle = (title || 'f0undr Document').replace(/[^\w\s-]/g, '').trim() || 'f0undr Document';
  const blob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${docTitle}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

window.exportMessageDocument = function(btn, format = 'pdf') {
  const row = btn.closest('.message-row');
  if (!row) return;
  const prose = row.querySelector('.bot-prose');
  const contentHtml = prose ? prose.innerHTML : '';
  const rawText = prose ? prose.innerText : '';
  const title = extractDocTitle(rawText, currentThread?.title || 'f0undr Document');

  if (format === 'pdf') {
    window.exportAsPDF(title, contentHtml);
  } else if (format === 'doc') {
    window.exportAsWordDoc(title, contentHtml);
  } else if (format === 'markdown') {
    window.exportAsMarkdown(title, rawText);
  } else if (format === 'text') {
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
};

window.previewArtifactInCanvas = function(btn) {
  const row = btn.closest('.message-row');
  if (!row) return;
  const prose = row.querySelector('.bot-prose');
  const codeBlock = prose?.querySelector('pre code');
  let code = codeBlock ? codeBlock.innerText : '';
  if (!code || !code.includes('<')) {
    code = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,-apple-system,sans-serif;background:#0d1117;color:#e6edf3;padding:24px;line-height:1.6}h1,h2,h3{color:#3fb950}table{border-collapse:collapse;width:100%}th,td{border:1px solid #30363d;padding:8px}th{background:#161b22}</style></head><body>${prose ? prose.innerHTML : ''}</body></html>`;
  }
  runInCanvas(code);
};

window.exportCanvasContent = function(format = 'pdf') {
  if (!latestCanvasCode) {
    alert('No Canvas content is loaded yet. Run or open an artifact in Canvas first.');
    return;
  }
  const current = getActiveThread();
  const title = (current?.title || 'Canvas Project') + ' - Canvas Export';
  if (format === 'pdf') {
    window.exportAsPDF(title, latestCanvasCode);
  } else if (format === 'doc') {
    window.exportAsWordDoc(title, latestCanvasCode);
  } else {
    const blob = new Blob([latestCanvasCode], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
};

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  let text = chatInput.value.trim();
  if ((!text && !currentScreenCapture) || isStreaming) return;



  if (!text && currentScreenCapture) {
    text = 'Please inspect what is on my screen and summarize or help me with it.';
  }

  chatInput.value = '';
  chatInput.style.height = 'auto';
  isStreaming = true;
  sendBtn.disabled = true;

  playChime('send');

  let capturedImage = currentScreenCapture ? currentScreenCapture.dataUrl : null;
  let capturedText = currentScreenText;

  if (activeLiveStream && !capturedImage) {
    const liveFrame = window.captureCurrentLiveFrame();
    if (liveFrame) {
      capturedImage = liveFrame;
      capturedText = 'Screen frame captured live during 1-hour Copilot session.';
    }
  }

  appendUserMessage(text, capturedImage);

  const currentThread = getActiveThread();
  if (currentThread.messages.length === 0 || currentThread.title === 'New chat') {
    currentThread.title = generateSmartTitle(text, currentThread.id);
    currentThread.model = currentModel;
    renderSidebarHistory();
  }

  currentThread.messages.push({ role: 'user', content: text, image: capturedImage });
  currentThread.updatedAt = Date.now();
  saveThreads();

  window.clearScreenCapture();

  const botUI = createBotMessageContainer(currentModel);
  let completed = false;
  let failure;
  let accumulatedAnswer = '';
  let accumulatedThought = '';
  let collectedSources = [];

  try {
    const messages = currentThread.messages.slice(-17).map(({role, content}) => ({role, content}));
    const device = !capturedText && !window.isLiveSearchActive && (await (await fetch('/api/chat-mode')).json()).device;
    const res = device ? await (await import('/device-chat.js')).deviceChat(messages, currentTone, text => {
      botUI.statusPill.querySelector('.status-text').textContent = text;
    }) : await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages,
        model: currentModel,
        tone: currentTone,
        memories,
        screenContext: capturedText,
        webSearch: window.isLiveSearchActive === true,
      }),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';

      for (const ev of events) {
        if (!ev.startsWith('data: ')) continue;
        try {
          const payload = JSON.parse(ev.slice(6));
          const { event } = payload;

          if (event === 'status') {
            botUI.statusPill.querySelector('.status-text').textContent = payload.text;
          }

          if (event === 'action') {
            if (payload.type === 'start_live_copilot') {
              window.startContinuousLiveSession(payload.duration || 60);
            } else if (payload.type === 'stop_live_copilot') {
              window.stopContinuousLiveSession();
            } else if (payload.type === 'request_screen') {
              window.startScreenCapture();
            } else if (payload.url) {
              try {
                window.open(payload.url, '_blank');
              } catch {}
            }
          }

          if (event === 'memory' && payload.fact) {
            if (!memories.includes(payload.fact)) {
              memories.push(payload.fact);
              saveMemories();
              showMemoryToast(payload.fact);
            }
          }

          if (event === 'sources' && Array.isArray(payload.sources)) {
            collectedSources = payload.sources;
          }

          if (event === 'thought' && payload.text) {
            accumulatedThought = payload.text;
            botUI.thoughtBox.style.display = 'block';
            botUI.thoughtBox.querySelector('.thought-content').textContent = accumulatedThought;
          }

          if (event === 'token' && payload.text) {
            accumulatedAnswer += payload.text;
            botUI.textDiv.innerHTML = renderMarkdown(cleanFollowUps(accumulatedAnswer));
            scrollToBottom();
          }

          if (event === 'error') failure = payload.message;
          if (event === 'done') {
            completed = true;
            accumulatedAnswer = payload.text || accumulatedAnswer;
            botUI.statusPill.style.display = 'none';
            playChime('done');

            const cleanText = cleanFollowUps(accumulatedAnswer);
            botUI.textDiv.innerHTML = renderMarkdown(cleanText);

            if (activeLiveStream && 'speechSynthesis' in window) {
              const plainSpeech = stripMarkdownForSpeech(cleanText);
              const utter = new SpeechSynthesisUtterance(plainSpeech.slice(0, 450));
              utter.rate = 1.05;
              window.speechSynthesis.speak(utter);
            }

            const followUps = extractFollowUps(accumulatedAnswer);
            if (followUps.length) {
              const pillsBox = document.createElement('div');
              pillsBox.className = 'follow-up-container';
              pillsBox.innerHTML = followUps.map((fu) => `
                <button class="follow-up-pill" onclick="askQuick(\`${escapeQuote(fu)}\`)">
                  <span>💡</span>
                  <span>${escapeHtml(fu)}</span>
                </button>
              `).join('');
              botUI.content.appendChild(pillsBox);
            }

            if (collectedSources.length) {
              botUI.content.appendChild(createSourcesContainerElement(collectedSources));
            }

            const artifactHtml = renderClaudeArtifactCard(cleanText);
            if (artifactHtml) {
              const artWrap = document.createElement('div');
              artWrap.innerHTML = artifactHtml;
              if (artWrap.firstElementChild) {
                botUI.content.insertBefore(artWrap.firstElementChild, botUI.textDiv);
              }
            }

            botUI.actionsRow.style.display = 'flex';
            botUI.actionsRow.innerHTML = renderBotActionsRowHTML(cleanText);
            requestAnimationFrame(() => scrollToBottom());


          }
        } catch (parseErr) {
          console.warn('SSE event parse error:', parseErr);
        }
      }
    }

    if (failure || !completed || !accumulatedAnswer.trim()) throw Error(failure || "Reply interrupted. Please try again.");

    // Guarantee action buttons (Listen, Copy, PDF, Word, MD) always appear on completion
    botUI.statusPill.style.display = 'none';
    if (accumulatedAnswer && (!botUI.actionsRow.innerHTML.trim() || botUI.actionsRow.style.display === 'none')) {
      const finalClean = cleanFollowUps(accumulatedAnswer);
      botUI.textDiv.innerHTML = renderMarkdown(finalClean);
      botUI.actionsRow.style.display = 'flex';
      botUI.actionsRow.innerHTML = renderBotActionsRowHTML(finalClean);
    }

    currentThread.messages.push({
      role: 'assistant',
      content: accumulatedAnswer,
      thought: accumulatedThought,
      model: currentModel,
      sources: collectedSources
    });
    currentThread.updatedAt = Date.now();
    saveThreads();
    renderSidebarHistory();
    requestAnimationFrame(() => scrollToBottom());
  } catch (err) {
    botUI.statusPill.style.display = 'none';
    if (err.name === 'AbortError' && err.message === 'Download declined') {
      botUI.textDiv.textContent = 'Download skipped. Send a message when you’re ready to set up f0undr AI.'
      return
    }
    const isOffline = !navigator.onLine || err.message.includes('Failed to fetch') || err.message.includes('NetworkError');
    if (isOffline) {
      botUI.textDiv.innerHTML = `
        <div style="background:rgba(239, 68, 68, 0.08);border:1px solid rgba(239, 68, 68, 0.25);border-radius:10px;padding:14px;color:#fca5a5;">
          <div style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;color:#f87171;margin-bottom:6px;">
            <span>🔌</span>
            <span>Offline Mode Active</span>
          </div>
          <p style="font-size:12.5px;line-height:1.5;color:#f4f4f5;margin-bottom:10px;">
            If you checked <strong>"Offline"</strong> in Chrome/Edge DevTools (<em>F12 → Network or Application tab</em>) during the PWA test, please <strong>uncheck "Offline"</strong> so the browser can reconnect to the local server.
          </p>
          <button style="background:#ef4444;color:#fff;border:none;border-radius:6px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;" onclick="location.reload()">
            🔄 Reload &amp; Reconnect
          </button>
        </div>
      `;
    } else {
      botUI.textDiv.innerHTML = `<span style="color:#ef4444">Error: ${escapeHtml(err.message)}</span>`;
    }
  } finally {
    isStreaming = false;
    sendBtn.disabled = false;
    botUI.statusPill.style.display = 'none';
  }
});

applyModelUI(currentModel);
applyToneUI(currentTone);
loadMemories();
loadThreads();
renderSidebarHistory();
renderActiveThread();
checkCookieConsent();

if (window.innerWidth <= 1024) {
  sidebar.classList.add('collapsed');
  if (openSidebarBtn) openSidebarBtn.style.display = 'flex';
  document.getElementById('sidebarBackdrop')?.classList.add('hidden');
}

window.addEventListener('resize', () => {
  if (window.innerWidth > 1024) {
    document.getElementById('sidebarBackdrop')?.classList.add('hidden');
    if (openSidebarBtn) openSidebarBtn.style.display = sidebar.classList.contains('collapsed') ? 'flex' : 'none';
  }
});

setInterval(renderSidebarHistory, 30000);

/* =========================================================================
   PWA SERVICE WORKER REGISTRATION & INSTALL PROMPT
   ========================================================================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((reg) => {
        console.log('✓ f0undr AI PWA Service Worker registered:', reg.scope);
      })
      .catch((err) => {
        console.warn('Service Worker registration skipped:', err);
      });
  });
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const pwaBtn = document.getElementById('pwaInstallBtn');
  if (pwaBtn) pwaBtn.style.display = 'flex';
});

window.installPWA = function() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then((choice) => {
      if (choice.outcome === 'accepted') {
        const pwaBtn = document.getElementById('pwaInstallBtn');
        if (pwaBtn) pwaBtn.style.display = 'none';
      }
      deferredPrompt = null;
    });
  } else {
    alert('To install f0undr AI, open your browser menu and choose "Install App" or "Add to Home Screen".');
  }
};
