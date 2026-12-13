import * as THREE from 'three';
import {
  VALID_BG_THEMES,
  createAudioPlayer,
  createAvatarCache,
  createCanvasSurface,
  createRoundedPlaque,
  drawRoundedBoardTexture,
  createSceneAndBackdrop,
  createBaoMascot,
  createResultsBoardAndConfetti
} from '/games-3d-shared.js';

const params = new URLSearchParams(window.location.search);
const isAdminMode = params.get('admin') === 'true';
const urlBgOverride = params.get('bg');
const initialTheme = VALID_BG_THEMES.has(urlBgOverride) ? urlBgOverride : 'sunflower';

const container = document.getElementById('wf3d-container');
const audio = createAudioPlayer();
const getAvatarImage = createAvatarCache();

const {
  scene,
  camera,
  renderer,
  getActiveTheme,
  applyBackgroundTheme,
  updateBackdrop,
  dispose: disposeScene
} = createSceneAndBackdrop(container, initialTheme);

const bao = createBaoMascot(scene, -3.75, 3.70, 0.45, 0.82);
const resultsCtrl = createResultsBoardAndConfetti(scene, getAvatarImage);

// ── 3D Plaques (exact Think & Link 3D framing) ────────────────────────────
const roundSurface = createCanvasSurface(512, 128);
const roundPlaque = createRoundedPlaque(2.8, 0.65, 0.7, 0.14, 0x16a34a, roundSurface);
roundPlaque.group.position.set(-1.55, 3.75, -0.35);
scene.add(roundPlaque.group);

const timerSurface = createCanvasSurface(384, 128);
const timerPlaque = createRoundedPlaque(1.9, 0.65, 0.7, 0.14, 0xd97706, timerSurface);
timerPlaque.group.position.set(1.85, 3.75, -0.35);
scene.add(timerPlaque.group);

const topicSurface = createCanvasSurface(1024, 160);
const topicPlaque = createRoundedPlaque(7.0, 0.92, 0.72, 0.18, 0xa855f7, topicSurface);
topicPlaque.group.position.set(0, 2.86, -0.30);
scene.add(topicPlaque.group);

const gridSurface = createCanvasSurface(1024, 960);
const gridPlaque = createRoundedPlaque(5.1, 4.15, 0.75, 0.22, 0x7c3aed, gridSurface);
gridPlaque.group.position.set(0, 0.22, -0.05);
scene.add(gridPlaque.group);

const bankSurface = createCanvasSurface(1024, 240);
const bankPlaque = createRoundedPlaque(7.4, 1.32, 0.65, 0.20, 0xfbbf24, bankSurface);
bankPlaque.group.position.set(0, -2.62, 0.05);
scene.add(bankPlaque.group);

// ── State ─────────────────────────────────────────────────────────────────
const DEFAULT_PLACEHOLDER_STATE = {
  round: 1,
  topic: 'Tropical Fruit',
  emoji: '🍍',
  gridSize: 6,
  grid: [
    'MANGOX',
    'KIPQRL',
    'IWAZBM',
    'WVRNTE',
    'IYCSKO',
    'LIMEPA'
  ],
  words: [
    { index: 0, word: 'MANGO', length: 5, revealed: true, foundBy: { username: 'Ally' }, color: '#ec4899', coords: [[0,0],[0,1],[0,2],[0,3],[0,4]] },
    { index: 1, word: 'KIWI', length: 4, revealed: false, color: '#3b82f6' },
    { index: 2, word: 'LIME', length: 4, revealed: true, foundBy: { username: 'Jay' }, color: '#10b981', coords: [[5,0],[5,1],[5,2],[5,3]] },
    { index: 3, word: 'PEAR', length: 4, revealed: false, color: '#f59e0b' }
  ],
  foundCount: 2,
  totalWords: 4,
  allFound: false,
  isTimerActive: true,
  time: 60,
  timerRemaining: 42,
  lastHintCoord: null
};

let latestState = { ...DEFAULT_PLACEHOLDER_STATE };
let showResultsBoard = false;
let resultsHideTimer = null;
let mascotState = 'idle';
let mascotStateTimer = 0;
let lastTickSecond = -1;
let gridPulse = 0;
let bankPulse = 0;

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : `${rem}s`;
}

