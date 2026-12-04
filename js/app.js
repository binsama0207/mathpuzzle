import { hasFirebaseConfig } from './config.js';
import {
  DIGIT_TILES,
  EQUATION_LENGTH,
  OPERATOR_TILES,
  generateRandomEquation,
  gradeGuess,
  isAllowedTile,
  normalizeInput,
  validateGuessInput,
  validateSecretEquation,
} from './math-engine.js';
import { BotTransport } from './transport-bot.js';
import { FirebaseTransport } from './transport-firebase.js';
import { PeerTransport } from './transport-peer.js';

const NICKNAME_STORAGE_KEY = 'susik-traffic-nickname';

const state = {
  view: 'LOBBY', // 'LOBBY' | 'ROOM'
  phase: 'WAITING', // 'WAITING' | 'SETTING' | 'PLAYING' | 'FINISHED'
  mode: 'online', // 'online' | 'bot'
  transport: null,
  roomCode: '',
  myName: localStorage.getItem(NICKNAME_STORAGE_KEY) || '플레이어',
  oppName: '대기 중',
  oppConnected: false,

  // Secret setting
  secretSlots: new Array(EQUATION_LENGTH).fill(''),
  secretCursor: 0,
  mySecret: '',
  myReady: false,
  oppReady: false,

  // Playing
  guessSlots: new Array(EQUATION_LENGTH).fill(''),
  guessCursor: 0,
  pendingRound: null,
  myGuesses: [], // [{ round, guess, colors }]
  oppGuesses: [], // [{ round, guess, colors }]

  // Finished
  winner: null, // 'me' | 'opponent'
  winReason: '',
  winningRound: 0,
  oppSecret: '',
  myRematch: false,
  oppRematch: false,
};

// ---------- DOM Elements ----------
const el = {
  roomHeader: document.getElementById('room-header'),
  headerRoomCode: document.getElementById('header-room-code'),
  headerOppName: document.getElementById('header-opp-name'),
  headerOppStatus: document.getElementById('header-opp-status'),
  headerMyName: document.getElementById('header-my-name'),
  btnCopyCode: document.getElementById('btn-copy-code'),
  btnCopyLink: document.getElementById('btn-copy-link'),
  btnForfeit: document.getElementById('btn-forfeit'),
  btnLeave: document.getElementById('btn-leave'),

  lobbyView: document.getElementById('lobby-view'),
  modeBadge: document.getElementById('mode-badge'),
  inputNickname: document.getElementById('input-nickname'),
  inputRoomCode: document.getElementById('input-room-code'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  btnJoinRoom: document.getElementById('btn-join-room'),
  btnPlayBot: document.getElementById('btn-play-bot'),

  roomView: document.getElementById('room-view'),
  phaseLabel: document.getElementById('phase-label'),
  phaseSub: document.getElementById('phase-sub'),

  waitingPanel: document.getElementById('waiting-panel'),
  waitingRoomCode: document.getElementById('waiting-room-code'),
  btnWaitingCopyCode: document.getElementById('btn-waiting-copy-code'),
  btnWaitingCopyLink: document.getElementById('btn-waiting-copy-link'),

  settingPanel: document.getElementById('setting-panel'),
  oppReadyPill: document.getElementById('opp-ready-pill'),
  secretSlots: document.getElementById('secret-slots'),
  secretValidation: document.getElementById('secret-validation'),
  btnRandomSecret: document.getElementById('btn-random-secret'),
  btnClearSecret: document.getElementById('btn-clear-secret'),
  btnLockSecret: document.getElementById('btn-lock-secret'),
  settingKeypad: document.getElementById('setting-keypad'),

  resultPanel: document.getElementById('result-panel'),
  resultTitle: document.getElementById('result-title'),
  resultDesc: document.getElementById('result-desc'),
  revealedLabel: document.getElementById('revealed-label'),
  revealedTiles: document.getElementById('revealed-tiles'),
  btnRematch: document.getElementById('btn-rematch'),
  rematchStatus: document.getElementById('rematch-status'),

  arenaPanel: document.getElementById('arena-panel'),
  myTargetName: document.getElementById('my-target-name'),
  myHistory: document.getElementById('my-history'),
  guessInputArea: document.getElementById('guess-input-area'),
  nextRoundNum: document.getElementById('next-round-num'),
  guessSlots: document.getElementById('guess-slots'),
  btnSubmitGuess: document.getElementById('btn-submit-guess'),
  playKeypad: document.getElementById('play-keypad'),

  oppBoardName: document.getElementById('opp-board-name'),
  mySecretDisplay: document.getElementById('my-secret-display'),
  oppHistory: document.getElementById('opp-history'),
  oppEmptyHint: document.getElementById('opp-empty-hint'),

  toast: document.getElementById('toast'),
};

let toastTimer = null;

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 2600);
}

