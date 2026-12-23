/**
 * Somé (染め) Studio — Main Application Controller
 * Combines:
 *   1. Real-time 60fps WebGL2 Engine (DaVinci Film Grade, SIGGRAPH Cluster Recolor, 3D Ref Match)
 *   2. Real AI Neural Recolor Pipeline (Gemini / Fal Flux Kontext / OpenAI / OpenRouter)
 *      with follow-up prompts, non-destructive GPU blending, version history, and
 *      AI-Keyframe-to-60fps-Video Learned 3D Color Transfer!
 */

import {
  extractPaletteFromImageData,
  buildClusterColorMap,
  fitColorMapFromPair,
  computeOklabStats,
  computeOptimalTransport3D,
  generateHarmonyPalette,
  generateCubeLUT,
  hexToOklab,
  sortPaletteByLuminance,
  oklabToHex,
} from './color-science.js';
import { SOME_PRESETS, PRESET_CATEGORIES } from './presets.js';
import { SomeEngine } from './webgl-engine.js';
import {
  SAMPLE_MEDIA,
  SAMPLE_REFERENCES,
  renderSampleImage,
  renderSampleReference,
  drawMotionReelFrame,
} from './samples.js';

const STORAGE_KEY = 'some_saved_palettes_v1';
const AI_SETTINGS_KEY = 'some_ai_settings_v1';

const $ = (id) => document.getElementById(id);

// --- DOM References ---
const glCanvas = $('glCanvas');
const canvasStage = $('canvasStage');
const ambientAura = $('ambientAura');
const mediaInfoPill = $('mediaInfoPill');
const engineBadgePill = $('engineBadgePill');
const activeLookPill = $('activeLookPill');
const paletteSourceLabel = $('paletteSourceLabel');
const activeSwatchStrip = $('activeSwatchStrip');

const uploadMediaBtn = $('uploadMediaBtn');
const mediaFileInput = $('mediaFileInput');
const sampleSelect = $('sampleSelect');
const viewGradedBtn = $('viewGradedBtn');
const viewCompareBtn = $('viewCompareBtn');
const peekOriginalBtn = $('peekOriginalBtn');
const loupeMatBtn = $('loupeMatBtn');
const loupeMatLabel = $('loupeMatLabel');
const themeToggleBtn = $('themeToggleBtn');
const themeToggleIcon = $('themeToggleIcon');
const themeToggleLabel = $('themeToggleLabel');
const aiSettingsBtn = $('aiSettingsBtn');
const aiStatusDot = $('aiStatusDot');
const randomizeBtn = $('randomizeBtn');
const exportLutBtn = $('exportLutBtn');
const exportMediaBtn = $('exportMediaBtn');
const exportMediaLabel = $('exportMediaLabel');

const dropZone = $('dropZone');
const dropOverlay = $('dropOverlay');
const compareOverlay = $('compareOverlay');
const compareAfterLabel = $('compareAfterLabel');
const compareLine = $('compareLine');

const progressOverlay = $('progressOverlay');
const progressTitle = $('progressTitle');
const progressSubtitle = $('progressSubtitle');
const progressBarTrack = $('progressBarTrack');
const progressBarFill = $('progressBarFill');
const cancelExportBtn = $('cancelExportBtn');

const videoBar = $('videoBar');
const playPauseBtn = $('playPauseBtn');
const playIcon = $('playIcon');
const pauseIcon = $('pauseIcon');
const videoTimecode = $('videoTimecode');
const videoScrub = $('videoScrub');
const muteBtn = $('muteBtn');
const fpsBadge = $('fpsBadge');
const hiddenVideo = $('hiddenVideo');

// AI Neural UI
const neuralPromptInput = $('neuralPromptInput');
const neuralGenerateBtn = $('neuralGenerateBtn');
const neuralHistoryRow = $('neuralHistoryRow');
const neuralHistoryPills = $('neuralHistoryPills');
const applyAiToVideoBtn = $('applyAiToVideoBtn');

const aiModalBackdrop = $('aiModalBackdrop');
const closeAiModalBtn = $('closeAiModalBtn');
const aiProviderSelect = $('aiProviderSelect');
const aiModelSelect = $('aiModelSelect');
const aiApiKeyInput = $('aiApiKeyInput');
const aiKeyHint = $('aiKeyHint');
const aiProviderNote = $('aiProviderNote');
const clearAiKeyBtn = $('clearAiKeyBtn');
const saveAiSettingsBtn = $('saveAiSettingsBtn');

// Batch & Palette Docks
const campaignDock = $('campaignDock');
const campaignCountLabel = $('campaignCountLabel');
const campaignStrip = $('campaignStrip');
const exportBatchBtn = $('exportBatchBtn');
const clearBatchBtn = $('clearBatchBtn');

const presetSearch = $('presetSearch');
const categoryPills = $('categoryPills');
const presetGrid = $('presetGrid');

const refDropZone = $('refDropZone');
const refFileInput = $('refFileInput');
const refEmptyState = $('refEmptyState');
const refPreviewState = $('refPreviewState');
const refThumbImg = $('refThumbImg');
const browseRefBtn = $('browseRefBtn');
const changeRefBtn = $('changeRefBtn');
const clearRefBtn = $('clearRefBtn');
const extractCountRange = $('extractCountRange');
const extractCountVal = $('extractCountVal');
const extractedList = $('extractedList');
const sampleRefGrid = $('sampleRefGrid');

const harmonySeedColor = $('harmonySeedColor');
const harmonyModeSelect = $('harmonyModeSelect');
const generateHarmonyBtn = $('generateHarmonyBtn');
const savedPaletteList = $('savedPaletteList');
const savedTabCount = $('savedTabCount');
const exportSavedJsonBtn = $('exportSavedJsonBtn');
const importSavedJsonInput = $('importSavedJsonInput');

const addSwatchBtn = $('addSwatchBtn');
const copyHexBtn = $('copyHexBtn');
const copyCssBtn = $('copyCssBtn');
const savePaletteQuickBtn = $('savePaletteQuickBtn');
const resetControlsBtn = $('resetControlsBtn');
const refModePill = $('refModePill');
const toastContainer = $('toastContainer');

// --- Engine & Offscreen Canvases ---
const engine = new SomeEngine(glCanvas);
const statsCanvas = document.createElement('canvas');
const statsCtx = statsCanvas.getContext('2d', { willReadFrequently: true });
const motionCanvas = document.createElement('canvas');
const motionCtx = motionCanvas.getContext('2d');
const encodeCanvas = document.createElement('canvas');
const encodeCtx = encodeCanvas.getContext('2d');

const state = {
  mediaType: 'image', // 'image' | 'video' | 'video-sim'
  mediaName: 'Cyber Alley',
  sourceElement: null,
  naturalWidth: 1280,
  naturalHeight: 800,
  sourceStats: null,
  sourceClusters: [],
  clusterMap: null,
  learnedAiVideoMap: null,

  batchItems: [],
  activeBatchId: null,

  isPlaying: false,
  simTime: 0,
  simDuration: 12,
  lastFrameTs: 0,
  fpsFrames: 0,
  fpsLastReport: 0,
  rafId: null,

  activePresetId: SOME_PRESETS[0].id,
  lookName: SOME_PRESETS[0].name,
  paletteSource: 'Preset · Cinematic · Blockbuster split-tone cinema',
  palette: [...SOME_PRESETS[0].colors],

  refCanvas: null,
  refName: null,
  refStats: null,
  refExtracted: [],
  extractCount: 6,
  transport: null,

  // Local WebGL2 Grading Parameters
  mode: 'palette', // 'palette' (Film Grade) | 'recolor' (SIGGRAPH Cluster Recolor) | 'reference' (3D Ref Match)
  intensity: 0.85,
  preserveLuminance: 0.72,
  saturation: 0.0,
  contrast: 0.08,
  skinProtect: 0.45,
  grain: 0.08,

  // AI Neural Recolor State
  providersMeta: {},
  aiConfig: {
    provider: 'agy',
    model: 'nano-banana-agy',
    keys: {}, // { fal: '...', openai: '...', openrouter: '...' }
  },
  aiResults: [], // [{ id, label, img, dataUrl, sourceFrameCanvas, provider, model }]
  activeAiResultId: null, // null = Live WebGL2 mode
  aiAbortController: null,

  showCompare: true,
  splitPos: 0.5,
  photoSplitMap: {},
  peekOriginal: false,

  activeCategory: 'All',
  searchQuery: '',
  savedPalettes: [],

  exportAborted: false,
  isExportingVideo: false,
};

