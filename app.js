import { MINOR_ARCANA, MAJOR_ARCANA, CLASSES, SKILLS, PRESETS } from "./cards-data.js";

/* ══════════════════════════════════════════════════════════════════
   CONSTANTS & HELPERS
   ══════════════════════════════════════════════════════════════════ */
const STORE_KEY = "porog_arkana_obr_state_v1";
const LOG_KEY = "porog_arkana_obr_log_v1";
const CHANNEL = "ru.porog-arkana.vtt/events";
const BC_LOCAL_NAME = "porog-arkana-local-sync";

const SUIT_META = {
  wands:     { ru: "Жезлы",    color: "#f59e0b" },
  cups:      { ru: "Кубки",    color: "#38bdf8" },
  swords:    { ru: "Мечи",     color: "#c084fc" },
  pentacles: { ru: "Пентакли", color: "#34d399" },
  major:     { ru: "Старший",  color: "#ecc97b" },
};

const DICE_PALETTES = [
  { name: "Золото / Индиго",   yav: "#f2c96b", izn: "#6366f1", extra: "#14b8a6" },
  { name: "Кость / Обсидиан",  yav: "#e7e2d5", izn: "#1e293b", extra: "#d97706" },
  { name: "Изумруд / Бордо",   yav: "#10b981", izn: "#be123c", extra: "#f59e0b" },
  { name: "Серебро / Лазурь",  yav: "#cbd5e1", izn: "#0284c7", extra: "#a855f7" },
  { name: "Янтарь / Аметист",  yav: "#f59e0b", izn: "#7e22ce", extra: "#38bdf8" },
  { name: "Неон / Графит",     yav: "#22d3ee", izn: "#f43f5e", extra: "#a3e635" },
];

const SUIT_SVG = {
  wands: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 41V9" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M24 9c5-4 10-2 9 4-4 1-7-1-9-4Z" fill="currentColor" opacity=".85"/><path d="M24 19c-5-2-9-1-9 4 4 1 7 0 9-4Z" fill="currentColor" opacity=".75"/><path d="M24 27c4-2 8-1 8 3-3 1-6 0-8-3Z" fill="currentColor" opacity=".7"/><circle cx="24" cy="7" r="3" fill="#fde68a"/></svg>`,
  cups: `<svg viewBox="0 0 48 48" fill="none"><path d="M13 12h22v6c0 7-4.5 12-11 12s-11-5-11-12v-6Z" stroke="currentColor" stroke-width="3" fill="currentColor" fill-opacity=".22"/><path d="M24 30v9M16 40h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M17 17c2-2 5-2 7 0s5 2 7 0" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round"/></svg>`,
  swords: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 5l4 6v21h-8V11l4-6Z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M13 32h22" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M24 32v9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="42.5" r="2.2" fill="currentColor"/><path d="M24 11v19" stroke="#f3e8ff" stroke-width="1.5" opacity=".7"/></svg>`,
  pentacles: `<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="17" stroke="currentColor" stroke-width="2.8" fill="currentColor" fill-opacity=".14"/><path d="M24 9.5l4.2 10.6 11.3.7-8.8 7.3 2.9 11L24 33.1l-9.6 6 2.9-11-8.8-7.3 11.3-.7L24 9.5Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>`,
  major: `<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="15" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/><path d="M24 4l3.5 16.5L44 24l-16.5 3.5L24 44l-3.5-16.5L4 24l16.5-3.5L24 4Z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="24" cy="24" r="4" fill="#fde68a"/></svg>`,
};

const minorById = Object.fromEntries(MINOR_ARCANA.map((c) => [c.id, c]));
const majorById = Object.fromEntries(MAJOR_ARCANA.map((c) => [c.id, c]));

const tierOf = (lvl) => (lvl <= 2 ? 1 : lvl <= 5 ? 2 : lvl <= 8 ? 3 : 4);
const mstOf = (tier) => tier + 1;
const maxZaOf = (tier) => (tier <= 2 ? 5 : tier === 3 ? 6 : 7);
const maxHandOf = (tier) => (tier <= 2 ? 4 : 5);
const maxAnchorOf = (tier) => tier + 1;
const breakLimitOf = (vol, tier) => 10 + Number(vol) * 2 + tier;

function contrastText(hex) {
  const clean = (hex || "#6366f1").replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 152 ? "#11131a" : "#ffffff";
}

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtMd(s) {
  return escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function shuffleArr(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function d10() {
  return Math.floor(Math.random() * 10) + 1;
}

function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

/* ══════════════════════════════════════════════════════════════════
   LIGHTWEIGHT WEB AUDIO FOLEY (optional, muted toggle)
   ══════════════════════════════════════════════════════════════════ */
let audioCtx = null;
function playSfx(kind) {
  if (state.muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;

    const tone = (freq, endFreq, dur, type = "sine", vol = 0.08, delay = 0) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + delay);
      if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + dur);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(now + delay);
      o.stop(now + delay + dur + 0.02);
    };

    if (kind === "draw") {
      tone(320, 680, 0.12, "triangle", 0.07);
    } else if (kind === "flip") {
      tone(520, 340, 0.09, "triangle", 0.06);
      tone(420, 620, 0.08, "sine", 0.05, 0.06);
    } else if (kind === "play") {
      tone(440, 660, 0.18, "triangle", 0.09);
      tone(660, 990, 0.28, "sine", 0.07, 0.08);
    } else if (kind === "play_rev") {
      tone(220, 110, 0.26, "sawtooth", 0.05);
      tone(311, 155, 0.3, "triangle", 0.06, 0.04);
    } else if (kind === "dice") {
      for (let i = 0; i < 4; i++) tone(700 + Math.random() * 600, 300, 0.045, "square", 0.025, i * 0.065);
    } else if (kind === "triumph") {
      tone(523.25, 523.25, 0.35, "triangle", 0.09, 0);
      tone(659.25, 659.25, 0.35, "triangle", 0.08, 0.09);
      tone(783.99, 1046.5, 0.55, "sine", 0.09, 0.18);
    } else if (kind === "fail") {
      tone(190, 95, 0.38, "sawtooth", 0.06);
    } else if (kind === "shuffle") {
      for (let i = 0; i < 5; i++) tone(260 + i * 35, 180, 0.05, "triangle", 0.05, i * 0.055);
    }
  } catch { /* ignore audio errors */ }
}

/* ══════════════════════════════════════════════════════════════════
   DEFAULT STATE & PERSISTENCE
   ══════════════════════════════════════════════════════════════════ */
function makeStateFromPreset(p, dealOpening = false) {
  const tier = tierOf(p.level);
  const vol = p.attrs["ВОЛ"] ?? 0;
  const shuffled = shuffleArr(p.deck);
  const hand = dealOpening ? shuffled.splice(0, 3) : [];
  return {
    heroName: p.name,
    cls: p.cls,
    level: p.level,
    attrs: { ...p.attrs },
    trained: [...p.trained],
    experts: [...(p.experts || [])],
    maxHp: p.maxHp,
    hp: p.maxHp,
    maxOf: p.maxFocus,
    of: p.maxFocus,
    za: 1,
    pn: 0,
    anchor: Math.min(maxAnchorOf(tier), 2),
    majorId: p.majorId,
    majorRank: p.majorRank,
    majorReversed: false,
    deckList: [...p.deck],
    drawPile: shuffled,
    hand,
    discardPile: [],
    shuffleCount: 0,
    discountReady: true,
    rollMode: "normal",
    diceColors: { yav: "#f2c96b", izn: "#6366f1", extra: "#14b8a6", poly: "#f97316" },
    selectedSkill: "__custom__",
    customMod: 0,
    targetPs: 14,
    lastRoll: null,
    broadcast: true,
    muted: false,
    _volFallback: vol,
  };
}

let state = loadState();
let tableLog = loadLog();

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return { ...makeStateFromPreset(PRESETS[1], false), ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return makeStateFromPreset(PRESETS[1], true); // Йонас Линднер (ур. 4), стартовая рука сразу на столе!
}

function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function loadLog() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}

function saveLog() {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(tableLog.slice(0, 60))); } catch { /* ignore */ }
}

/* ══════════════════════════════════════════════════════════════════
   OWLBEAR RODEO 2.0 SDK + LOCAL MULTITAB SYNC
   ══════════════════════════════════════════════════════════════════ */