function getNickname() {
  const val = el.inputNickname.value.trim();
  const name = val || '플레이어';
  state.myName = name;
  localStorage.setItem(NICKNAME_STORAGE_KEY, name);
  return name;
}

function createOnlineTransport(handlers) {
  return hasFirebaseConfig()
    ? new FirebaseTransport(handlers)
    : new PeerTransport(handlers);
}

function createHandlers() {
  return {
    onOpponentJoined(oppName) {
      state.oppName = oppName || '상대방';
      state.oppConnected = true;
      if (state.phase === 'WAITING') {
        state.phase = 'SETTING';
        showToast(`${state.oppName} 님이 입장했습니다!`);
      }
      render();
    },
    onOpponentConnectionChange(connected) {
      state.oppConnected = connected;
      renderHeader();
    },
    onMessage(msg) {
      handleTransportMessage(msg);
    },
    onError(message) {
      showToast(message);
    },
  };
}

function resetMatchState() {
  state.secretSlots = new Array(EQUATION_LENGTH).fill('');
  state.secretCursor = 0;
  state.mySecret = '';
  state.myReady = false;
  state.oppReady = false;
  state.guessSlots = new Array(EQUATION_LENGTH).fill('');
  state.guessCursor = 0;
  state.pendingRound = null;
  state.myGuesses = [];
  state.oppGuesses = [];
  state.winner = null;
  state.winReason = '';
  state.winningRound = 0;
  state.oppSecret = '';
  state.myRematch = false;
  state.oppRematch = false;
}

// ---------- Room Lifecycle ----------

async function handleCreateRoom() {
  const myName = getNickname();
  setLobbyBusy(true);
  try {
    state.mode = 'online';
    resetMatchState();
    state.oppName = '대기 중';
    state.oppConnected = false;

    const transport = createOnlineTransport(createHandlers());
    state.transport = transport;
    const code = await transport.createRoom(myName);
    state.roomCode = code;
    state.view = 'ROOM';
    state.phase = 'WAITING';
    render();
  } catch (err) {
    state.transport?.destroy();
    state.transport = null;
    showToast(err?.message || '방 생성 중 오류가 발생했습니다.');
  } finally {
    setLobbyBusy(false);
  }
}

async function handleJoinRoom() {
  const myName = getNickname();
  const code = el.inputRoomCode.value.trim().toUpperCase();
  if (!code) {
    showToast('방 코드를 입력해주세요.');
    el.inputRoomCode.focus();
    return;
  }

  setLobbyBusy(true);
  try {
    state.mode = 'online';
    resetMatchState();
    state.oppName = '연결 중';
    state.oppConnected = false;

    const transport = createOnlineTransport(createHandlers());
    state.transport = transport;
    await transport.joinRoom(code, myName);
    state.roomCode = code;
    state.view = 'ROOM';
    state.phase = 'SETTING';
    render();
  } catch (err) {
    state.transport?.destroy();
    state.transport = null;
    showToast(err?.message || '방 입장에 실패했습니다.');
  } finally {
    setLobbyBusy(false);
  }
}

async function handleStartBot() {
  getNickname();
  setLobbyBusy(true);
  try {
    state.mode = 'bot';
    resetMatchState();
    state.oppName = 'AI 봇';
    state.oppConnected = true;

    const transport = new BotTransport(createHandlers());
    state.transport = transport;
    state.roomCode = await transport.createRoom();
    state.view = 'ROOM';
    state.phase = 'SETTING';
    render();
  } finally {
    setLobbyBusy(false);
  }
}