// --- Utilities ---
function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function getImageDataSampled(source, maxDim = 180) {
  const sw = source.videoWidth || source.naturalWidth || source.width || 320;
  const sh = source.videoHeight || source.naturalHeight || source.height || 200;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * scale));
  const h = Math.max(16, Math.round(sh * scale));
  statsCanvas.width = w;
  statsCanvas.height = h;
  statsCtx.drawImage(source, 0, 0, w, h);
  return statsCtx.getImageData(0, 0, w, h);
}

function sourceToDataUrl(source, maxDim = 1280, mime = 'image/jpeg', quality = 0.92) {
  const sw = source.videoWidth || source.naturalWidth || source.width || 640;
  const sh = source.videoHeight || source.naturalHeight || source.height || 400;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  encodeCanvas.width = Math.max(32, Math.round(sw * scale));
  encodeCanvas.height = Math.max(32, Math.round(sh * scale));
  encodeCtx.drawImage(source, 0, 0, encodeCanvas.width, encodeCanvas.height);
  return encodeCanvas.toDataURL(mime, quality);
}

function recomputeSourceAnalysis() {
  if (!state.sourceElement) return;
  try {
    const data = getImageDataSampled(state.sourceElement, 180);
    state.sourceStats = computeOklabStats(data);
    state.sourceClusters = extractPaletteFromImageData(data, Math.max(5, state.palette.length));
    recomputeClusterMap();
    recomputeTransport();
  } catch (err) {
    console.warn('Could not analyze source media:', err);
  }
}

function recomputeClusterMap() {
  if (state.learnedAiVideoMap) {
    state.clusterMap = state.learnedAiVideoMap;
    return;
  }
  if (state.sourceClusters.length >= 2) {
    state.clusterMap = buildClusterColorMap(state.sourceClusters, state.palette);
  }
}

function recomputeTransport() {
  if (state.sourceStats && state.refStats) {
    state.transport = computeOptimalTransport3D(state.sourceStats, state.refStats);
    refModePill.disabled = false;
  } else {
    state.transport = null;
    refModePill.disabled = true;
    if (state.mode === 'reference') {
      state.mode = 'palette';
      syncModePills();
    }
  }
}

function updateAmbientAura() {
  const sorted = sortPaletteByLuminance(state.palette);
  const c1 = sorted[1] || sorted[0] || '#174957';
  const c2 = sorted[sorted.length - 2] || sorted[sorted.length - 1] || '#D18243';
  ambientAura.style.setProperty('--aura-1', `${c1}44`);
  ambientAura.style.setProperty('--aura-2', `${c2}33`);
}

function currentPhotoKey() {
  return state.activeBatchId || state.mediaName || 'default';
}

function restoreSplitForCurrentPhoto() {
  const key = currentPhotoKey();
  state.splitPos = typeof state.photoSplitMap[key] === 'number' ? state.photoSplitMap[key] : 0.5;
  if (compareLine) compareLine.style.left = `${state.splitPos * 100}%`;
}

function syncCompareOverlayBounds() {
  if (!state.showCompare) return;
  const stageRect = canvasStage.getBoundingClientRect();
  const canvasRect = glCanvas.getBoundingClientRect();
  if (canvasRect.width === 0 || canvasRect.height === 0) return;

  compareOverlay.style.left = `${canvasRect.left - stageRect.left}px`;
  compareOverlay.style.top = `${canvasRect.top - stageRect.top}px`;
  compareOverlay.style.width = `${canvasRect.width}px`;
  compareOverlay.style.height = `${canvasRect.height}px`;
  compareOverlay.style.right = 'auto';
  compareOverlay.style.bottom = 'auto';
  compareLine.style.left = `${state.splitPos * 100}%`;
}

function updateEngineBadge() {
  if (state.activeAiResultId) {
    const r = state.aiResults.find((x) => x.id === state.activeAiResultId);
    engineBadgePill.textContent = `✦ AI Neural · ${r?.provider || 'AI'}`;
    compareAfterLabel.textContent = 'AI Neural';
    return;
  }
  compareAfterLabel.textContent = 'Graded';
  if (state.learnedAiVideoMap && state.mode === 'recolor') {
    engineBadgePill.textContent = 'WebGL2 · Learned AI Video LUT';
  } else if (state.mode === 'reference') {
    engineBadgePill.textContent = 'WebGL2 · 3D Ref Match';
  } else if (state.mode === 'recolor') {
    engineBadgePill.textContent = 'WebGL2 · SIGGRAPH Cluster Recolor';
  } else {
    engineBadgePill.textContent = 'WebGL2 · Film Grade';
  }
}

// --- Rendering ---
function getRenderParams() {
  return {
    palette: state.palette,
    clusterMap: state.clusterMap,
    transport: state.transport,
    mode: state.mode,
    useAiResult: Boolean(state.activeAiResultId),
    intensity: state.intensity,
    preserveLuminance: state.preserveLuminance,
    saturation: state.saturation,
    contrast: state.contrast,
    skinProtect: state.skinProtect,
    grain: state.grain,
    showCompare: state.showCompare,
    splitPos: state.splitPos,
    peekOriginal: state.peekOriginal,
  };
}

