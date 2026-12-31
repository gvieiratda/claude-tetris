'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Each skin has its own palette (indexed by piece type), grid color and block painter.
// Page colors for each skin live in style.css under body[data-skin="..."].
const SKINS = {
  retro: {
    colors: [
      null,
      '#4dd0e1', // I - cyan
      '#ffd54f', // O - yellow
      '#ba68c8', // T - purple
      '#81c784', // S - green
      '#e57373', // Z - red
      '#7986cb', // J - indigo
      '#ffb74d', // L - orange
    ],
    grid: '#22222e',
    drawCell(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // highlight
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff073a', '#3d5afe', '#ff9100'],
    grid: '#141414',
    drawCell(context, px, py, size, color) {
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.fillStyle = color;
      context.fillRect(px + 8, py + 8, size - 16, size - 16);
    },
  },
  pastel: {
    colors: [null, '#a8dee6', '#fbe7a1', '#d7bde8', '#bfe3b4', '#f4b6b6', '#b8c4ee', '#f9cfa4'],
    grid: '#eadfe6',
    drawCell(context, px, py, size, color) {
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(px + 1.5, py + 1.5, size - 3, size - 3, 8);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.beginPath();
      context.roundRect(px + 5, py + 4, size - 10, 6, 3);
      context.fill();
    },
  },
  pixel: {
    colors: [null, '#29adff', '#ffec27', '#a35bd6', '#00e436', '#ff004d', '#4a6cd4', '#ffa300'],
    grid: '#2b2b44',
    drawCell(context, px, py, size, color) {
      const u = size / 10; // one "art pixel"
      context.fillStyle = color;
      context.fillRect(px, py, size, size);
      // dithered texture
      context.fillStyle = 'rgba(0,0,0,0.18)';
      for (let r = 2; r < 8; r++)
        for (let c = 2; c < 8; c++)
          if ((r + c) % 2 === 0) context.fillRect(px + c * u, py + r * u, u, u);
      // bevel: light top/left, dark bottom/right
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fillRect(px, py, size, u);
      context.fillRect(px, py + u, u, size - u);
      context.fillStyle = 'rgba(0,0,0,0.4)';
      context.fillRect(px + u, py + size - u, size - u, u);
      context.fillRect(px + size - u, py + u, u, size - 2 * u);
      // glint
      context.fillStyle = 'rgba(255,255,255,0.7)';
      context.fillRect(px + 2 * u, py + 2 * u, u, u);
    },
  },
};
const DEFAULT_SKIN = 'retro';
const SKIN_STORAGE_KEY = 'tetris-skin';

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];
const MAX_START_LEVEL = 10;

const RECORDS_KEY = 'tetris.records';
const MAX_RECORDS = 5;
const DEFAULT_NAME = 'Anónimo';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('hold-canvas');
const holdCtx = holdCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const resumeBtn = document.getElementById('resume-btn');
const controlsBtn = document.getElementById('controls-btn');
const backBtn = document.getElementById('back-btn');
const menuView = document.getElementById('menu-view');
const controlsView = document.getElementById('controls-view');
const startLevelSelect = document.getElementById('start-level');
const pauseOnlyEls = document.querySelectorAll('.pause-only');

const skinSelect = document.getElementById('skin-select');

const recordMsg = document.getElementById('record-msg');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordsSection = document.getElementById('records');
const recordsBody = document.getElementById('records-body');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const resetBtn = document.getElementById('reset-records-btn');

let board, current, next, held, canHold, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let startLevel;    // level the current game began at
let ignoreRepeat;  // true after the menu closes, until a fresh key press
let skin = SKINS[DEFAULT_SKIN];
let started = false; // false only while the start screen is showing
let combo;           // consecutive locked pieces that cleared at least one line
let pendingScore = null; // top score still waiting for the player's name
let memoryRecords = emptyRecords(); // fallback when localStorage is unavailable