function handleLeaveRoom() {
  if (state.phase === 'PLAYING' && state.transport) {
    state.transport.sendMessage({ type: 'FORFEIT', secret: state.mySecret });
  }
  state.transport?.destroy();
  state.transport = null;
  state.view = 'LOBBY';
  state.phase = 'WAITING';
  resetMatchState();
  render();
}

function handleForfeit() {
  if (state.phase !== 'PLAYING') return;
  state.transport?.sendMessage({ type: 'FORFEIT', secret: state.mySecret });
  finishGame({
    winner: 'opponent',
    reason: '기권하여 상대방이 승리했습니다.',
    round: state.oppGuesses.length,
  });
}

function setLobbyBusy(busy) {
  el.btnCreateRoom.disabled = busy;
  el.btnJoinRoom.disabled = busy;
  el.btnPlayBot.disabled = busy;
}

// ---------- Transport Message Handling ----------

function handleTransportMessage(msg) {
  switch (msg.type) {
    case 'READY':
      state.oppReady = true;
      checkStartPlaying();
      render();
      break;

    case 'UNREADY':
      state.oppReady = false;
      render();
      break;

    case 'GUESS': {
      if (state.phase !== 'PLAYING' || !state.mySecret) return;
      const { round, guess } = msg;
      const { colors, solved } = gradeGuess(state.mySecret, guess);
      state.oppGuesses.push({ round, guess, colors });

      state.transport?.sendMessage({
        type: 'GUESS_RESULT',
        round,
        guess,
        colors,
        solved,
        secret: solved ? state.mySecret : undefined,
      });

      if (solved) {
        finishGame({
          winner: 'opponent',
          reason: `${state.oppName} 님이 ${round}라운드에 내 수식을 맞혔습니다`,
          round,
        });
      } else {
        render();
      }
      break;
    }

    case 'GUESS_RESULT': {
      if (state.phase !== 'PLAYING') return;
      const { round, guess, colors, solved, secret } = msg;
      if (state.pendingRound === round) {
        state.pendingRound = null;
      }
      if (!state.myGuesses.some((g) => g.round === round)) {
        state.myGuesses.push({ round, guess, colors });
      }
      state.guessSlots = new Array(EQUATION_LENGTH).fill('');
      state.guessCursor = 0;

      if (solved) {
        if (secret) state.oppSecret = secret;
        state.transport?.sendMessage({ type: 'REVEAL_SECRET', secret: state.mySecret });
        finishGame({
          winner: 'me',
          reason: `${state.myName} 님이 ${round}라운드에 상대의 수식을 맞혔습니다`,
          round,
        });
      } else {
        render();
      }
      break;
    }

    case 'REVEAL_SECRET':
      if (msg.secret) {
        state.oppSecret = msg.secret;
        render();
      }
      break;

    case 'FORFEIT':
      if (msg.secret) state.oppSecret = msg.secret;
      if (state.phase === 'PLAYING') {
        state.transport?.sendMessage({ type: 'REVEAL_SECRET', secret: state.mySecret });
        finishGame({
          winner: 'me',
          reason: `${state.oppName} 님이 기권하여 승리했습니다`,
          round: state.myGuesses.length,
        });
      }
      break;

    case 'REMATCH_REQUEST':
      state.oppRematch = true;
      if (state.myRematch && state.oppRematch) {
        startRematch();
      } else {
        showToast(`${state.oppName} 님이 재대결을 요청했습니다!`);
        render();
      }
      break;

    default:
      break;
  }
}

function checkStartPlaying() {
  if (state.phase === 'SETTING' && state.myReady && state.oppReady) {
    state.phase = 'PLAYING';
    state.guessSlots = new Array(EQUATION_LENGTH).fill('');
    state.guessCursor = 0;
    showToast('양측 준비 완료! 실시간 대전 시작!');
  }
}

function finishGame({ winner, reason, round }) {
  state.phase = 'FINISHED';
  state.winner = winner;
  state.winReason = reason;
  state.winningRound = round;
  render();
}