function getWordColor(w, idx) {
  const palette = ['#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];
  return w?.color || palette[idx % palette.length];
}

function getSolverAvatarUrl(foundBy) {
  if (!foundBy) return '';
  if (Array.isArray(foundBy)) {
    const first = foundBy.find(u => u && u.avatar);
    return first?.avatar || '';
  }
  return foundBy.avatar || '';
}

function getSolverName(foundBy) {
  if (!foundBy) return '';
  if (Array.isArray(foundBy)) {
    const first = foundBy[0];
    return first?.nickname || first?.username || '';
  }
  if (typeof foundBy === 'string') return foundBy;
  return foundBy.nickname || foundBy.username || '';
}

// ── Texture Drawing ───────────────────────────────────────────────────────
function drawRoundPlaque() {
  const found = latestState.foundCount ?? (latestState.words || []).filter(w => w.revealed).length;
  const total = latestState.totalWords ?? (latestState.words || []).length;
  drawRoundedBoardTexture(roundSurface, '#dcfce7', '#22c55e', 30, [
    {
      text: `ROUND ${latestState.round || 1}  •  ${found}/${total} FOUND`,
      x: 256,
      y: 66,
      font: '900 34px "Outfit", sans-serif',
      color: '#14532d'
    }
  ]);
}

function drawTimerPlaque() {
  const isActive = latestState.isTimerActive !== false;
  const rem = isActive ? (latestState.timerRemaining ?? latestState.time ?? 0) : 0;
  const isUrgent = isActive && rem <= 10 && rem > 0;
  const bg = isUrgent ? '#fee2e2' : '#fef3c7';
  const border = isUrgent ? '#ef4444' : '#f59e0b';
  const color = isUrgent ? '#b91c1c' : '#92400e';
  const label = isActive ? `⏱ ${formatTime(rem)}` : '⏱ OFF';

  drawRoundedBoardTexture(timerSurface, bg, border, 30, [
    {
      text: label,
      x: 192,
      y: 68,
      font: '900 44px "Outfit", sans-serif',
      color
    }
  ]);
}

function drawTopicPlaque() {
  const emoji = latestState.emoji || '🔍';
  const topic = (latestState.topic || 'FIND THE WORDS').toUpperCase();
  const { ctx, canvas } = topicSurface;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawRoundedBoardTexture(topicSurface, '#f3e8ff', '#a855f7', 38, [
    {
      text: 'WORD FINDER TOPIC',
      x: 512,
      y: 42,
      font: '800 22px "Outfit", sans-serif',
      color: '#7e22ce'
    },
    {
      text: `${emoji} ${topic}`,
      x: 512,
      y: 108,
      font: '900 50px "Fredoka", "Outfit", sans-serif',
      color: '#3b0764',
      maxWidth: 940
    }
  ]);
}

function drawGridPlaque() {
  const { ctx, canvas, tex } = gridSurface;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Outer lilac board background
  ctx.fillStyle = '#ede9fe';
  ctx.beginPath();
  ctx.roundRect(12, 12, W - 24, H - 24, 42);
  ctx.fill();
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#7c3aed';
  ctx.stroke();

  const grid = Array.isArray(latestState.grid) && latestState.grid.length > 0
    ? latestState.grid
    : DEFAULT_PLACEHOLDER_STATE.grid;
  const n = latestState.gridSize || grid.length || 6;

  // Map highlighted solved cells
  const cellColors = new Map();
  const words = latestState.words || [];
  words.forEach((w, idx) => {
    if (!w.revealed || !Array.isArray(w.coords)) return;
    const colHex = getWordColor(w, idx);
    w.coords.forEach(c => {
      const r = Array.isArray(c) ? c[0] : (c.r ?? c.row);
      const col = Array.isArray(c) ? c[1] : (c.c ?? c.col);
      if (r !== undefined && col !== undefined) {
        cellColors.set(`${r},${col}`, colHex);
      }
    });
  });

  // Map hint coordinate
  let hintKey = null;
  if (latestState.lastHintCoord) {
    const hr = latestState.lastHintCoord.r ?? latestState.lastHintCoord.row;
    const hc = latestState.lastHintCoord.c ?? latestState.lastHintCoord.col;
    if (hr !== undefined && hc !== undefined) {
      hintKey = `${hr},${hc}`;
    }
  }

  // Layout inside 1024x960
  const headerTop = 58;
  const headerLeft = 72;
  const padRight = 46;
  const padBottom = 42;
  const availW = W - headerLeft - padRight;
  const availH = H - headerTop - padBottom;
  const gap = n >= 10 ? 7 : n >= 8 ? 9 : 11;
  const cellSize = Math.floor(Math.min((availW - gap * (n - 1)) / n, (availH - gap * (n - 1)) / n));
  const totalGridW = cellSize * n + gap * (n - 1);
  const totalGridH = cellSize * n + gap * (n - 1);
  const startX = headerLeft + (availW - totalGridW) / 2;
  const startY = headerTop + (availH - totalGridH) / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Column headers 1..N
  ctx.fillStyle = '#6d28d9';
  ctx.font = `900 ${n >= 10 ? 24 : 28}px "Outfit", sans-serif`;
  for (let c = 0; c < n; c++) {
    const cx = startX + c * (cellSize + gap) + cellSize / 2;
    ctx.fillText(String(c + 1), cx, startY - 26);
  }

  // Row headers A..J
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let r = 0; r < n; r++) {
    const cy = startY + r * (cellSize + gap) + cellSize / 2;
    ctx.fillText(letters[r] || '', startX - 28, cy);
  }

  // Cells
  const fontSize = n >= 10 ? 36 : n >= 8 ? 44 : 56;
  const radius = n >= 10 ? 14 : 18;
  for (let r = 0; r < n; r++) {
    const rowStr = grid[r] || '';
    for (let c = 0; c < n; c++) {
      const ch = (rowStr[c] || '?').toUpperCase();
      const x = startX + c * (cellSize + gap);
      const y = startY + r * (cellSize + gap);
      const key = `${r},${c}`;
      const solvedColor = cellColors.get(key);
      const isHint = hintKey === key && !solvedColor;

      // Subtle 3D drop shadow
      ctx.fillStyle = solvedColor ? 'rgba(15, 23, 42, 0.22)' : 'rgba(109, 40, 217, 0.16)';
      ctx.beginPath();
      ctx.roundRect(x, y + 5, cellSize, cellSize, radius);
      ctx.fill();

      // Tile fill
      if (solvedColor) {
        ctx.fillStyle = solvedColor;
      } else if (isHint) {
        ctx.fillStyle = '#fef08a';
      } else {
        ctx.fillStyle = '#ffffff';
      }
      ctx.beginPath();
      ctx.roundRect(x, y, cellSize, cellSize, radius);
      ctx.fill();

      // Tile border
      ctx.lineWidth = isHint ? 5 : 3;
      ctx.strokeStyle = solvedColor ? 'rgba(255,255,255,0.5)' : isHint ? '#f59e0b' : '#ddd6fe';
      ctx.stroke();

      // Letter
      ctx.fillStyle = solvedColor ? '#ffffff' : isHint ? '#92400e' : '#31105f';
      ctx.font = `900 ${fontSize}px "Outfit", sans-serif`;
      ctx.fillText(ch, x + cellSize / 2, y + cellSize / 2 + 2);
    }
  }

  tex.needsUpdate = true;
}

