'use strict';

const API = 'https://api.sign-speak.com/v1';
const KEY = 's8k_pk_c877ea4357eca2d0c9e9a04ac337f726d61d2902df9bb7bf6a3b4a0351de0ea7';
const MODEL = 'iris.5.glance';
const MAX_BYTES = 50 * 1024 * 1024;
const SOFT_LIMIT = 6;
const SOFT_WINDOW_MS = 3600 * 1000;

const $ = (id) => document.getElementById(id);
const steps = ['start', 'working', 'check', 'reply', 'empty', 'error'];

const state = { blobUrl: null, fileName: '', fileId: null, translation: null, rows: [], busy: false };

function show(name) {
  steps.forEach((s) => { $(s).hidden = s !== name; });
  const h = $(name).querySelector('h1,h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function mmss(t) { const s = Math.max(0, Math.floor(t || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function setStatus(text) { $('workStatus').textContent = text; }
function markStep(k, cls) { const li = document.querySelector('#steps li[data-k="' + k + '"]'); if (li) li.className = cls; }
function fail(msg) { $('errMsg').textContent = msg; show('error'); }

function softLimitHit() {
  let hits = [];
  try { hits = JSON.parse(localStorage.getItem('handoff.hits') || '[]'); } catch (e) { hits = []; }
  const now = Date.now();
  hits = hits.filter((t) => now - t < SOFT_WINDOW_MS);
  if (hits.length >= SOFT_LIMIT) return true;
  hits.push(now);
  try { localStorage.setItem('handoff.hits', JSON.stringify(hits)); } catch (e) {}
  return false;
}

async function api(path, opts) {
  const res = await fetch(API + path, Object.assign({}, opts, {
    headers: Object.assign({ Authorization: 'Bearer ' + KEY }, (opts && opts.headers) || {}),
  }));
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  if (!res.ok) {
    const code = body && body.error && body.error.code;
    const err = new Error((body && body.error && body.error.message) || ('HTTP ' + res.status));
    err.status = res.status; err.code = code;
    throw err;
  }
  return body;
}
async function upload(file) {
  const fd = new FormData();
  fd.append('purpose', 'input');
  fd.append('file', file, file.name || 'clip.mp4');
  return api('/files', { method: 'POST', body: fd });
}
async function waitFile(id) {
  for (let i = 0; i < 40; i++) {
    const f = await api('/files/' + id);
    if (f.status !== 'processing') return f;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw Object.assign(new Error('The clip took too long to process.'), { code: 'timeout' });
}
async function startTranslation(fileId) {
  return api('/sign/translations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'handoff-' + Date.now() + '-' + Math.random().toString(36).slice(2) },
    body: JSON.stringify({ model: MODEL, input: { file_id: fileId } }),
  });
}
async function waitTranslation(id) {
  for (let i = 0; i < 120; i++) {
    const t = await api('/sign/translations/' + id);
    if (t.status === 'completed' || t.status === 'failed' || t.status === 'canceled') return t;
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw Object.assign(new Error('The translation took too long.'), { code: 'timeout' });
}
async function dropRemoteFile(id) { try { await api('/files/' + id, { method: 'DELETE' }); } catch (e) {} }

function beginWithBlob(blob, name) {
  if (state.busy) return;
  if (blob.size > MAX_BYTES) { fail('That clip is ' + Math.round(blob.size / 1048576) + ' MB. Handoff takes clips up to 50 MB. Trim it to the part you need.'); return; }
  if (softLimitHit()) { fail('This browser has run ' + SOFT_LIMIT + ' clips in the last hour. That is the demo limit so the free credit lasts for everyone. Try again later.'); return; }

  if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
  state.blobUrl = URL.createObjectURL(blob);
  state.fileName = name || 'clip';
  state.translation = null; state.rows = []; state.busy = true;

  $('workVideo').src = state.blobUrl;
  $('video').src = state.blobUrl;
  $('showVideo').src = state.blobUrl;
  ['upload', 'read', 'write'].forEach((k) => markStep(k, ''));
  markStep('upload', 'active');
  setStatus('Uploading the clip…');
  show('working');

  (async () => {
    try {
      const up = await upload(blob);
      state.fileId = up.id;
      markStep('upload', 'done'); markStep('read', 'active');
      setStatus('Reading the signing…');
      const f = await waitFile(up.id);
      if (f.status === 'rejected') {
        throw Object.assign(new Error((f.error && f.error.message) || 'Sign-Speak could not read that file.'), { code: 'unsupported_media' });
      }
      const created = await startTranslation(f.id);
      markStep('read', 'done'); markStep('write', 'active');
      setStatus('Writing it down…');
      const t = await waitTranslation(created.id);
      markStep('write', 'done');
      dropRemoteFile(f.id);
      state.busy = false;
      if (t.status !== 'completed') {
        throw Object.assign(new Error((t.error && t.error.message) || 'The translation failed.'), { code: 'job_failed' });
      }
      state.translation = t;
      if (!t.text || !t.text.trim()) { show('empty'); return; }
      buildRows(t); renderCheck(); show('check');
    } catch (e) {
      state.busy = false;
      fail(explain(e));
    }
  })();
}

function explain(e) {
  const c = e && e.code;
  if (c === 'quota_exceeded' || c === 'insufficient_credits' || (e && e.status === 402)) return 'The demo has used up its free API credit. Everything else here still works; the translation step needs credit from Sign-Speak.';
  if (c === 'rate_limited' || (e && e.status === 429)) return 'Sign-Speak is rate limiting this demo right now. Wait a minute and try again.';
  if (c === 'unsupported_media' || c === 'payload_too_large') return 'Sign-Speak could not read that file. Send an MP4, MOV or WebM clip of someone signing.';
  if (c === 'timeout') return 'That took too long. Try a shorter clip.';
  if (!navigator.onLine) return 'You are offline. Reconnect and try again.';
  return (e && e.message) ? ('Sign-Speak said: ' + e.message) : 'Something went wrong talking to Sign-Speak.';
}

function buildRows(t) {
  const segs = (t.segments && t.segments.length) ? t.segments : [{ start: 0, end: 0, text: t.text }];
  state.rows = segs.map((s) => ({ start: s.start, end: s.end, text: s.text, confirmed: false, edited: false }));
}

function verdictFor(c) {
  if (c == null) return { cls: 'bad', html: '<strong>No confidence score.</strong> IRIS 5 did not return one for this clip. Read every line against the clip.' };
  if (c >= 0.9) return { cls: 'good', html: '<strong>The model is confident about this clip.</strong> Confident means sure of its reading, not that the reading is right: names, numbers and fingerspelling are where it slips. Check the lines anyway.' };
  if (c >= 0.6) return { cls: 'warn', html: '<strong>Only partly sure.</strong> Something in this clip was hard to read. Check every line, especially names and numbers, and rewrite anything that is wrong.' };
  return { cls: 'bad', html: '<strong>Not sure about this clip.</strong> Treat the text as a draft. Rewrite what is wrong, or sign it again with your hands fully in frame.' };
}

function renderCheck() {
  const t = state.translation, c = t.confidence;
  $('scoreNum').textContent = (c == null) ? '—' : c.toFixed(2);
  const dur = (t.usage && t.usage.input_seconds) ? t.usage.input_seconds : null;
  $('clipMeta').textContent = (state.fileName ? state.fileName + ' · ' : '') + (dur ? dur.toFixed(1) + 's of signing · ' : '') + 'read by ' + (t.model || MODEL) + (state.fileId ? '' : '');
  const v = verdictFor(c);
  const box = $('verdict');
  box.className = 'verdict ' + v.cls;
  box.innerHTML = v.html;

  const list = $('rows');
  list.innerHTML = '';
  state.rows.forEach((r, i) => {
    const li = document.createElement('li');
    li.className = 'row need';
    li.dataset.i = String(i);
    li.innerHTML =
      '<div class="row-top">' +
        '<button class="tc" type="button" data-seek="' + i + '" aria-label="Play from ' + mmss(r.start) + '">' + mmss(r.start) + '</button>' +
        '<span class="row-state">Needs your check</span>' +
      '</div>' +
      '<p class="row-text" data-text="' + i + '"></p>' +
      '<div class="row-btns">' +
        '<button class="mini primary" type="button" data-ok="' + i + '">This is right</button>' +
        '<button class="mini" type="button" data-edit="' + i + '">Edit</button>' +
      '</div>';
    li.querySelector('[data-text]').textContent = r.text;
    list.appendChild(li);
  });
  updateProgress(); wireRows();
}

function wireRows() {
  $('rows').querySelectorAll('[data-seek]').forEach((b) => b.addEventListener('click', () => {
    const r = state.rows[Number(b.dataset.seek)]; const v = $('video');
    v.currentTime = r.start; v.play().catch(() => {});
  }));
  $('rows').querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => confirmRow(Number(b.dataset.ok), false)));
  $('rows').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editRow(Number(b.dataset.edit))));
}
function rowEl(i) { return $('rows').querySelector('.row[data-i="' + i + '"]'); }