function startRematch() {
  resetMatchState();
  state.phase = 'SETTING';
  showToast('새로운 라운드! 정답 수식을 설정하세요.');
  render();
}

// ---------- Secret & Guess Actions ----------

function getSlotsString(slots) {
  return slots.join('');
}

function fillSlotsFromString(targetSlots, str) {
  const norm = normalizeInput(str).slice(0, EQUATION_LENGTH);
  for (let i = 0; i < EQUATION_LENGTH; i++) {
    const ch = norm[i] || '';
    targetSlots[i] = ch && isAllowedTile(ch) ? ch : '';
  }
}

function handleSecretRandom() {
  if (state.myReady) return;
  const eq = generateRandomEquation();
  fillSlotsFromString(state.secretSlots, eq);
  state.secretCursor = EQUATION_LENGTH - 1;
  render();
}

function handleSecretClear() {
  if (state.myReady) return;
  state.secretSlots.fill('');
  state.secretCursor = 0;
  render();
}

function handleLockSecret() {
  if (state.myReady) return;
  const raw = getSlotsString(state.secretSlots);
  const res = validateSecretEquation(raw);
  if (!res.valid) {
    showToast(res.reason);
    return;
  }
  state.mySecret = res.normalized;
  state.myReady = true;
  state.transport?.sendMessage({ type: 'READY' });
  checkStartPlaying();
  render();
}

function handleSubmitGuess() {
  if (state.phase !== 'PLAYING' || state.pendingRound !== null) return;
  const raw = getSlotsString(state.guessSlots);
  const res = validateGuessInput(raw);
  if (!res.valid) {
    showToast(res.reason);
    return;
  }
  const round = state.myGuesses.length + 1;
  state.pendingRound = round;
  state.transport?.sendMessage({
    type: 'GUESS',
    round,
    guess: res.normalized,
  });
  render();
}

function handleRematchClick() {
  if (state.phase !== 'FINISHED' || state.myRematch) return;
  state.myRematch = true;
  state.transport?.sendMessage({ type: 'REMATCH_REQUEST' });
  if (state.myRematch && state.oppRematch) {
    startRematch();
  } else {
    render();
  }
}

// ---------- Slot Input Helpers ----------

function getActiveEditor() {
  if (state.view !== 'ROOM') return null;
  if (state.phase === 'SETTING' && !state.myReady) {
    return {
      slots: state.secretSlots,
      getCursor: () => state.secretCursor,
      setCursor: (c) => { state.secretCursor = c; },
      onSubmit: handleLockSecret,
    };
  }
  if (state.phase === 'PLAYING' && state.pendingRound === null) {
    return {
      slots: state.guessSlots,
      getCursor: () => state.guessCursor,
      setCursor: (c) => { state.guessCursor = c; },
      onSubmit: handleSubmitGuess,
    };
  }
  return null;
}

function inputTileChar(ch) {
  const editor = getActiveEditor();
  if (!editor || !isAllowedTile(ch)) return;
  const cursor = editor.getCursor();
  editor.slots[cursor] = ch;
  if (cursor < EQUATION_LENGTH - 1) {
    editor.setCursor(cursor + 1);
  }
  render();
}

function backspaceTile() {
  const editor = getActiveEditor();
  if (!editor) return;
  let cursor = editor.getCursor();
  if (editor.slots[cursor]) {
    editor.slots[cursor] = '';
  } else if (cursor > 0) {
    cursor -= 1;
    editor.slots[cursor] = '';
    editor.setCursor(cursor);
  }
  render();
}

function moveCursor(delta) {
  const editor = getActiveEditor();
  if (!editor) return;
  const next = Math.max(0, Math.min(EQUATION_LENGTH - 1, editor.getCursor() + delta));
  editor.setCursor(next);
  render();
}

function clearActiveEditor() {
  const editor = getActiveEditor();
  if (!editor) return;
  editor.slots.fill('');
  editor.setCursor(0);
  render();
}

// ---------- Hint Colors for Keypad ----------

