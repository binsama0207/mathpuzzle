/**
 * Firebase Realtime Database 기반 실시간 방 트랜스포트 (선택 사항)
 * config.js에 FIREBASE_CONFIG가 채워져 있을 때 자동으로 활성화됩니다.
 * 각자의 정답 수식은 브라우저 내 로컬에만 보관하고, 추리/채점 결과만 교환하여 보안을 유지합니다.
 */
import { APP_CONFIG } from './config.js';
import { generateRoomCode } from './transport-peer.js';

let firebaseSdkPromise = null;

async function loadFirebaseSdk() {
  if (!firebaseSdkPromise) {
    firebaseSdkPromise = Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js'),
    ]).then(([appMod, dbMod]) => {
      const app = appMod.getApps().length
        ? appMod.getApp()
        : appMod.initializeApp(APP_CONFIG.FIREBASE_CONFIG);
      const db = dbMod.getDatabase(app);
      return { db, ...dbMod };
    });
  }
  return firebaseSdkPromise;
}

export class FirebaseTransport {
  constructor(handlers) {
    this.handlers = handlers;
    this.role = null;
    this.oppRole = null;
    this.roomCode = '';
    this.myName = '';
    this.unsubscribers = [];
    this.seenEventKeys = new Set();
    this.sdk = null;
    this.closed = false;
  }

  async createRoom(myName) {
    this.sdk = await loadFirebaseSdk();
    this.role = 'host';
    this.oppRole = 'guest';
    this.myName = myName;
    this.closed = false;

    const { db, ref, get, set } = this.sdk;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode(4);
      const roomRef = ref(db, `rooms/${code}`);
      const snap = await get(roomRef);
      if (snap.exists()) continue;

      await set(roomRef, {
        createdAt: Date.now(),
        host: { name: myName, online: true },
      });
      this.roomCode = code;
      this._attachListeners();
      return code;
    }
    throw new Error('방 생성에 실패했습니다. 다시 시도해주세요.');
  }

  async joinRoom(roomCode, myName) {
    this.sdk = await loadFirebaseSdk();
    this.role = 'guest';
    this.oppRole = 'host';
    this.roomCode = roomCode.toUpperCase().trim();
    this.myName = myName;
    this.closed = false;

    const { db, ref, get, set } = this.sdk;
    const roomRef = ref(db, `rooms/${this.roomCode}`);
    const snap = await get(roomRef);
    if (!snap.exists()) {
      throw new Error(`방 코드(${this.roomCode})를 찾을 수 없습니다.`);
    }
    const data = snap.val();
    if (data.guest && data.guest.online) {
      throw new Error('이미 정원이 가득 찬 방입니다.');
    }

    await set(ref(db, `rooms/${this.roomCode}/guest`), {
      name: myName,
      online: true,
    });
    this._attachListeners();
    if (data.host?.name) {
      this.handlers.onOpponentJoined?.(data.host.name);
      this.handlers.onOpponentConnectionChange?.(Boolean(data.host.online));
    }
    return this.roomCode;
  }

  _attachListeners() {
    const { db, ref, onValue, onChildAdded, onDisconnect, set } = this.sdk;
    const myOnlineRef = ref(db, `rooms/${this.roomCode}/${this.role}/online`);
    const connRef = ref(db, '.info/connected');

    const unsubConn = onValue(connRef, (snap) => {
      if (snap.val() === true) {
        onDisconnect(myOnlineRef).set(false);
        set(myOnlineRef, true);
      }
    });
    this.unsubscribers.push(unsubConn);

    let opponentNotified = this.role === 'guest';
    const oppRef = ref(db, `rooms/${this.roomCode}/${this.oppRole}`);
    const unsubOpp = onValue(oppRef, (snap) => {
      const opp = snap.val();
      if (!opp) return;
      if (!opponentNotified && opp.name) {
        opponentNotified = true;
        this.handlers.onOpponentJoined?.(opp.name);
      }
      this.handlers.onOpponentConnectionChange?.(Boolean(opp.online));
    });
    this.unsubscribers.push(unsubOpp);

    const oppEventsRef = ref(db, `rooms/${this.roomCode}/events/${this.oppRole}`);
    const unsubEvents = onChildAdded(oppEventsRef, (snap) => {
      if (this.closed || this.seenEventKeys.has(snap.key)) return;
      this.seenEventKeys.add(snap.key);
      const msg = snap.val();
      if (msg) {
        this.handlers.onMessage?.(msg);
      }
    });
    this.unsubscribers.push(unsubEvents);
  }

  async sendMessage(payload) {
    if (!this.sdk || !this.roomCode || this.closed) return;
    const { db, ref, push, set } = this.sdk;
    const myEventsRef = ref(db, `rooms/${this.roomCode}/events/${this.role}`);
    const newRef = push(myEventsRef);
    await set(newRef, payload);
  }

  destroy() {
    this.closed = true;
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this.unsubscribers = [];
    if (this.sdk && this.roomCode && this.role) {
      const { db, ref, set } = this.sdk;
      set(ref(db, `rooms/${this.roomCode}/${this.role}/online`), false).catch(() => {});
    }
  }
}