function confirmRow(i, edited) {
  const r = state.rows[i];
  r.confirmed = true; r.edited = !!edited;
  const li = rowEl(i);
  li.classList.remove('need');
  li.classList.add(edited ? 'edited' : 'done');
  li.querySelector('.row-state').textContent = edited ? 'Your words' : 'Confirmed';
  li.querySelector('.row-btns').innerHTML = '<button class="mini" type="button" data-reopen="' + i + '">Change</button>';
  li.querySelector('[data-reopen]').addEventListener('click', () => reopenRow(i));
  updateProgress();
}

function reopenRow(i) {
  const r = state.rows[i];
  r.confirmed = false; r.edited = false;
  const li = rowEl(i);
  li.className = 'row need';
  li.querySelector('.row-state').textContent = 'Needs your check';
  li.querySelector('.row-btns').innerHTML =
    '<button class="mini primary" type="button" data-ok="' + i + '">This is right</button>' +
    '<button class="mini" type="button" data-edit="' + i + '">Edit</button>';
  li.querySelector('[data-ok]').addEventListener('click', () => confirmRow(i, false));
  li.querySelector('[data-edit]').addEventListener('click', () => editRow(i));
  updateProgress();
}

function editRow(i) {
  const r = state.rows[i], li = rowEl(i), p = li.querySelector('[data-text]');
  p.contentEditable = 'true';
  p.setAttribute('role', 'textbox');
  p.setAttribute('aria-label', 'Correct line ' + (i + 1));
  p.focus();
  li.querySelector('.row-state').textContent = 'Rewrite it';
  li.querySelector('.row-btns').innerHTML =
    '<button class="mini primary" type="button" data-save="' + i + '">Save these words</button>' +
    '<button class="mini" type="button" data-cancel="' + i + '">Cancel</button>';
  li.querySelector('[data-save]').addEventListener('click', () => {
    const txt = (p.textContent || '').trim();
    if (!txt) { p.focus(); return; }
    r.text = txt;
    p.contentEditable = 'false'; p.removeAttribute('role'); p.removeAttribute('aria-label');
    p.textContent = txt;
    confirmRow(i, true);
  });
  li.querySelector('[data-cancel]').addEventListener('click', () => {
    p.contentEditable = 'false'; p.textContent = r.text; reopenRow(i);
  });
}