function emptyRecords() {
  return { top: [], bestCombo: 0, maxLines: 0 };
}

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY)) || emptyRecords();
    return {
      top: (Array.isArray(data.top) ? data.top : [])
        .filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score))
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RECORDS),
      bestCombo: Number(data.bestCombo) || 0,
      maxLines: Number(data.maxLines) || 0,
    };
  } catch {
    return memoryRecords;
  }
}

function saveRecords(records) {
  memoryRecords = records;
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // storage blocked or full: records last until the page is closed
  }
}

// Position (0-based) the score would take in the top, or -1 if it doesn't get in.
// Ties rank below the existing entry.
function rankFor(records, value) {
  if (value <= 0) return -1;
  const i = records.top.findIndex(e => value > e.score);
  if (i !== -1) return i;
  return records.top.length < MAX_RECORDS ? records.top.length : -1;
}

function updateStats() {
  const records = loadRecords();
  if (combo <= records.bestCombo && lines <= records.maxLines) return;
  records.bestCombo = Math.max(records.bestCombo, combo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);
}

// highlight: index of the row to mark. pending: show the unsaved score in that row.
function renderRecords(highlight = -1, pending = false) {
  const records = loadRecords();
  const rows = [...records.top];
  if (pending) rows.splice(highlight, 0, { name: '???', score: pendingScore });

  recordsBody.replaceChildren();
  for (let i = 0; i < MAX_RECORDS; i++) {
    const entry = rows[i];
    const tr = document.createElement('tr');
    if (i === highlight) tr.className = 'highlight';
    const cells = [i + 1, entry ? entry.name : '---', entry ? entry.score.toLocaleString() : '---'];
    for (const text of cells) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    recordsBody.appendChild(tr);
  }
  bestComboEl.textContent = records.bestCombo;
  maxLinesEl.textContent = records.maxLines;
}

function saveScore() {
  if (pendingScore === null) return;
  const records = loadRecords();
  const rank = rankFor(records, pendingScore);
  if (rank !== -1) {
    const name = nameInput.value.trim() || DEFAULT_NAME;
    records.top.splice(rank, 0, { name, score: pendingScore });
    records.top.length = Math.min(records.top.length, MAX_RECORDS);
    saveRecords(records);
  }
  pendingScore = null;
  nameForm.hidden = true;
  resetBtn.hidden = false;
  renderRecords(rank);
}

function resetRecords() {
  if (!confirm('¿Borrar todos los récords?')) return;
  saveRecords(emptyRecords());
  recordMsg.hidden = true;
  renderRecords();
}

// The overlay is shared by the start screen, pause and game over.
function showOverlay(title, { text = '', button = 'Reiniciar', records = true, pause = false } = {}) {
  overlayTitle.textContent = title;
  overlayScore.textContent = text;
  restartBtn.textContent = button;
  recordsSection.hidden = !records;
  resetBtn.hidden = !records;
  recordMsg.hidden = true;
  nameForm.hidden = true;
  pauseOnlyEls.forEach(el => el.classList.toggle('hidden', !pause));
  showControls(false);
  overlay.classList.remove('hidden');
}

function showStartScreen() {
  board = createBoard();
  drawGrid();
  showOverlay('RÉCORDS', { button: 'Jugar' });
  renderRecords();
  restartBtn.focus();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  return makePiece(Math.floor(Math.random() * 7) + 1);
}

function makePiece(type) {
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  combo = cleared ? combo + 1 : 0;
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = intervalForLevel(level);
    updateHUD();
    updateStats();
  }
}

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  canHold = true;
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.save();
  context.globalAlpha = alpha ?? 1;
  skin.drawCell(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = skin.grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  drawPreview(nextCtx, nextCanvas, next);
}

function drawHold() {
  drawPreview(holdCtx, holdCanvas, held ? makePiece(held) : null);
}

