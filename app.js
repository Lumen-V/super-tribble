import { DiceTrayEngine } from "./dice-engine.js";

const STORE_KEY = "porog_arkana_3d_dice_v2";
const CHANNEL = "ru.porog-arkana.dice3d/events";
const BC_LOCAL = "porog-arkana-dice3d-local";

const PRESET_COLORS = [
  { name: "Обсидиан / Индиго",  yav: "#2e3239", izn: "#4c51bf", other: "#32363e" },
  { name: "Золото / Индиго",    yav: "#d4b05c", izn: "#4f46e5", other: "#32363e" },
  { name: "Кость / Обсидиан",   yav: "#dfd9cb", izn: "#24272f", other: "#3a3e48" },
  { name: "Изумруд / Бордо",    yav: "#168362", izn: "#9f1d3e", other: "#2f3a3a" },
  { name: "Серебро / Лазурь",   yav: "#94a3b8", izn: "#0369a1", other: "#334155" },
  { name: "Янтарь / Аметист",   yav: "#c97a16", izn: "#6b21a8", other: "#323244" },
];

const KIND_RU = {
  d4: "к4", d6: "к6", d8: "к8", d10: "к10",
  d12: "к12", d20: "к20", d100: "к100",
};

function contrastHex(hex) {
  const c = (hex || "#32363e").replace("#", "");
  const r = parseInt(c.slice(0, 2), 16) || 40;
  const g = parseInt(c.slice(2, 4), 16) || 40;
  const b = parseInt(c.slice(4, 6), 16) || 40;
  return 0.299 * r + 0.587 * g + 0.114 * b > 152 ? "#14161c" : "#f4f7fc";
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return { ...defaultPrefs(), ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return defaultPrefs();
}
function defaultPrefs() {
  return {
    colors: { yav: "#2e3239", izn: "#4c51bf", other: "#32363e" },
    mod: 0,
    ps: 0,        // 0 = выключен
    adv: 0,       // 0 = обычный, 1 = преимущество, -1 = помеха
    hidden: false,
    muted: false,
  };
}
const prefs = loadPrefs();
function savePrefs() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}

/* ─── Current pool state ─── */
let currentPool = []; // [{ kind, role, color }]

/* ─── Owlbear Rodeo 2.0 SDK + local tab sync ─── */
let OBR = null;
let obrReady = false;
let myName = "Игрок";
let myColor = "#fde68a";
let localBC = null;
try { localBC = new BroadcastChannel(BC_LOCAL); } catch { localBC = null; }

async function initOBR() {
  if (window.self !== window.top) {
    try {
      const mod = await Promise.race([
        import("https://esm.sh/@owlbear-rodeo/sdk@3.1.0"),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4500)),
      ]);
      OBR = mod.default || mod.OBR || mod;
      if (OBR?.onReady) {
        OBR.onReady(async () => {
          try {
            obrReady = true;
            myName = (await OBR.player.getName()) || "Игрок";
            myColor = (await OBR.player.getColor()) || "#fde68a";
            OBR.player.onChange((p) => {
              if (p?.name) myName = p.name;
              if (p?.color) myColor = p.color;
            });
            OBR.broadcast.onMessage(CHANNEL, (evt) => {
              if (evt?.data) showPeerToast(evt.data);
            });
          } catch { /* ignore */ }
        });
      }
    } catch { /* standalone mode */ }
  }
  if (localBC) {
    localBC.onmessage = (e) => { if (e.data) showPeerToast(e.data); };
  }
}

