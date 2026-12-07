/**
 * 혼자 연습하기용 로컬 AI 봇 상대 트랜스포트
 */
import {
  ALLOWED_TILES,
  EQUATION_LENGTH,
  generateRandomEquation,
  gradeGuess,
} from './math-engine.js';
import { generateRoomCode } from './transport-peer.js';

export class BotTransport {
  constructor(handlers) {
    this.handlers = handlers;
    this.roomCode = 'BOT0';
    this.botSecret = '';
    this.botRound = 0;
    this.botTimer = null;
    this.closed = false;
    this.knownGreen = new Array(EQUATION_LENGTH).fill(null);
    this.eliminatedChars = new Set();
    this.presentChars = new Set();
    this.triedGuesses = new Set();
  }

  async createRoom() {
    this.roomCode = generateRoomCode(4);
    this.closed = false;
    this._resetBotBrain();

    setTimeout(() => {
      if (this.closed) return;
      this.handlers.onOpponentJoined?.('AI 봇');
      this.handlers.onOpponentConnectionChange?.(true);
    }, 350);

    return this.roomCode;
  }

  _resetBotBrain() {
    this.botSecret = generateRandomEquation();
    this.botRound = 0;
    this.knownGreen = new Array(EQUATION_LENGTH).fill(null);
    this.eliminatedChars.clear();
    this.presentChars.clear();
    this.triedGuesses.clear();
    this._stopBotLoop();
  }

  _stopBotLoop() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  _scheduleBotReady() {
    setTimeout(() => {
      if (this.closed) return;
      this.handlers.onMessage?.({ type: 'READY' });
      this._scheduleNextBotGuess(2800);
    }, 900);
  }

  _scheduleNextBotGuess(delayMs = 4200) {
    this._stopBotLoop();
    this.botTimer = setTimeout(() => {
      if (this.closed) return;
      this.botRound += 1;
      const guess = this._pickBotGuess();
      this.triedGuesses.add(guess);
      this.handlers.onMessage?.({
        type: 'GUESS',
        round: this.botRound,
        guess,
      });
    }, delayMs);
  }

  _pickBotGuess() {
    // 1라운드에는 기호 탐색용 조합 사용
    if (this.botRound === 1) {
      return '+×÷^01=45';
    }
    const candidatePool = ALLOWED_TILES.filter((ch) => !this.eliminatedChars.has(ch));
    const preferred = [...this.presentChars];

    for (let attempt = 0; attempt < 50; attempt++) {
      const chars = [];
      for (let i = 0; i < EQUATION_LENGTH; i++) {
        if (this.knownGreen[i]) {
          chars.push(this.knownGreen[i]);
        } else if (preferred.length > 0 && Math.random() < 0.6) {
          chars.push(preferred[Math.floor(Math.random() * preferred.length)]);
        } else if (candidatePool.length > 0) {
          chars.push(candidatePool[Math.floor(Math.random() * candidatePool.length)]);
        } else {
          chars.push(ALLOWED_TILES[Math.floor(Math.random() * ALLOWED_TILES.length)]);
        }
      }
      const eq = chars.join('');
      if (!this.triedGuesses.has(eq)) {
        return eq;
      }
    }
    return generateRandomEquation();
  }

  sendMessage(payload) {
    if (this.closed) return;

    switch (payload.type) {
      case 'READY':
        this._scheduleBotReady();
        break;
      case 'GUESS': {
        const result = gradeGuess(this.botSecret, payload.guess);
        setTimeout(() => {
          if (this.closed) return;
          this.handlers.onMessage?.({
            type: 'GUESS_RESULT',
            round: payload.round,
            guess: payload.guess,
            colors: result.colors,
            solved: result.solved,
            secret: result.solved ? this.botSecret : undefined,
          });
          if (result.solved) {
            this._stopBotLoop();
          }
        }, 120);
        break;
      }
      case 'GUESS_RESULT': {
        // 봇 자신의 추리 결과 학습
        const { guess, colors, solved } = payload;
        for (let i = 0; i < EQUATION_LENGTH; i++) {
          const ch = guess[i];
          if (colors[i] === 'green') {
            this.knownGreen[i] = ch;
            this.presentChars.add(ch);
            this.eliminatedChars.delete(ch);
          } else if (colors[i] === 'yellow') {
            this.presentChars.add(ch);
            this.eliminatedChars.delete(ch);
          } else if (!this.presentChars.has(ch)) {
            this.eliminatedChars.add(ch);
          }
        }
        if (solved) {
          this._stopBotLoop();
          this.handlers.onMessage?.({
            type: 'REVEAL_SECRET',
            secret: this.botSecret,
          });
        } else {
          this._scheduleNextBotGuess(3800);
        }
        break;
      }
      case 'FORFEIT':
        this._stopBotLoop();
        this.handlers.onMessage?.({
          type: 'REVEAL_SECRET',
          secret: this.botSecret,
        });
        break;
      case 'REMATCH_REQUEST':
        this._resetBotBrain();
        setTimeout(() => {
          if (this.closed) return;
          this.handlers.onMessage?.({ type: 'REMATCH_REQUEST' });
        }, 400);
        break;
      default:
        break;
    }
  }

  destroy() {
    this.closed = true;
    this._stopBotLoop();
  }
}