function computeKeyHints() {
  const rank = { red: 1, yellow: 2, green: 3 };
  const map = Object.create(null);
  for (const item of state.myGuesses) {
    for (let i = 0; i < EQUATION_LENGTH; i++) {
      const ch = item.guess[i];
      const color = item.colors[i];
      const prev = map[ch];
      if (!prev || rank[color] > rank[prev]) {
        map[ch] = color;
      }
    }
  }
  return map;
}

// ---------- Rendering ----------

function render() {
  const inRoom = state.view === 'ROOM';
  el.lobbyView.classList.toggle('hidden', inRoom);
  el.roomHeader.classList.toggle('hidden', !inRoom);
  el.roomView.classList.toggle('hidden', !inRoom);

  if (!inRoom) {
    el.modeBadge.textContent = hasFirebaseConfig()
      ? 'Firebase 실시간 서버 모드'
      : 'P2P 실시간 모드 (GitHub Pages 바로 사용)';
    return;
  }

  renderHeader();
  renderPhasePanels();
}

function renderHeader() {
  el.headerRoomCode.textContent = state.roomCode || '----';
  el.headerMyName.textContent = state.myName;
  el.headerOppName.textContent = state.oppName;

  const statusEl = el.headerOppStatus;
  statusEl.classList.remove('online', 'offline');
  if (state.phase === 'WAITING') {
    statusEl.textContent = '(대기 중)';
  } else if (state.oppConnected) {
    statusEl.textContent = '(연결됨)';
    statusEl.classList.add('online');
  } else {
    statusEl.textContent = '(연결 끊김)';
    statusEl.classList.add('offline');
  }

  el.btnForfeit.classList.toggle('hidden', state.phase !== 'PLAYING');
}

function renderPhasePanels() {
  el.waitingPanel.classList.toggle('hidden', state.phase !== 'WAITING');
  el.settingPanel.classList.toggle('hidden', state.phase !== 'SETTING');
  el.resultPanel.classList.toggle('hidden', state.phase !== 'FINISHED');
  el.arenaPanel.classList.toggle(
    'hidden',
    state.phase !== 'PLAYING' && state.phase !== 'FINISHED'
  );

  if (state.phase === 'WAITING') {
    el.phaseLabel.textContent = '상대방 기다리는 중';
    el.phaseSub.textContent = '방 코드나 초대 링크를 친구에게 보내주세요';
    el.waitingRoomCode.textContent = state.roomCode;
    return;
  }

  if (state.phase === 'SETTING') {
    el.phaseLabel.textContent = '1단계 · 정답 수식 설정';
    el.phaseSub.textContent = '서로의 정답을 가리고 올바른 9자리 수식을 정합니다';
    renderSettingPanel();
    return;
  }

  if (state.phase === 'PLAYING') {
    el.phaseLabel.textContent = '2단계 · 실시간 수식 대전';
    el.phaseSub.textContent = '먼저 9칸 모두 초록불을 켜면 승리!';
    renderArena();
    return;
  }

  if (state.phase === 'FINISHED') {
    el.phaseLabel.textContent = '게임 종료';
    el.phaseSub.textContent = '';
    renderResultPanel();
    renderArena();
  }
}

function renderSettingPanel() {
  el.oppReadyPill.textContent = state.oppReady
    ? `${state.oppName} 준비 완료!`
    : `${state.oppName} 작성 중...`;
  el.oppReadyPill.className = `ready-pill ${state.oppReady ? 'done' : 'pending'}`;

  renderEditableSlots(el.secretSlots, state.secretSlots, state.secretCursor, 'slot-editable', (idx) => {
    if (!state.myReady) {
      state.secretCursor = idx;
      render();
    }
  });

  const filledCount = state.secretSlots.filter(Boolean).length;
  const raw = getSlotsString(state.secretSlots);
  el.secretValidation.className = 'validation-msg';

  if (state.myReady) {
    el.secretValidation.textContent = `확정 완료 (${state.mySecret}) · 상대방을 기다리는 중입니다...`;
    el.secretValidation.classList.add('ok');
    el.btnLockSecret.disabled = true;
    el.btnRandomSecret.disabled = true;
    el.btnClearSecret.disabled = true;
  } else {
    el.btnRandomSecret.disabled = false;
    el.btnClearSecret.disabled = false;
    if (filledCount < EQUATION_LENGTH) {
      el.secretValidation.textContent = `${EQUATION_LENGTH}자리를 모두 채워주세요. (${filledCount}/${EQUATION_LENGTH})`;
      el.btnLockSecret.disabled = true;
    } else {
      const res = validateSecretEquation(raw);
      if (res.valid) {
        el.secretValidation.textContent = `유효한 수식입니다! (양변 값: ${res.value})`;
        el.secretValidation.classList.add('ok');
        el.btnLockSecret.disabled = false;
      } else {
        el.secretValidation.textContent = res.reason;
        el.secretValidation.classList.add('err');
        el.btnLockSecret.disabled = true;
      }
    }
  }

  renderKeypad(el.settingKeypad, null);
}