function drawBankPlaque() {
  const { ctx, canvas, tex } = bankSurface;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Outer amber/cream board
  ctx.fillStyle = '#fefce8';
  ctx.beginPath();
  ctx.roundRect(10, 10, W - 20, H - 20, 36);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#f59e0b';
  ctx.stroke();

  const words = (isAdminMode && Array.isArray(latestState.secretWords) && latestState.secretWords.length > 0)
    ? latestState.secretWords
    : (latestState.words || []);

  if (words.length === 0) {
    ctx.fillStyle = '#92400e';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Waiting for words...', W / 2, H / 2);
    tex.needsUpdate = true;
    return;
  }

  // Up to 2 rows of 3-4 pills cleanly centered
  const cols = words.length <= 4 ? words.length : Math.ceil(words.length / 2);
  const rows = Math.ceil(words.length / cols);
  const padX = 38;
  const padY = 26;
  const gapX = 18;
  const gapY = 16;
  const pillW = (W - padX * 2 - gapX * (cols - 1)) / cols;
  const pillH = rows === 1 ? 112 : (H - padY * 2 - gapY) / 2;

  words.forEach((w, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (pillW + gapX);
    const y = (rows === 1 ? (H - pillH) / 2 : padY + r * (pillH + gapY));
    const solvedColor = getWordColor(w, idx);

    ctx.beginPath();
    ctx.roundRect(x, y, pillW, pillH, 24);

    if (w.revealed) {
      ctx.fillStyle = solvedColor;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      const avatarUrl = getSolverAvatarUrl(w.foundBy);
      const avatarImg = avatarUrl ? getAvatarImage(avatarUrl, () => drawBankPlaque()) : null;
      const textCenterX = avatarImg ? x + pillW / 2 - 22 : x + pillW / 2;

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${rows === 1 ? 34 : 28}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((w.word || '').toUpperCase(), textCenterX, y + pillH / 2 + 1, pillW - 76);

      if (avatarImg) {
        const avR = rows === 1 ? 22 : 18;
        const avX = x + pillW - avR - 14;
        const avY = y + pillH / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatarImg, avX - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(avX, avY, avR, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      } else {
        const solver = getSolverName(w.foundBy);
        if (solver) {
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.font = '700 16px "Outfit", sans-serif';
          ctx.fillText(`@${solver}`.slice(0, 12), x + pillW / 2, y + pillH - 12);
        }
      }
    } else if (isAdminMode && w.word) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      ctx.fillStyle = '#0369a1';
      ctx.font = `900 ${rows === 1 ? 30 : 25}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${w.word.toUpperCase()} (${w.length || w.word.length})`, x + pillW / 2, y + pillH / 2 + 1, pillW - 24);
    } else {
      ctx.fillStyle = '#fef3c7';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fcd34d';
      ctx.stroke();

      const len = w.length || 5;
      const dots = '•'.repeat(Math.min(len, 10));
      ctx.fillStyle = '#92400e';
      ctx.font = `900 ${rows === 1 ? 28 : 23}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🔒 ${dots} (${len})`, x + pillW / 2, y + pillH / 2 + 1, pillW - 20);
    }
  });

  tex.needsUpdate = true;
}