function renderOnce() {
  if (!state.sourceElement) return;
  engine.render(getRenderParams());
  if (state.showCompare) {
    requestAnimationFrame(syncCompareOverlayBounds);
  }
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

function startLoop() {
  stopLoop();
  state.lastFrameTs = performance.now();
  state.fpsLastReport = state.lastFrameTs;
  state.fpsFrames = 0;

  const tick = (now) => {
    const dt = Math.min(0.1, (now - state.lastFrameTs) / 1000);
    state.lastFrameTs = now;

    if (state.mediaType === 'video-sim') {
      if (state.isPlaying && !state.activeAiResultId) {
        state.simTime = (state.simTime + dt) % state.simDuration;
        drawMotionReelFrame(motionCtx, motionCanvas.width, motionCanvas.height, state.simTime);
        engine.uploadSource(motionCanvas);
        updateVideoBarUI(state.simTime, state.simDuration);
      }
      engine.render(getRenderParams());
    } else if (state.mediaType === 'video') {
      if (hiddenVideo.readyState >= 2 && !state.activeAiResultId) {
        engine.uploadSource(hiddenVideo);
        updateVideoBarUI(hiddenVideo.currentTime, hiddenVideo.duration || 1);
      }
      engine.render(getRenderParams());
    }

    state.fpsFrames++;
    if (now - state.fpsLastReport >= 500) {
      const fps = Math.round((state.fpsFrames * 1000) / (now - state.fpsLastReport));
      fpsBadge.textContent = `${fps} FPS`;
      state.fpsFrames = 0;
      state.fpsLastReport = now;
    }

    if (state.mediaType === 'video' || state.mediaType === 'video-sim') {
      state.rafId = requestAnimationFrame(tick);
    }
  };

  state.rafId = requestAnimationFrame(tick);
}

function updateVideoBarUI(current, duration) {
  videoTimecode.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
  if (duration > 0) {
    videoScrub.value = String(Math.round((current / duration) * 1000));
  }
}

function syncPlayPauseIcons() {
  playIcon.classList.toggle('hidden', state.isPlaying);
  pauseIcon.classList.toggle('hidden', !state.isPlaying);
}

// --- AI Results & History Management ---
function resetAiResultsForNewMedia() {
  state.aiResults = [];
  state.activeAiResultId = null;
  state.learnedAiVideoMap = null;
  engine.uploadAiResult(null);
  renderAiHistory();
  updateEngineBadge();
}

function selectAiOutput(resultId) {
  state.activeAiResultId = resultId;
  if (resultId) {
    const entry = state.aiResults.find((r) => r.id === resultId);
    if (entry) {
      engine.uploadAiResult(entry.img);
      if (state.mediaType === 'video' || state.mediaType === 'video-sim') {
        state.isPlaying = false;
        if (state.mediaType === 'video') hiddenVideo.pause();
        syncPlayPauseIcons();
      }
    }
  } else {
    engine.uploadAiResult(null);
  }
  renderAiHistory();
  updateEngineBadge();
  renderOnce();
}

function renderAiHistory() {
  if (!state.aiResults.length) {
    neuralHistoryRow.classList.add('hidden');
    applyAiToVideoBtn.classList.add('hidden');
    return;
  }

  neuralHistoryRow.classList.remove('hidden');
  neuralHistoryPills.innerHTML = '';

  // Live WebGL pill
  const liveBtn = document.createElement('button');
  liveBtn.className = `history-pill ${state.activeAiResultId === null ? 'active' : ''}`;
  liveBtn.textContent = state.learnedAiVideoMap ? 'Live WebGL (AI LUT)' : 'Live WebGL2';
  liveBtn.addEventListener('click', () => selectAiOutput(null));
  neuralHistoryPills.appendChild(liveBtn);

  state.aiResults.forEach((entry, idx) => {
    const btn = document.createElement('button');
    btn.className = `history-pill ${state.activeAiResultId === entry.id ? 'active' : ''}`;
    btn.textContent = `✦ AI v${idx + 1}`;
    btn.title = `${entry.provider} (${entry.model})`;
    btn.addEventListener('click', () => selectAiOutput(entry.id));
    neuralHistoryPills.appendChild(btn);
  });

  // Show "Learn 60fps Video LUT" when viewing an AI result on a video!
  const isVideo = state.mediaType === 'video' || state.mediaType === 'video-sim';
  applyAiToVideoBtn.classList.toggle('hidden', !(isVideo && state.activeAiResultId));
}

// --- AI Neural Recolor API Call ---
async function fetchProviders() {
  try {
    const res = await fetch('/api/providers');
    if (!res.ok) return;
    const data = await res.json();
    state.providersMeta = data.providers || {};
  } catch {
    // Fallback metadata if opened without proxy
    state.providersMeta = {
      agy: {
        name: 'Antigravity Quota (Nano Banana · $0)',
        models: ['nano-banana-agy'],
        requiresApiKey: false,
        supportsReferenceImage: true,
        hasEnvKey: true,
        envVar: null,
      },
      fal: {
        name: 'Fal.ai (Flux Kontext)',
        models: ['fal-ai/flux-pro/kontext', 'fal-ai/flux-kontext/dev'],
        requiresApiKey: true,
        supportsReferenceImage: false,
        hasEnvKey: false,
        envVar: 'FAL_KEY',
      },
      openai: {
        name: 'OpenAI (gpt-image-1)',
        models: ['gpt-image-1'],
        requiresApiKey: true,
        supportsReferenceImage: true,
        hasEnvKey: false,
        envVar: 'OPENAI_API_KEY',
      },
      openrouter: {
        name: 'OpenRouter (Gemini Image)',
        models: ['google/gemini-2.5-flash-image-preview', 'google/gemini-2.5-flash-image'],
        requiresApiKey: true,
        supportsReferenceImage: true,
        hasEnvKey: false,
        envVar: 'OPENROUTER_API_KEY',
      },
    };
  }
  loadAiSettings();
  populateAiModal();
  updateAiStatusDot();
}

function loadAiSettings() {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const savedProv = parsed.provider && state.providersMeta[parsed.provider] ? parsed.provider : 'agy';
      state.aiConfig = {
        provider: savedProv,
        model: parsed.model || '',
        keys: parsed.keys || {},
      };
    }
  } catch {
    // ignore
  }
  if (!state.providersMeta[state.aiConfig.provider]) {
    state.aiConfig.provider = 'agy';
  }
  const meta = state.providersMeta[state.aiConfig.provider];
  if (meta && !meta.models.includes(state.aiConfig.model)) {
    state.aiConfig.model = meta.models[0];
  }
}

function saveAiSettingsToStorage() {
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(state.aiConfig));
  } catch {
    // ignore
  }
  updateAiStatusDot();
}

function hasActiveAiKey() {
  const p = state.aiConfig.provider;
  const meta = state.providersMeta[p];
  if (meta && meta.requiresApiKey === false) return Boolean(meta.hasEnvKey);
  return Boolean((state.aiConfig.keys[p] || '').trim() || meta?.hasEnvKey);
}

function updateAiStatusDot() {
  aiStatusDot.classList.toggle('ready', hasActiveAiKey());
}

function populateAiModal() {
  aiProviderSelect.innerHTML = '';
  for (const [key, meta] of Object.entries(state.providersMeta)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent =
      meta.requiresApiKey === false
        ? meta.name
        : meta.hasEnvKey
        ? `${meta.name} (env key ready)`
        : meta.name;
    aiProviderSelect.appendChild(opt);
  }
  aiProviderSelect.value = state.aiConfig.provider;
  syncAiModalProviderFields();
}

function syncAiModalProviderFields() {
  const p = aiProviderSelect.value;
  const meta = state.providersMeta[p];
  if (!meta) return;

  aiModelSelect.innerHTML = '';
  meta.models.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    aiModelSelect.appendChild(opt);
  });
  aiModelSelect.value = meta.models.includes(state.aiConfig.model) ? state.aiConfig.model : meta.models[0];

  const keyField = aiApiKeyInput.closest('.form-field');
  if (meta.requiresApiKey === false) {
    keyField.classList.add('hidden');
    clearAiKeyBtn.classList.add('hidden');
    aiProviderNote.textContent = meta.hasEnvKey
      ? 'Ready! Routes through your local `agy` CLI (Nano Banana image-generator) using your Antigravity subscription quota — $0 extra billing and no API key required.'
      : '`agy` CLI not detected on PATH. Install/authenticate `agy` or pick another provider.';
  } else {
    keyField.classList.remove('hidden');
    clearAiKeyBtn.classList.remove('hidden');
    aiApiKeyInput.value = state.aiConfig.keys[p] || '';
    aiKeyHint.textContent = meta.hasEnvKey
      ? `(server ${meta.envVar} detected — optional override)`
      : `(stored locally in browser, or set ${meta.envVar})`;
    aiProviderNote.textContent = meta.supportsReferenceImage
      ? 'Supports sending your Target Image + uploaded Reference Image + exact HEX palette + optional direction prompt together.'
      : 'Sends your Target Image + exact extracted HEX palette + optional direction prompt to Flux Kontext.';
  }
}

async function runNeuralRecolor() {
  if (!state.sourceElement) return;
  if (!hasActiveAiKey()) {
    populateAiModal();
    aiModalBackdrop.classList.remove('hidden');
    showToast('Add an API key (Gemini, Fal.ai, OpenAI, or OpenRouter) to run Neural Recolor');
    return;
  }

  const provider = state.aiConfig.provider;
  const model = state.aiConfig.model;
  const apiKey = (state.aiConfig.keys[provider] || '').trim();

  // Capture crisp source frame snapshot (especially important for videos so we can pair orig -> AI!)
  const snapshotCanvas = document.createElement('canvas');
  const sw = state.sourceElement.videoWidth || state.sourceElement.naturalWidth || state.sourceElement.width;
  const sh = state.sourceElement.videoHeight || state.sourceElement.naturalHeight || state.sourceElement.height;
  snapshotCanvas.width = sw;
  snapshotCanvas.height = sh;
  snapshotCanvas.getContext('2d').drawImage(state.sourceElement, 0, 0, sw, sh);

  const sourceDataUrl = sourceToDataUrl(snapshotCanvas, 1280, 'image/jpeg', 0.92);
  const refDataUrl = state.refCanvas ? sourceToDataUrl(state.refCanvas, 768, 'image/jpeg', 0.88) : null;

  const controller = new AbortController();
  state.aiAbortController = controller;

  neuralGenerateBtn.disabled = true;
  progressOverlay.classList.remove('hidden');
  progressBarTrack.classList.add('hidden');
  progressTitle.textContent = `Running ${state.providersMeta[provider]?.name || provider}…`;
  progressSubtitle.textContent = `Applying semantic color & lighting transfer (${state.lookName})`;

  try {
    const res = await fetch('/api/neural-recolor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        provider,
        model,
        apiKey,
        sourceImage: sourceDataUrl,
        referenceImage: refDataUrl,
        palette: state.palette,
        lookName: state.lookName,
        userPrompt: neuralPromptInput.value.trim(),
        intensity: state.intensity,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }

    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Failed to decode AI image response'));
      img.src = data.image;
    });

    const entry = {
      id: `ai-${Date.now()}`,
      img,
      dataUrl: data.image,
      sourceFrameCanvas: snapshotCanvas,
      provider: state.providersMeta[provider]?.name || provider,
      model: data.model || model,
    };
    state.aiResults.push(entry);
    selectAiOutput(entry.id);
    showToast(`Neural Recolor complete (v${state.aiResults.length})! Drag Split Compare to inspect.`);
  } catch (err) {
    if (err.name === 'AbortError') {
      showToast('Neural generation cancelled');
    } else {
      showToast(`AI Error: ${err.message}`);
      console.error(err);
    }
  } finally {
    state.aiAbortController = null;
    neuralGenerateBtn.disabled = false;
    progressOverlay.classList.add('hidden');
    progressBarTrack.classList.remove('hidden');
  }
}

