import { device } from "@shared/device";
import { loadValues } from "@shared/settings";
import manifest from "./appmeta/manifest.json";
import { ascii, asciiUpper } from "./text";

// Player 2: a direct line to a friend who lives far away. The friend pings from Telegram ("T'es la ?", "On game ?",
// "Vocal ?"), the bar lights up, and you answer with the wheel without touching your computer, which may well be
// rebooting into another OS. Without a bot token the app plays a demo with a simulated friend.

const APP = manifest.id;
const report = (err: unknown) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

// ---------- Settings and state ----------

let token = "";
let friend = "PLAYER 2";
let place = "FRANCE";
let zone = "paris";
let quiet = true;
let demo = true;

interface Ping {
  at: number; // ms
  label: string; // what the front shows, ASCII upper case
  reply: string; // "" while unanswered
}

let chat: number | null = null; // the paired Telegram chat
let friendId: number | null = null; // the user who sent the pairing code
let offset = 0; // next Telegram update id
let pings: Ping[] = []; // newest first, at most 5
let pending: Ping | null = null; // the ping waiting for an answer
let code = String(1000 + ((Date.now() + Math.floor(Math.random() * 9000)) % 9000));
let problem = ""; // a token or network problem, shown on the back

type Mode = "idle" | "pick" | "flash";
let mode: Mode = "idle";
let pick = 0;
let flashTop = "";
let flashBottom = "";
let flashColor = "#50E070FF";
let blinkOn = false;
let blinkUntil = 0;
let stopped = false;

let pollTimer: ReturnType<typeof setTimeout> | null = null;
let modeTimer: ReturnType<typeof setTimeout> | null = null;
let blinkTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let demoTimer: ReturnType<typeof setTimeout> | null = null;

const REPLIES: { send: string; label: string; demo: string }[] = [
  { send: "âœ… J'arrive !", label: "J'ARRIVE", demo: "Top, je lance le serveur !" },
  { send: "â³ 5 min", label: "5 MIN", demo: "Ok, je t'attends" },
  { send: "â³ 15 min", label: "15 MIN", demo: "Ca marche, a tout'" },
  { send: "ðŸ½ AprÃ¨s le souper", label: "APRES SOUPER", demo: "Bon appetit !" },
  { send: "ðŸŒ™ Pas ce soir", label: "PAS CE SOIR", demo: "Dommage, demain ?" },
];
const READY = { send: "ðŸŽ® Je suis dispo, on game ?", label: "DISPO !", demo: "Go ! J'arrive" };

// ---------- Time zones ----------

const DAY = 86400000;
const ZONES: Record<string, { base: number; rule: "eu" | "na" | "" }> = {
  paris: { base: 60, rule: "eu" },
  london: { base: 0, rule: "eu" },
  montreal: { base: -300, rule: "na" },
  chicago: { base: -360, rule: "na" },
  vancouver: { base: -480, rule: "na" },
  tokyo: { base: 540, rule: "" },
};

function nthSunday(year: number, month: number, n: number): number {
  const first = Date.UTC(year, month, 1);
  const dow = new Date(first).getUTCDay();
  return first + ((7 - dow) % 7) * DAY + (n - 1) * 7 * DAY;
}

function lastSunday(year: number, month: number): number {
  const last = Date.UTC(year, month + 1, 0);
  return last - new Date(last).getUTCDay() * DAY;
}

/** The friend's offset from UTC in minutes, summer time included. */
function friendOffset(t: number): number {
  const z = ZONES[zone] || ZONES.paris;
  const year = new Date(t).getUTCFullYear();
  if (z.rule === "eu") {
    const on = lastSunday(year, 2) + 3600000;
    const off = lastSunday(year, 9) + 3600000;
    return z.base + (t >= on && t < off ? 60 : 0);
  }
  if (z.rule === "na") {
    const on = nthSunday(year, 2, 2) + 2 * 3600000 - z.base * 60000;
    const off = nthSunday(year, 10, 1) + 2 * 3600000 - (z.base + 60) * 60000;
    return z.base + (t >= on && t < off ? 60 : 0);
  }
  return z.base;
}

function pad(n: number): string {
  return (n < 10 ? "0" : "") + n;
}