let toastTimer = null;
function showPeerToast(d) {
  const el = document.getElementById("peerToast");
  el.innerHTML = `<b style="color:${d.color || "#fde68a"}">${d.name}</b>: ${d.text}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4500);
}

function broadcastRoll(text) {
  if (prefs.hidden) return;
  const payload = { name: myName, color: myColor, text };
  if (obrReady && OBR) {
    OBR.broadcast.sendMessage(CHANNEL, payload, { destination: "REMOTE" }).catch(() => {});
  }
  if (localBC) {
    try { localBC.postMessage(payload); } catch { /* ignore */ }
  }
}

/* ─── Outcome / Crit / Resonance Calculator ─── */
function evaluateResults(results) {
  if (!results.length) return null;

  const isAllD10 = results.every((r) => r.kind === "d10");
  const isResonancePool =
    isAllD10 && (results.length === 2 || (results.length === 3 && prefs.adv !== 0));
  const isD20AdvPool =
    results.length === 2 && results.every((r) => r.kind === "d20") && prefs.adv !== 0;

  const highlights = results.map(() => ({ dropped: false, haloColor: null }));
  let keptIdxs = results.map((_, i) => i);

  if (isResonancePool && results.length === 3) {
    let drop = 0;
    if (prefs.adv === 1) {
      for (let i = 1; i < 3; i++) if (results[i].val < results[drop].val) drop = i;
    } else {
      for (let i = 1; i < 3; i++) if (results[i].val > results[drop].val) drop = i;
    }
    highlights[drop].dropped = true;
    keptIdxs = keptIdxs.filter((i) => i !== drop);
  } else if (isD20AdvPool) {
    const drop = prefs.adv === 1
      ? (results[0].val < results[1].val ? 0 : 1)
      : (results[0].val > results[1].val ? 0 : 1);
    highlights[drop].dropped = true;
    keptIdxs = keptIdxs.filter((i) => i !== drop);
  }

  const keptSum = keptIdxs.reduce((acc, i) => acc + results[i].val, 0);
  const total = keptSum + (prefs.mod || 0);

  let badge = "";
  let badgeCls = "b-norm";
  let totalCls = "";

  // 1) Canonical «Порог Аркана» 2к10 Резонанс!
  if (isResonancePool) {
    const [i0, i1] = keptIdxs;
    const a = results[i0].val;
    const b = results[i1].val;
    const isDouble = a === b;
    const ps = prefs.ps || 0;
    const diff = ps > 0 ? total - ps : null;

    if (isDouble && a >= 6) {
      badge = `★ КРИТ · РЕЗОНАНС ${a}-${b} (+1 ЗА)`;
      badgeCls = "b-crit";
      totalCls = "is-crit";
      highlights[i0].haloColor = "#fbbf24";
      highlights[i1].haloColor = "#fbbf24";
    } else if (isDouble && a === 1) {
      const saved = ps > 0 && total >= ps + 3;
      badge = saved ? `✖ СБОЙ 1-1 · ЦЕНА (+1 ЗА)` : `✖ КРИТ. СБОЙ 1-1 (+1 ЗА)`;
      badgeCls = "b-fail";
      totalCls = "is-fail";
      highlights[i0].haloColor = "#ef4444";
      highlights[i1].haloColor = "#ef4444";
    } else if (isDouble) {
      let tail = "";
      if (ps > 0) tail = diff >= 7 ? " · ТРИУМФ" : diff >= 0 ? " · УСПЕХ" : diff >= -2 ? " · ЦЕНА" : " · ПРОВАЛ";
      badge = `◆ РЕЗОНАНС ${a}-${b} (+1 ЗА)${tail}`;
      badgeCls = "b-res";
      highlights[i0].haloColor = "#38bdf8";
      highlights[i1].haloColor = "#38bdf8";
    } else if (ps > 0) {
      if (diff >= 7)      { badge = `★ ТРИУМФ (+${diff})`; badgeCls = "b-crit"; totalCls = "is-crit"; }
      else if (diff >= 0) { badge = `УСПЕХ (+${diff})`; badgeCls = "b-ok"; }
      else if (diff >= -2){ badge = `ЦЕНА / СКОЛЬЗ. (${diff})`; badgeCls = "b-cost"; }
      else if (diff >= -6){ badge = `ПРОВАЛ (${diff})`; badgeCls = "b-fail"; }
      else                { badge = `✖ СРЫВ (${diff})`; badgeCls = "b-fail"; totalCls = "is-fail"; }
    } else {
      badge = "не крит";
      badgeCls = "b-norm";
    }
  }
  // 2) Classic d20 crit / nat 1 detection
  else if (keptIdxs.length === 1 && results[keptIdxs[0]].kind === "d20") {
    const v = results[keptIdxs[0]].val;
    if (v === 20) {
      badge = "★ КРИТ! (20)";
      badgeCls = "b-crit";
      totalCls = "is-crit";
      highlights[keptIdxs[0]].haloColor = "#fbbf24";
    } else if (v === 1) {
      badge = "✖ КРИТ. ПРОВАЛ (1)";
      badgeCls = "b-fail";
      totalCls = "is-fail";
      highlights[keptIdxs[0]].haloColor = "#ef4444";
    } else if (prefs.ps > 0) {
      const diff = total - prefs.ps;
      badge = diff >= 0 ? `УСПЕХ (ПС ${prefs.ps})` : `ПРОВАЛ (ПС ${prefs.ps})`;
      badgeCls = diff >= 0 ? "b-ok" : "b-fail";
    } else {
      badge = "не крит";
      badgeCls = "b-norm";
    }
  }
  // 3) Percentile d100 / other single or multi-dice pools
  else {
    const maxMap = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20, d100: 90 };
    const single = keptIdxs.length === 1 ? results[keptIdxs[0]] : null;
    if (single && single.val === maxMap[single.kind]) {
      badge = `★ МАКС (${single.val})`;
      badgeCls = "b-crit";
      totalCls = "is-crit";
      highlights[keptIdxs[0]].haloColor = "#fbbf24";
    } else if (single && single.val === 1) {
      badge = "МИН (1)";
      badgeCls = "b-fail";
      highlights[keptIdxs[0]].haloColor = "#ef4444";
    } else if (results.length >= 2 && new Set(results.map((r) => r.val)).size === 1) {
      badge = `◆ ДУБЛЬ ${results[0].val}`;
      badgeCls = "b-res";
      results.forEach((_, i) => { highlights[i].haloColor = "#38bdf8"; });
    } else {
      badge = "";
    }
  }

  const breakdown = results
    .map((r, i) => (highlights[i].dropped ? `<s>${r.val}</s>` : String(r.val)))
    .join(" + ");
  const modStr = prefs.mod > 0 ? ` + ${prefs.mod}` : prefs.mod < 0 ? ` − ${Math.abs(prefs.mod)}` : "";
  const poolText = results.length > 1 || prefs.mod !== 0
    ? `[${breakdown}]${modStr} = ${total}`
    : `${KIND_RU[results[0].kind] || results[0].kind}: ${results[0].val}`;

  return { total, badge, badgeCls, totalCls, highlights, poolText };
}

/* ─── Initialize 3D Engine ─── */
const canvas = document.getElementById("diceCanvas");
const engine = new DiceTrayEngine(canvas, {
  isMuted: () => prefs.muted,
  onSettled: (results) => {
    const ev = evaluateResults(results);
    if (!ev) return;
    engine.applyOutcomeVisuals(ev.highlights);

    const tv = document.getElementById("totalValue");
    tv.textContent = String(ev.total);
    tv.className = `total-value pop ${ev.totalCls}`;
    void tv.offsetWidth;

    const ob = document.getElementById("outcomeBadge");
    if (ev.badge) {
      ob.textContent = ev.badge;
      ob.className = `outcome-badge ${ev.badgeCls}`;
      ob.hidden = false;
    } else {
      ob.hidden = true;
    }

    document.getElementById("poolLine").innerHTML = ev.poolText;
    broadcastRoll(`${ev.poolText}${ev.badge ? ` — ${ev.badge}` : ""}`);
  },
});

/* ─── Roll Triggers ─── */
function resetTopDisplay() {
  const tv = document.getElementById("totalValue");
  tv.textContent = "…";
  tv.className = "total-value";
  const ob = document.getElementById("outcomeBadge");
  ob.textContent = "";
  ob.hidden = true;
}

function rollResonance2d10() {
  closeAllPops();
  const pool = [
    { kind: "d10", role: "Явь", color: prefs.colors.yav },
    { kind: "d10", role: "Изнанка", color: prefs.colors.izn },
  ];
  if (prefs.adv !== 0) {
    pool.push({ kind: "d10", role: "3-я", color: "#0f766e" });
  }
  currentPool = pool;
  resetTopDisplay();
  document.getElementById("poolLine").textContent =
    prefs.adv === 1 ? "3к10 Резонанс (Преимущество ↑)"
    : prefs.adv === -1 ? "3к10 Резонанс (Помеха ↓)"
    : "2к10 Резонанс (Явь + Изнанка)";
  engine.throwPool(pool);
}

function addDieAndRoll(kind) {
  closeAllPops();
  if (kind === "d100") {
    currentPool = [
      { kind: "d100", role: "Десятки", color: prefs.colors.other },
      { kind: "d10", role: "Единицы", color: prefs.colors.izn },
    ];
  } else if (kind === "d20" && prefs.adv !== 0 && currentPool.length === 0) {
    currentPool = [
      { kind: "d20", role: "1", color: prefs.colors.other },
      { kind: "d20", role: "2", color: prefs.colors.izn },
    ];
  } else if (currentPool.length < 8 && currentPool.every((p) => p.role !== "Явь")) {
    // Accumulate up to 8 dice just like Owlbear!
    currentPool.push({ kind, role: kind, color: prefs.colors.other });
  } else {
    currentPool = [{ kind, role: kind, color: prefs.colors.other }];
  }
  resetTopDisplay();
  document.getElementById("poolLine").textContent = currentPool.map((p) => KIND_RU[p.kind]).join(" + ");
  engine.throwPool(currentPool);
}

function clearTray() {
  currentPool = [];
  engine.clear();
  document.getElementById("totalValue").textContent = "—";
  document.getElementById("totalValue").className = "total-value";
  const ob = document.getElementById("outcomeBadge");
  ob.textContent = "";
  ob.hidden = true;
  document.getElementById("poolLine").textContent = "Нажмите на кость слева";
}

/* ─── Sync CSS Variables & Sidebar Indicators ─── */
function syncVisualPrefs() {
  const root = document.documentElement.style;
  root.setProperty("--clr-yav", prefs.colors.yav);
  root.setProperty("--ink-yav", contrastHex(prefs.colors.yav));
  root.setProperty("--clr-izn", prefs.colors.izn);
  root.setProperty("--ink-izn", contrastHex(prefs.colors.izn));
  root.setProperty("--swatch-a", prefs.colors.izn);
  root.setProperty("--swatch-ink", contrastHex(prefs.colors.izn));

  document.getElementById("clrYav").value = prefs.colors.yav;
  document.getElementById("clrIzn").value = prefs.colors.izn;
  document.getElementById("clrOther").value = prefs.colors.other;

  const btnVis = document.getElementById("btnVis");
  btnVis.classList.toggle("is-hidden", !!prefs.hidden);
  btnVis.title = prefs.hidden ? "Скрытый бросок (только вам)" : "Публичный бросок (видят все)";
  document.getElementById("iconEye").innerHTML = prefs.hidden
    ? `<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><line x1="3" y1="3" x2="21" y2="21"/>`
    : `<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>`;

  const lblMod = document.getElementById("lblMod");
  lblMod.textContent = prefs.mod > 0 ? `+${prefs.mod}` : prefs.mod < 0 ? String(prefs.mod) : "+/−";
  document.getElementById("btnMod").classList.toggle("active", prefs.mod !== 0);
  document.getElementById("inpMod").value = prefs.mod;

  const tagPs = document.getElementById("tagPs");
  tagPs.hidden = !prefs.ps;
  tagPs.textContent = String(prefs.ps);
  document.getElementById("btnPs").classList.toggle("active", prefs.ps > 0);
  document.querySelectorAll("[data-setps]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.setps) === prefs.ps);
  });

  const tagAdv = document.getElementById("tagAdv");
  tagAdv.hidden = prefs.adv === 0;
  tagAdv.textContent = prefs.adv === 1 ? "↑" : "↓";
  tagAdv.className = `mini-tag ${prefs.adv === 1 ? "tag-adv" : "tag-dis"}`;
  document.getElementById("btnAdv").classList.toggle("active", prefs.adv !== 0);

  document.getElementById("iconSound").innerHTML = prefs.muted
    ? `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity=".2"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>`
    : `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity=".2"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/>`;
}

function closeAllPops() {
  document.querySelectorAll(".pop-card").forEach((p) => { p.hidden = true; });
}
function togglePop(id) {
  const el = document.getElementById(id);
  const willOpen = el.hidden;
  closeAllPops();
  el.hidden = !willOpen;
}

/* ─── Wire Events ─── */
document.querySelectorAll("[data-roll='res2d10']").forEach((b) => {
  b.onclick = rollResonance2d10;
});
document.querySelectorAll("[data-add]").forEach((b) => {
  b.onclick = () => addDieAndRoll(b.dataset.add);
});
document.getElementById("btnReroll").onclick = () => {
  if (!engine.lastPool.length) {
    rollResonance2d10();
    return;
  }
  resetTopDisplay();
  engine.rerollLast();
};
document.getElementById("btnClear").onclick = clearTray;

document.getElementById("btnPalette").onclick = () => togglePop("popColors");
document.getElementById("btnMod").onclick = () => togglePop("popMod");
document.getElementById("btnPs").onclick = () => togglePop("popPs");
document.getElementById("btnVis").onclick = () => {
  prefs.hidden = !prefs.hidden;
  savePrefs();
  syncVisualPrefs();
};
document.getElementById("btnAdv").onclick = () => {
  prefs.adv = prefs.adv === 0 ? 1 : prefs.adv === 1 ? -1 : 0;
  savePrefs();
  syncVisualPrefs();
};
document.getElementById("btnSound").onclick = () => {
  prefs.muted = !prefs.muted;
  savePrefs();
  syncVisualPrefs();
};

document.querySelectorAll("[data-close]").forEach((b) => {
  b.onclick = () => { document.getElementById(b.dataset.close).hidden = true; };
});

// Preset color swatches
const swBox = document.getElementById("presetSwatches");
swBox.innerHTML = PRESET_COLORS.map((p, i) => `
  <button class="psw" data-p="${i}" title="${p.name}">
    <span style="background:${p.yav}"></span>
    <span style="background:${p.izn}"></span>
  </button>`).join("");
swBox.querySelectorAll("[data-p]").forEach((b) => {
  b.onclick = () => {
    const p = PRESET_COLORS[Number(b.dataset.p)];
    prefs.colors = { yav: p.yav, izn: p.izn, other: p.other };
    savePrefs();
    syncVisualPrefs();
  };
});

document.getElementById("clrYav").oninput = (e) => { prefs.colors.yav = e.target.value; savePrefs(); syncVisualPrefs(); };
document.getElementById("clrIzn").oninput = (e) => { prefs.colors.izn = e.target.value; savePrefs(); syncVisualPrefs(); };
document.getElementById("clrOther").oninput = (e) => { prefs.colors.other = e.target.value; savePrefs(); syncVisualPrefs(); };

document.getElementById("modMinus").onclick = () => { prefs.mod = Math.max(-20, prefs.mod - 1); savePrefs(); syncVisualPrefs(); };
document.getElementById("modPlus").onclick = () => { prefs.mod = Math.min(40, prefs.mod + 1); savePrefs(); syncVisualPrefs(); };
document.getElementById("inpMod").onchange = (e) => { prefs.mod = Number(e.target.value) || 0; savePrefs(); syncVisualPrefs(); };
document.querySelectorAll("[data-setmod]").forEach((b) => {
  b.onclick = () => { prefs.mod = Number(b.dataset.setmod); savePrefs(); syncVisualPrefs(); };
});
document.querySelectorAll("[data-setps]").forEach((b) => {
  b.onclick = () => {
    prefs.ps = Number(b.dataset.setps);
    savePrefs();
    syncVisualPrefs();
    document.getElementById("popPs").hidden = true;
  };
});

// Boot!
syncVisualPrefs();
initOBR();
// Immediate welcome 2к10 throw on open so the wooden tray comes alive!
setTimeout(rollResonance2d10, 120);
