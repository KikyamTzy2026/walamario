import { Network } from "./network.js";
import { Game } from "./game.js";
import { getProfile } from "./profile.js";

export const Lobby = {
  currentPlayers: {},
  currentRoom: {},
  started: false,

  init() {
    document.getElementById("btn-lobby-leave").addEventListener("click", async () => {
      await Network.leaveRoom();
      this.started = false;
      this.goTo("screen-menu");
    });

    document.getElementById("btn-ready").addEventListener("click", async () => {
      const me = this.currentPlayers[Network.uid];
      const nowReady = !(me && me.ready);
      await Network.setReady(nowReady);
      document.getElementById("btn-ready").textContent = nowReady ? "UNREADY" : "READY";
    });

    document.getElementById("btn-host-start").addEventListener("click", async () => {
      await Network.startMatch();
    });
  },

  goTo(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(id).classList.add("active");
  },

  async enter(roomCode) {
    this.started = false;
    document.getElementById("lobby-room-code").textContent = roomCode;
    this.goTo("screen-lobby");
    Network.onRoomUpdate((room) => this.onRoom(room));
    Network.onPlayersUpdate((players) => this.onPlayers(players));
  },

  onRoom(room) {
    if (!room) return;
    this.currentRoom = room;
    document.getElementById("lobby-status-text").textContent = (room.status || "waiting").toUpperCase();
    const isHost = room.host === Network.uid;
    document.getElementById("btn-host-start").style.display = isHost ? "block" : "none";

    if (room.status === "playing" && !this.started) {
      this.started = true;
      Game.start(this.currentPlayers, room);
    }
  },

  onPlayers(players) {
    this.currentPlayers = players || {};
    const list = document.getElementById("lobby-player-list");
    list.innerHTML = "";
    const entries = Object.entries(this.currentPlayers);
    document.getElementById("lobby-count").textContent = String(entries.length);
    entries.forEach(([id, p]) => {
      const li = document.createElement("li");
      if (p.ready) li.classList.add("ready");
      li.innerHTML = `<span><span style="color:${p.color || '#e52521'}">●</span> ${p.name || "MARIO"}</span>
        <span class="ready-tag">${p.ready ? "READY" : ""}</span>`;
      list.appendChild(li);
    });
    const me = this.currentPlayers[Network.uid];
    if (me) {
      document.getElementById("btn-ready").textContent = me.ready ? "UNREADY" : "READY";
    }
  }
};
