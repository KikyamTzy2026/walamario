import { Network } from "./network.js";
import { Game } from "./game.js";
import { Lobby } from "./lobby.js";
import { getProfile, saveProfile } from "./profile.js";

const COLORS = [
  { name: "Red", hex: "#e52521" },
  { name: "Green", hex: "#00a800" },
  { name: "Blue", hex: "#1e6fff" },
  { name: "Yellow", hex: "#fc0" },
  { name: "Purple", hex: "#a44cff" },
  { name: "Orange", hex: "#ff7a18" },
  { name: "Cyan", hex: "#20d0d0" },
  { name: "Pink", hex: "#ff69b4" },
  { name: "Brown", hex: "#8b4513" },
  { name: "White", hex: "#f0f0f0" }
];

function goTo(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function setStatus(elId, msg, isError = true) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? "#f66" : "#6f6";
}

function buildColorGrid() {
  const grid = document.getElementById("color-grid");
  grid.innerHTML = "";
  const profile = getProfile();
  COLORS.forEach((c) => {
    const sw = document.createElement("div");
    sw.className = "color-swatch";
    sw.style.background = c.hex;
    if (c.hex.toLowerCase() === (profile.color || "").toLowerCase()) sw.classList.add("selected");
    sw.addEventListener("click", () => {
      document.querySelectorAll(".color-swatch").forEach((s) => s.classList.remove("selected"));
      sw.classList.add("selected");
      const p = getProfile();
      p.color = c.hex;
      saveProfile(p);
    });
    grid.appendChild(sw);
  });
}

async function main() {
  Game.init();
  Lobby.init();

  const profile = getProfile();
  document.getElementById("input-username").value = profile.name;
  document.getElementById("cust-name").value = profile.name;
  buildColorGrid();

  try { await Network.init(); } catch (e) { console.error(e); }

  document.getElementById("input-username").addEventListener("change", (e) => {
    const p = getProfile();
    p.name = (e.target.value || "MARIO").toUpperCase().slice(0, 12);
    saveProfile(p);
  });

  const create = async () => {
    setStatus("menu-status", "Creating room...", false);
    try {
      const code = await Network.createRoom(getProfile());
      await Lobby.enter(code);
      setStatus("menu-status", "");
    } catch (e) {
      console.error(e);
      setStatus("menu-status", e.message || "Failed to create room");
    }
  };

  document.getElementById("btn-play").addEventListener("click", create);
  document.getElementById("btn-create-room").addEventListener("click", create);
  document.getElementById("btn-join-room").addEventListener("click", () => goTo("screen-join"));
  document.getElementById("btn-join-back").addEventListener("click", () => goTo("screen-menu"));

  document.getElementById("btn-join-confirm").addEventListener("click", async () => {
    const code = document.getElementById("input-room-code").value.trim();
    if (!code) { setStatus("join-status", "Enter a room code"); return; }
    setStatus("join-status", "Joining...", false);
    try {
      await Network.joinRoom(code, getProfile());
      await Lobby.enter(code.toUpperCase());
      setStatus("join-status", "");
    } catch (e) {
      console.error(e);
      setStatus("join-status", e.message || "Room not found");
    }
  });

  document.getElementById("btn-customize").addEventListener("click", () => {
    goTo("screen-customize");
    buildColorGrid();
  });
  document.getElementById("cust-name").addEventListener("change", (e) => {
    const p = getProfile();
    p.name = (e.target.value || "MARIO").toUpperCase().slice(0, 12);
    saveProfile(p);
    document.getElementById("input-username").value = p.name;
  });
  document.getElementById("btn-customize-save").addEventListener("click", () => goTo("screen-menu"));
}

main();