function learnVideoLutFromActiveAi() {
  const entry = state.aiResults.find((r) => r.id === state.activeAiResultId);
  if (!entry || !entry.sourceFrameCanvas) return;

  // Sample both orig frame and AI frame at identical resolution
  const w = 180;
  const h = Math.max(60, Math.round((entry.sourceFrameCanvas.height / entry.sourceFrameCanvas.width) * w));

  const c1 = document.createElement('canvas');
  c1.width = w; c1.height = h;
  c1.getContext('2d').drawImage(entry.sourceFrameCanvas, 0, 0, w, h);
  const origData = c1.getContext('2d').getImageData(0, 0, w, h);

  const c2 = document.createElement('canvas');
  c2.width = w; c2.height = h;
  c2.getContext('2d').drawImage(entry.img, 0, 0, w, h);
  const aiData = c2.getContext('2d').getImageData(0, 0, w, h);

  const learned = fitColorMapFromPair(origData, aiData, 8);
  if (!learned) {
    showToast('Could not extract video LUT from AI frame');
    return;
  }

  state.learnedAiVideoMap = learned;
  state.clusterMap = learned;
  state.mode = 'recolor';
  syncModePills();
  selectAiOutput(null); // Switch back to live 60fps video using the learned AI color transform!

  if (state.mediaType === 'video') {
    hiddenVideo.play().catch(() => {});
    state.isPlaying = true;
  } else if (state.mediaType === 'video-sim') {
    state.isPlaying = true;
  }
  syncPlayPauseIcons();
  updateEngineBadge();
  showToast('Extracted 3D OKLAB transform from AI frame → playing live at 60 FPS across full video!');
}

// --- Media Loading ---
function loadSampleMedia(sampleId) {
  stopLoop();
  hiddenVideo.pause();
  hiddenVideo.removeAttribute('src');
  resetAiResultsForNewMedia();

  const meta = SAMPLE_MEDIA.find((s) => s.id === sampleId) || SAMPLE_MEDIA[0];
  state.mediaName = meta.name;
  restoreSplitForCurrentPhoto();
  state.naturalWidth = meta.width;
  state.naturalHeight = meta.height;

  if (meta.type === 'video-sim') {
    state.mediaType = 'video-sim';
    state.simDuration = meta.duration || 12;
    state.simTime = 0;
    state.isPlaying = true;

    motionCanvas.width = meta.width;
    motionCanvas.height = meta.height;
    drawMotionReelFrame(motionCtx, meta.width, meta.height, 0);

    state.sourceElement = motionCanvas;
    engine.resize(meta.width, meta.height, 1280);
    engine.uploadSource(motionCanvas);
    recomputeSourceAnalysis();

    videoBar.classList.remove('hidden');
    exportMediaLabel.textContent = 'Export Video';
    mediaInfoPill.textContent = `${meta.width} × ${meta.height} · LIVE VIDEO`;
    syncPlayPauseIcons();
    startLoop();
  } else {
    state.mediaType = 'image';
    state.isPlaying = false;
    const sampleCanvas = renderSampleImage(sampleId);
    state.sourceElement = sampleCanvas;

    engine.resize(meta.width, meta.height, 1920);
    engine.uploadSource(sampleCanvas);
    recomputeSourceAnalysis();

    videoBar.classList.add('hidden');
    exportMediaLabel.textContent = 'Export Image';
    mediaInfoPill.textContent = `${meta.width} × ${meta.height} · PHOTO`;
    renderOnce();
  }
}

function loadImageElement(img, name) {
  stopLoop();
  hiddenVideo.pause();
  resetAiResultsForNewMedia();

  state.mediaType = 'image';
  state.isPlaying = false;
  state.mediaName = name || 'Uploaded Image';
  restoreSplitForCurrentPhoto();
  state.sourceElement = img;
  state.naturalWidth = img.naturalWidth || img.width;
  state.naturalHeight = img.naturalHeight || img.height;

  engine.resize(state.naturalWidth, state.naturalHeight, 1920);
  engine.uploadSource(img);
  recomputeSourceAnalysis();

  videoBar.classList.add('hidden');
  exportMediaLabel.textContent = 'Export Image';
  mediaInfoPill.textContent = `${state.naturalWidth} × ${state.naturalHeight} · IMAGE`;
  renderOnce();
}

function loadVideoFile(file) {
  stopLoop();
  resetAiResultsForNewMedia();
  const url = URL.createObjectURL(file);
  hiddenVideo.src = url;
  hiddenVideo.loop = true;
  hiddenVideo.muted = true;

  hiddenVideo.onloadedmetadata = () => {
    state.mediaType = 'video';
    state.mediaName = file.name.replace(/\.[^.]+$/, '');
    state.sourceElement = hiddenVideo;
    state.naturalWidth = hiddenVideo.videoWidth || 1280;
    state.naturalHeight = hiddenVideo.videoHeight || 720;

    engine.resize(state.naturalWidth, state.naturalHeight, 1440);
    videoBar.classList.remove('hidden');
    exportMediaLabel.textContent = 'Export Video';
    mediaInfoPill.textContent = `${state.naturalWidth} × ${state.naturalHeight} · VIDEO`;

    hiddenVideo.play().then(() => {
      state.isPlaying = true;
      syncPlayPauseIcons();
      setTimeout(() => recomputeSourceAnalysis(), 180);
      startLoop();
      showToast(`Loaded video: ${file.name}`);
    }).catch(() => {
      state.isPlaying = false;
      syncPlayPauseIcons();
      startLoop();
    });
  };
}

const VIDEO_EXT_RE = /\.(mp4|m4v|mov|webm|mkv|avi|3gp|ogv)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|svg|heic|heif|jfif)$/i;

function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name || '');
}

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  if (IMAGE_EXT_RE.test(file.name || '')) return true;
  // Android file pickers sometimes return empty MIME & extensionless content URI names — assume image if not video
  if (!file.type && !isVideoFile(file)) return true;
  return false;
}

/**
 * Robustly decode an uploaded photo File into an EXIF-oriented, GPU-safe HTMLCanvasElement.
 * Works reliably on Android Chrome/Samsung Internet even with huge 12MP-50MP camera photos
 * and content:// files with empty file.type!
 */
async function decodeImageFileToCanvas(file, maxDim = 2400) {
  // Path A: createImageBitmap (best EXIF orientation + memory efficiency on mobile)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
      bitmap.close?.();
      return { canvas, origWidth: bitmap.width, origHeight: bitmap.height };
    } catch {
      // Fall through to FileReader + Image
    }
  }

  // Path B: FileReader Data URL -> HTMLImageElement (more reliable than blob URL on some Android WebViews)
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format (e.g. HEIC/RAW not supported by browser)'));
    el.src = dataUrl;
  });

  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  return { canvas, origWidth: nw, origHeight: nh };
}

async function handleUploadedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const videoFile = files.find(isVideoFile);
  const imageFiles = files.filter(isImageFile);

  if (videoFile && imageFiles.length === 0) {
    loadVideoFile(videoFile);
    return;
  }

  if (imageFiles.length === 0) {
    showToast(`Unsupported file type: ${files[0].name || files[0].type || 'unknown'}`);
    return;
  }

  if (imageFiles.length === 1 && state.batchItems.length === 0) {
    const file = imageFiles[0];
    try {
      const { canvas } = await decodeImageFileToCanvas(file, 2400);
      loadImageElement(canvas, (file.name || 'Uploaded Photo').replace(/\.[^.]+$/, ''));
      showToast(`Loaded ${file.name || 'photo'} (${canvas.width}×${canvas.height})`);
    } catch (err) {
      console.error('Image upload error:', err);
      showToast(`Failed to load photo: ${err.message}`);
    }
    return;
  }

  let loadedCount = 0;
  for (const file of imageFiles) {
    try {
      const { canvas } = await decodeImageFileToCanvas(file, 2048);
      const item = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: (file.name || 'Photo').replace(/\.[^.]+$/, ''),
        img: canvas,
        thumbUrl: canvas.toDataURL('image/jpeg', 0.65),
        width: canvas.width,
        height: canvas.height,
      };
      state.batchItems.push(item);
      loadedCount++;
      if (loadedCount === 1 && !state.activeBatchId) selectBatchItem(item.id);
      renderBatchStrip();
    } catch (err) {
      console.error('Batch image error:', err);
      showToast(`Skipped ${file.name || 'file'}: ${err.message}`);
    }
  }
  if (loadedCount > 0) {
    showToast(`Added ${loadedCount} photo(s) to Campaign Batch`);
  }
}