function friendClock(t: number): string {
  const d = new Date(t + friendOffset(t) * 60000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function friendNight(): boolean {
  const t = Date.now();
  const h = new Date(t + friendOffset(t) * 60000).getUTCHours();
  return h >= 23 || h < 8;
}

function ago(at: number): string {
  const min = Math.floor((Date.now() - at) / 60000);
  if (min < 1) return "a l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `il y a ${h} h` : `il y a ${Math.floor(h / 24)} j`;
}

// ---------- Memory (written only when a ping, an answer or the pairing changes) ----------

function save(): void {
  if (demo) return;
  try {
    localStorage.setItem(
      "p2",
      JSON.stringify({ chat, friendId, offset, pings: pings.map((p) => [p.at, p.label, p.reply]) }),
    );
  } catch (err) {
    report(err);
  }
}

function load(): void {
  try {
    const raw = localStorage.getItem("p2");
    if (!raw) return;
    const v = JSON.parse(raw) as { chat?: number; friendId?: number; offset?: number; pings?: [number, string, string][] };
    if (typeof v.chat === "number") chat = v.chat;
    if (typeof v.friendId === "number") friendId = v.friendId;
    if (typeof v.offset === "number") offset = v.offset;
    if (v.pings) pings = v.pings.slice(0, 5).map((p) => ({ at: p[0], label: p[1], reply: p[2] }));
    if (pings.length && !pings[0].reply && Date.now() - pings[0].at < 12 * 3600000) pending = pings[0];
  } catch (err) {
    report(err);
  }
}

// ---------- Drawing ----------

const PAD = [
  "................",
  "................",
  "................",
  "...##########...",
  "..############..",
  ".##o#######a###.",
  ".#ooo#####b#c##.",
  ".##o#######d###.",
  ".##############.",
  ".#####....#####.",
  ".####......####.",
  "..##........##..",
  "................",
  "................",
  "................",
  "................",
];

function padXpm(look: "idle" | "on" | "alt" | "ok"): string {
  const body = look === "idle" ? "#404050" : look === "alt" ? "#FFD040" : look === "ok" ? "#40C060" : "#E04890";
  const dim = look === "idle";
  const colors: Record<string, string> = {
    ".": "#000000",
    "#": body,
    o: dim ? "#20202A" : "#FFFFFF",
    a: dim ? "#20202A" : "#30E060",
    b: dim ? "#20202A" : "#3080FF",
    c: dim ? "#20202A" : "#FF4040",
    d: dim ? "#20202A" : "#FFF060",
  };
  const keys = Object.keys(colors);
  const lines = ["! XPM2", `16 16 ${keys.length} 1`];
  for (const k of keys) lines.push(`${k} c ${colors[k]}`);
  for (const row of PAD) lines.push(row);
  return lines.join("\n");
}

const sent: Record<string, string> = {};
let want: Record<string, unknown> = {};
let inFlight = false;

function put(elements: { id: string }[]): void {
  for (const e of elements) {
    const sig = JSON.stringify(e);
    if (sent[e.id] === sig) continue;
    sent[e.id] = sig;
    want[e.id] = e;
  }
  flush();
}

function flush(): void {
  if (inFlight || stopped) return;
  const ids = Object.keys(want);
  if (!ids.length) return;
  const elements = ids.map((id) => want[id]);
  want = {};
  inFlight = true;
  device
    .DisplayDraw({ application_name: APP, priority: 50, elements } as never)
    .catch(report)
    .then(() => {
      inFlight = false;
      flush();
    });
}

function text(id: string, t: string, font: "tiny" | "small" | "bold", color: string, x: number, y: number, width: number, back = false) {
  return {
    id, type: "text", text: t || " ", font, color, x, y, align: "top_left", width,
    scroll_rate: 900, scroll_start_delay: 1500, scroll_repeat_delay: 2500,
    ...(back ? { display: "back" } : {}),
  };
}

function drawFront(): void {
  let look: "idle" | "on" | "alt" | "ok" = "idle";
  let top: string;
  let topColor = "#FFFFFFFF";
  let bottom: string;
  let bottomColor = "#9090A0FF";
  const now = friendClock(Date.now());
  if (mode === "pick") {
    look = "on";
    const r = pick < REPLIES.length ? REPLIES[pick] : READY;
    top = `< ${r.label} >`;
    topColor = "#60E0FFFF";
    bottom = "OK : ENVOYER";
  } else if (mode === "flash") {
    look = "ok";
    top = flashTop;
    topColor = flashColor;
    bottom = flashBottom;
    bottomColor = "#FFFFFFFF";
  } else if (pending) {
    look = blinkOn ? "alt" : "on";
    top = pending.label;
    topColor = "#FFD040FF";
    const m = Math.floor((Date.now() - pending.at) / 60000);
    bottom = m < 1 ? friend : m < 60 ? `${friend} ${m}M` : `${friend} ${Math.floor(m / 60)}H`;
    bottomColor = "#E04890FF";
  } else if (problem) {
    top = chat === null ? "PLAYER 2" : friend;
    bottom = problem;
    bottomColor = "#FF8040FF";
  } else if (!demo && chat === null) {
    top = "A RELIER";
    bottom = `CODE ${code}`;
    bottomColor = "#60E0FFFF";
  } else {
    top = friend;
    topColor = "#C0C0D0FF";
    bottom = `${place} ${now}${demo ? " DEMO" : ""}`;
  }
  put([
    { id: "pad", type: "xpmbitmap", x: 0, y: 0, align: "top_left", data: padXpm(look) } as { id: string },
    text("top", top, "small", topColor, 18, 0, 54),
    text("bot", bottom, "tiny", bottomColor, 18, 10, 54),
  ]);
}

function drawBack(): void {
  const W = 146;
  const now = Date.now();
  const rows: string[] = [];
  let head = demo ? "PLAYER 2 - DEMO (pas de jeton)" : "PLAYER 2 - LIGNE DIRECTE";
  let big = `${place} ${friendClock(now)}`;
  let line1 = "";
  let line2 = "";
  let line3 = "";
  if (!demo && chat === null) {
    big = `CODE ${code}`;
    line1 = "Envoie ce code au bot";
    line2 = "depuis le Telegram de ton ami pour relier la barre.";
  } else if (pings.length) {
    const p = pings[0];
    line1 = `${friend} : ${p.label}`;
    line2 = `${ago(p.at)}, ${friendClock(p.at)} chez lui`;
    line3 = p.reply ? `Ta reponse : ${p.reply}` : "En attente de ta reponse";
    for (let i = 1; i < pings.length && rows.length < 3; i++) {
      const q = pings[i];
      rows.push(`${friendClock(q.at)}  ${q.label} > ${q.reply || "-"}`);
    }
  } else {
    line1 = "Aucun ping pour l'instant.";
    line2 = `Ton ami ecrit au bot, la barre s'allume ici.`;
  }
  if (problem) head = `PLAYER 2 - ${problem}`;
  put([
    text("b-head", head, "tiny", "#FFFFFFFF", 1, 0, W, true),
    text("b-big", big, "bold", "#FFFFFFFF", 1, 7, W, true),
    text("b-l1", line1, "small", "#FFFFFFFF", 1, 20, W, true),
    text("b-l2", line2, "tiny", "#FFFFFFFF", 1, 30, W, true),
    text("b-l3", line3, "tiny", "#FFFFFFFF", 1, 37, W, true),
    text("b-r0", rows[0] || "", "tiny", "#FFFFFFFF", 1, 47, W, true),
    text("b-r1", rows[1] || "", "tiny", "#FFFFFFFF", 1, 54, W, true),
    text("b-r2", rows[2] || "", "tiny", "#FFFFFFFF", 1, 61, W, true),
    text("b-foot", "Molette: repondre - Start: vu", "tiny", "#FFFFFFFF", 1, 73, W, true),
  ]);
}

function draw(): void {
  if (stopped) return;
  drawFront();
  drawBack();
}

// ---------- Modes ----------

function setMode(m: Mode, ms: number): void {
  mode = m;
  if (modeTimer !== null) clearTimeout(modeTimer);
  modeTimer = setTimeout(() => {
    modeTimer = null;
    mode = "idle";
    draw();
  }, ms);
  draw();
}

function flash(top: string, bottom: string, color: string, ms = 3500): void {
  flashTop = top;
  flashBottom = bottom;
  flashColor = color;
  setMode("flash", ms);
}

function startBlink(): void {
  blinkUntil = Date.now() + 30000;
  if (blinkTimer !== null) return;
  blinkTimer = setInterval(() => {
    blinkOn = !blinkOn;
    if (!pending || Date.now() > blinkUntil) {
      blinkOn = false;
      if (blinkTimer !== null) clearInterval(blinkTimer);
      blinkTimer = null;
    }
    if (mode === "idle") drawFront();
  }, 500);
}

function labelFor(raw: string): string {
  const t = ascii(raw).toLowerCase();
  if (/t'?es la|tu es la|t ou|t'es dispo|dispo \?/.test(t)) return "T'ES LA ?";
  if (/game|jouer|partie|on joue/.test(t)) return "ON GAME ?";
  if (/vocal|appel|call|discord/.test(t)) return "VOCAL ?";
  const up = asciiUpper(raw);
  return up.length > 60 ? up.slice(0, 57) + "..." : up || "PING !";
}

function newPing(label: string, at: number): void {
  const p: Ping = { at, label, reply: "" };
  pings.unshift(p);
  if (pings.length > 5) pings.length = 5;
  pending = p;
  if (mode !== "pick") mode = "idle";
  save();
  startBlink();
  draw();
}

function answer(r: { send: string; label: string; demo: string }): void {
  if (pending) pending.reply = r.label;
  pending = null;
  if (pings.length) save();
  flash("ENVOYE !", r.label, "#50E070FF");
  if (demo) {
    scheduleDemoAnswer(r.demo);
  } else {
    void tg("sendMessage", { chat_id: chat, text: r.send, disable_notification: quiet && friendNight() }).catch(report);
  }
}

// ---------- Telegram ----------

/** JSON with every non-ASCII character escaped, so the bytes sent are plain ASCII whatever the runtime does. */
function asciiJson(v: unknown): string {
  return JSON.stringify(v).replace(/[\u0080-ï¿¿]/g, (c) => "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4));
}

interface TgReply {
  ok: boolean;
  error_code?: number;
  description?: string;
  result?: unknown;
}

async function tg(method: string, params: unknown): Promise<TgReply> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: asciiJson(params),
  });
  return (await res.json()) as TgReply;
}