function updateProgress() {
  const n = state.rows.length, done = state.rows.filter((r) => r.confirmed).length;
  $('progress').textContent = done + ' of ' + n + ' line' + (n === 1 ? '' : 's') + ' confirmed';
  $('showBtn').disabled = !(n > 0 && done === n);
}

let lastFocus = null;
function openShow() {
  $('showText').textContent = state.rows.map((r) => r.text).join(' ');
  logTurn('me', state.rows.map((r) => r.text).join(' '));
  lastFocus = document.activeElement;
  $('show').hidden = false;
  $('backBtn').focus();
  document.addEventListener('keydown', onShowKey);
}
function closeShow() {
  $('show').hidden = true;
  $('showVideo').classList.remove('on');
  $('showVideo').pause();
  document.removeEventListener('keydown', onShowKey);
  if (lastFocus) lastFocus.focus();
}
function onShowKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); closeShow(); }
  if (e.key === 'Tab') {
    const f = [$('replayBtn'), $('backBtn')], i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
  }
}

$('aboutBtn').addEventListener('click', () => {
  const p = $('about');
  p.hidden = !p.hidden;
  $('aboutBtn').setAttribute('aria-expanded', String(!p.hidden));
  if (!p.hidden) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

const drop = $('drop'), input = $('file');
drop.addEventListener('click', () => input.click());
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) beginWithBlob(f, f.name);
});
input.addEventListener('change', () => { if (input.files && input.files[0]) beginWithBlob(input.files[0], input.files[0].name); });

