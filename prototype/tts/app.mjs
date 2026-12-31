const el = id => document.getElementById(id);
const text = el("text"), run = el("run"), player = el("player"), speed = el("speed");
const status = message => { el("status").textContent = message; };
text.oninput = () => { el("count").textContent = text.value.length + " / 3000"; };
text.oninput();
speed.oninput = () => { el("rate").value = Number(speed.value).toFixed(2) + "×"; };

function wav(parts, rate) {
  const size = parts.reduce((sum, part) => sum + part.length * 2, 0);
  const buffer = new ArrayBuffer(44 + size);
  const view = new DataView(buffer);
  function tag(offset, value) {
    new Uint8Array(buffer, offset, value.length).set(new TextEncoder().encode(value));
  }
  tag(0, "RIFF");
  view.setUint32(4, size + 36, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, size, true);
  let offset = 44;
  for (const part of parts) for (const sample of part) {
    view.setInt16(offset, Math.round(32767 * sample), true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

const worker = new Worker("./worker.mjs", { type: "module" });
let rate, parts, elapsed, url;
worker.onerror = event => {
  status("Ошибка запуска. Проверьте поддержку WASM и перезагрузите страницу. " + event.message);
  run.disabled = true;
};
worker.onmessage = ({ data }) => {
  if (data.ready) {
    rate = data.ready;
    status("Модель готова к работе");
    run.disabled = false;
    return;
  }
  if (data.error) {
    status(data.error);
    run.disabled = false;
    return;
  }
  parts.push(data.samples);
  elapsed += data.ms;
  status("Озвучиваем фрагмент " + data.index + " из " + data.total);
  if (data.index !== data.total) {
    parts.push(new Float32Array(Math.round(rate * 0.16)));
    return;
  }
  const file = wav(parts, rate);
  parts = [];
  const seconds = (file.size - 44) / 2 / rate;
  url = URL.createObjectURL(file);
  el("save").href = player.src = url;
  el("result").hidden = false;
  el("stats").textContent = seconds.toFixed(1) + " с аудио · " + rate / 1000 + " кГц";
  status("Синтез за " + (elapsed / 1000).toFixed(2) + " с · " + (seconds * 1000 / elapsed).toFixed(1) + "× реального времени");
  if (data.unknown.length) el("warning").textContent = "По буквам — " + data.unknown.join(", ");
  run.disabled = false;
  player.play().catch(() => { /* Native controls remain available. */ });
};
run.onclick = () => {
  player.pause();
  if (url) URL.revokeObjectURL(url);
  el("result").hidden = true;
  el("warning").textContent = "";
  if (!/[a-z0-9]/i.test(text.value) || /[^\p{Script=Latin}\p{P}\p{Z}\s0-9]/u.test(text.value)) {
    status("Введите английский текст без специальных символов");
    return;
  }
  parts = [];
  elapsed = 0;
  run.disabled = true;
  status("Начинаем синтез…");
  worker.postMessage({ text: text.value, speed: Number(speed.value), voice: Number(el("voice").value) });
};
