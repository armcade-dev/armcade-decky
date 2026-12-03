"""The page receive.py serves: drop games (files or folders) to send them to the device. One file, its script and
style inline, so the plugin ships it as a Python module like the rest of its backend. Its paths are relative to the
page's own URL, which carries the token."""

PAGE = r"""<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Armcade</title>
<style>
  :root { color-scheme: light dark; --accent: #1a9fff; --bad: #e5484d; --muted: #8b949e; }
  body { font: 16px system-ui, sans-serif; margin: 0 auto; max-width: 720px; padding: 16px; }
  h1 { font-size: 1.4rem; }
  #drop { border: 2px dashed var(--muted); border-radius: 12px; padding: 32px 16px; text-align: center; }
  #drop.over { border-color: var(--accent); }
  .row { display: flex; gap: 8px; align-items: center; margin: 6px 0; font-size: .9rem; }
  .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  progress { width: 120px; }
  .bad { color: var(--bad); }
  .muted { color: var(--muted); font-size: .85rem; }
  button { font: inherit; padding: 8px 16px; border-radius: 8px; border: 0; background: var(--accent); color: #fff; }
  button:disabled { opacity: .5; }
  #code { font: 700 3rem ui-monospace, monospace; letter-spacing: .3em; margin: 8px 0; }
</style>
</head>
<body>
<h1>Armcade</h1>
<div id="login"><p id="ask"></p><p id="code"></p><p id="wrong" class="bad"></p></div>
<div id="main" hidden>
<p id="free" class="muted"></p>
<div id="drop">
  <p id="hint"></p>
  <input id="files" type="file" multiple hidden><input id="folder" type="file" webkitdirectory hidden>
  <p><button id="pick-files" type="button"></button> <button id="pick-folder" type="button"></button></p>
</div>
<p><button id="send" type="button" disabled></button> <button id="retry" type="button" hidden></button></p>
<div id="list"></div>
<div id="result"></div>
</div>
<p class="muted" id="plain"></p>
<script>
const lang = navigator.language || "en";
const T = lang.startsWith("es") ? {
  hint: "Suelta aquí los juegos: ficheros o carpetas (un juego de PS3 es su carpeta).",
  files: "Elegir ficheros", folder: "Elegir carpeta", send: "Enviar", retry: "Reintentar los fallidos",
  free: (n) => `Espacio libre en el dispositivo: ${size(n)}`, full: (a, b) => `No cabe: ${size(a)} para ${size(b)} libres.`,
  again: "El dispositivo volvió a empezar: escribe en él este código otra vez y envía.",
  error: "Algo falló al enviar: inténtalo otra vez.", sending: "Enviando…", adding: "Añadiendo los juegos…", added: "Añadidos:", skipped: "No añadidos:",
  failed: "falló", ask: "Escribe este código en el dispositivo (Armcade → Juegos → Recibir juegos):",
  busy: "Hay otros navegadores esperando: vuelve a intentarlo en un momento.", plain: "Conexión sin cifrar (HTTP): úsala solo en tu red de casa. Mantén el dispositivo despierto mientras envías.",
} : {
  hint: "Drop games here: files or folders (a PS3 game is its folder).",
  files: "Choose files", folder: "Choose a folder", send: "Send", retry: "Retry the failed ones",
  free: (n) => `Free space on the device: ${size(n)}`, full: (a, b) => `It does not fit: ${size(a)} for ${size(b)} free.`,
  again: "The device started again: type this code on it once more and send.",
  error: "Sending failed: try again.", sending: "Sending…", adding: "Adding the games…", added: "Added:", skipped: "Not added:",
  failed: "failed", ask: "Type this code on the device (Armcade → Games → Receive games):",
  busy: "Other browsers are waiting: try again in a moment.", plain: "Plain HTTP: use it on your home network only. Keep the device awake while sending.",
};
const $ = (id) => document.getElementById(id);
function size(n) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${i >= 3 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}
const newSession = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
let session = newSession();
let queue = []; // {file, path, row, state}

$("hint").textContent = T.hint; $("pick-files").textContent = T.files; $("pick-folder").textContent = T.folder;
$("send").textContent = T.send; $("retry").textContent = T.retry; $("plain").textContent = T.plain;
$("ask").textContent = T.ask;
$("pick-files").onclick = () => $("files").click();
$("pick-folder").onclick = () => $("folder").click();

function enter() {
  $("login").hidden = true; $("main").hidden = false; $("wrong").textContent = "";
  $("send").disabled = !queue.some((q) => q.state !== "sent");
  fetch("info").then((r) => r.json()).then((i) => { $("free").textContent = T.free(i.free); });
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Pairing: this browser shows a code, typed on the device; it is let in once the device has it.
async function pair() {
  $("login").hidden = false; $("main").hidden = true;
  for (;;) {
    const r = await fetch("pair", { method: "POST" });
    if (r.status === 429) { $("code").textContent = ""; $("wrong").textContent = T.busy; await wait(5000); continue; }
    const { code, ticket } = await r.json();
    $("code").textContent = code;
    for (;;) {
      await wait(1000);
      const w = await fetch("pair/wait", { method: "POST", body: ticket });
      if (w.status === 200) return enter();
      if (w.status === 404) break; // expired: a new code
    }
  }
}
// The QR code's token (#t=, a fragment: never sent to the server, nor kept in history) lets a phone in at once.
const fromQR = new URLSearchParams(location.hash.slice(1)).get("t");
history.replaceState(null, "", location.pathname);
(async () => {
  if (fromQR && (await fetch("token", { method: "POST", body: fromQR })).status === 200) return enter();
  pair();
})();

function hidden(path) { return path.split("/").some((part) => part.startsWith(".")); }
function add(file, path) {
  if (hidden(path) || queue.some((q) => q.path === path)) return;
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<span class="name"></span><progress max="1" value="0"></progress><span class="state"></span>`;
  row.querySelector(".name").textContent = `${path} (${size(file.size)})`;
  $("list").append(row);
  queue.push({ file, path, row, state: "new" });
  $("send").disabled = false;
}
$("files").onchange = (e) => { for (const f of e.target.files) add(f, f.name); };
$("folder").onchange = (e) => { for (const f of e.target.files) add(f, f.webkitRelativePath || f.name); };

// A dropped folder is walked: readEntries gives its entries in batches until it gives none.
async function walk(entry, prefix) {
  if (entry.isFile) return add(await new Promise((ok, ko) => entry.file(ok, ko)), prefix + entry.name);
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise((ok, ko) => reader.readEntries(ok, ko));
    if (batch.length === 0) return;
    for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
  }
}
const drop = $("drop");
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = async (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  for (const entry of entries) await walk(entry, "");
};

function upload(item) {
  return new Promise((done) => {
    const xhr = new XMLHttpRequest();
    const path = item.path.split("/").map(encodeURIComponent).join("/");
    xhr.open("PUT", "upload/" + session + "/" + path);
    const bar = item.row.querySelector("progress");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) bar.value = e.loaded / e.total; };
    // 401: the server was started again, its sessions forgotten; the file is sent once signed in again.
    xhr.onload = () => { item.state = xhr.status === 201 ? "sent" : xhr.status === 401 ? "out" : "failed"; done(); };
    xhr.onerror = () => { item.state = "failed"; done(); };
    xhr.send(item.file);
  }).then(() => {
    const state = item.row.querySelector(".state");
    state.textContent = item.state === "failed" ? T.failed : item.state === "out" ? "" : "✓";
    state.className = item.state === "failed" ? "state bad" : "state";
  });
}

async function send() {
  try { await sendAll(); } catch (e) { $("result").textContent = T.error; $("send").disabled = false; }
}
async function sendAll() {
  const pending = queue.filter((q) => q.state !== "sent");
  const info = await (await fetch("info")).json();
  const total = pending.reduce((n, q) => n + q.file.size, 0);
  if (total > info.free) { $("result").textContent = T.full(total, info.free); return; }
  $("send").disabled = true; $("retry").hidden = true;
  $("result").textContent = T.sending;
  const work = [...pending];
  const worker = async () => { while (work.length) await upload(work.shift()); };
  await Promise.all([worker(), worker()]); // two at a time: steady on Wi-Fi without starving the device
  if (queue.some((q) => q.state === "out")) {
    queue.forEach((q) => { if (q.state === "out") q.state = "new"; });
    $("result").textContent = "";
    pair();
    $("wrong").textContent = T.again;
    return;
  }
  if (queue.some((q) => q.state === "failed")) { $("retry").hidden = false; $("result").textContent = ""; return; }
  $("result").textContent = T.adding;
  const result = await (await fetch("done/" + session, { method: "POST" })).json();
  showResult(result);
  queue.forEach((q) => q.row.remove());
  queue = []; session = newSession();
  fetch("info").then((r) => r.json()).then((i) => { $("free").textContent = T.free(i.free); });
}
function showResult(result) {
  const out = $("result");
  out.textContent = "";
  const section = (title, items, text) => {
    if (!items || !items.length) return;
    const h = document.createElement("p"); h.textContent = title; out.append(h);
    for (const item of items) { const p = document.createElement("div"); p.className = "row"; p.textContent = text(item); out.append(p); }
  };
  section(T.added, result.added, (g) => g.title);
  section(T.skipped, result.skipped, (s) => `${s.path}: ${s.reason}`);
}
$("send").onclick = send;
$("retry").onclick = send;
</script>
</body>
</html>
""".encode()
