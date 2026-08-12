// =====================================================
// ALAW MARIO ONLINE - FIREBASE NETWORK
// =====================================================

import { db, authReady, firebaseReady } from "./firebase-config.js";
import {
  ref, set, update, onValue, onDisconnect, remove, get, off
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

export const Network = {
  uid: null,
  roomId: null,
  roomRef: null,
  playersRef: null,
  myPlayerRef: null,
  listeners: [],
  offline: false,

  async init() {
    this.uid = await authReady;
    this.offline = !firebaseReady || !db;
    return this.uid;
  },

  generateRoomCode() {
    return "MARIO" + (Math.floor(Math.random() * 9) + 1);
  },

  ensureOnline() {
    if (this.offline || !db) {
      throw new Error("Firebase not ready. Enable Anonymous Auth + Realtime Database.");
    }
  },

  async createRoom(profile) {
    await this.init();
    this.ensureOnline();
    let code = this.generateRoomCode();
    for (let i = 0; i < 5; i++) {
      const snap = await get(ref(db, `rooms/${code}`));
      if (!snap.exists()) break;
      code = this.generateRoomCode();
    }
    await set(ref(db, `rooms/${code}`), {
      status: "waiting",
      host: this.uid,
      createdAt: Date.now(),
      matchStartAt: 0,
      maxPlayers: 5
    });
    await this.joinRoom(code, profile);
    return code;
  },

  async joinRoom(code, profile) {
    await this.init();
    this.ensureOnline();
    code = code.toUpperCase().trim();
    const roomSnap = await get(ref(db, `rooms/${code}`));
    if (!roomSnap.exists()) throw new Error("Room not found");

    const playersSnap = await get(ref(db, `rooms/${code}/players`));
    const count = playersSnap.exists() ? Object.keys(playersSnap.val()).length : 0;
    if (count >= 5) throw new Error("Room is full (max 5)");

    this.roomId = code;
    this.roomRef = ref(db, `rooms/${code}`);
    this.playersRef = ref(db, `rooms/${code}/players`);
    this.myPlayerRef = ref(db, `rooms/${code}/players/${this.uid}`);

    await set(this.myPlayerRef, {
      name: profile.name || "MARIO",
      color: profile.color || "#e52521",
      x: 64, y: 320,
      vx: 0, vy: 0,
      facing: 1,
      alive: true,
      finished: false,
      finishTime: 0,
      coins: 0,
      ready: false,
      kills: 0,
      lastUpdate: Date.now()
    });
    onDisconnect(this.myPlayerRef).remove();
    return code;
  },

  async leaveRoom() {
    if (this.myPlayerRef) await remove(this.myPlayerRef).catch(() => {});
    this.clearListeners();
    this.roomId = null;
    this.roomRef = null;
    this.playersRef = null;
    this.myPlayerRef = null;
  },

  clearListeners() {
    this.listeners.forEach(({ refObj, cb }) => {
      try { off(refObj, "value", cb); } catch (_) {}
    });
    this.listeners = [];
  },

  onRoomUpdate(cb) {
    if (!this.roomRef) return;
    const h = (s) => cb(s.val());
    onValue(this.roomRef, h);
    this.listeners.push({ refObj: this.roomRef, cb: h });
  },

  onPlayersUpdate(cb) {
    if (!this.playersRef) return;
    const h = (s) => cb(s.val() || {});
    onValue(this.playersRef, h);
    this.listeners.push({ refObj: this.playersRef, cb: h });
  },

  async setReady(ready) {
    if (!this.myPlayerRef) return;
    await update(this.myPlayerRef, { ready });
  },

  async startMatch() {
    if (!this.roomRef) return;
    await update(this.roomRef, { status: "playing", matchStartAt: Date.now() });
  },

  async endMatch() {
    if (!this.roomRef) return;
    await update(this.roomRef, { status: "ended" });
  },

  async resetForRematch() {
    if (!this.roomRef) return;
    await update(this.roomRef, { status: "waiting" });
    const snap = await get(this.playersRef);
    const players = snap.val() || {};
    const updates = {};
    Object.keys(players).forEach((pid) => {
      updates[`${pid}/ready`] = false;
      updates[`${pid}/alive`] = true;
      updates[`${pid}/finished`] = false;
      updates[`${pid}/finishTime`] = 0;
      updates[`${pid}/coins`] = 0;
      updates[`${pid}/x`] = 64;
      updates[`${pid}/y`] = 320;
    });
    await update(this.playersRef, updates);
  },

  async updateMyState(state) {
    if (!this.myPlayerRef) return;
    try {
      await update(this.myPlayerRef, { ...state, lastUpdate: Date.now() });
    } catch (_) {}
  },

  async setFinished(time, coins) {
    if (!this.myPlayerRef) return;
    await update(this.myPlayerRef, {
      finished: true,
      finishTime: time,
      coins,
      alive: true
    });
  }
};