let OBR = null;
let obrConnected = false;
let playerName = state.heroName;
let playerColor = "#ecc97b";
let localBC = null;
try { localBC = new BroadcastChannel(BC_LOCAL_NAME); } catch { localBC = null; }

async function initOBR() {
  const badge = document.getElementById("connBadge");
  const isIframe = window.self !== window.top;
  if (isIframe) {
    try {
      const mod = await Promise.race([
        import("https://esm.sh/@owlbear-rodeo/sdk@3.1.0"),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4500)),
      ]);
      OBR = mod.default || mod.OBR || mod;
      if (OBR && typeof OBR.onReady === "function") {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 4000);
          OBR.onReady(async () => {
            clearTimeout(timer);
            try {
              obrConnected = true;
              playerName = (await OBR.player.getName()) || state.heroName;
              playerColor = (await OBR.player.getColor()) || "#ecc97b";
              badge.textContent = "Owlbear";
              badge.className = "conn-badge conn-obr";
              badge.title = `Подключено к комнате Owlbear Rodeo (${playerName})`;
              OBR.player.onChange((p) => {
                if (p?.name) playerName = p.name;
                if (p?.color) playerColor = p.color;
              });
              OBR.broadcast.onMessage(CHANNEL, (evt) => {
                if (evt && evt.data) handleIncomingEvent(evt.data);
              });
            } catch { /* fallback silently */ }
            resolve();
          });
        });
      }
    } catch {
      /* fallback cleanly to local/demo mode */
    }
  }
  if (localBC) {
    localBC.onmessage = (e) => {
      if (e.data) handleIncomingEvent(e.data);
    };
  }
}

function emitTableEvent(payload, showLocalToast = true) {
  const evt = {
    ...payload,
    sender: state.heroName || playerName,
    senderColor: playerColor || "#ecc97b",
    ts: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
    id: Math.random().toString(36).slice(2, 9),
  };
  pushLog(evt);
  if (showLocalToast) showToast(evt);
  if (!state.broadcast) return;
  if (obrConnected && OBR) {
    OBR.broadcast.sendMessage(CHANNEL, evt, { destination: "REMOTE" }).catch(() => {});
  }
  if (localBC) {
    try { localBC.postMessage(evt); } catch { /* ignore */ }
  }
}

function handleIncomingEvent(evt) {
  pushLog(evt);
  showToast(evt);
}

function pushLog(evt) {
  tableLog.unshift(evt);
  tableLog = tableLog.slice(0, 60);
  saveLog();
  renderLog();
}

function showToast(evt) {
  const stack = document.getElementById("toastStack");
  const el = document.createElement("div");
  el.className = "toast";
  el.style.borderLeftColor = evt.senderColor || "#ecc97b";
  el.innerHTML = `<span class="toast-dot" style="background:${escapeHtml(evt.senderColor || "#ecc97b")}"></span><div class="toast-body">${formatEventHtml(evt)}</div>`;
  stack.prepend(el);
  while (stack.children.length > 3) stack.lastElementChild.remove();
  setTimeout(() => {
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 260);
  }, 4200);
}

function formatEventHtml(evt) {
  const who = `<strong>${escapeHtml(evt.sender || "Игрок")}</strong>`;
  if (evt.type === "roll") {
    const chips = (evt.dice || []).map((d) => {
      const txtCol = contrastText(d.color);
      const strike = d.dropped ? "text-decoration:line-through;opacity:.5;" : "";
      return `<span class="mini-die-chip" style="background:${escapeHtml(d.color)};color:${txtCol};${strike}">${d.val === 10 ? "10" : d.val}</span>`;
    }).join("");
    return `${who} · ${escapeHtml(evt.label || "2к10")}: <span class="toast-dice">${chips}</span> → <b>${evt.total}</b> (${escapeHtml(evt.outcome)})`;
  }
  if (evt.type === "poly") {
    const chips = (evt.rolls || []).map((v) =>
      `<span class="mini-die-chip" style="background:${escapeHtml(evt.color)};color:${contrastText(evt.color)}">${v}</span>`
    ).join("");
    return `${who} · ${evt.count}к${evt.sides}: <span class="toast-dice">${chips}</span> = <b>${evt.sum}</b>`;
  }
  if (evt.type === "card") {
    const mode = evt.reversed ? "Обратный (Форсаж)" : "Прямой";
    return `${who} разыграл <b>${escapeHtml(evt.suit)} — ${escapeHtml(evt.rank)}: «${escapeHtml(evt.name)}»</b> [${mode}, ${evt.cost} ЗА${evt.pn ? `, +${evt.pn} ПН` : ""}]`;
  }
  if (evt.type === "major") {
    return `${who} · Старший Аркан <b>${escapeHtml(evt.name)}</b> → ${escapeHtml(evt.detail)}`;
  }
  if (evt.type === "note") {
    return `${who}: ${escapeHtml(evt.text)}`;
  }
  return `${who}: действие`;
}

/* ══════════════════════════════════════════════════════════════════
   SVG D10 GENERATOR & VISUAL FX
   ══════════════════════════════════════════════════════════════════ */
function makeD10Svg(val, fillHex, label = "") {
  const txt = contrastText(fillHex);
  const display = val === null || val === undefined ? "—" : (val === 10 ? "10" : String(val));
  const stroke = txt === "#11131a" ? "rgba(255,255,255,0.72)" : "rgba(255,255,255,0.52)";
  const gid = "dg_" + Math.random().toString(36).slice(2, 8);
  return `
    <svg viewBox="0 0 100 100" width="80" height="80" aria-label="${escapeHtml(label)} ${display}">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.38"/>
          <stop offset="48%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.36"/>
        </linearGradient>
      </defs>
      <polygon points="50,6 91,36 78,86 50,96 22,86 9,36" fill="${escapeHtml(fillHex)}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="50,6 91,36 78,86 50,96 22,86 9,36" fill="url(#${gid})" pointer-events="none"/>
      <polygon points="50,6 70,40 50,76 30,40" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.24)" stroke-width="1.4" stroke-linejoin="round"/>
      <line x1="9" y1="36" x2="30" y2="40" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>
      <line x1="91" y1="36" x2="70" y2="40" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>
      <line x1="22" y1="86" x2="30" y2="40" stroke="rgba(0,0,0,0.22)" stroke-width="1.4"/>
      <line x1="78" y1="86" x2="70" y2="40" stroke="rgba(0,0,0,0.22)" stroke-width="1.4"/>
      <line x1="50" y1="76" x2="50" y2="96" stroke="rgba(0,0,0,0.3)" stroke-width="1.4"/>
      <text x="50" y="54" text-anchor="middle" font-family="Georgia, serif" font-size="27" font-weight="800" fill="${txt}" style="paint-order:stroke;stroke:rgba(0,0,0,0.16);stroke-width:2px;">${display}</text>
    </svg>`;
}

function spawnCardFlight(fromEl, toEl, onDone) {
  const layer = document.getElementById("fxLayer");
  const r1 = fromEl.getBoundingClientRect();
  const r2 = toEl.getBoundingClientRect();
  const fly = document.createElement("div");
  fly.className = "fx-flying-card";
  fly.textContent = "✦";
  fly.style.left = `${r1.left + r1.width / 2 - 41}px`;
  fly.style.top = `${r1.top + r1.height / 2 - 61}px`;
  layer.appendChild(fly);

  const dx = (r2.left + r2.width / 2) - (r1.left + r1.width / 2);
  const dy = (r2.top + r2.height / 2) - (r1.top + r1.height / 2);
  const anim = fly.animate([
    { transform: "translate(0, 0) scale(0.75) rotate(0deg)", opacity: 0.9 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 55}px) scale(1.08) rotateY(180deg) rotate(-10deg)`, opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.92) rotateY(360deg) rotate(0deg)`, opacity: 0.15 },
  ], { duration: 480, easing: "cubic-bezier(.22,.8,.28,1)" });
  anim.onfinish = () => {
    fly.remove();
    if (onDone) onDone();
  };
}