function selectBatchItem(id) {
  const item = state.batchItems.find((b) => b.id === id);
  if (!item) return;
  state.activeBatchId = id;
  loadImageElement(item.img, item.name);
  renderBatchStrip();
}

function renderBatchStrip() {
  if (state.batchItems.length === 0) {
    campaignDock.classList.add('hidden');
    return;
  }
  campaignDock.classList.remove('hidden');
  campaignCountLabel.textContent = `${state.batchItems.length} assets · Same palette applied consistently`;
  campaignStrip.innerHTML = '';

  state.batchItems.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = `batch-item ${item.id === state.activeBatchId ? 'active' : ''}`;
    btn.title = item.name;
    btn.innerHTML = `<img src="${item.thumbUrl}" alt="${item.name}" />`;
    btn.addEventListener('click', () => selectBatchItem(item.id));
    campaignStrip.appendChild(btn);
  });
}

// --- Reference Image Processing ---
function applyReferenceCanvas(refCanvas, name) {
  state.refCanvas = refCanvas;
  state.refName = name || 'Reference Image';
  refThumbImg.src = refCanvas.toDataURL('image/jpeg', 0.85);
  refEmptyState.classList.add('hidden');
  refPreviewState.classList.remove('hidden');

  extractReferenceAndApply(true);
}

function extractReferenceAndApply(autoSwitchMode = false) {
  if (!state.refCanvas) return;
  state.learnedAiVideoMap = null;
  if (state.activeAiResultId) selectAiOutput(null);

  const refData = getImageDataSampled(state.refCanvas, 200);
  const extracted = extractPaletteFromImageData(refData, state.extractCount);
  state.refExtracted = extracted;
  state.refStats = computeOklabStats(refData);
  recomputeTransport();

  state.activePresetId = null;
  state.palette = extracted.map((e) => e.hex);
  state.lookName = `Ref: ${state.refName}`;
  state.paletteSource = `Extracted from ${state.refName} (${extracted.length} HEX colors)`;
  recomputeClusterMap();

  if (autoSwitchMode && state.transport) {
    state.mode = 'reference';
    syncModePills();
  }

  renderExtractedList();
  renderActiveSwatches();
  renderPresetGrid();
  updateLookIndicators();
  updateEngineBadge();
  renderOnce();
}

function renderExtractedList() {
  if (!state.refExtracted.length) {
    extractedList.classList.add('hidden');
    return;
  }
  extractedList.classList.remove('hidden');
  extractedList.innerHTML = '';

  state.refExtracted.forEach((entry) => {
    const pct = Math.max(1, Math.round(entry.weight * 100));
    const row = document.createElement('div');
    row.className = 'extracted-item';
    row.innerHTML = `
      <span class="extracted-dot" style="background:${entry.hex}"></span>
      <span class="extracted-hex">${entry.hex}</span>
      <div class="extracted-bar-track">
        <div class="extracted-bar-fill" style="width:${pct}%;background:${entry.hex}"></div>
      </div>
      <span class="extracted-pct">${pct}%</span>
    `;
    row.addEventListener('click', () => {
      navigator.clipboard?.writeText(entry.hex);
      showToast(`Copied ${entry.hex}`);
    });
    extractedList.appendChild(row);
  });
}

async function loadReferenceFile(file) {
  if (!file || !isImageFile(file)) {
    showToast('Please choose an image file for the Color Reference');
    return;
  }
  try {
    const { canvas } = await decodeImageFileToCanvas(file, 640);
    applyReferenceCanvas(canvas, (file.name || 'Reference').replace(/\.[^.]+$/, ''));
    showToast(`Extracted palette & 3D color profile from ${file.name || 'reference'}`);
  } catch (err) {
    console.error('Reference upload error:', err);
    showToast(`Failed to load reference: ${err.message}`);
  }
}

function clearReference() {
  state.refCanvas = null;
  state.refName = null;
  state.refStats = null;
  state.refExtracted = [];
  recomputeTransport();
  refPreviewState.classList.add('hidden');
  refEmptyState.classList.remove('hidden');
  extractedList.classList.add('hidden');
  updateEngineBadge();
  renderOnce();
}

// --- Presets UI ---
function renderCategoryPills() {
  categoryPills.innerHTML = '';
  PRESET_CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.className = `cat-pill ${cat === state.activeCategory ? 'active' : ''}`;
    btn.textContent = cat === 'All' ? `All (${SOME_PRESETS.length})` : cat;
    btn.addEventListener('click', () => {
      state.activeCategory = cat;
      renderCategoryPills();
      renderPresetGrid();
    });
    categoryPills.appendChild(btn);
  });
}