interface TgMessage {
  chat?: { id: number };
  from?: { id: number; is_bot?: boolean };
  date?: number;
  text?: string;
}

const KEYBOARD = {
  keyboard: [
    [{ text: "ðŸ‘‹ T'es lÃ  ?" }, { text: "ðŸŽ® On game ?" }],
    [{ text: "ðŸŽ§ Vocal ?" }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

function handle(m: TgMessage): void {
  if (!m.chat || !m.from || m.from.is_bot) return;
  const raw = m.text || "";
  if (chat === null) {
    if (raw.indexOf(code) < 0) return;
    chat = m.chat.id;
    friendId = m.from.id;
    save();
    flash("RELIE !", "PRET A PINGER", "#50E070FF", 5000);
    void tg("sendMessage", {
      chat_id: chat,
      text: "âœ… La BUSY Bar est reliÃ©e ! Utilise les boutons en bas pour pinger.",
      reply_markup: KEYBOARD,
    }).catch(report);
    return;
  }
  if (m.chat.id !== chat) return;
  if (raw.indexOf("/start") === 0) {
    void tg("sendMessage", { chat_id: chat, text: "ðŸ‘‹ Les boutons sont lÃ  :", reply_markup: KEYBOARD }).catch(report);
    return;
  }
  if (m.from.id === friendId) {
    newPing(labelFor(raw), (m.date || 0) * 1000 || Date.now());
  } else if (pending) {
    // Someone else in the group (you, from your phone) answered: the bar follows.
    pending.reply = "(tel) " + asciiUpper(raw).slice(0, 20);
    pending = null;
    save();
    draw();
  }
}

let failures = 0;

async function poll(): Promise<void> {
  pollTimer = null;
  if (stopped) return;
  let next = 1000;
  try {
    const r = await tg("getUpdates", { offset, timeout: 3, limit: 5, allowed_updates: ["message"] });
    if (r.ok) {
      const list = (r.result as { update_id: number; message?: TgMessage }[]) || [];
      for (const u of list) {
        offset = u.update_id + 1;
        if (u.message) handle(u.message);
      }
      if (list.length) save();
      failures = 0;
      if (problem) {
        problem = "";
        draw();
      }
    } else {
      problem = r.error_code === 401 || r.error_code === 404 ? "JETON INVALIDE" : r.error_code === 409 ? "WEBHOOK ACTIF" : "TELEGRAM ?";
      console.error(`${APP}: telegram ${r.error_code} ${r.description || ""}`);
      next = 5 * 60000;
      draw();
    }
  } catch (err) {
    failures++;
    next = Math.min(120000, 5000 * Math.pow(2, failures - 1));
    if (failures >= 3 && problem !== "HORS LIGNE") {
      problem = "HORS LIGNE";
      draw();
    }
    report(err);
  }
  if (stopped) return;
  pollTimer = setTimeout(() => void poll(), next);
}

// ---------- Demo: a simulated friend ----------

const DEMO_PINGS = ["ðŸ‘‹ T'es lÃ  ?", "ðŸŽ® On game ?", "ðŸŽ§ Vocal ?", "Tu as vu le nouveau patch ?"];
let demoStep = 0;

function scheduleDemo(ms: number, fn: () => void): void {
  if (demoTimer !== null) clearTimeout(demoTimer);
  demoTimer = setTimeout(() => {
    demoTimer = null;
    if (!stopped) fn();
  }, ms);
}

function demoPing(): void {
  newPing(labelFor(DEMO_PINGS[demoStep % DEMO_PINGS.length]), Date.now());
  demoStep++;
  // No answer: the friend tries again later.
  scheduleDemo(45000, demoPing);
}

function scheduleDemoAnswer(text: string): void {
  scheduleDemo(4000, () => {
    flash(`${friend} :`, asciiUpper(text), "#E04890FF", 5000);
    scheduleDemo(20000, demoPing);
  });
}

// ---------- Start and input ----------

async function start(): Promise<void> {
  const v = (await loadValues()) ?? {};
  if (typeof v.token === "string") token = v.token.trim();
  if (typeof v.friend === "string" && v.friend.trim()) friend = asciiUpper(v.friend.trim());
  if (typeof v.place === "string" && v.place.trim()) place = asciiUpper(v.place.trim());
  if (typeof v.zone === "string" && ZONES[v.zone]) zone = v.zone;
  quiet = v.quiet !== false;
  demo = !/^\d+:[A-Za-z0-9_-]{20,}$/.test(token);
  if (!demo) load();
  if (pending) startBlink();
  draw();
  if (stopped) return;
  clockTimer = setInterval(() => {
    if (mode === "idle") draw();
  }, 30000);
  if (demo) scheduleDemo(4000, demoPing);
  else void poll();
}

function quit(unbind: () => void): void {
  stopped = true;
  for (const t of [pollTimer, modeTimer, demoTimer]) if (t !== null) clearTimeout(t);
  if (blinkTimer !== null) clearInterval(blinkTimer);
  if (clockTimer !== null) clearInterval(clockTimer);
  pollTimer = modeTimer = demoTimer = null;
  blinkTimer = clockTimer = null;
  setTimeout(unbind, 0);
}

function main(): void {
  void start().catch(report);

  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      const n = REPLIES.length + 1;
      pick = mode === "pick" ? (pick + event.delta + n) % n : 0;
      setMode("pick", 8000);
      return;
    }
    if (event.key === "ok" && event.action === "long") {
      answer(READY);
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "ok") {
      if (mode === "pick") answer(pick < REPLIES.length ? REPLIES[pick] : READY);
      else {
        pick = 0;
        setMode("pick", 8000);
      }
    } else if (event.key === "start") {
      if (pending) {
        pending.reply = "VU";
        pending = null;
        save();
      }
      if (mode === "pick") mode = "idle";
      draw();
    } else if (event.key === "back") {
      quit(unbind);
    }
  });
}

main();