$('samples').addEventListener('click', async (e) => {
  const b = e.target.closest('.sample');
  if (!b) return;
  b.disabled = true;
  try {
    const res = await fetch(b.dataset.src);
    const blob = await res.blob();
    beginWithBlob(blob, b.dataset.name);
  } catch (err) { fail('Could not load that sample clip.'); }
  finally { b.disabled = false; }
});

$('showBtn').addEventListener('click', openShow);
$('backBtn').addEventListener('click', closeShow);
$('replayBtn').addEventListener('click', () => {
  const v = $('showVideo');
  v.classList.add('on'); v.currentTime = 0; v.play().catch(() => {});
});

function reset() {
  if (state.blobUrl) { URL.revokeObjectURL(state.blobUrl); state.blobUrl = null; }
  state.translation = null; state.rows = []; state.busy = false; state.fileId = null;
  resetReply();
  $('workVideo').removeAttribute('src'); $('video').removeAttribute('src'); $('showVideo').removeAttribute('src');
  input.value = '';
  show('start');
}
$('cancelBtn').addEventListener('click', reset);
$('againBtn').addEventListener('click', reset);
$('emptyAgain').addEventListener('click', reset);
$('errAgain').addEventListener('click', reset);

$('video').addEventListener('timeupdate', () => {
  const t = $('video').currentTime;
  document.querySelectorAll('#rows .row').forEach((li) => li.classList.remove('playing'));
  let idx = -1;
  state.rows.forEach((r, i) => { if (t >= r.start && t < Math.max(r.end, r.start + 0.4)) idx = i; });
  if (idx >= 0) { const li = rowEl(idx); if (li) li.classList.add('playing'); }
});


/* ---------------- the other direction: their spoken reply, signed back ---------------- */

const ASR_MODEL = 'asr.1';
const SLG_MODEL = 'slg.3.md';
const REPLY_AVATAR = 'v2-subject-2';
const REPLY_BG = '#0b1220';

let recorder = null;
let recChunks = [];
let recStream = null;
let replyBusy = false;

function logTurn(who, text) {
  const li = document.createElement('li');
  li.className = 'logrow ' + who;
  const w = document.createElement('span'); w.className = 'who';
  const t = document.createElement('span'); t.className = 'what';
  w.textContent = who === 'me' ? 'You, signed and checked' : 'Them, spoken and checked';
  t.textContent = text;
  li.appendChild(w); li.appendChild(t);
  $('log').appendChild(li);
}

function resetReply() {
  if (recorder && recorder.state === 'recording') { try { recorder.stop(); } catch (e) {} }
  if (recStream) { recStream.getTracks().forEach((t) => t.stop()); recStream = null; }
  recorder = null; recChunks = []; replyBusy = false;
  const v = $('replyVideo');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.hidden = true; }
  const t = $('replyText'); if (t) t.value = '';
  const o = $('replyTextOut'); if (o) { o.hidden = true; o.textContent = ''; }
  const h = $('stageHint'); if (h) h.hidden = false;
  const st = $('replyStatus'); if (st) st.textContent = '';
  const rs = $('recStatus'); if (rs) rs.textContent = 'Tap, say it, tap again. The microphone stays on this device.';
  const rb = $('recBtn'); if (rb) rb.textContent = 'Speak the reply';
  const sb = $('signBtn'); if (sb) sb.disabled = true;
  const l = $('log'); if (l) l.innerHTML = '';
  const rp = $('replyProgress'); if (rp) rp.textContent = 'Nothing signed back yet';
}

async function toggleRec() {
  if (replyBusy) return;
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    $('recStatus').textContent = 'This browser has no microphone access. Type the answer below instead.';
    return;
  }
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    $('recStatus').textContent = 'The microphone is blocked. Type the answer below instead.';
    return;
  }
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  const mime = types.filter((t) => MediaRecorder.isTypeSupported(t))[0] || '';
  recChunks = [];
  recorder = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
  recorder.onstop = () => {
    if (recStream) { recStream.getTracks().forEach((t) => t.stop()); recStream = null; }
    $('recBtn').textContent = 'Speak the reply';
    const type = (recorder && recorder.mimeType) || 'audio/webm';
    const blob = new Blob(recChunks, { type });
    if (blob.size < 2500) {
      $('recStatus').textContent = 'That was too short to hear. Tap and say the whole answer.';
      return;
    }
    transcribeReply(blob);
  };
  recorder.start();
  $('recBtn').textContent = 'Stop and use it';
  $('recStatus').textContent = 'Listening. Say the answer, then tap again.';
}