let lastRoundSig = '';
let lastTimerSig = '';
let lastTopicSig = '';
let lastGridSig = '';
let lastBankSig = '';

function redrawAllPlaques(force = false) {
  const found = latestState.foundCount ?? (latestState.words || []).filter(w => w.revealed).length;
  const total = latestState.totalWords ?? (latestState.words || []).length;
  const roundSig = `${latestState.round}|${found}|${total}`;
  if (force || roundSig !== lastRoundSig) {
    lastRoundSig = roundSig;
    drawRoundPlaque();
  }

  const timerSig = `${latestState.isTimerActive}|${latestState.timerRemaining}|${latestState.time}`;
  if (force || timerSig !== lastTimerSig) {
    lastTimerSig = timerSig;
    drawTimerPlaque();
  }

  const topicSig = `${latestState.emoji}|${latestState.topic}`;
  if (force || topicSig !== lastTopicSig) {
    lastTopicSig = topicSig;
    drawTopicPlaque();
  }

  const revealedSummary = (latestState.words || []).map(w => `${w.revealed ? 1 : 0}:${w.color || ''}`);
  const gridSig = JSON.stringify([latestState.gridSize, latestState.grid, latestState.lastHintCoord, revealedSummary]);
  if (force || gridSig !== lastGridSig) {
    lastGridSig = gridSig;
    drawGridPlaque();
  }

  const wordsForBank = (isAdminMode && Array.isArray(latestState.secretWords) && latestState.secretWords.length > 0)
    ? latestState.secretWords
    : (latestState.words || []);
  const bankSig = JSON.stringify(wordsForBank.map(w => [w.word, w.length, w.revealed, w.color, w.foundBy]));
  if (force || bankSig !== lastBankSig) {
    lastBankSig = bankSig;
    drawBankPlaque();
  }
}

// ── Socket.IO Integration ─────────────────────────────────────────────────
const socket = typeof io === 'function' ? io({ transports: ['websocket', 'polling'] }) : null;

function applyIncomingState(data) {
  if (!data || (data.gameId && data.gameId !== 'word-finder')) return;
  latestState = { ...latestState, ...data };

  const rem = latestState.timerRemaining ?? 0;
  if (latestState.isTimerActive && rem > 0 && rem <= 5 && rem !== lastTickSecond) {
    lastTickSecond = rem;
    audio.playSound('tick');
  }

  redrawAllPlaques();
}