function renderResultPanel() {
  const isWin = state.winner === 'me';
  el.resultPanel.className = `card-panel result-panel ${isWin ? 'win' : 'lose'}`;
  el.resultTitle.textContent = isWin ? '승리!' : '패배';
  el.resultDesc.textContent = state.winReason;
  el.revealedLabel.textContent = `${state.oppName}의 정답 수식`;

  const displaySecret = state.oppSecret || '?????????';
  renderStaticTiles(el.revealedTiles, displaySecret.split(''), () => 'tile-white');

  el.btnRematch.disabled = state.myRematch;
  el.btnRematch.textContent = state.myRematch ? '상대방 수락 대기 중...' : '다시 하기 (재대결)';

  if (state.oppRematch && !state.myRematch) {
    el.rematchStatus.textContent = `${state.oppName} 님이 재대결을 기다리고 있습니다.`;
  } else if (state.myRematch && !state.oppRematch) {
    el.rematchStatus.textContent = `${state.oppName} 님에게 재대결을 요청했습니다.`;
  } else {
    el.rematchStatus.textContent = '';
  }
}

function renderArena() {
  el.myTargetName.textContent = `${state.oppName}의 수식`;
  el.oppBoardName.textContent = state.oppName;

  renderHistoryList(el.myHistory, state.myGuesses);
  renderStaticTiles(el.mySecretDisplay, state.mySecret.split(''), () => 'tile-white');
  renderHistoryList(el.oppHistory, state.oppGuesses);
  el.oppEmptyHint.classList.toggle('hidden', state.oppGuesses.length > 0);

  const isPlaying = state.phase === 'PLAYING';
  el.guessInputArea.classList.toggle('hidden', !isPlaying);

  if (isPlaying) {
    el.nextRoundNum.textContent = String(state.myGuesses.length + 1);
    renderEditableSlots(el.guessSlots, state.guessSlots, state.guessCursor, 'guess-slot', (idx) => {
      state.guessCursor = idx;
      render();
    });

    const isFilled = state.guessSlots.every(Boolean);
    el.btnSubmitGuess.disabled = !isFilled || state.pendingRound !== null;
    el.btnSubmitGuess.textContent = state.pendingRound !== null ? '판정 중...' : '제출';
    renderKeypad(el.playKeypad, computeKeyHints());
  }
}

function renderEditableSlots(container, slots, cursor, extraClass, onSelect) {
  container.innerHTML = '';
  for (let i = 0; i < EQUATION_LENGTH; i++) {
    const tile = document.createElement('div');
    const val = slots[i];
    tile.className = `tile ${extraClass} ${val ? '' : 'empty'} ${i === cursor ? 'active-cursor' : ''}`;
    tile.textContent = val || '';
    tile.addEventListener('click', () => onSelect(i));
    container.appendChild(tile);
  }
}

function renderStaticTiles(container, chars, colorClassFn) {
  container.innerHTML = '';
  for (let i = 0; i < EQUATION_LENGTH; i++) {
    const tile = document.createElement('div');
    tile.className = `tile ${colorClassFn(i, chars[i])}`;
    tile.textContent = chars[i] || '';
    container.appendChild(tile);
  }
}

function renderHistoryList(container, items) {
  container.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'guess-row';

    const num = document.createElement('span');
    num.className = 'round-num';
    num.textContent = String(item.round);

    const slots = document.createElement('div');
    slots.className = 'slots-row';
    renderStaticTiles(slots, item.guess.split(''), (i) => `tile-${item.colors[i]}`);

    row.appendChild(num);
    row.appendChild(slots);
    container.appendChild(row);
  }
}

