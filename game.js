// =====================================================
// ALAW MARIO ONLINE - PLATFORMER ENGINE
// =====================================================

import { TILE, LEVEL_ROWS, buildLevel, tileAt, isSolid } from "./map.js";
import { Network } from "./network.js";

const GRAVITY = 1600;
const MOVE_SPEED = 220;
const JUMP_V = -520;
const MAX_FALL = 700;
const MATCH_SEC = 120;
const PLAYER_W = 24;
const PLAYER_H = 28;

export const Game = {
  canvas: null,
  ctx: null,
  level: null,
  grid: null,
  enemies: [],
  running: false,
  ended: false,
  matchStart: 0,
  localId: null,
  local: null,
  remotes: new Map(),
  keys: {},
  camX: 0,
  lastNet: 0,
  coins: 0,
  finished: false,
  finishTime: 0,
  hitBlocks: new Set(), // "x,y" popped question blocks

  init() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (e) => this.onKey(e, true));
    window.addEventListener("keyup", (e) => this.onKey(e, false));

    document.getElementById("btn-play-again").addEventListener("click", async () => {
      await Network.resetForRematch();
      this.goScreen("screen-lobby");
    });
    document.getElementById("btn-return-lobby").addEventListener("click", () => {
      this.goScreen("screen-lobby");
    });
  },

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  },

  goScreen(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(id).classList.add("active");
  },

  onKey(e, down) {
    const codes = ["ArrowLeft", "ArrowRight", "ArrowUp", "KeyA", "KeyD", "KeyW", "KeyZ", "Space"];
    if (codes.includes(e.code)) e.preventDefault();
    this.keys[e.code] = down;
  },

  start(players, room) {
    this.localId = Network.uid;
    this.running = true;
    this.ended = false;
    this.finished = false;
    this.finishTime = 0;
    this.coins = 0;
    this.hitBlocks = new Set();
    this.matchStart = room.matchStartAt || Date.now();
    this.remotes.clear();

    this.level = buildLevel();
    this.grid = this.level.grid.map((row) => row.slice());
    this.enemies = this.level.enemies.map((e) => ({ ...e }));

    // Spawn players slightly staggered
    let i = 0;
    Object.entries(players || {}).forEach(([id, p]) => {
      const startX = 48 + (i % 5) * 28;
      const startY = (LEVEL_ROWS - 4) * TILE;
      const state = {
        id,
        name: p.name || "MARIO",
        color: p.color || "#e52521",
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        facing: 1,
        onGround: false,
        alive: true,
        finished: false,
        finishTime: 0,
        coins: 0
      };
      if (id === this.localId) {
        this.local = state;
      } else {
        state.tx = state.x;
        state.ty = state.y;
        this.remotes.set(id, state);
      }
      i++;
    });

    if (!this.local) {
      this.local = {
        id: this.localId, name: "MARIO", color: "#e52521",
        x: 64, y: (LEVEL_ROWS - 4) * TILE, vx: 0, vy: 0,
        facing: 1, onGround: false, alive: true, finished: false, coins: 0
      };
    }

    this.goScreen("screen-game");
    document.getElementById("controls-hint").classList.remove("hidden");
    setTimeout(() => document.getElementById("controls-hint").classList.add("hidden"), 4000);

    Network.onPlayersUpdate((ps) => this.onPlayers(ps));
    Network.onRoomUpdate((r) => this.onRoom(r));

    this._last = performance.now();
    this._raf = requestAnimationFrame((t) => this.loop(t));
  },

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
  },

  onPlayers(ps) {
    if (!ps) return;
    Object.entries(ps).forEach(([id, p]) => {
      if (id === this.localId) {
        if (p.finished && !this.finished) {
          this.finished = true;
          this.finishTime = p.finishTime || this.finishTime;
        }
        return;
      }
      let r = this.remotes.get(id);
      if (!r) {
        r = {
          id, name: p.name, color: p.color,
          x: p.x || 0, y: p.y || 0, tx: p.x || 0, ty: p.y || 0,
          vx: 0, vy: 0, facing: p.facing || 1,
          alive: p.alive !== false, finished: !!p.finished,
          finishTime: p.finishTime || 0, coins: p.coins || 0
        };
        this.remotes.set(id, r);
      }
      if (typeof p.x === "number") r.tx = p.x;
      if (typeof p.y === "number") r.ty = p.y;
      if (typeof p.facing === "number") r.facing = p.facing;
      r.alive = p.alive !== false;
      r.finished = !!p.finished;
      r.finishTime = p.finishTime || 0;
      r.coins = p.coins || 0;
      r.name = p.name || r.name;
      r.color = p.color || r.color;
    });
    [...this.remotes.keys()].forEach((id) => {
      if (!ps[id]) this.remotes.delete(id);
    });
    this.updateRankHud();
  },

  onRoom(room) {
    if (!room) return;
    if (room.status === "ended" && !this.ended) {
      this.ended = true;
      this.showResult();
    }
  },

  loop(now) {
    if (!this.running) return;
    this._raf = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.033, (now - this._last) / 1000);
    this._last = now;

    this.updateTimer();
    if (this.local && this.local.alive && !this.finished) {
      this.updatePlayer(this.local, dt, true);
      this.checkCoins(this.local);
      this.checkBlocks(this.local);
      this.checkFlag(this.local);
      this.checkEnemyStomp(this.local);
    }
    this.updateEnemies(dt);
    this.interpolateRemotes(dt);
    this.sendNet(now);
    this.draw();
    this.checkAllFinished();
  },

  updateTimer() {
    const elapsed = (Date.now() - this.matchStart) / 1000;
    const left = Math.max(0, MATCH_SEC - elapsed);
    const m = Math.floor(left / 60);
    const s = Math.floor(left % 60).toString().padStart(2, "0");
    document.getElementById("hud-timer").textContent = `${m}:${s}`;
    document.getElementById("hud-coins").textContent = this.coins;
    if (left <= 0 && !this.ended) {
      this.ended = true;
      Network.endMatch();
      this.showResult();
    }
  },

  updatePlayer(p, dt, isLocal) {
    let move = 0;
    if (isLocal) {
      if (this.keys["ArrowLeft"] || this.keys["KeyA"]) move -= 1;
      if (this.keys["ArrowRight"] || this.keys["KeyD"]) move += 1;
      if ((this.keys["ArrowUp"] || this.keys["KeyW"] || this.keys["KeyZ"] || this.keys["Space"]) && p.onGround) {
        p.vy = JUMP_V;
        p.onGround = false;
      }
    }
    if (move !== 0) p.facing = move;

    p.vx = move * MOVE_SPEED;
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);

    // Horizontal
    p.x += p.vx * dt;
    this.resolveX(p);

    // Vertical
    p.y += p.vy * dt;
    p.onGround = false;
    this.resolveY(p);

    // Fall death
    if (p.y > this.level.H * TILE + 40) {
      p.x = 48;
      p.y = (LEVEL_ROWS - 4) * TILE;
      p.vx = 0;
      p.vy = 0;
      this.feed("Fell in a pit!");
    }
  },

  resolveX(p) {
    const left = p.x - PLAYER_W / 2;
    const right = p.x + PLAYER_W / 2;
    const top = p.y - PLAYER_H;
    const bot = p.y - 2;
    const tiles = this.tilesOverlapping(left, top, right, bot);
    for (const { tx, ty, t } of tiles) {
      if (!isSolid(t)) continue;
      const tileL = tx * TILE;
      const tileR = tileL + TILE;
      if (p.vx > 0) p.x = tileL - PLAYER_W / 2 - 0.1;
      else if (p.vx < 0) p.x = tileR + PLAYER_W / 2 + 0.1;
      p.vx = 0;
    }
    // world bounds
    p.x = Math.max(PLAYER_W / 2, Math.min(p.x, this.level.W * TILE - PLAYER_W / 2));
  },

  resolveY(p) {
    const left = p.x - PLAYER_W / 2 + 2;
    const right = p.x + PLAYER_W / 2 - 2;
    const top = p.y - PLAYER_H;
    const bot = p.y;
    const tiles = this.tilesOverlapping(left, top, right, bot);
    for (const { tx, ty, t } of tiles) {
      if (!isSolid(t)) continue;
      const tileT = ty * TILE;
      const tileB = tileT + TILE;
      if (p.vy > 0) {
        p.y = tileT;
        p.vy = 0;
        p.onGround = true;
      } else if (p.vy < 0) {
        p.y = tileB + PLAYER_H;
        p.vy = 0;
        // hit block from below
        if (isLocalHit(this, p) && (t === 2 || t === 3)) {
          this.bumpBlock(tx, ty);
        }
      }
    }
  },

  tilesOverlapping(l, t, r, b) {
    const out = [];
    const x0 = Math.floor(l / TILE);
    const x1 = Math.floor((r - 0.01) / TILE);
    const y0 = Math.floor(t / TILE);
    const y1 = Math.floor((b - 0.01) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        out.push({ tx, ty, t: tileAt(this.grid, tx, ty) });
      }
    }
    return out;
  },

  bumpBlock(tx, ty) {
    const key = `${tx},${ty}`;
    if (this.hitBlocks.has(key)) return;
    const t = this.grid[ty][tx];
    if (t === 3) {
      this.hitBlocks.add(key);
      this.grid[ty][tx] = 2; // becomes used brick
      this.coins += 5;
      this.feed("+5 coins!");
    } else if (t === 2) {
      // just bounce visual - no remove for multiplayer simplicity
    }
  },

  checkCoins(p) {
    const tx = Math.floor(p.x / TILE);
    const ty = Math.floor((p.y - PLAYER_H / 2) / TILE);
    if (tileAt(this.grid, tx, ty) === 6) {
      this.grid[ty][tx] = 0;
      this.coins++;
    }
    // nearby
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx, y = ty + dy;
        if (tileAt(this.grid, x, y) === 6) {
          const cx = x * TILE + TILE / 2;
          const cy = y * TILE + TILE / 2;
          if (Math.hypot(p.x - cx, p.y - PLAYER_H / 2 - cy) < 20) {
            this.grid[y][x] = 0;
            this.coins++;
          }
        }
      }
    }
  },

  checkBlocks() {},

  checkFlag(p) {
    if (this.finished) return;
    if (p.x >= this.level.flagX - 10) {
      this.finished = true;
      this.finishTime = (Date.now() - this.matchStart) / 1000;
      this.local.finished = true;
      this.local.finishTime = this.finishTime;
      Network.setFinished(this.finishTime, this.coins);
      this.feed(`Finished in ${this.finishTime.toFixed(1)}s!`);
    }
  },

  updateEnemies(dt) {
    this.enemies.forEach((e) => {
      if (!e.alive) return;
      e.x += e.vx * dt;
      // simple ground / wall bounce
      const tx = Math.floor(e.x / TILE);
      const foot = Math.floor((e.y + 2) / TILE);
      const ahead = e.vx > 0 ? Math.floor((e.x + 10) / TILE) : Math.floor((e.x - 10) / TILE);
      if (isSolid(tileAt(this.grid, ahead, foot - 1)) || !isSolid(tileAt(this.grid, ahead, foot))) {
        e.vx *= -1;
      }
      // fall with level
      if (!isSolid(tileAt(this.grid, tx, foot))) {
        e.y += 200 * dt;
      }
    });
  },

  checkEnemyStomp(p) {
    this.enemies.forEach((e) => {
      if (!e.alive) return;
      const dx = Math.abs(p.x - e.x);
      const dy = p.y - e.y;
      if (dx < 18 && dy > 0 && dy < 24 && p.vy > 0) {
        e.alive = false;
        p.vy = JUMP_V * 0.55;
        this.coins += 2;
        this.feed("Stomp! +2");
      } else if (dx < 16 && Math.abs(p.y - PLAYER_H / 2 - (e.y - 8)) < 16 && p.vy <= 0) {
        // hit from side - bounce back
        p.x += p.facing * -40;
        p.vy = -200;
      }
    });
  },

  interpolateRemotes(dt) {
    this.remotes.forEach((r) => {
      if (typeof r.tx === "number") {
        r.x += (r.tx - r.x) * Math.min(1, dt * 14);
        r.y += (r.ty - r.y) * Math.min(1, dt * 14);
      }
    });
  },

  sendNet(now) {
    if (now - this.lastNet < 40) return;
    this.lastNet = now;
    if (!this.local) return;
    Network.updateMyState({
      x: this.local.x,
      y: this.local.y,
      facing: this.local.facing,
      alive: this.local.alive,
      finished: this.finished,
      finishTime: this.finishTime,
      coins: this.coins
    });
  },

  updateRankHud() {
    const rows = [];
    if (this.local) {
      rows.push({
        id: this.localId,
        name: this.local.name,
        x: this.local.x,
        finished: this.finished,
        finishTime: this.finishTime,
        coins: this.coins,
        you: true
      });
    }
    this.remotes.forEach((r) => {
      rows.push({
        id: r.id, name: r.name, x: r.x,
        finished: r.finished, finishTime: r.finishTime, coins: r.coins, you: false
      });
    });
    rows.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.x - a.x;
    });
    const el = document.getElementById("hud-rank");
    el.innerHTML = rows.map((r, i) => {
      const tag = r.finished ? `✓ ${r.finishTime.toFixed(1)}s` : `${Math.floor(r.x / TILE)}m`;
      return `<div>${i + 1}. ${r.you ? "<b>" : ""}${r.name}${r.you ? "</b>" : ""} <span style="opacity:.7">${tag}</span></div>`;
    }).join("");
  },

  checkAllFinished() {
    if (this.ended) return;
    const total = 1 + this.remotes.size;
    if (total < 1) return;
    let done = this.finished ? 1 : 0;
    this.remotes.forEach((r) => { if (r.finished) done++; });
    // End when all finished or only one left racing for a while - simple: all finished
    if (done >= total && total >= 1) {
      this.ended = true;
      Network.endMatch();
      this.showResult();
    }
  },

  showResult() {
    this.stop();
    const rows = [];
    if (this.local) {
      rows.push({
        name: this.local.name, finished: this.finished,
        finishTime: this.finishTime, coins: this.coins, you: true
      });
    }
    this.remotes.forEach((r) => {
      rows.push({
        name: r.name, finished: r.finished,
        finishTime: r.finishTime, coins: r.coins, you: false
      });
    });
    rows.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.coins - a.coins;
    });

    const podium = document.getElementById("result-podium");
    podium.innerHTML = rows.map((r, i) => {
      const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`;
      const time = r.finished ? `${r.finishTime.toFixed(2)}s` : "DNF";
      return `<div class="place ${r.you ? "you" : ""}">${medal} ${r.name} — ${time} · ${r.coins} coins</div>`;
    }).join("");

    document.getElementById("result-title").textContent =
      rows[0]?.you ? "YOU WIN!" : `${rows[0]?.name || "MARIO"} WINS!`;
    document.getElementById("result-coins").textContent = this.coins;
    document.getElementById("result-time").textContent =
      this.finished ? `${this.finishTime.toFixed(2)}s` : "DNF";
    this.goScreen("screen-result");
  },

  feed(msg) {
    const el = document.createElement("div");
    el.textContent = msg;
    const feed = document.getElementById("hud-killfeed");
    feed.appendChild(el);
    setTimeout(() => el.remove(), 2500);
  },

  // ---------------- DRAW ----------------
  draw() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Camera follow local player
    const viewW = w;
    const scale = Math.min(2.2, h / (LEVEL_ROWS * TILE));
    const worldH = LEVEL_ROWS * TILE;
    if (this.local) {
      this.camX = this.local.x - viewW / (2 * scale);
      this.camX = Math.max(0, Math.min(this.camX, this.level.W * TILE - viewW / scale));
    }

    // Sky
    ctx.fillStyle = "#5c94fc";
    ctx.fillRect(0, 0, w, h);

    // Clouds (parallax)
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 180 - this.camX * 0.3) % (w + 200)) - 50;
      const cy = 40 + (i % 3) * 30;
      this.drawCloud(ctx, cx, cy);
    }

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-this.camX, (h / scale - worldH) * 0.5);

    // Tiles
    const startTX = Math.max(0, Math.floor(this.camX / TILE) - 1);
    const endTX = Math.min(this.level.W, startTX + Math.ceil(w / scale / TILE) + 2);
    for (let ty = 0; ty < this.level.H; ty++) {
      for (let tx = startTX; tx < endTX; tx++) {
        const t = this.grid[ty][tx];
        if (t === 0) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        if (t === 1) {
          ctx.fillStyle = "#c84c0c";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = "#00a800";
          ctx.fillRect(x, y, TILE, 6);
        } else if (t === 2) {
          ctx.fillStyle = "#c84c0c";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "#5a2000";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
          ctx.beginPath();
          ctx.moveTo(x, y + TILE / 2);
          ctx.lineTo(x + TILE, y + TILE / 2);
          ctx.moveTo(x + TILE / 2, y);
          ctx.lineTo(x + TILE / 2, y + TILE);
          ctx.stroke();
        } else if (t === 3) {
          ctx.fillStyle = "#fc0";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "#a80";
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = "#a80";
          ctx.font = "bold 18px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("?", x + TILE / 2, y + 22);
          ctx.lineWidth = 1;
        } else if (t === 4) {
          ctx.fillStyle = "#00a800";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = "#80d010";
          if (ty === 0 || this.grid[ty - 1][tx] !== 4) {
            ctx.fillRect(x - 2, y, TILE + 4, 10);
          }
        } else if (t === 5) {
          ctx.fillStyle = "#ccc";
          ctx.fillRect(x + TILE / 2 - 2, y, 4, TILE);
          if (ty === 4) {
            ctx.fillStyle = "#e52521";
            ctx.beginPath();
            ctx.moveTo(x + TILE / 2 + 2, y);
            ctx.lineTo(x + TILE / 2 + 22, y + 8);
            ctx.lineTo(x + TILE / 2 + 2, y + 16);
            ctx.fill();
          }
        } else if (t === 6) {
          ctx.fillStyle = "#fc0";
          ctx.beginPath();
          ctx.arc(x + TILE / 2, y + TILE / 2, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#a80";
          ctx.fillRect(x + TILE / 2 - 1, y + 6, 2, 20);
        }
      }
    }

    // Enemies (goombas)
    this.enemies.forEach((e) => {
      if (!e.alive) return;
      ctx.fillStyle = "#8b4513";
      ctx.beginPath();
      ctx.ellipse(e.x, e.y - 10, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a2a0a";
      ctx.fillRect(e.x - 10, e.y - 4, 8, 6);
      ctx.fillRect(e.x + 2, e.y - 4, 8, 6);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(e.x - 4, e.y - 12, 3, 0, Math.PI * 2);
      ctx.arc(e.x + 4, e.y - 12, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.arc(e.x - 4, e.y - 12, 1.5, 0, Math.PI * 2);
      ctx.arc(e.x + 4, e.y - 12, 1.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Players
    const drawP = (p, isLocal) => {
      if (!p.alive) return;
      const x = p.x, y = p.y;
      // body
      ctx.fillStyle = p.color || "#e52521";
      ctx.fillRect(x - 10, y - 26, 20, 18);
      // head
      ctx.fillStyle = "#fca044";
      ctx.beginPath();
      ctx.arc(x, y - 30, 9, 0, Math.PI * 2);
      ctx.fill();
      // hat
      ctx.fillStyle = p.color || "#e52521";
      ctx.fillRect(x - 10, y - 38, 20, 6);
      ctx.fillRect(x - 6, y - 42, 12, 6);
      // legs
      ctx.fillStyle = "#224";
      ctx.fillRect(x - 8, y - 8, 6, 8);
      ctx.fillRect(x + 2, y - 8, 6, 8);
      // face direction
      ctx.fillStyle = "#000";
      const eyeX = x + (p.facing || 1) * 3;
      ctx.beginPath();
      ctx.arc(eyeX, y - 30, 2, 0, Math.PI * 2);
      ctx.fill();
      // name
      ctx.fillStyle = isLocal ? "#fc0" : "#fff";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText((p.name || "").slice(0, 10), x, y - 48);
      if (p.finished) {
        ctx.fillStyle = "#0c0";
        ctx.fillText("FINISH", x, y - 58);
      }
    };

    this.remotes.forEach((p) => drawP(p, false));
    if (this.local) drawP(this.local, true);

    ctx.restore();
    this.updateRankHud();
  },

  drawCloud(ctx, x, y) {
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.arc(x + 22, y + 4, 14, 0, Math.PI * 2);
    ctx.arc(x - 18, y + 4, 14, 0, Math.PI * 2);
    ctx.fill();
  }
};

function isLocalHit(game, p) {
  return p === game.local;
}