async function transcribeReply(blob) {
  if (softLimitHit()) {
    $('recStatus').textContent = 'This browser has run the demo limit for the last hour, so the free credit lasts for everyone. Type the answer below instead.';
    return;
  }
  replyBusy = true;
  $('recStatus').textContent = 'Writing down what they said…';
  $('signBtn').disabled = true;
  try {
    const fd = new FormData();
    fd.append('purpose', 'input');
    fd.append('file', blob, 'reply.' + ((blob.type.indexOf('mp4') > -1) ? 'm4a' : 'webm'));
    const up = await api('/files', { method: 'POST', body: fd });
    const f = await waitFile(up.id);
    if (f.status === 'rejected') throw Object.assign(new Error('Sign-Speak could not read that audio.'), { code: 'unsupported_media' });
    const created = await api('/audio/transcriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'handoff-reply-' + Date.now() + '-' + Math.random().toString(36).slice(2) },
      body: JSON.stringify({ model: ASR_MODEL, input: { file_id: f.id } }),
    });
    const t = await waitJob('/audio/transcriptions/', created.id);
    dropRemoteFile(f.id);
    if (t.status !== 'completed' || !t.text) throw Object.assign(new Error('Nothing was picked up.'), { code: 'job_failed' });
    $('replyText').value = t.text.trim();
    $('recStatus').textContent = 'That is what the machine heard. Check it, fix it, then sign it.';
    $('signBtn').disabled = false;
    $('replyText').focus();
  } catch (e) {
    $('recStatus').textContent = explain(e);
  } finally {
    replyBusy = false;
  }
}

async function waitJob(path, id) {
  for (let i = 0; i < 90; i++) {
    const j = await api(path + id);
    if (j.status === 'completed' || j.status === 'failed' || j.status === 'canceled') return j;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw Object.assign(new Error('The job took too long.'), { code: 'timeout' });
}

async function signItBack() {
  const text = ($('replyText').value || '').trim();
  if (!text) { $('replyText').focus(); return; }
  if (replyBusy) return;
  if (softLimitHit()) { $('replyStatus').textContent = 'The demo limit for this hour is used up. Try again later.'; return; }
  replyBusy = true;
  $('signBtn').disabled = true;
  $('replyStatus').textContent = 'Signing their answer…';
  $('stageHint').hidden = true;
  try {
    const created = await api('/sign/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'handoff-sign-' + Date.now() + '-' + Math.random().toString(36).slice(2) },
      body: JSON.stringify({ model: SLG_MODEL, input: { text }, avatar: REPLY_AVATAR, background: 'solid', background_color: REPLY_BG }),
    });
    const g = await waitJob('/sign/generations/', created.id);
    if (g.status !== 'completed' || !g.output || !g.output.url) {
      throw Object.assign(new Error((g.error && g.error.message) || 'The signing failed.'), { code: 'job_failed' });
    }
    const v = $('replyVideo');
    v.hidden = false;
    v.src = g.output.url;
    v.play().catch(() => {});
    $('replyTextOut').textContent = text;
    $('replyTextOut').hidden = false;
    $('replyStatus').textContent = 'Signed by Sign-Speak. ' + Math.round(g.output.duration_sec || 0) + 's of ASL.';
    $('replyProgress').textContent = 'Reply signed back';
    logTurn('them', text);
  } catch (e) {
    $('replyStatus').textContent = explain(e);
    $('stageHint').hidden = false;
  } finally {
    replyBusy = false;
    $('signBtn').disabled = false;
  }
}

$('recBtn').addEventListener('click', toggleRec);
$('signBtn').addEventListener('click', signItBack);
$('replyText').addEventListener('input', () => {
  $('signBtn').disabled = !($('replyText').value || '').trim();
});
$('replyBtn').addEventListener('click', () => {
  closeShow();
  $('recStatus').textContent = 'Tap, say it, tap again. The microphone stays on this device.';
  show('reply');
});
$('replyDone').addEventListener('click', reset);