function renderKeypad(container, hints) {
  container.innerHTML = '';

  const digitRow = document.createElement('div');
  digitRow.className = 'keypad-row digits';
  for (const d of DIGIT_TILES) {
    digitRow.appendChild(makeKeyButton(d, false, hints?.[d]));
  }

  const opRow = document.createElement('div');
  opRow.className = 'keypad-row ops';
  for (const op of OPERATOR_TILES) {
    opRow.appendChild(makeKeyButton(op, true, hints?.[op]));
  }

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'key-btn util';
  backBtn.textContent = '⌫';
  backBtn.title = '지우기';
  backBtn.addEventListener('click', backspaceTile);

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'key-btn util';
  clearBtn.textContent = '초기화';
  clearBtn.addEventListener('click', clearActiveEditor);

  opRow.appendChild(backBtn);
  opRow.appendChild(clearBtn);

  container.appendChild(digitRow);
  container.appendChild(opRow);
}

function makeKeyButton(label, isOp, hintColor) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `key-btn ${isOp ? 'op' : ''} ${hintColor ? `hint-${hintColor}` : ''}`;
  btn.textContent = label;
  btn.addEventListener('click', () => inputTileChar(label));
  return btn;
}

// ---------- Clipboard & Events ----------

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    showToast(`복사할 내용: ${text}`);
  }
}

function getInviteUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('room', state.roomCode);
  return url.toString();
}

function bindEvents() {
  el.btnCreateRoom.addEventListener('click', handleCreateRoom);
  el.btnJoinRoom.addEventListener('click', handleJoinRoom);
  el.btnPlayBot.addEventListener('click', handleStartBot);
  el.inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleJoinRoom();
  });

  el.btnCopyCode.addEventListener('click', () =>
    copyText(state.roomCode, `방 코드(${state.roomCode})를 복사했습니다!`)
  );
  el.btnWaitingCopyCode.addEventListener('click', () =>
    copyText(state.roomCode, `방 코드(${state.roomCode})를 복사했습니다!`)
  );
  el.btnCopyLink.addEventListener('click', () =>
    copyText(getInviteUrl(), '초대 링크를 복사했습니다!')
  );
  el.btnWaitingCopyLink.addEventListener('click', () =>
    copyText(getInviteUrl(), '초대 링크를 복사했습니다!')
  );

  el.btnLeave.addEventListener('click', handleLeaveRoom);
  el.btnForfeit.addEventListener('click', handleForfeit);

  el.btnRandomSecret.addEventListener('click', handleSecretRandom);
  el.btnClearSecret.addEventListener('click', handleSecretClear);
  el.btnLockSecret.addEventListener('click', handleLockSecret);
  el.btnSubmitGuess.addEventListener('click', handleSubmitGuess);
  el.btnRematch.addEventListener('click', handleRematchClick);

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const editor = getActiveEditor();
    if (!editor) return;

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Backspace') {
      e.preventDefault();
      backspaceTile();
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      editor.slots[editor.getCursor()] = '';
      render();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveCursor(-1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      moveCursor(1);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      editor.onSubmit();
      return;
    }

    const mapped = normalizeInput(e.key);
    if (mapped.length === 1 && isAllowedTile(mapped)) {
      e.preventDefault();
      inputTileChar(mapped);
    }
  });

  document.addEventListener('paste', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const editor = getActiveEditor();
    if (!editor) return;

    const text = e.clipboardData?.getData('text') || '';
    const norm = normalizeInput(text);
    if (norm.length === EQUATION_LENGTH && [...norm].every(isAllowedTile)) {
      e.preventDefault();
      fillSlotsFromString(editor.slots, norm);
      editor.setCursor(EQUATION_LENGTH - 1);
      render();
    }
  });
}

function init() {
  el.inputNickname.value = state.myName;
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  if (roomParam) {
    el.inputRoomCode.value = roomParam.toUpperCase().slice(0, 6);
  }
  bindEvents();
  render();
}

init();
