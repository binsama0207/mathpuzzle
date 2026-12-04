/**
 * PeerJS (WebRTC P2P) 기반 실시간 온라인 대전 트랜스포트
 * 별도 백엔드 서버/DB 설정 없이 GitHub Pages에서 바로 동작합니다.
 */
import { APP_CONFIG } from './config.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(len = 4) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export class PeerTransport {
  constructor(handlers) {
    this.handlers = handlers;
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest'
    this.roomCode = '';
    this.myName = '';
    this.heartbeatTimer = null;
    this.lastSeen = 0;
    this.closed = false;
  }

  _ensurePeerJsLoaded() {
    if (typeof window.Peer !== 'function') {
      throw new Error('PeerJS 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해주세요.');
    }
  }

  async createRoom(myName) {
    this._ensurePeerJsLoaded();
    this.role = 'host';
    this.myName = myName;
    this.closed = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode(4);
      const peerId = `${APP_CONFIG.PEER_NAMESPACE}-${code}`;
      try {
        await this._openPeer(peerId);
        this.roomCode = code;
        this._listenForGuest();
        return code;
      } catch (err) {
        if (err?.type === 'unavailable-id' && attempt < 4) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('방 코드를 생성하지 못했습니다. 다시 시도해주세요.');
  }

  async joinRoom(roomCode, myName) {
    this._ensurePeerJsLoaded();
    this.role = 'guest';
    this.roomCode = roomCode.toUpperCase().trim();
    this.myName = myName;
    this.closed = false;

    await this._openPeer();
    const targetId = `${APP_CONFIG.PEER_NAMESPACE}-${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('방에 연결할 수 없습니다. 방 코드를 다시 확인해주세요.'));
      }, 10000);

      const conn = this.peer.connect(targetId, { reliable: true });
      this.conn = conn;

      conn.on('open', () => {
        this._sendRaw({ type: 'HELLO', name: this.myName });
      });

      conn.on('data', (msg) => {
        if (msg?.type === 'WELCOME') {
          clearTimeout(timeout);
          this._attachConnection(conn);
          this.handlers.onOpponentJoined?.(msg.hostName);
          resolve(this.roomCode);
          return;
        }
        if (msg?.type === 'ROOM_FULL') {
          clearTimeout(timeout);
          conn.close();
          reject(new Error('이미 정원이 가득 찬 방입니다.'));
          return;
        }
        this._handleData(msg);
      });

      conn.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });

      this.peer.once('error', (err) => {
        clearTimeout(timeout);
        if (err?.type === 'peer-unavailable') {
          reject(new Error(`방 코드(${this.roomCode})를 찾을 수 없습니다.`));
        } else {
          reject(err);
        }
      });
    });
  }

  _openPeer(id) {
    return new Promise((resolve, reject) => {
      const peer = id ? new window.Peer(id) : new window.Peer();
      const onError = (err) => {
        peer.destroy();
        reject(err);
      };
      peer.once('error', onError);
      peer.once('open', () => {
        peer.off('error', onError);
        this.peer = peer;
        this.peer.on('error', (err) => {
          if (!this.closed) {
            this.handlers.onError?.(err.message || '네트워크 오류가 발생했습니다.');
          }
        });
        resolve(peer);
      });
    });
  }

  _listenForGuest() {
    this.peer.on('connection', (conn) => {
      if (this.conn && this.conn.open) {
        conn.on('open', () => {
          conn.send({ type: 'ROOM_FULL' });
          setTimeout(() => conn.close(), 200);
        });
        return;
      }

      this.conn = conn;
      conn.on('data', (msg) => {
        if (msg?.type === 'HELLO') {
          this._attachConnection(conn);
          this._sendRaw({ type: 'WELCOME', hostName: this.myName });
          this.handlers.onOpponentJoined?.(msg.name);
          return;
        }
        this._handleData(msg);
      });
    });
  }

  _attachConnection(conn) {
    this.lastSeen = Date.now();
    this.handlers.onOpponentConnectionChange?.(true);

    conn.on('close', () => {
      if (!this.closed) {
        this.handlers.onOpponentConnectionChange?.(false);
      }
      this._stopHeartbeat();
    });

    conn.on('error', () => {
      if (!this.closed) {
        this.handlers.onOpponentConnectionChange?.(false);
      }
    });

    this._stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (!this.conn || !this.conn.open) {
        this.handlers.onOpponentConnectionChange?.(false);
        return;
      }
      this._sendRaw({ type: 'PING' });
      if (Date.now() - this.lastSeen > 10000) {
        this.handlers.onOpponentConnectionChange?.(false);
      }
    }, 3000);
  }

  _stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _handleData(msg) {
    if (!msg || typeof msg !== 'object') return;
    this.lastSeen = Date.now();
    this.handlers.onOpponentConnectionChange?.(true);

    switch (msg.type) {
      case 'PING':
        this._sendRaw({ type: 'PONG' });
        break;
      case 'PONG':
        break;
      case 'READY':
      case 'UNREADY':
      case 'GUESS':
      case 'GUESS_RESULT':
      case 'REVEAL_SECRET':
      case 'FORFEIT':
      case 'REMATCH_REQUEST':
        this.handlers.onMessage?.(msg);
        break;
      default:
        break;
    }
  }

  _sendRaw(payload) {
    if (this.conn && this.conn.open) {
      this.conn.send(payload);
    }
  }

  sendMessage(payload) {
    this._sendRaw(payload);
  }

  destroy() {
    this.closed = true;
    this._stopHeartbeat();
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
  }
}
