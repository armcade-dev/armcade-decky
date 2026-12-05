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
// The page's texts by browser language; Traditional Chinese readers get English rather than the simplified script.
const STRINGS = {
  en: {
    hint: "Drop games here, as files or folders. A PS3 game is a whole folder.",
    files: "Choose files",
    folder: "Choose a folder",
    send: "Send",
    retry: "Retry failed",
    free: "Free space on the device: {size}",
    full: "Not enough space on the device: they need {need} and {free} is free. Choose fewer games.",
    again: "The connection to the device was reset. Enter this code on it again, then send.",
    error: "Could not send. Try again.",
    sending: "Sending…",
    adding: "Adding the games to the library…",
    added: "Added:",
    skipped: "Not added:",
    failed: "failed",
    ask: "Enter this code on the device:",
    busy: "Another browser is connecting. Try again in a moment.",
    plain: "Use this only on your home network: the connection is not encrypted. Keep the device awake until sending finishes.",
  },
  es: {
    hint: "Suelta aquí los juegos, como archivos o carpetas. Un juego de PS3 es una carpeta entera.",
    files: "Elegir archivos",
    folder: "Elegir carpeta",
    send: "Enviar",
    retry: "Reintentar los fallidos",
    free: "Espacio libre en el dispositivo: {size}",
    full: "No hay espacio suficiente en el dispositivo: necesitan {need} y hay {free} libres. Elige menos juegos.",
    again: "Se ha reiniciado la conexión con el dispositivo. Vuelve a introducir este código en él y envía otra vez.",
    error: "No se ha podido enviar. Vuelve a intentarlo.",
    sending: "Enviando…",
    adding: "Añadiendo los juegos a la biblioteca…",
    added: "Añadidos:",
    skipped: "No añadidos:",
    failed: "error",
    ask: "Introduce este código en el dispositivo:",
    busy: "Hay otro navegador conectándose. Vuelve a intentarlo en un momento.",
    plain: "Úsalo solo en tu red de casa: la conexión no está cifrada. Mantén el dispositivo activo hasta que termine el envío.",
  },
  fr: {
    hint: "Déposez les jeux ici, sous forme de fichiers ou de dossiers. Un jeu PS3 correspond à un dossier entier.",
    files: "Choisir des fichiers",
    folder: "Choisir un dossier",
    send: "Envoyer",
    retry: "Renvoyer les échecs",
    free: "Espace libre sur l’appareil : {size}",
    full: "Espace insuffisant sur l’appareil : {need} nécessaires, {free} disponibles. Choisissez moins de jeux.",
    again: "La connexion avec l’appareil a été réinitialisée. Saisissez à nouveau ce code sur l’appareil, puis relancez l’envoi.",
    error: "Échec de l’envoi. Réessayez.",
    sending: "Envoi en cours…",
    adding: "Ajout des jeux à la bibliothèque…",
    added: "Ajoutés :",
    skipped: "Non ajoutés :",
    failed: "échec",
    ask: "Saisissez ce code sur l’appareil :",
    busy: "Un autre navigateur est en train de se connecter. Réessayez dans un instant.",
    plain: "À utiliser uniquement sur votre réseau domestique : la connexion n’est pas chiffrée. Ne mettez pas l’appareil en veille avant la fin de l’envoi.",
  },
  de: {
    hint: "Zieh Spiele hierher, als Dateien oder Ordner. Ein PS3-Spiel ist ein ganzer Ordner.",
    files: "Dateien auswählen",
    folder: "Ordner auswählen",
    send: "Senden",
    retry: "Fehlgeschlagene erneut senden",
    free: "Freier Speicherplatz auf dem Gerät: {size}",
    full: "Nicht genug Speicherplatz auf dem Gerät: Benötigt werden {need}, frei sind {free}. Wähle weniger Spiele.",
    again: "Die Verbindung zum Gerät wurde zurückgesetzt. Gib diesen Code erneut auf dem Gerät ein und sende dann noch einmal.",
    error: "Senden fehlgeschlagen. Versuche es erneut.",
    sending: "Wird gesendet…",
    adding: "Spiele werden zur Bibliothek hinzugefügt…",
    added: "Hinzugefügt:",
    skipped: "Nicht hinzugefügt:",
    failed: "Fehler",
    ask: "Gib diesen Code auf dem Gerät ein:",
    busy: "Ein anderer Browser verbindet sich gerade. Versuche es gleich noch einmal.",
    plain: "Nur im Heimnetz verwenden: Die Verbindung ist nicht verschlüsselt. Halte das Gerät wach, bis alles gesendet ist.",
  },
  pt: {
    hint: "Solte os jogos aqui, como arquivos ou pastas. Um jogo de PS3 é uma pasta inteira.",
    files: "Escolher arquivos",
    folder: "Escolher pasta",
    send: "Enviar",
    retry: "Tentar de novo os que falharam",
    free: "Espaço livre no dispositivo: {size}",
    full: "Não há espaço suficiente no dispositivo: os jogos precisam de {need} e há {free} livres. Escolha menos jogos.",
    again: "A conexão com o dispositivo foi reiniciada. Insira este código nele de novo e envie outra vez.",
    error: "Não foi possível enviar. Tente novamente.",
    sending: "Enviando…",
    adding: "Adicionando os jogos à biblioteca…",
    added: "Adicionados:",
    skipped: "Não adicionados:",
    failed: "falhou",
    ask: "Insira este código no dispositivo:",
    busy: "Outro navegador está se conectando. Tente novamente em instantes.",
    plain: "Use apenas na sua rede doméstica: a conexão não é criptografada. Mantenha o dispositivo ligado até o envio terminar.",
  },
  ru: {
    hint: "Перетащите сюда игры — файлы или папки. Игра для PS3 — это целая папка.",
    files: "Выбрать файлы",
    folder: "Выбрать папку",
    send: "Отправить",
    retry: "Повторить неудавшиеся",
    free: "Свободно на устройстве: {size}",
    full: "Недостаточно места на устройстве: нужно {need}, свободно {free}. Выберите меньше игр.",
    again: "Соединение с устройством прервалось. Снова введите на нём этот код и повторите отправку.",
    error: "Не удалось отправить. Повторите попытку.",
    sending: "Отправка…",
    adding: "Добавление игр в библиотеку…",
    added: "Добавлено:",
    skipped: "Не добавлено:",
    failed: "ошибка",
    ask: "Введите этот код на устройстве:",
    busy: "Подключается другой браузер. Повторите попытку чуть позже.",
    plain: "Используйте только в домашней сети: соединение не шифруется. Не давайте устройству уснуть, пока идёт передача.",
  },
  zh: {
    hint: "将游戏拖放到这里，可以是文件或文件夹。一款 PS3 游戏就是一整个文件夹。",
    files: "选择文件",
    folder: "选择文件夹",
    send: "发送",
    retry: "重试失败项",
    free: "设备可用空间：{size}",
    full: "设备空间不足：需要 {need}，可用 {free}。请少选一些游戏。",
    again: "与设备的连接已重置。请在设备上重新输入此代码，然后再次发送。",
    error: "无法发送。请重试。",
    sending: "正在发送…",
    adding: "正在将游戏添加到库…",
    added: "已添加：",
    skipped: "未添加：",
    failed: "失败",
    ask: "请在设备上输入此代码：",
    busy: "另一个浏览器正在连接。请稍后重试。",
    plain: "仅限在家庭网络中使用：连接未加密。传输完成前，请保持设备唤醒。",
  },
  ja: {
    hint: "ここにゲームのファイルまたはフォルダーをドロップしてください。PS3 のゲームはフォルダーごと送ります。",
    files: "ファイルを選択",
    folder: "フォルダーを選択",
    send: "送信",
    retry: "失敗したものを再試行",
    free: "デバイスの空き容量：{size}",
    full: "デバイスの空き容量が足りません。必要な容量は {need}、空き容量は {free} です。ゲームを減らしてください。",
    again: "デバイスとの接続がリセットされました。もう一度このコードをデバイスに入力してから、送信してください。",
    error: "送信できませんでした。もう一度お試しください。",
    sending: "送信中…",
    adding: "ゲームをライブラリに追加中…",
    added: "追加済み：",
    skipped: "追加されなかったもの：",
    failed: "失敗",
    ask: "このコードをデバイスに入力してください：",
    busy: "別のブラウザーが接続中です。しばらくしてから、もう一度お試しください。",
    plain: "自宅のネットワークでのみ使用してください。通信は暗号化されません。送信が終わるまでデバイスをスリープさせないでください。",
  },
};
const lang = (navigator.language || "en").toLowerCase();
const S = (!/^zh-(tw|hk|mo|hant)/.test(lang) && STRINGS[lang.split("-")[0]]) || STRINGS.en;
const fill = (text, params) => text.replace(/\{(\w+)\}/g, (all, key) => params[key] ?? all);
const T = { ...S, free: (n) => fill(S.free, { size: size(n) }), full: (a, b) => fill(S.full, { need: size(a), free: size(b) }) };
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