function renderPresetGrid() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = SOME_PRESETS.filter((p) => {
    const matchCat = state.activeCategory === 'All' || p.category === state.activeCategory;
    const matchQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.tagline.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  presetGrid.innerHTML = '';
  if (!filtered.length) {
    presetGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No presets match "${state.searchQuery}"</div>`;
    return;
  }

  filtered.forEach((preset) => {
    const card = document.createElement('button');
    card.className = `preset-card ${preset.id === state.activePresetId ? 'active' : ''}`;
    card.title = preset.tagline;
    const bars = preset.colors.map((c) => `<span style="background:${c}"></span>`).join('');
    card.innerHTML = `
      <div class="preset-bar">${bars}</div>
      <div class="preset-meta">
        <span class="preset-name">${preset.name}</span>
        <span class="preset-cat">${preset.category}</span>
      </div>
    `;
    card.addEventListener('click', () => applyPreset(preset));
    presetGrid.appendChild(card);
  });
}

function applyPreset(preset) {
  state.learnedAiVideoMap = null;
  if (state.activeAiResultId) selectAiOutput(null);

  state.activePresetId = preset.id;
  state.lookName = preset.name;
  state.paletteSource = `Preset · ${preset.category} · ${preset.tagline}`;
  state.palette = [...preset.colors];
  recomputeClusterMap();

  if (state.mode === 'reference') {
    state.mode = 'palette';
    syncModePills();
  }

  renderPresetGrid();
  renderActiveSwatches();
  updateLookIndicators();
  updateEngineBadge();
  renderOnce();
}

// --- Active Swatches Dock ---
const ROLE_LABELS = ['Deep Shadow', 'Shadow', 'Low Mid', 'Midtone', 'High Mid', 'Highlight', 'Specular', 'Accent'];

function renderActiveSwatches() {
  const sorted = sortPaletteByLuminance(state.palette);
  state.palette = sorted;
  activeSwatchStrip.innerHTML = '';

  sorted.forEach((hex, idx) => {
    const role =
      sorted.length <= 5
        ? ['Shadow', 'Dark Mid', 'Midtone', 'Warm High', 'Highlight'][idx] || 'Tone'
        : ROLE_LABELS[idx] || `Stop ${idx + 1}`;

    const chip = document.createElement('div');
    chip.className = 'swatch-chip';
    chip.innerHTML = `
      <div class="swatch-color-wrap" style="background:${hex}">
        <input type="color" value="${hex}" aria-label="Edit swatch ${hex}" />
      </div>
      <div class="swatch-info">
        <button class="swatch-hex" title="Click to copy HEX">${hex}</button>
        <span class="swatch-role">${role}</span>
      </div>
      ${sorted.length > 2 ? `<button class="swatch-remove" title="Remove swatch">×</button>` : ''}
    `;

    const colorInput = chip.querySelector('input[type="color"]');
    colorInput.addEventListener('input', (e) => {
      const nextHex = e.target.value.toUpperCase();
      state.palette[idx] = nextHex;
      state.activePresetId = null;
      state.learnedAiVideoMap = null;
      if (state.activeAiResultId) selectAiOutput(null);
      state.paletteSource = 'Custom Edited Palette';
      chip.querySelector('.swatch-color-wrap').style.background = nextHex;
      chip.querySelector('.swatch-hex').textContent = nextHex;
      if (state.mode === 'reference') {
        state.mode = 'palette';
        syncModePills();
      }
      recomputeClusterMap();
      updateLookIndicators();
      updateEngineBadge();
      renderOnce();
    });

    colorInput.addEventListener('change', () => {
      renderActiveSwatches();
      renderPresetGrid();
    });

    chip.querySelector('.swatch-hex').addEventListener('click', () => {
      navigator.clipboard?.writeText(hex);
      showToast(`Copied ${hex}`);
    });

    const removeBtn = chip.querySelector('.swatch-remove');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        if (state.palette.length <= 2) return;
        state.palette.splice(idx, 1);
        state.activePresetId = null;
        state.learnedAiVideoMap = null;
        recomputeClusterMap();
        renderActiveSwatches();
        renderPresetGrid();
        updateLookIndicators();
        renderOnce();
      });
    }

    activeSwatchStrip.appendChild(chip);
  });

  updateAmbientAura();
}

function updateLookIndicators() {
  activeLookPill.textContent = state.lookName;
  paletteSourceLabel.textContent = state.paletteSource;
  updateAmbientAura();
}

// --- Saved Palettes ---
function loadSavedPalettes() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state.savedPalettes = raw ? JSON.parse(raw) : [];
  } catch {
    state.savedPalettes = [];
  }
  renderSavedPalettes();
}

function persistSavedPalettes() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.savedPalettes));
  } catch {
    // ignore
  }
  renderSavedPalettes();
}

function saveCurrentPalette() {
  const defaultName =
    state.lookName.startsWith('Ref:') || state.lookName === 'Custom Look'
      ? `My Palette ${state.savedPalettes.length + 1}`
      : `${state.lookName} Copy`;
  const name = window.prompt('Name this reusable color palette:', defaultName);
  if (!name || !name.trim()) return;

  state.savedPalettes.unshift({
    id: `saved-${Date.now()}`,
    name: name.trim(),
    colors: [...state.palette],
    createdAt: new Date().toISOString(),
  });
  persistSavedPalettes();
  showToast(`Saved "${name.trim()}" to reusable palettes`);
}

function renderSavedPalettes() {
  savedTabCount.textContent = String(state.savedPalettes.length);
  savedPaletteList.innerHTML = '';

  if (!state.savedPalettes.length) {
    savedPaletteList.innerHTML = `
      <div class="empty-state">
        No saved palettes yet.<br/>Click <strong>Save Palette</strong> below the canvas to reuse a look across campaigns.
      </div>
    `;
    return;
  }

  state.savedPalettes.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'saved-card';
    const bars = item.colors.map((c) => `<span style="background:${c}"></span>`).join('');
    card.innerHTML = `
      <div class="saved-card-top">
        <span class="saved-card-name">${item.name}</span>
        <div class="saved-card-actions">
          <button class="btn btn-xs btn-ghost" data-action="copy">HEX</button>
          <button class="btn btn-xs btn-ghost" data-action="delete">Delete</button>
        </div>
      </div>
      <div class="preset-bar">${bars}</div>
    `;

    card.addEventListener('click', (e) => {
      const action = e.target?.dataset?.action;
      if (action === 'copy') {
        e.stopPropagation();
        navigator.clipboard?.writeText(item.colors.join(', '));
        showToast('Copied palette HEX codes');
        return;
      }
      if (action === 'delete') {
        e.stopPropagation();
        state.savedPalettes = state.savedPalettes.filter((p) => p.id !== item.id);
        persistSavedPalettes();
        showToast(`Deleted "${item.name}"`);
        return;
      }
      state.learnedAiVideoMap = null;
      if (state.activeAiResultId) selectAiOutput(null);
      state.activePresetId = null;
      state.lookName = item.name;
      state.paletteSource = 'Saved Brand Palette';
      state.palette = [...item.colors];
      recomputeClusterMap();
      if (state.mode === 'reference') {
        state.mode = 'palette';
        syncModePills();
      }
      renderActiveSwatches();
      renderPresetGrid();
      updateLookIndicators();
      updateEngineBadge();
      renderOnce();
      showToast(`Applied "${item.name}"`);
    });

    savedPaletteList.appendChild(card);
  });
}

function renderSampleReferenceGrid() {
  sampleRefGrid.innerHTML = '';
  SAMPLE_REFERENCES.forEach((ref) => {
    const c = renderSampleReference(ref.id);
    const dataUrl = c.toDataURL('image/png');
    const btn = document.createElement('button');
    btn.className = 'sample-ref-card';
    btn.innerHTML = `
      <img src="${dataUrl}" alt="${ref.name}" />
      <span>${ref.name}</span>
    `;
    btn.addEventListener('click', () => {
      applyReferenceCanvas(c, ref.name);
      showToast(`Matched reference: ${ref.name}`);
    });
    sampleRefGrid.appendChild(btn);
  });
}

// --- Grade Controls Sync ---
function syncModePills() {
  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
}

function bindSlider(id, key, scale = 0.01, suffix = '%') {
  const input = $(`ctrl-${id}`);
  const valEl = $(`val-${id}`);
  input.addEventListener('input', () => {
    const raw = Number(input.value);
    state[key] = raw * scale;
    const prefix = raw > 0 && Number(input.min) < 0 ? '+' : '';
    valEl.textContent = `${prefix}${raw}${suffix}`;
    renderOnce();
  });
}

function resetControls() {
  const defaults = {
    intensity: 85,
    preserveLum: 72,
    saturation: 0,
    contrast: 8,
    skinProtect: 45,
    grain: 8,
  };
  state.intensity = 0.85;
  state.preserveLuminance = 0.72;
  state.saturation = 0;
  state.contrast = 0.08;
  state.skinProtect = 0.45;
  state.grain = 0.08;

  Object.entries(defaults).forEach(([id, v]) => {
    $(`ctrl-${id}`).value = String(v);
    const prefix = v > 0 && Number($(`ctrl-${id}`).min) < 0 ? '+' : '';
    $(`val-${id}`).textContent = `${prefix}${v}%`;
  });
  renderOnce();
}

// --- Exports ---
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function exportCurrentImage() {
  if (!state.sourceElement) return;
  const activeAi = state.activeAiResultId
    ? state.aiResults.find((r) => r.id === state.activeAiResultId)?.img
    : null;
  const safeName = `${state.mediaName}-${state.lookName}${activeAi ? '-ai' : ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  const blob = await SomeEngine.renderOffscreenBlob(
    state.sourceElement,
    state.naturalWidth,
    state.naturalHeight,
    getRenderParams(),
    'image/png',
    0.96,
    activeAi
  );
  if (blob) {
    triggerDownload(blob, `${safeName}.png`);
    showToast(`Exported ${state.naturalWidth}×${state.naturalHeight} PNG`);
  }
}

async function exportCurrentVideo() {
  if (state.isExportingVideo) return;
  if (state.activeAiResultId) {
    // If user is currently looking at a static AI keyframe on a video, export that frame OR prompt them
    await exportCurrentImage();
    return;
  }
  if (typeof MediaRecorder === 'undefined' || !glCanvas.captureStream) {
    showToast('Video recording is not supported in this browser — exporting PNG frame instead.');
    await exportCurrentImage();
    return;
  }

  state.isExportingVideo = true;
  state.exportAborted = false;

  const prevCompare = state.showCompare;
  const prevPeek = state.peekOriginal;
  state.showCompare = false;
  state.peekOriginal = false;
  compareOverlay.classList.add('hidden');

  progressOverlay.classList.remove('hidden');
  progressBarTrack.classList.remove('hidden');
  progressTitle.textContent = 'Exporting Graded Video…';
  progressSubtitle.textContent = 'Capturing real-time WebGL2 frames';
  progressBarFill.style.width = '0%';

  const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const stream = glCanvas.captureStream(30);
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : undefined);
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const durationSec = state.mediaType === 'video' ? Math.min(hiddenVideo.duration || 10, 60) : 6;
  const prevLoop = hiddenVideo.loop;
  if (state.mediaType === 'video') {
    hiddenVideo.loop = false;
    hiddenVideo.currentTime = 0;
    await hiddenVideo.play();
    state.isPlaying = true;
  } else {
    state.simTime = 0;
    state.isPlaying = true;
  }
  syncPlayPauseIcons();

  const startMs = performance.now();
  recorder.start(200);

  await new Promise((resolve) => {
    const check = () => {
      const elapsed =
        state.mediaType === 'video' ? hiddenVideo.currentTime : (performance.now() - startMs) / 1000;
      progressBarFill.style.width = `${Math.min(100, Math.round((elapsed / durationSec) * 100))}%`;

      if (state.exportAborted || elapsed >= durationSec || (state.mediaType === 'video' && hiddenVideo.ended)) {
        resolve();
        return;
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });

  await new Promise((resolve) => {
    recorder.onstop = resolve;
    if (recorder.state !== 'inactive') recorder.stop();
    else resolve();
  });

  if (state.mediaType === 'video') {
    hiddenVideo.loop = prevLoop;
    hiddenVideo.play().catch(() => {});
  }

  state.showCompare = prevCompare;
  state.peekOriginal = prevPeek;
  if (prevCompare) {
    compareOverlay.classList.remove('hidden');
    syncCompareOverlayBounds();
  }
  progressOverlay.classList.add('hidden');
  state.isExportingVideo = false;

  if (!state.exportAborted && chunks.length) {
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
    const safeName = `${state.mediaName}-${state.lookName}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerDownload(blob, `${safeName}.${ext}`);
    showToast(`Exported graded video (.${ext})`);
  } else if (state.exportAborted) {
    showToast('Video export cancelled');
  }
}

async function exportBatchAll() {
  if (!state.batchItems.length) return;
  showToast(`Exporting ${state.batchItems.length} consistently graded images…`);
  for (const item of state.batchItems) {
    const blob = await SomeEngine.renderOffscreenBlob(
      item.img,
      item.width,
      item.height,
      { ...getRenderParams(), useAiResult: false },
      'image/png',
      0.95
    );
    if (blob) {
      const safeName = `${item.name}-${state.lookName}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(blob, `${safeName}.png`);
    }
    await new Promise((r) => setTimeout(r, 180));
  }
  showToast(`Exported all ${state.batchItems.length} campaign assets`);
}

function exportCubeLutFile() {
  const sortedHex = sortPaletteByLuminance(state.palette);
  const cfg = {
    ...getRenderParams(),
    paletteLabs: sortedHex.map(hexToOklab),
  };
  const lutText = generateCubeLUT(cfg, `Some - ${state.lookName}`, 33);
  const blob = new Blob([lutText], { type: 'text/plain;charset=utf-8' });
  const safeName = state.lookName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerDownload(blob, `some-${safeName}-33.cube`);
  showToast(`Exported 33³ .cube 3D LUT for Premiere / DaVinci / FCP`);
}

// --- Event Wiring ---
function setupEvents() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      document.querySelectorAll('.tab-panel').forEach((p) => {
        p.classList.toggle('active', p.id === `tab-${target}`);
      });
    });
  });

  // Upload & Samples
  uploadMediaBtn.addEventListener('click', () => {
    mediaFileInput.value = '';
    mediaFileInput.click();
  });
  mediaFileInput.addEventListener('change', (e) => {
    handleUploadedFiles(e.target.files);
    e.target.value = '';
  });

  sampleSelect.addEventListener('change', (e) => {
    state.activeBatchId = null;
    loadSampleMedia(e.target.value);
  });

  // Drag & Drop
  let dragDepth = 0;
  dropZone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  });
  dropZone.addEventListener('dragover', (e) => e.preventDefault());
  dropZone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.add('hidden');
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.add('hidden');
    handleUploadedFiles(e.dataTransfer.files);
  });

  // View Comparison
  viewGradedBtn.addEventListener('click', () => {
    state.showCompare = false;
    viewGradedBtn.classList.add('active');
    viewCompareBtn.classList.remove('active');
    compareOverlay.classList.add('hidden');
    renderOnce();
  });

  viewCompareBtn.addEventListener('click', () => {
    state.showCompare = true;
    viewCompareBtn.classList.add('active');
    viewGradedBtn.classList.remove('active');
    compareOverlay.classList.remove('hidden');
    syncCompareOverlayBounds();
    renderOnce();
  });

  const setPeek = (active) => {
    if (state.peekOriginal === active) return;
    state.peekOriginal = active;
    peekOriginalBtn.classList.toggle('active', active);
    renderOnce();
  };
  peekOriginalBtn.addEventListener('pointerdown', () => setPeek(true));
  window.addEventListener('pointerup', () => setPeek(false));
  // Koma Loupe Mat toggle (Washi Paper vs Dark Ink mat, shortcut: B)
  const applyLoupeMat = (dark) => {
    dropZone.classList.toggle('dark-loupe', dark);
    if (loupeMatBtn) {
      loupeMatBtn.classList.toggle('active', dark);
      loupeMatBtn.setAttribute('aria-pressed', String(dark));
    }
    if (loupeMatLabel) {
      loupeMatLabel.textContent = dark ? 'Ink Loupe' : 'Paper';
    }
    try {
      localStorage.setItem('some_dark_loupe', dark ? '1' : '0');
    } catch { /* ignore */ }
  };

  let darkLoupe = false;
  try {
    darkLoupe = localStorage.getItem('some_dark_loupe') === '1';
  } catch { /* ignore */ }
  applyLoupeMat(darkLoupe);

  if (loupeMatBtn) {
    loupeMatBtn.addEventListener('click', () => {
      darkLoupe = !darkLoupe;
      applyLoupeMat(darkLoupe);
    });
  }

  // App-wide Light / Dark Mode toggle (shortcut: T)
  const applyTheme = (isDark) => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    if (themeToggleBtn) {
      themeToggleBtn.classList.toggle('active', isDark);
      themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    }
    if (themeToggleIcon) themeToggleIcon.textContent = isDark ? '☀' : '☾';
    if (themeToggleLabel) themeToggleLabel.textContent = isDark ? 'Light' : 'Dark';
    try {
      localStorage.setItem('some_theme', isDark ? 'dark' : 'light');
    } catch { /* ignore */ }
  };

  let isDarkTheme = false;
  try {
    const savedTheme = localStorage.getItem('some_theme');
    isDarkTheme = savedTheme
      ? savedTheme === 'dark'
      : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch { /* ignore */ }
  applyTheme(isDarkTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      isDarkTheme = !isDarkTheme;
      applyTheme(isDarkTheme);
      showToast(isDarkTheme ? 'Sumi Dark Mode (T)' : 'Washi Light Mode (T)');
    });
  }

  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      setPeek(true);
    } else if (e.key === 'b' || e.key === 'B') {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      darkLoupe = !darkLoupe;
      applyLoupeMat(darkLoupe);
      showToast(darkLoupe ? 'Dark Ink Loupe (B)' : 'Washi Paper Loupe (B)');
    } else if (e.key === 't' || e.key === 'T') {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      isDarkTheme = !isDarkTheme;
      applyTheme(isDarkTheme);
      showToast(isDarkTheme ? 'Sumi Dark Mode (T)' : 'Washi Light Mode (T)');
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') setPeek(false);
  });

  let draggingSplit = false;
  const updateSplitFromClientX = (clientX) => {
    const rect = glCanvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    state.splitPos = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    state.photoSplitMap[currentPhotoKey()] = state.splitPos;
    compareLine.style.left = `${state.splitPos * 100}%`;
    renderOnce();
  };
  compareOverlay.addEventListener('pointerdown', (e) => {
    if (!state.showCompare) return;
    draggingSplit = true;
    compareOverlay.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  });
  compareOverlay.addEventListener('pointermove', (e) => {
    if (draggingSplit) updateSplitFromClientX(e.clientX);
  });
  const endSplitDrag = () => {
    draggingSplit = false;
  };
  compareOverlay.addEventListener('pointerup', endSplitDrag);
  compareOverlay.addEventListener('pointercancel', endSplitDrag);
  window.addEventListener('resize', syncCompareOverlayBounds);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => syncCompareOverlayBounds()).observe(glCanvas);
  }

  // AI Neural Recolor & Settings Modal
  neuralGenerateBtn.addEventListener('click', runNeuralRecolor);
  neuralPromptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runNeuralRecolor();
    }
  });
  applyAiToVideoBtn.addEventListener('click', learnVideoLutFromActiveAi);

  aiSettingsBtn.addEventListener('click', () => {
    populateAiModal();
    aiModalBackdrop.classList.remove('hidden');
  });
  closeAiModalBtn.addEventListener('click', () => aiModalBackdrop.classList.add('hidden'));
  aiModalBackdrop.addEventListener('click', (e) => {
    if (e.target === aiModalBackdrop) aiModalBackdrop.classList.add('hidden');
  });

  aiProviderSelect.addEventListener('change', () => {
    state.aiConfig.provider = aiProviderSelect.value;
    syncAiModalProviderFields();
  });

  saveAiSettingsBtn.addEventListener('click', () => {
    const p = aiProviderSelect.value;
    state.aiConfig.provider = p;
    state.aiConfig.model = aiModelSelect.value;
    state.aiConfig.keys[p] = aiApiKeyInput.value.trim();
    saveAiSettingsToStorage();
    aiModalBackdrop.classList.add('hidden');
    showToast(`Saved AI settings (${state.providersMeta[p]?.name || p})`);
  });

  clearAiKeyBtn.addEventListener('click', () => {
    const p = aiProviderSelect.value;
    delete state.aiConfig.keys[p];
    aiApiKeyInput.value = '';
    saveAiSettingsToStorage();
    showToast('Cleared saved API key');
  });

  // Cancel button handles both AI request abort and video export abort
  cancelExportBtn.addEventListener('click', () => {
    if (state.aiAbortController) {
      state.aiAbortController.abort();
    }
    state.exportAborted = true;
  });

  // Randomize / Exports / Batch
  randomizeBtn.addEventListener('click', () => {
    const pick = SOME_PRESETS[Math.floor(Math.random() * SOME_PRESETS.length)];
    applyPreset(pick);
    showToast(`Applied "${pick.name}"`);
  });

  exportMediaBtn.addEventListener('click', () => {
    if (state.mediaType === 'image') exportCurrentImage();
    else exportCurrentVideo();
  });
  exportLutBtn.addEventListener('click', exportCubeLutFile);
  exportBatchBtn.addEventListener('click', exportBatchAll);
  clearBatchBtn.addEventListener('click', () => {
    state.batchItems = [];
    state.activeBatchId = null;
    renderBatchStrip();
  });

  // Video Transport
  playPauseBtn.addEventListener('click', () => {
    if (state.activeAiResultId) selectAiOutput(null);
    if (state.mediaType === 'video') {
      if (hiddenVideo.paused) {
        hiddenVideo.play();
        state.isPlaying = true;
      } else {
        hiddenVideo.pause();
        state.isPlaying = false;
      }
    } else if (state.mediaType === 'video-sim') {
      state.isPlaying = !state.isPlaying;
    }
    syncPlayPauseIcons();
  });

  videoScrub.addEventListener('input', (e) => {
    if (state.activeAiResultId) selectAiOutput(null);
    const frac = Number(e.target.value) / 1000;
    if (state.mediaType === 'video' && hiddenVideo.duration) {
      hiddenVideo.currentTime = frac * hiddenVideo.duration;
    } else if (state.mediaType === 'video-sim') {
      state.simTime = frac * state.simDuration;
      drawMotionReelFrame(motionCtx, motionCanvas.width, motionCanvas.height, state.simTime);
      engine.uploadSource(motionCanvas);
      renderOnce();
    }
  });

  muteBtn.addEventListener('click', () => {
    hiddenVideo.muted = !hiddenVideo.muted;
    muteBtn.style.opacity = hiddenVideo.muted ? '0.55' : '1';
    showToast(hiddenVideo.muted ? 'Audio muted' : 'Audio unmuted');
  });

  // Search & Reference
  presetSearch.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderPresetGrid();
  });

  browseRefBtn.addEventListener('click', () => refFileInput.click());
  changeRefBtn.addEventListener('click', () => refFileInput.click());
  clearRefBtn.addEventListener('click', clearReference);
  refFileInput.addEventListener('change', (e) => {
    if (e.target.files?.[0]) loadReferenceFile(e.target.files[0]);
    e.target.value = '';
  });

  refDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    refDropZone.classList.add('drag-over');
  });
  refDropZone.addEventListener('dragleave', () => refDropZone.classList.remove('drag-over'));
  refDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    refDropZone.classList.remove('drag-over');
    if (e.dataTransfer.files?.[0]) loadReferenceFile(e.dataTransfer.files[0]);
  });

  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if ($('tab-reference').classList.contains('active')) loadReferenceFile(file);
        else handleUploadedFiles([file]);
        break;
      }
    }
  });

  extractCountRange.addEventListener('input', (e) => {
    state.extractCount = Number(e.target.value);
    extractCountVal.textContent = String(state.extractCount);
    if (state.refCanvas) extractReferenceAndApply(false);
  });

  // Palette Dock
  addSwatchBtn.addEventListener('click', () => {
    if (state.palette.length >= 8) {
      showToast('Maximum 8 swatches per palette');
      return;
    }
    const midHex = oklabToHex(0.55, (Math.random() - 0.5) * 0.24, (Math.random() - 0.5) * 0.24);
    state.palette.push(midHex);
    state.activePresetId = null;
    state.learnedAiVideoMap = null;
    state.paletteSource = 'Custom Edited Palette';
    if (state.mode === 'reference') {
      state.mode = 'palette';
      syncModePills();
    }
    recomputeClusterMap();
    renderActiveSwatches();
    renderPresetGrid();
    renderOnce();
  });

  copyHexBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText(state.palette.join(', '));
    showToast(`Copied ${state.palette.length} HEX codes`);
  });

  copyCssBtn.addEventListener('click', () => {
    const css = `:root {\n${state.palette.map((hex, i) => `  --some-${i + 1}: ${hex};`).join('\n')}\n}`;
    navigator.clipboard?.writeText(css);
    showToast('Copied CSS variables');
  });

  savePaletteQuickBtn.addEventListener('click', saveCurrentPalette);

  // Harmony & Saved JSON
  generateHarmonyBtn.addEventListener('click', () => {
    const mode = harmonyModeSelect.value;
    state.learnedAiVideoMap = null;
    if (state.activeAiResultId) selectAiOutput(null);
    state.activePresetId = null;
    state.palette = generateHarmonyPalette(harmonySeedColor.value, mode);
    state.lookName = `OKLCH ${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
    state.paletteSource = `Generated OKLCH Harmony from ${harmonySeedColor.value.toUpperCase()}`;
    if (state.mode === 'reference') {
      state.mode = 'palette';
      syncModePills();
    }
    recomputeClusterMap();
    renderActiveSwatches();
    renderPresetGrid();
    updateLookIndicators();
    updateEngineBadge();
    renderOnce();
    showToast(`Generated ${mode} OKLCH palette`);
  });

  exportSavedJsonBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.savedPalettes, null, 2)], { type: 'application/json' });
    triggerDownload(blob, 'some-saved-palettes.json');
    showToast('Exported saved palettes JSON');
  });

  importSavedJsonInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.colors));
        state.savedPalettes = [...valid, ...state.savedPalettes];
        persistSavedPalettes();
        showToast(`Imported ${valid.length} palette(s)`);
      }
    } catch {
      showToast('Invalid JSON palette file');
    }
    e.target.value = '';
  });

  // Mode Pills & Sliders
  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      if (state.activeAiResultId) selectAiOutput(null);
      state.mode = btn.dataset.mode;
      syncModePills();
      updateEngineBadge();
      renderOnce();
    });
  });

  bindSlider('intensity', 'intensity', 0.01);
  bindSlider('preserveLum', 'preserveLuminance', 0.01);
  bindSlider('saturation', 'saturation', 0.01);
  bindSlider('contrast', 'contrast', 0.01);
  bindSlider('skinProtect', 'skinProtect', 0.01);
  bindSlider('grain', 'grain', 0.01);
  resetControlsBtn.addEventListener('click', resetControls);
}

// --- Bootstrap ---
function init() {
  renderCategoryPills();
  renderPresetGrid();
  renderSampleReferenceGrid();
  renderActiveSwatches();
  loadSavedPalettes();
  setupEvents();
  refModePill.disabled = true;

  loadSampleMedia('neon-street');
  updateLookIndicators();
  updateEngineBadge();
  fetchProviders();
}

init();