if (socket) {
  socket.on('connect', () => {
    socket.emit('requestState');
  });

  socket.on('gameState', (gs) => {
    if (!urlBgOverride && gs?.overlayBg && VALID_BG_THEMES.has(gs.overlayBg)) {
      applyBackgroundTheme(gs.overlayBg, () => resultsCtrl.redrawIfVisible(getActiveTheme()));
    }
    if (gs?.audioSettings) {
      audio.updateAudioSettings(gs.audioSettings);
    }
  });

  socket.on('audioSettings', (settings) => {
    audio.updateAudioSettings(settings);
  });

  socket.on('overlayBgChanged', (data) => {
    if (!urlBgOverride && data?.bg && VALID_BG_THEMES.has(data.bg)) {
      applyBackgroundTheme(data.bg, () => resultsCtrl.redrawIfVisible(getActiveTheme()));
    }
  });

  socket.on('state', applyIncomingState);
  socket.on('syncState', applyIncomingState);

  socket.on('roundStarted', (data) => {
    showResultsBoard = false;
    if (resultsHideTimer) {
      clearTimeout(resultsHideTimer);
      resultsHideTimer = null;
    }
    mascotState = 'happy';
    mascotStateTimer = 2.0;
    gridPulse = 1.0;
    lastTickSecond = -1;
    applyIncomingState(data);
  });

  socket.on('winnerFound', (data) => {
    mascotState = 'celebrating';
    mascotStateTimer = 2.5;
    gridPulse = 1.0;
    bankPulse = 1.0;
    if (data?.allFound) {
      audio.playSound('all_found');
      resultsCtrl.spawnConfetti();
    } else {
      audio.playSound('correct');
    }
    if (data) applyIncomingState(data);
  });

  socket.on('guessResult', (data) => {
    if (data?.correct) {
      audio.playSound('correct');
      mascotState = 'celebrating';
      mascotStateTimer = 1.8;
      gridPulse = 0.8;
      bankPulse = 0.8;
    }
  });

  socket.on('timeExpired', () => {
    audio.playSound('buzzer');
    mascotState = 'sad';
    mascotStateTimer = 2.5;
    redrawAllPlaques();
  });

  socket.on('showLeaderboardPopup', (data) => {
    if (data?.gameId && data.gameId !== 'word-finder') return;
    const winners = Array.isArray(data?.winners) ? data.winners : (latestState.roundWinners || []);
    const words = latestState.words || latestState.secretWords || [];
    const summaryItems = words.map(w => ({
      word: (w.word || '').toUpperCase(),
      solved: Boolean(w.revealed)
    }));
    const topicLabel = `${latestState.emoji || '🔍'} ${(latestState.topic || 'WORD FINDER').toUpperCase()}`;
    resultsCtrl.drawResultsTexture(topicLabel, summaryItems, winners, getActiveTheme());
    resultsCtrl.spawnConfetti();
    showResultsBoard = true;

    if (resultsHideTimer) clearTimeout(resultsHideTimer);
    resultsHideTimer = setTimeout(() => {
      showResultsBoard = false;
      resultsHideTimer = null;
    }, data?.durationMs || 8000);
  });
}

// Initial draw before live socket state arrives
redrawAllPlaques();

// ── Render Loop (30 FPS stream-safe throttle) ────────────────────────────
const clock = new THREE.Clock();
const TARGET_FRAME_MS = 1000 / 30;
let lastRenderTime = 0;
let elapsed = 0;

function animate(now) {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  if (now - lastRenderTime < TARGET_FRAME_MS) return;
  lastRenderTime = now;
  const dt = Math.min(clock.getDelta(), 0.06);
  const dt60 = dt * 60;
  elapsed += dt;

  if (mascotStateTimer > 0) {
    mascotStateTimer -= dt;
    if (mascotStateTimer <= 0) mascotState = 'idle';
  }

  // Gentle breathing & pulse animations
  gridPulse = Math.max(0, gridPulse - dt * 2.5);
  bankPulse = Math.max(0, bankPulse - dt * 2.5);

  const gp = 1 + Math.sin(gridPulse * Math.PI) * 0.035;
  gridPlaque.group.scale.set(gp, gp, 1);
  gridPlaque.group.rotation.y = Math.sin(elapsed * 0.7) * 0.015;

  const bp = 1 + Math.sin(bankPulse * Math.PI) * 0.03;
  bankPlaque.group.scale.set(bp, bp, 1);
  bankPlaque.group.rotation.x = Math.sin(elapsed * 0.9) * 0.012;

  topicPlaque.group.position.y = 2.86 + Math.sin(elapsed * 1.4) * 0.025;
  roundPlaque.group.position.y = 3.75 + Math.sin(elapsed * 1.6 + 0.5) * 0.02;
  timerPlaque.group.position.y = 3.75 + Math.sin(elapsed * 1.6 + 1.0) * 0.02;

  bao.update(mascotState, elapsed);
  resultsCtrl.update(showResultsBoard, dt60, elapsed);
  updateBackdrop(dt, dt60, elapsed);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

window.addEventListener('beforeunload', () => {
  audio.close();
  disposeScene();
});