function drawPreview(context, cnv, piece) {
  const NB = 30;
  context.clearRect(0, 0, cnv.width, cnv.height);
  if (!piece) return;
  const shape = piece.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(context, offX + c, offY + r, shape[r][c], NB);
}

// localStorage can throw (blocked storage, some file:// setups); the game must still run.
function loadSkin() {
  try {
    const saved = localStorage.getItem(SKIN_STORAGE_KEY);
    if (Object.hasOwn(SKINS, saved)) return saved;
  } catch {}
  return DEFAULT_SKIN;
}

function saveSkin(name) {
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, name);
  } catch {}
}

function applySkin(name) {
  skin = SKINS[name];
  skinSelect.value = name;
  document.body.dataset.skin = name;
}

function holdPiece() {
  if (!canHold) return;
  if (held === null) {
    held = current.type;
    spawn();
  } else {
    const swapType = held;
    held = current.type;
    current = makePiece(swapType);
    if (collide(current.shape, current.x, current.y)) endGame();
  }
  canHold = false; // one hold per piece; reset in spawn()
  dropAccum = 0;
  drawHold();
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  showOverlay('GAME OVER', { text: `Puntuación: ${score.toLocaleString()}` });

  const rank = rankFor(loadRecords(), score);
  if (rank === -1) {
    renderRecords();
    return;
  }
  pendingScore = score;
  recordMsg.textContent = `¡Entras en el top ${MAX_RECORDS}! Puesto #${rank + 1}`;
  recordMsg.hidden = false;
  nameForm.hidden = false;
  resetBtn.hidden = true; // resetting mid-entry would be ambiguous
  nameInput.value = '';
  renderRecords(rank, true);
  nameInput.focus();
}

function closeMenu() {
  overlay.classList.add('hidden');
  // A focused menu element would keep receiving Space and arrows.
  document.activeElement?.blur();
  ignoreRepeat = true;
}

function showControls(show) {
  menuView.classList.toggle('hidden', show);
  controlsView.classList.toggle('hidden', !show);
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    closeMenu();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showOverlay('PAUSA', { records: false, pause: true });
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // lockPiece() may have ended the game during this frame
  if (!gameOver) animId = requestAnimationFrame(loop);
}

function init() {
  saveScore(); // don't lose a top score if the player restarts without saving
  started = true;
  restartBtn.blur();
  board = createBoard();
  score = 0;
  lines = 0;
  startLevel = Number(startLevelSelect.value);
  level = startLevel;
  combo = 0;
  paused = false;
  gameOver = false;
  dropInterval = intervalForLevel(level);
  dropAccum = 0;
  lastTime = performance.now();
  held = null;
  drawHold();
  next = randomPiece();
  spawn();
  updateHUD();
  closeMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // The start screen has no game yet, and typing a name must not drive it.
  if (!started || e.target === nameInput) return;
  // A focused selector would also react to game keys (arrows, type-ahead on P).
  if (e.target === skinSelect && !['Tab', 'Enter', 'Escape'].includes(e.code)) {
    e.preventDefault();
    skinSelect.blur();
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  if (paused || gameOver) return;
  // Keys held down while the menu was open must not move the piece.
  if (e.repeat && ignoreRepeat) {
    e.preventDefault();
    return;
  }
  ignoreRepeat = false;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'KeyC':
      holdPiece();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => showControls(true));
backBtn.addEventListener('click', () => showControls(false));

for (let n = 1; n <= MAX_START_LEVEL; n++) startLevelSelect.add(new Option(n, n));

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  saveSkin(skinSelect.value);
  skinSelect.blur();
  // redraw now: the loop is stopped on the start screen, while paused and after game over
  if (started) {
    draw();
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
  }
  drawNext();
  drawHold();
});

resetBtn.addEventListener('click', resetRecords);
nameForm.addEventListener('submit', e => {
  e.preventDefault();
  saveScore();
});

applySkin(loadSkin());
showStartScreen();