function spawnBurst(x, y, color = "#ecc97b", count = 16) {
  const layer = document.getElementById("fxLayer");
  for (let i = 0; i < count; i++) {
    const sp = document.createElement("div");
    sp.className = "fx-spark";
    sp.style.left = `${x - 4}px`;
    sp.style.top = `${y - 4}px`;
    sp.style.background = color;
    sp.style.color = color;
    layer.appendChild(sp);
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 50 + Math.random() * 75;
    sp.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(0.1)`, opacity: 0 },
    ], { duration: 520 + Math.random() * 180, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = () => sp.remove();
  }
}

/* ══════════════════════════════════════════════════════════════════
   GAME LOGIC HELPERS
   ══════════════════════════════════════════════════════════════════ */
function effectiveMinorCost(card, isRev) {
  if (isRev) return { cost: card.revCost, discounted: false };
  const clsInfo = CLASSES[state.cls];
  const isPrimary = clsInfo && clsInfo.primary === card.suitKey;
  if (isPrimary && state.discountReady && card.cost > 0) {
    return { cost: Math.max(0, card.cost - 1), discounted: true };
  }
  return { cost: card.cost, discounted: false };
}

function skillBonus(skillName) {
  const sk = SKILLS.find((s) => s.name === skillName);
  if (!sk) return state.customMod || 0;
  const tier = tierOf(state.level);
  const mst = mstOf(tier);
  const attr = Number(state.attrs[sk.attr] ?? 0);
  const prof = state.experts.includes(skillName) ? mst + 2 : state.trained.includes(skillName) ? mst : 0;
  return attr + prof + Number(state.customMod || 0);
}

function adjustResource(key, delta) {
  const tier = tierOf(state.level);
  const vol = Number(state.attrs["ВОЛ"] ?? 0);
  if (key === "za") state.za = Math.max(0, Math.min(maxZaOf(tier), state.za + delta));
  if (key === "of") state.of = Math.max(0, Math.min(state.maxOf, state.of + delta));
  if (key === "hp") state.hp = Math.max(0, Math.min(state.maxHp, state.hp + delta));
  if (key === "anchor") state.anchor = Math.max(0, Math.min(maxAnchorOf(tier), state.anchor + delta));
  if (key === "pn") {
    const limit = breakLimitOf(vol, tier);
    const prev = state.pn;
    state.pn = Math.max(0, state.pn + delta);
    if (prev < limit && state.pn >= limit) triggerWillBreak(limit);
  }
  saveState();
  renderHeaderAndResources();
}

function triggerWillBreak(limit) {
  playSfx("fail");
  const app = document.getElementById("app");
  app.classList.remove("break-shake");
  void app.offsetWidth;
  app.classList.add("break-shake");
  document.getElementById("breakText").innerHTML =
    `Ваше ПН (<b>${state.pn}</b>) достигло Предела Срыва (<b>${limit}</b>)! Активный Старший Аркан переворачивается в <b>Обратный Срыв</b>, а герой получает состояние <b>Сломан</b>.`;
  const btnAnchor = document.getElementById("btnBreakAnchor");
  btnAnchor.disabled = state.anchor <= 0;
  btnAnchor.textContent = state.anchor > 0
    ? `Потратить 1 Очко Якоря (сбросить 4 ПН, осталось ${state.anchor})`
    : "Нет Очков Якоря";
  document.getElementById("breakModal").hidden = false;
}

function drawOneCard(withAnim = true) {
  const tier = tierOf(state.level);
  const limit = maxHandOf(tier);
  if (state.hand.length >= limit) {
    showToast({ type: "note", sender: state.heroName, senderColor: "#f59e0b", text: `Рука полна (${state.hand.length}/${limit}). Сначала сыграйте или сбросьте карту.` });
    return;
  }
  if (state.drawPile.length === 0) {
    if (state.discardPile.length === 0) {
      showToast({ type: "note", sender: state.heroName, senderColor: "#94a3b8", text: "И колода, и сброс пусты." });
      return;
    }
    shuffleDiscardIntoDeck(true);
  }
  const cid = state.drawPile.pop();
  if (!cid) return;
  const commit = () => {
    state.hand.push(cid);
    saveState();
    renderHand(cid);
    renderHeaderAndResources();
  };
  playSfx("draw");
  if (withAnim) {
    const fromEl = document.getElementById("deckStack");
    const toEl = document.getElementById("handFan");
    spawnCardFlight(fromEl, toEl, commit);
  } else {
    commit();
  }
}

function shuffleDiscardIntoDeck(silentIfEmpty = false) {
  if (state.discardPile.length === 0 && !silentIfEmpty) {
    state.drawPile = shuffleArr(state.drawPile);
  } else {
    state.shuffleCount += 1;
    state.drawPile = shuffleArr([...state.drawPile, ...state.discardPile]);
    state.discardPile = [];
    if (state.shuffleCount >= 2) {
      adjustResource("pn", 1);
      emitTableEvent({ type: "note", text: `Перетасовка сброса №${state.shuffleCount} (+1 ПН)` });
    } else {
      emitTableEvent({ type: "note", text: "Бесплатная перетасовка сброса (1-я за бой)" }, false);
    }
  }
  playSfx("shuffle");
  const stack = document.getElementById("deckStack");
  stack.classList.remove("shuffling");
  void stack.offsetWidth;
  stack.classList.add("shuffling");
  saveState();
  renderHand();
}

function drawOpeningHand() {
  state.drawPile = shuffleArr(state.deckList);
  state.hand = [];
  state.discardPile = [];
  state.shuffleCount = 0;
  state.discountReady = true;
  state.za = Math.max(1, state.za);
  saveState();
  renderHand();
  for (let i = 0; i < 3; i++) {
    setTimeout(() => drawOneCard(true), i * 190);
  }
}

/* ══════════════════════════════════════════════════════════════════
   MODAL: 3D INSPECT / PLAY MINOR OR MAJOR ARCANA
   ══════════════════════════════════════════════════════════════════ */
let modalCtx = null; // { kind: "minor"|"major", cardId, handIdx, flipped }

function openMinorModal(cardId, handIdx) {
  const card = minorById[cardId];
  if (!card) return;
  modalCtx = { kind: "minor", cardId, handIdx, flipped: false };
  renderModalContent();
  playSfx("flip");
  document.getElementById("cardModal").hidden = false;
}

function openMajorModal() {
  const maj = majorById[state.majorId];
  if (!maj) return;
  modalCtx = { kind: "major", cardId: maj.id, handIdx: -1, flipped: state.majorReversed };
  renderModalContent();
  playSfx("flip");
  document.getElementById("cardModal").hidden = false;
}

function renderModalContent() {
  const flipCard = document.getElementById("flipCard");
  const front = document.getElementById("cardFaceFront");
  const back = document.getElementById("cardFaceBack");
  const actions = document.getElementById("modalActions");
  flipCard.classList.remove("is-playing");
  flipCard.classList.toggle("is-flipped", !!modalCtx.flipped);

  if (modalCtx.kind === "minor") {
    const c = minorById[modalCtx.cardId];
    const up = effectiveMinorCost(c, false);
    const rv = effectiveMinorCost(c, true);
    front.className = `tarot-face tarot-front suit-${c.suitKey}`;
    back.className = `tarot-face tarot-back`;
    front.innerHTML = `
      <div class="tf-header">
        <span class="tf-suit-pill">${escapeHtml(c.suit)} · ${escapeHtml(c.rank)}</span>
        <span class="tf-cost-badge">${up.cost} ЗА${up.discounted ? " (−1)" : ""}</span>
      </div>
      <div class="tf-art">${SUIT_SVG[c.suitKey]}<span class="tf-rank-big">${escapeHtml(c.symbol)}</span></div>
      <div class="tf-title">${escapeHtml(c.name)}</div>
      <div class="tf-meta">${escapeHtml(c.action)} · ${escapeHtml(c.range)}</div>
      <div class="tf-scroll">
        <div class="tf-block">
          <div class="tf-block-label">Прямой эффект</div>
          <div>${fmtMd(c.upright)}</div>
        </div>
        <div class="tf-block">
          <div class="tf-block-label syn">Классовый отклик</div>
          <div>${fmtMd(c.synergy)}</div>
        </div>
      </div>`;
    back.innerHTML = `
      <div class="tf-header">
        <span class="tf-suit-pill">Форсаж · ${escapeHtml(c.suit)}</span>
        <span class="tf-cost-badge rev">${rv.cost} ЗА · +${c.revPn} ПН</span>
      </div>
      <div class="tf-art">${SUIT_SVG[c.suitKey]}<span class="tf-rank-big">${escapeHtml(c.symbol)}</span></div>
      <div class="tf-title">${escapeHtml(c.name)}</div>
      <div class="tf-meta">Обратный розыгрыш · ${escapeHtml(c.action)}</div>
      <div class="tf-scroll">
        <div class="tf-block">
          <div class="tf-block-label danger">Обратный эффект (Форсаж)</div>
          <div>${fmtMd(c.reversed)}</div>
        </div>
        <div class="tf-block" style="font-size:10px;color:#fca5a5;">
          Скидка Профильной масти на Форсаж не действует.
        </div>
      </div>`;

    const activeCost = modalCtx.flipped ? rv.cost : up.cost;
    const playClass = modalCtx.flipped ? "btn-crimson" : "btn-primary";
    const playLabel = modalCtx.flipped
      ? `Сыграть Форсаж (${activeCost} ЗА, +${c.revPn} ПН)`
      : `Сыграть (${activeCost} ЗА)`;
    actions.innerHTML = `
      <button class="btn-ghost btn-sm" id="mBtnFlip">⟳ ${modalCtx.flipped ? "К Прямому" : "Перевернуть (Форсаж)"}</button>
      <button class="${playClass} btn-sm" id="mBtnPlay">${playLabel}</button>
      <button class="btn-ghost btn-sm" id="mBtnCycle" title="Сбросить эту карту и добрать новую (1 ОФ)">Цикл руки (1 ОФ)</button>
      <button class="mini-btn" id="mBtnDiscard">В сброс</button>`;

    document.getElementById("mBtnFlip").onclick = () => {
      modalCtx.flipped = !modalCtx.flipped;
      playSfx("flip");
      renderModalContent();
    };
    document.getElementById("mBtnPlay").onclick = () => playActiveMinor(c, activeCost, up.discounted);
    document.getElementById("mBtnCycle").onclick = () => {
      if (state.of < 1) {
        showToast({ type: "note", sender: state.heroName, senderColor: "#ef4444", text: "Недостаточно ОФ для Цикла руки." });
        return;
      }
      state.of -= 1;
      removeHandCardToDiscard(modalCtx.handIdx);
      closeModal();
      emitTableEvent({ type: "note", text: `Цикл руки (−1 ОФ): сбросил «${c.name}» и добрал карту` });
      drawOneCard(true);
    };
    document.getElementById("mBtnDiscard").onclick = () => {
      removeHandCardToDiscard(modalCtx.handIdx);
      closeModal();
      emitTableEvent({ type: "note", text: `Сбросил карту «${c.name}»` }, false);
    };
  } else {
    const m = majorById[modalCtx.cardId];
    const r = Number(state.majorRank);
    front.className = "tarot-face tarot-front suit-major";
    back.className = "tarot-face tarot-back";
    front.innerHTML = `
      <div class="tf-header">
        <span class="tf-suit-pill">Старший Аркан</span>
        <span class="tf-cost-badge">Ранг ${r} / 5</span>
      </div>
      <div class="tf-art">${SUIT_SVG.major}<span class="tf-rank-big">${escapeHtml(m.num)}</span></div>
      <div class="tf-title">${escapeHtml(m.name)}</div>
      <div class="tf-meta">«${escapeHtml(m.subtitle)}»</div>
      <div class="tf-scroll">
        <div class="tf-block">
          <div class="tf-block-label">Искра (Ранг 1–2) ${m.sparkTitle ? `· ${escapeHtml(m.sparkTitle)}` : ""}</div>
          <div>${fmtMd(m.spark)}</div>
        </div>
        <div class="tf-block ${r < 3 ? "locked" : ""}">
          <div class="tf-block-label">Резонанс (Ранг 3–4) ${r < 3 ? "🔒" : ""} ${m.resTitle ? `· ${escapeHtml(m.resTitle)}` : ""}</div>
          <div>${fmtMd(m.resonance)}</div>
        </div>
        <div class="tf-block ${r < 5 ? "locked" : ""}">
          <div class="tf-block-label">Венец (Ранг 5) ${r < 5 ? "🔒" : ""} ${m.crownTitle ? `· ${escapeHtml(m.crownTitle)}` : ""}</div>
          <div>${fmtMd(m.crown)}</div>
        </div>
      </div>`;
    back.innerHTML = `
      <div class="tf-header">
        <span class="tf-suit-pill">Обратный Срыв</span>
        <span class="tf-cost-badge rev">Ранг ${r}</span>
      </div>
      <div class="tf-art">${SUIT_SVG.major}<span class="tf-rank-big">${escapeHtml(m.num)}</span></div>
      <div class="tf-title">${escapeHtml(m.name)}</div>
      <div class="tf-meta">${escapeHtml(m.revTitle || "Искажённый режим Аркана")}</div>
      <div class="tf-scroll">
        <div class="tf-block">
          <div class="tf-block-label danger">Обратный Срыв</div>
          <div>${fmtMd(m.reversed)}</div>
        </div>
        <div class="tf-block">
          <div class="tf-block-label syn">Синергия с классами</div>
          <div>${fmtMd(m.synergy)}</div>
        </div>
      </div>`;

    actions.innerHTML = `
      <button class="${modalCtx.flipped ? "btn-primary" : "btn-crimson"} btn-sm" id="mBtnMajorFlip">
        ⟳ ${modalCtx.flipped ? "Вернуть в Прямой" : "Активировать Обратный Срыв (+2 ПН)"}
      </button>`;
    document.getElementById("mBtnMajorFlip").onclick = () => {
      const goingRev = !modalCtx.flipped;
      modalCtx.flipped = goingRev;
      state.majorReversed = goingRev;
      playSfx(goingRev ? "play_rev" : "flip");
      if (goingRev) adjustResource("pn", 2);
      saveState();
      renderModalContent();
      renderHeaderAndResources();
      renderHand();
      emitTableEvent({
        type: "major",
        name: `${m.num}. ${m.name}`,
        detail: goingRev ? "Обратный Срыв (+2 ПН)" : "Прямое положение",
      });
    };
  }
}

function playActiveMinor(card, cost, usedDiscount) {
  if (state.za < cost) {
    showToast({ type: "note", sender: state.heroName, senderColor: "#ef4444", text: `Недостаточно ЗА (нужно ${cost}, есть ${state.za}).` });
    return;
  }
  const isRev = !!modalCtx.flipped;
  const fc = document.getElementById("flipCard");
  const rect = fc.getBoundingClientRect();
  spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, isRev ? "#ef4444" : SUIT_META[card.suitKey].color, 20);
  playSfx(isRev ? "play_rev" : "play");
  fc.classList.add("is-playing");

  setTimeout(() => {
    state.za -= cost;
    if (usedDiscount) state.discountReady = false;
    removeHandCardToDiscard(modalCtx.handIdx);
    closeModal();
    emitTableEvent({
      type: "card",
      suit: card.suit,
      rank: card.rank,
      name: card.name,
      reversed: isRev,
      cost,
      pn: isRev ? card.revPn : 0,
    });
    if (isRev && card.revPn > 0) adjustResource("pn", card.revPn);
    saveState();
    renderHeaderAndResources();
    renderHand();
  }, 460);
}

function removeHandCardToDiscard(handIdx) {
  if (handIdx < 0 || handIdx >= state.hand.length) return;
  const [cid] = state.hand.splice(handIdx, 1);
  if (cid) state.discardPile.push(cid);
  saveState();
  renderHand();
}

function closeModal() {
  document.getElementById("cardModal").hidden = true;
  modalCtx = null;
}

/* ══════════════════════════════════════════════════════════════════
   DICE ENGINE: 2к10 РЕЗОНАНС (+ Преимущество/Помеха + Якорь переброс)
   ══════════════════════════════════════════════════════════════════ */
function evaluateResonance(kept, ps, mod) {
  const [a, b] = kept;
  const total = a + b + mod;
  const diff = total - ps;
  const isDouble = a === b;

  let outcome = "";
  let cls = "";
  let gainZa = 0;

  if (isDouble && a >= 6) {
    outcome = `Резонансный всплеск (${a}-${b}) · ТРИУМФ!`;
    cls = "o-triumph";
    gainZa = 1;
  } else if (isDouble && a === 1) {
    gainZa = 1;
    if (total >= ps + 3) {
      outcome = "Резонансный сбой (1-1) · Успех с Ценой";
      cls = "o-cost";
    } else {
      outcome = "Резонансный сбой (1-1) · СРЫВ!";
      cls = "o-critfail";
    }
  } else {
    if (isDouble) gainZa = 1;
    if (diff >= 7) { outcome = "ТРИУМФ!"; cls = "o-triumph"; }
    else if (diff >= 0) { outcome = "Успех"; cls = "o-success"; }
    else if (diff >= -2) { outcome = "Цена / Скользящий удар"; cls = "o-cost"; }
    else if (diff >= -6) { outcome = "Провал"; cls = "o-fail"; }
    else { outcome = "СРЫВ!"; cls = "o-critfail"; }
    if (isDouble) outcome += ` · Малый Резонанс (${a}-${b})`;
  }
  return { total, diff, outcome, cls, gainZa, isDouble };
}

function runRoll2d10(rerollSlot = null) {
  const mode = state.rollMode;
  const ps = Number(document.getElementById("inpPs").value) || 14;
  const skSel = document.getElementById("selSkill").value;
  const label = skSel === "__custom__" ? "Свободная проверка" : skSel;
  const mod = skSel === "__custom__" ? Number(document.getElementById("inpMod").value || 0) : skillBonus(skSel);

  let dice;
  if (rerollSlot !== null && state.lastRoll) {
    if (state.anchor < 1) {
      showToast({ type: "note", sender: state.heroName, senderColor: "#ef4444", text: "Нет Очков Якоря для переброса." });
      return;
    }
    state.anchor -= 1;
    dice = state.lastRoll.dice.map((d, idx) =>
      idx === rerollSlot ? { ...d, val: d10() } : { ...d }
    );
  } else {
    const count = mode === "normal" ? 2 : 3;
    dice = [
      { role: "Кость Яви",     val: d10(), color: state.diceColors.yav,   dropped: false },
      { role: "Кость Изнанки", val: d10(), color: state.diceColors.izn,   dropped: false },
    ];
    if (count === 3) {
      dice.push({ role: "3-я кость", val: d10(), color: state.diceColors.extra, dropped: false });
    }
  }

  // Mark dropped die for adv / dis
  dice.forEach((d) => { d.dropped = false; });
  if (dice.length === 3) {
    let dropIdx = 0;
    if (mode === "adv") {
      for (let i = 1; i < 3; i++) if (dice[i].val < dice[dropIdx].val) dropIdx = i;
    } else {
      for (let i = 1; i < 3; i++) if (dice[i].val > dice[dropIdx].val) dropIdx = i;
    }
    dice[dropIdx].dropped = true;
  }

  playSfx("dice");
  animateDiceToResult(dice, rerollSlot, () => {
    const kept = dice.filter((d) => !d.dropped).map((d) => d.val);
    const ev = evaluateResonance(kept, ps, mod);
    state.lastRoll = { dice, ps, mod, label, mode, ...ev };
    saveState();
    renderHeaderAndResources();
    renderDiceStage(false);
    if (ev.cls === "o-triumph") playSfx("triumph");
    else if (ev.cls === "o-critfail" || ev.cls === "o-fail") playSfx("fail");
    emitTableEvent({
      type: "roll",
      label: rerollSlot !== null ? `${label} (переброс Якорем)` : label,
      dice,
      total: ev.total,
      ps,
      outcome: ev.outcome,
    }, false);
  });
}

function animateDiceToResult(finalDice, onlyIdx, done) {
  const row = document.getElementById("diceRow");
  const tag = document.getElementById("diceOutcomeTag");
  const math = document.getElementById("diceMath");
  const arena = document.getElementById("diceArena");
  arena.className = "dice-arena";
  tag.className = "dice-outcome-tag";
  tag.textContent = "Бросок…";
  math.textContent = "";

  const drawFrame = (vals, rolling) => {
    row.innerHTML = finalDice.map((d, idx) => {
      const animCls = rolling && (onlyIdx === null || onlyIdx === idx) ? "rolling" : "";
      return `
        <div class="die-slot">
          <div class="die-svg-wrap ${animCls}">${makeD10Svg(vals[idx], d.color, d.role)}</div>
          <div class="die-caption">${escapeHtml(d.role)}</div>
        </div>`;
    }).join("");
  };

  let tick = 0;
  drawFrame(finalDice.map((d, i) => (onlyIdx === null || onlyIdx === i ? d10() : d.val)), true);
  const timer = setInterval(() => {
    tick++;
    if (tick >= 7) {
      clearInterval(timer);
      done();
      return;
    }
    const vals = finalDice.map((d, i) => (onlyIdx === null || onlyIdx === i ? d10() : d.val));
    row.querySelectorAll(".die-svg-wrap text").forEach((t, i) => {
      t.textContent = vals[i] === 10 ? "10" : String(vals[i]);
    });
  }, 85);
}

function renderDiceStage(emptyIfNull = false) {
  const row = document.getElementById("diceRow");
  const arena = document.getElementById("diceArena");
  const tag = document.getElementById("diceOutcomeTag");
  const math = document.getElementById("diceMath");
  const extra = document.getElementById("diceExtraActions");

  if (!state.lastRoll || emptyIfNull) {
    arena.className = "dice-arena";
    row.innerHTML = `
      <div class="die-slot"><div class="die-svg-wrap">${makeD10Svg(10, state.diceColors.yav, "Явь")}</div><div class="die-caption">Кость Яви</div></div>
      <div class="die-slot"><div class="die-svg-wrap">${makeD10Svg(10, state.diceColors.izn, "Изнанка")}</div><div class="die-caption">Кость Изнанки</div></div>`
      + (state.rollMode !== "normal"
        ? `<div class="die-slot"><div class="die-svg-wrap">${makeD10Svg(10, state.diceColors.extra, "3-я")}</div><div class="die-caption">3-я кость</div></div>`
        : "");
    extra.innerHTML = "";
    return;
  }

  const r = state.lastRoll;
  arena.className = "dice-arena " + (
    r.cls === "o-triumph" ? "glow-triumph" :
    r.cls === "o-success" ? "glow-success" :
    r.cls === "o-fail" || r.cls === "o-critfail" ? "glow-fail" : ""
  );

  row.innerHTML = r.dice.map((d, idx) => `
    <div class="die-slot ${d.dropped ? "dropped" : ""}">
      <div class="die-svg-wrap">${makeD10Svg(d.val, d.color, d.role)}</div>
      <div class="die-caption">${escapeHtml(d.role)}</div>
      ${state.anchor > 0 && !d.dropped
        ? `<button class="die-reroll-btn" data-reroll="${idx}">Якорь: перебросить</button>`
        : ""}
    </div>`).join("");

  row.querySelectorAll("[data-reroll]").forEach((btn) => {
    btn.onclick = () => runRoll2d10(Number(btn.dataset.reroll));
  });

  tag.className = `dice-outcome-tag ${r.cls}`;
  tag.textContent = r.outcome;
  const kept = r.dice.filter((d) => !d.dropped).map((d) => d.val);
  const diffStr = r.diff >= 0 ? `+${r.diff}` : String(r.diff);
  const modStr = r.mod >= 0 ? `+ ${r.mod}` : `− ${Math.abs(r.mod)}`;
  math.innerHTML = `[${kept[0]} + ${kept[1]}] ${modStr} = <b>${r.total}</b> против ПС <b>${r.ps}</b> (разница <b>${diffStr}</b>)`;

  extra.innerHTML = r.gainZa > 0
    ? `<button class="mini-btn mini-btn-gold" id="btnClaimZa">+1 ЗА за дубль</button>`
    : "";
  const claim = document.getElementById("btnClaimZa");
  if (claim) {
    claim.onclick = () => {
      adjustResource("za", 1);
      claim.disabled = true;
      claim.textContent = "+1 ЗА добавлен";
    };
  }
}

/* ══════════════════════════════════════════════════════════════════
   RENDER FUNCTIONS
   ══════════════════════════════════════════════════════════════════ */
function renderAll() {
  renderHeaderAndResources();
  renderHand();
  renderDiceControls();
  renderDiceStage(!state.lastRoll);
  renderDeckbuilder();
  renderSheet();
  renderLog();
}

function renderHeaderAndResources() {
  const tier = tierOf(state.level);
  const vol = Number(state.attrs["ВОЛ"] ?? 0);
  const limit = breakLimitOf(vol, tier);
  const clsInfo = CLASSES[state.cls] || CLASSES["Плетельщик"];
  const maj = majorById[state.majorId] || MAJOR_ARCANA[1];

  document.getElementById("heroSummary").textContent = `${state.heroName} · ${state.cls} ур. ${state.level} (Ступ. ${["","I","II","III","IV"][tier]})`;
  document.getElementById("valZa").textContent = `${state.za}/${maxZaOf(tier)}`;
  document.getElementById("valOf").textContent = `${state.of}/${state.maxOf}`;
  document.getElementById("valHp").textContent = `${state.hp}/${state.maxHp}`;
  document.getElementById("valPn").textContent = `${state.pn}/${limit}`;
  document.getElementById("valAnchor").textContent = `${state.anchor}/${maxAnchorOf(tier)}`;

  const pillPn = document.getElementById("pillPn");
  pillPn.classList.toggle("pn-warn", state.pn >= limit * 0.7 && state.pn < limit);
  pillPn.classList.toggle("pn-crit", state.pn >= limit);

  document.getElementById("chipMajorNum").textContent = maj.num;
  document.getElementById("chipMajorName").textContent = `${maj.name} · «${maj.subtitle}»`;
  document.getElementById("chipMajorRank").textContent = `Ранг ${state.majorRank}${state.majorReversed ? " ↺" : ""}`;
  document.getElementById("btnMajorChip").classList.toggle("is-rev", !!state.majorReversed);

  document.getElementById("primarySuitName").textContent = SUIT_META[clsInfo.primary]?.ru || "Жезлы";
  document.getElementById("chkDiscount").checked = !!state.discountReady;

  const banner = document.getElementById("majorBanner");
  banner.classList.toggle("is-rev", !!state.majorReversed);
  document.getElementById("bannerMajorNum").textContent = maj.num;
  document.getElementById("bannerMajorTitle").textContent = `${maj.name} · «${maj.subtitle}»`;
  const phases = state.majorRank >= 5 ? "Искра + Резонанс + Венец" : state.majorRank >= 3 ? "Искра + Резонанс" : "Искра";
  document.getElementById("bannerMajorPhases").textContent = `Ранг ${state.majorRank} · ${state.majorReversed ? "ОБРАТНЫЙ СРЫВ" : phases}`;
  const revBtn = document.getElementById("btnToggleMajorRev");
  revBtn.textContent = state.majorReversed ? "↺ Обратный" : "Прямой";
  revBtn.className = state.majorReversed ? "mini-btn mini-btn-rev" : "mini-btn";

  document.getElementById("btnAudio").textContent = state.muted ? "🔇" : "🔊";
}

function renderHand(popCardId = null) {
  const tier = tierOf(state.level);
  const maxH = maxHandOf(tier);
  const fan = document.getElementById("handFan");
  const empty = document.getElementById("handEmpty");
  document.getElementById("handCountLabel").innerHTML = `В руке: <b>${state.hand.length} / ${maxH}</b>`;
  document.getElementById("deckCount").textContent = state.drawPile.length;
  document.getElementById("discardCount").textContent = state.discardPile.length;
  document.getElementById("shuffleNote").textContent = state.shuffleCount === 0
    ? "1-я перетасовка за бой бесплатна"
    : `Перетасовок: ${state.shuffleCount} (след. +1 ПН)`;

  if (state.hand.length === 0) {
    fan.innerHTML = "";
    fan.style.display = "none";
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  fan.style.display = "flex";

  const n = state.hand.length;
  const mid = (n - 1) / 2;
  fan.innerHTML = state.hand.map((cid, idx) => {
    const c = minorById[cid];
    if (!c) return "";
    const offset = idx - mid;
    const rot = (offset * (n > 4 ? 5.2 : 6.5)).toFixed(1);
    const ty = Math.round(Math.abs(offset) * Math.abs(offset) * 5.2);
    const costInfo = effectiveMinorCost(c, false);
    const cantAfford = state.za < costInfo.cost;
    const isPop = popCardId && idx === n - 1 && cid === popCardId;
    const actRaw = c.action.split("(")[0].trim().toLowerCase();
    const actShort = actRaw.startsWith("быстр") ? "Своб."
      : actRaw.startsWith("основн") ? "Осн."
      : actRaw.startsWith("манёвр") ? "Манёвр"
      : actRaw.startsWith("реакц") ? "Реакц."
      : c.action.split("(")[0].trim().slice(0, 6);
    return `
      <div class="hcard suit-${c.suitKey} ${cantAfford ? "cant-afford" : ""} ${isPop ? "enter-pop" : ""}"
           style="--fr:${rot}deg;--fy:${ty}px;--fz:${idx + 1}"
           tabindex="0" role="button" data-hidx="${idx}" data-cid="${c.id}"
           title="${escapeHtml(c.name)} — нажмите, чтобы открыть и перевернуть">
        <div class="hcard-top">
          <span class="hcard-rank">${escapeHtml(c.symbol)}</span>
          <span class="hcard-cost ${costInfo.discounted ? "discounted" : ""}">${costInfo.cost} ЗА</span>
        </div>
        <div class="hcard-emblem">${SUIT_SVG[c.suitKey]}</div>
        <div class="hcard-name">${escapeHtml(c.name)}</div>
        <div class="hcard-foot">
          <span class="hcard-suit-tag">${escapeHtml(c.suit)}</span>
          <span>${escapeHtml(actShort)}</span>
        </div>
      </div>`;
  }).join("");

  fan.querySelectorAll(".hcard").forEach((el) => {
    el.onclick = () => openMinorModal(el.dataset.cid, Number(el.dataset.hidx));
    el.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMinorModal(el.dataset.cid, Number(el.dataset.hidx));
      }
    };
  });
}

function renderDiceControls() {
  const sel = document.getElementById("selSkill");
  const cur = state.selectedSkill || "__custom__";
  sel.innerHTML = `<option value="__custom__">Свободный бонус</option>` +
    SKILLS.map((s) => {
      const b = skillBonus(s.name) - Number(state.customMod || 0);
      const sign = b >= 0 ? `+${b}` : b;
      return `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${s.attr}, ${sign})</option>`;
    }).join("");
  sel.value = cur;

  document.getElementById("inpMod").value = state.customMod ?? 0;
  document.getElementById("inpPs").value = state.targetPs ?? 14;
  document.querySelectorAll(".ps-chip").forEach((ch) => {
    ch.classList.toggle("active", Number(ch.dataset.ps) === Number(state.targetPs));
  });
  document.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.rollMode);
  });
  document.getElementById("rollBtnLabel").textContent =
    state.rollMode === "normal" ? "2к10 Резонанс" :
    state.rollMode === "adv" ? "3к10 (Преимущество)" : "3к10 (Помеха)";

  document.getElementById("clrYav").value = state.diceColors.yav;
  document.getElementById("clrIzn").value = state.diceColors.izn;
  document.getElementById("clrExtra").value = state.diceColors.extra;
  document.getElementById("clrPoly").value = state.diceColors.poly;

  const palRow = document.getElementById("paletteRow");
  palRow.innerHTML = DICE_PALETTES.map((p, i) => `
    <button class="pal-btn" data-pal="${i}" title="${escapeHtml(p.name)}">
      <span style="background:${p.yav}"></span>
      <span style="background:${p.izn}"></span>
    </button>`).join("");
  palRow.querySelectorAll(".pal-btn").forEach((btn) => {
    btn.onclick = () => {
      const p = DICE_PALETTES[Number(btn.dataset.pal)];
      state.diceColors.yav = p.yav;
      state.diceColors.izn = p.izn;
      state.diceColors.extra = p.extra;
      saveState();
      renderDiceControls();
      renderDiceStage(!state.lastRoll);
    };
  });
}

let catalogFilterSuit = "all";
function renderDeckbuilder() {
  // Presets
  const prow = document.getElementById("presetRow");
  prow.innerHTML = PRESETS.map((p) => `
    <button class="preset-btn" data-preset="${p.id}">
      <strong>${escapeHtml(p.name.split(" ")[0])}</strong>
      ${escapeHtml(p.cls)} · ур.${p.level}
    </button>`).join("");
  prow.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.onclick = () => {
      const p = PRESETS.find((x) => x.id === btn.dataset.preset);
      if (!p) return;
      const keepColors = state.diceColors;
      const keepMute = state.muted;
      state = makeStateFromPreset(p);
      state.diceColors = keepColors;
      state.muted = keepMute;
      saveState();
      renderAll();
      showToast({ type: "note", sender: state.heroName, senderColor: "#ecc97b", text: `Загружен пресет: ${p.cls} ур. ${p.level}` });
    };
  });

  // Major select
  const selM = document.getElementById("selMajor");
  selM.innerHTML = MAJOR_ARCANA.map((m) => `<option value="${m.id}">${escapeHtml(m.num)}. ${escapeHtml(m.name)} — «${escapeHtml(m.subtitle)}»</option>`).join("");
  selM.value = state.majorId;
  document.getElementById("selMajorRank").value = String(state.majorRank);
  document.getElementById("majorUnlockBadge").textContent =
    state.majorRank >= 5 ? "Искра · Резонанс · Венец" :
    state.majorRank >= 3 ? "Искра · Резонанс" : "Искра";

  // Suit counters & validation
  const counts = { wands: 0, cups: 0, swords: 0, pentacles: 0 };
  state.deckList.forEach((id) => {
    const c = minorById[id];
    if (c) counts[c.suitKey] += 1;
  });
  const total = state.deckList.length;
  const ok = total >= 12 && total <= 20 && Object.values(counts).every((v) => v >= 2);
  const badge = document.getElementById("deckValidBadge");
  badge.textContent = ok ? `${total} / 20 · Готово` : `${total} / 20 · Нужно 12–20 (мин. 2 масти)`;
  badge.className = `tiny-badge ${ok ? "valid" : "invalid"}`;

  document.getElementById("suitCounters").innerHTML = Object.entries(counts).map(([k, v]) => `
    <div class="suit-ctr ${v < 2 ? "bad" : ""}">
      <strong style="color:${SUIT_META[k].color}">${v}</strong>
      ${SUIT_META[k].ru}
    </div>`).join("");

  // Catalog
  const q = (document.getElementById("inpCardSearch").value || "").trim().toLowerCase();
  const list = MINOR_ARCANA.filter((c) => {
    if (catalogFilterSuit === "in" && !state.deckList.includes(c.id)) return false;
    if (["wands","cups","swords","pentacles"].includes(catalogFilterSuit) && c.suitKey !== catalogFilterSuit) return false;
    if (q && !(c.name.toLowerCase().includes(q) || c.upright.toLowerCase().includes(q) || c.rank.toLowerCase().includes(q))) return false;
    return true;
  });

  const cl = document.getElementById("catalogList");
  cl.innerHTML = list.map((c) => {
    const inDeck = state.deckList.includes(c.id);
    return `
      <div class="cat-item suit-${c.suitKey} ${inDeck ? "in-deck" : ""}" data-cid="${c.id}">
        <div class="cat-sym">${escapeHtml(c.symbol)}</div>
        <div>
          <div class="cat-name">${escapeHtml(c.name)} <span style="color:var(--muted);font-weight:400;font-size:10.5px">(${escapeHtml(c.suit)} · ${escapeHtml(c.costLabel)})</span></div>
          <div class="cat-meta">${escapeHtml(c.action)} · Форсаж: ${c.revCost} ЗА, +${c.revPn} ПН</div>
        </div>
        <button class="cat-toggle" type="button">${inDeck ? "✓ В колоде" : "+ Добавить"}</button>
      </div>`;
  }).join("");

  cl.querySelectorAll(".cat-item").forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.cid;
      const idx = state.deckList.indexOf(id);
      if (idx >= 0) {
        state.deckList.splice(idx, 1);
        state.drawPile = state.drawPile.filter((x) => x !== id);
        state.hand = state.hand.filter((x) => x !== id);
        state.discardPile = state.discardPile.filter((x) => x !== id);
      } else {
        if (state.deckList.length >= 20) {
          showToast({ type: "note", sender: state.heroName, senderColor: "#f59e0b", text: "Максимум 20 карт в Боевой Колоде." });
          return;
        }
        state.deckList.push(id);
        state.drawPile.push(id);
      }
      saveState();
      renderDeckbuilder();
      renderHand();
    };
  });
}

function renderSheet() {
  document.getElementById("inpHeroName").value = state.heroName;
  document.getElementById("inpLevel").value = state.level;
  document.getElementById("inpMaxHp").value = state.maxHp;
  document.getElementById("inpMaxOf").value = state.maxOf;
  document.getElementById("chkBroadcast").checked = !!state.broadcast;

  const selCls = document.getElementById("selClass");
  selCls.innerHTML = Object.keys(CLASSES).map((k) => `<option value="${k}">${k} (${CLASSES[k].label})</option>`).join("");
  selCls.value = state.cls;

  const grid = document.getElementById("attrsGrid");
  grid.innerHTML = ["МОЩ","ПРВ","СТК","РАЗ","ЧУТ","ВОЛ"].map((k) => `
    <div class="attr-cell">
      <span>${k}</span>
      <input type="number" min="-2" max="6" value="${state.attrs[k] ?? 0}" data-attr="${k}" />
    </div>`).join("");
  grid.querySelectorAll("[data-attr]").forEach((inp) => {
    inp.onchange = () => {
      state.attrs[inp.dataset.attr] = Number(inp.value) || 0;
      saveState();
      renderHeaderAndResources();
      renderDiceControls();
      renderSheet();
    };
  });

  const tier = tierOf(state.level);
  const mst = mstOf(tier);
  const limit = breakLimitOf(Number(state.attrs["ВОЛ"] ?? 0), tier);
  document.getElementById("derivedStrip").innerHTML =
    `<span>Ступень: <b>${["","I","II","III","IV"][tier]}</b></span>` +
    `<span>МСТ: <b>+${mst}</b></span>` +
    `<span>Макс. ЗА: <b>${maxZaOf(tier)}</b></span>` +
    `<span>Рука: <b>${maxHandOf(tier)}</b></span>` +
    `<span>Предел ПН: <b>${limit}</b></span>`;
}

function renderLog() {
  const el = document.getElementById("tableLog");
  if (tableLog.length === 0) {
    el.innerHTML = `<div style="color:var(--muted);text-align:center;padding:18px 0;">Пока пусто — бросьте 2к10 или сыграйте карту!</div>`;
    return;
  }
  el.innerHTML = tableLog.map((evt) => `
    <div class="log-entry" style="border-left-color:${escapeHtml(evt.senderColor || "#ecc97b")}">
      <div class="log-head">
        <span class="log-who">${escapeHtml(evt.sender || "Игрок")}</span>
        <span>${escapeHtml(evt.ts || "")}</span>
      </div>
      <div>${formatEventHtml(evt).replace(/^<strong>.*?<\/strong>\s*·?\s*/, "")}</div>
    </div>`).join("");
}

/* ══════════════════════════════════════════════════════════════════
   WIRE EVENTS
   ══════════════════════════════════════════════════════════════════ */
function bindEvents() {
  // Tabs
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.onclick = () => {
      const t = btn.dataset.tab;
      document.querySelectorAll(".tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.tab === t);
        b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false");
      });
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${t}`));
    };
  });

  // Resource pills
  document.querySelectorAll("[data-res]").forEach((btn) => {
    btn.onclick = () => adjustResource(btn.dataset.res, Number(btn.dataset.d));
  });

  // Topbar buttons
  document.getElementById("btnAudio").onclick = () => {
    state.muted = !state.muted;
    saveState();
    renderHeaderAndResources();
  };
  document.getElementById("btnExpand").onclick = () => {
    window.open(window.location.href, "_blank");
  };

  // Hand controls
  document.getElementById("chkDiscount").onchange = (e) => {
    state.discountReady = e.target.checked;
    saveState();
    renderHand();
  };
  document.getElementById("btnDraw").onclick = () => drawOneCard(true);
  document.getElementById("btnOpeningHand").onclick = drawOpeningHand;
  document.getElementById("btnShuffle").onclick = () => shuffleDiscardIntoDeck(false);
  document.getElementById("btnEndFight").onclick = () => {
    state.za = 1;
    state.shuffleCount = 0;
    state.discountReady = true;
    state.majorReversed = false;
    saveState();
    renderHeaderAndResources();
    renderHand();
    emitTableEvent({ type: "note", text: "Конец боя: ЗА → 1, Старший Аркан вернулся в Прямое положение" });
  };
  document.getElementById("btnFullRest").onclick = () => {
    const tier = tierOf(state.level);
    const vol = Number(state.attrs["ВОЛ"] ?? 0);
    state.hp = state.maxHp;
    state.of = state.maxOf;
    state.pn = Math.max(0, state.pn - (4 + vol));
    state.anchor = Math.min(maxAnchorOf(tier), state.anchor + 1);
    state.za = 1;
    state.shuffleCount = 0;
    state.discountReady = true;
    state.majorReversed = false;
    saveState();
    renderHeaderAndResources();
    renderHand();
    emitTableEvent({ type: "note", text: `Полный отдых: ОЗ/ОФ полные, ПН −${4 + vol}, +1 Очко Якоря` });
  };

  // Discard modal
  document.getElementById("btnOpenDiscard").onclick = () => {
    document.getElementById("discardTitle").textContent = `Сброс (${state.discardPile.length})`;
    const list = document.getElementById("discardList");
    if (state.discardPile.length === 0) {
      list.innerHTML = `<div style="color:var(--muted);text-align:center;padding:12px;">Сброс пуст</div>`;
    } else {
      list.innerHTML = state.discardPile.map((id, i) => {
        const c = minorById[id];
        if (!c) return "";
        return `
          <div class="cat-item suit-${c.suitKey}">
            <div class="cat-sym">${escapeHtml(c.symbol)}</div>
            <div>
              <div class="cat-name">${escapeHtml(c.name)}</div>
              <div class="cat-meta">${escapeHtml(c.suit)} · ${escapeHtml(c.costLabel)}</div>
            </div>
            <button class="mini-btn" data-ret="${i}">В руку</button>
          </div>`;
      }).join("");
      list.querySelectorAll("[data-ret]").forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.ret);
          const [cid] = state.discardPile.splice(i, 1);
          if (cid) state.hand.push(cid);
          saveState();
          renderHand(cid);
          document.getElementById("btnOpenDiscard").click();
        };
      });
    }
    document.getElementById("discardModal").hidden = false;
  };
  document.getElementById("btnCloseDiscard").onclick = () => {
    document.getElementById("discardModal").hidden = true;
  };

  // Major Arcana banner & chip
  document.getElementById("btnMajorChip").onclick = openMajorModal;
  document.getElementById("btnInspectMajor").onclick = openMajorModal;
  document.getElementById("btnToggleMajorRev").onclick = () => {
    const m = majorById[state.majorId];
    state.majorReversed = !state.majorReversed;
    playSfx(state.majorReversed ? "play_rev" : "flip");
    if (state.majorReversed) adjustResource("pn", 2);
    saveState();
    renderHeaderAndResources();
    emitTableEvent({ type: "major", name: `${m.num}. ${m.name}`, detail: state.majorReversed ? "Обратный Срыв (+2 ПН)" : "Прямое положение" });
  };

  // Card modal close
  document.getElementById("btnCloseModal").onclick = closeModal;
  document.getElementById("cardModal").onclick = (e) => {
    if (e.target.id === "cardModal") closeModal();
  };

  // Will break modal
  document.getElementById("btnBreakAnchor").onclick = () => {
    if (state.anchor > 0) {
      state.anchor -= 1;
      state.pn = Math.max(0, state.pn - 4);
      document.getElementById("breakModal").hidden = true;
      saveState();
      renderHeaderAndResources();
      emitTableEvent({ type: "note", text: "Потратил 1 Очко Якоря: сбросил 4 ПН и избежал Срыва Воли!" });
    }
  };
  document.getElementById("btnBreakAccept").onclick = () => {
    const tier = tierOf(state.level);
    const limit = breakLimitOf(Number(state.attrs["ВОЛ"] ?? 0), tier);
    state.majorReversed = true;
    state.pn = Math.ceil(limit / 2);
    document.getElementById("breakModal").hidden = true;
    saveState();
    renderHeaderAndResources();
    emitTableEvent({ type: "note", text: "СРЫВ ВОЛИ: состояние Сломан, Старший Аркан в Обратном Срыве, ПН сброшен до половины." });
  };

  // Dice controls
  document.querySelectorAll(".seg-btn").forEach((b) => {
    b.onclick = () => {
      state.rollMode = b.dataset.mode;
      saveState();
      renderDiceControls();
      renderDiceStage(true);
    };
  });
  document.getElementById("selSkill").onchange = (e) => {
    state.selectedSkill = e.target.value;
    saveState();
  };
  document.getElementById("inpMod").onchange = (e) => {
    state.customMod = Number(e.target.value) || 0;
    saveState();
    renderDiceControls();
  };
  document.querySelectorAll(".ps-chip").forEach((ch) => {
    ch.onclick = () => {
      state.targetPs = Number(ch.dataset.ps);
      saveState();
      renderDiceControls();
    };
  });
  document.getElementById("inpPs").onchange = (e) => {
    state.targetPs = Number(e.target.value) || 14;
    saveState();
    renderDiceControls();
  };
  document.getElementById("btnRoll2d10").onclick = () => runRoll2d10(null);

  document.getElementById("clrYav").oninput = (e) => { state.diceColors.yav = e.target.value; saveState(); renderDiceStage(!state.lastRoll); };
  document.getElementById("clrIzn").oninput = (e) => { state.diceColors.izn = e.target.value; saveState(); renderDiceStage(!state.lastRoll); };
  document.getElementById("clrExtra").oninput = (e) => { state.diceColors.extra = e.target.value; saveState(); renderDiceStage(!state.lastRoll); };
  document.getElementById("clrPoly").oninput = (e) => { state.diceColors.poly = e.target.value; saveState(); };

  document.querySelectorAll(".poly-btn").forEach((btn) => {
    btn.onclick = () => {
      const sides = Number(btn.dataset.sides);
      const count = Math.max(1, Math.min(8, Number(document.getElementById("inpPolyCount").value) || 1));
      const color = state.diceColors.poly || "#f97316";
      const rolls = Array.from({ length: count }, () => rollDie(sides));
      const sum = rolls.reduce((a, b) => a + b, 0);
      playSfx("dice");
      const chips = rolls.map((v) =>
        `<span class="mini-die-chip" style="background:${escapeHtml(color)};color:${contrastText(color)};width:26px;height:26px;font-size:12px;">${v}</span>`
      ).join(" ");
      document.getElementById("polyResult").innerHTML = `${chips} <span style="margin-left:6px;color:var(--gold);font-weight:800">= ${sum}</span>`;
      emitTableEvent({ type: "poly", count, sides, rolls, sum, color }, false);
    };
  });

  // Deckbuilder controls
  document.getElementById("selMajor").onchange = (e) => {
    state.majorId = e.target.value;
    state.majorReversed = false;
    saveState();
    renderHeaderAndResources();
    renderDeckbuilder();
  };
  document.getElementById("selMajorRank").onchange = (e) => {
    state.majorRank = Number(e.target.value);
    saveState();
    renderHeaderAndResources();
    renderDeckbuilder();
  };
  document.querySelectorAll(".f-pill").forEach((p) => {
    p.onclick = () => {
      catalogFilterSuit = p.dataset.suit;
      document.querySelectorAll(".f-pill").forEach((x) => x.classList.toggle("active", x === p));
      renderDeckbuilder();
    };
  });
  document.getElementById("inpCardSearch").oninput = renderDeckbuilder;

  // Sheet controls
  document.getElementById("inpHeroName").onchange = (e) => { state.heroName = e.target.value.trim() || "Герой"; saveState(); renderHeaderAndResources(); };
  document.getElementById("selClass").onchange = (e) => { state.cls = e.target.value; saveState(); renderHeaderAndResources(); renderHand(); };
  document.getElementById("inpLevel").onchange = (e) => {
    state.level = Math.max(1, Math.min(10, Number(e.target.value) || 1));
    saveState();
    renderHeaderAndResources();
    renderHand();
    renderDiceControls();
    renderSheet();
  };
  document.getElementById("inpMaxHp").onchange = (e) => { state.maxHp = Math.max(1, Number(e.target.value) || 1); state.hp = Math.min(state.hp, state.maxHp); saveState(); renderHeaderAndResources(); };
  document.getElementById("inpMaxOf").onchange = (e) => { state.maxOf = Math.max(1, Number(e.target.value) || 1); state.of = Math.min(state.of, state.maxOf); saveState(); renderHeaderAndResources(); };
  document.getElementById("chkBroadcast").onchange = (e) => { state.broadcast = e.target.checked; saveState(); };
  document.getElementById("btnClearLog").onclick = () => { tableLog = []; saveLog(); renderLog(); };

  document.getElementById("btnExport").onclick = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `porog-arkana-${(state.heroName || "hero").toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById("btnImport").onclick = () => document.getElementById("fileImport").click();
  document.getElementById("fileImport").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      state = { ...makeStateFromPreset(PRESETS[1]), ...parsed };
      saveState();
      renderAll();
      showToast({ type: "note", sender: state.heroName, senderColor: "#34d399", text: "Профиль героя загружен из JSON." });
    } catch {
      showToast({ type: "note", sender: state.heroName, senderColor: "#ef4444", text: "Не удалось прочитать JSON-файл." });
    }
    e.target.value = "";
  };
}

// Start!
bindEvents();
renderAll();
initOBR();
