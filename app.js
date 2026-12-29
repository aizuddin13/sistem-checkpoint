'use strict';
/* Sistem Checkpoint: semua data disimpan dalam telefon (IndexedDB). Tiada pelayan. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const jam = t => t ? new Date(t).toLocaleTimeString('en-GB') : '';
const tempoh = ms => { const s = Math.round(ms / 1000), p = n => String(n).padStart(2, '0'); return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); };
const DEFAULT_CP = ['MULA', 'CP1', 'CP2', 'CP3', 'PUNCAK', 'TAMAT'];

let db, students = new Map(), scans = new Map();
let meta = { acara: 'Mendaki Bukit Larut', cps: DEFAULT_CP, cp: '', guru: '', kira: 'PUNCAK' };

/* ---------- storan ---------- */
function openDB() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('checkpoint', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('students', { keyPath: 'id' });
      r.result.createObjectStore('scans', { keyPath: 'key' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
function tx(stores, fn) {
  return new Promise((ok, no) => {
    const t = db.transaction(stores, 'readwrite'); fn(t);
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
  });
}
const all = s => new Promise((ok, no) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const saveMeta = () => tx(['meta'], t => t.objectStore('meta').put(meta, 'm'));

/* ---------- logik ---------- */
const normId = raw => {
  const v = String(raw).trim().toUpperCase();
  if (students.has(v)) return v;
  if (/^\d+$/.test(v)) { const k = 'BL-' + v.padStart(3, '0'); if (students.has(k)) return k; }
  return v;
};
const first = () => meta.cps[0], last = () => meta.cps[meta.cps.length - 1];
/* Masa bonus dikira dari MULA hingga checkpoint ini */
const kiraCp = () => meta.cps.indexOf(meta.kira) > 0 ? meta.kira : last();
const at = (id, cp) => scans.get(cp + '|' + id);

/* Simpan dahulu, baru papar berjaya. Rekod paling awal menang. */
async function record(raw) {
  const id = normId(raw), s = students.get(id);
  if (!meta.cp) return { type: 'bad', big: 'Pilih checkpoint dahulu', small: '' };
  if (!s) return { type: 'bad', big: 'Tiada dalam senarai', small: id.slice(0, 40) };
  const old = at(id, meta.cp);
  if (old) return { type: 'dup', big: s.nama, small: 'Sudah direkod pada ' + jam(old.t) };
  const r = { key: meta.cp + '|' + id, id, cp: meta.cp, t: Date.now(), guru: meta.guru };
  await tx(['scans'], t => t.objectStore('scans').put(r));
  scans.set(r.key, r);
  const i = meta.cps.indexOf(meta.cp);
  const miss = meta.cp === last() ? [] : meta.cps.slice(0, i).filter(c => !at(id, c) && [...scans.values()].some(x => x.cp === c));
  return { type: 'ok', big: s.nama, small: `${id} · ${s.kelas} · Lepas ${meta.cp} · ${jam(r.t)}` + (miss.length ? ` · Tiada rekod ${miss.join(', ')}` : '') };
}

/* Gabung data daripada telefon lain; selamat diimport berulang kali. */
async function mergeScans(list) {
  const put = [];
  for (const r of list) {
    if (!r || typeof r.id !== 'string' || typeof r.cp !== 'string' || !Number.isFinite(r.t)) continue;
    const key = r.cp + '|' + r.id, old = scans.get(key);
    if (old && old.t <= r.t) continue;
    const n = { key, id: r.id, cp: r.cp, t: r.t, guru: String(r.guru || '') };
    put.push(n); scans.set(key, n);
  }
  await tx(['scans'], t => put.forEach(r => t.objectStore('scans').put(r)));
  return put.length;
}

function parseStudents(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const cells = l => {
    const out = []; let c = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { c += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(c.trim()); c = ''; } else c += ch;
    }
    out.push(c.trim()); return out;
  };
  let rows = lines.map(cells);
  const h = rows[0].map(x => x.toLowerCase());
  let n = h.findIndex(x => /nama|name/.test(x)), k = h.findIndex(x => /kelas|class/.test(x)), j = h.findIndex(x => /jantina|gender/.test(x));
  if (n >= 0) rows = rows.slice(1); else { n = 0; k = 1; j = 2; }
  return rows.filter(r => r[n]).map((r, i) => ({ id: 'BL-' + String(i + 1).padStart(3, '0'), nama: r[n], kelas: r[k] || '', jantina: r[j] || '' }));
}

function summary() {
  const a = first(), z = last(), rows = [];
  for (const s of students.values()) {
    const seen = meta.cps.map(c => at(s.id, c)).filter(Boolean).sort((x, y) => x.t - y.t);
    const m = at(s.id, a), e = at(s.id, z), p = at(s.id, kiraCp());
    const lengkap = meta.cps.every(c => at(s.id, c));
    rows.push({ s, seen, last: seen[seen.length - 1], mula: m, tamat: e, lengkap, ms: m && p && p.t > m.t ? p.t - m.t : null });
  }
  return {
    rows,
    /* Sesiapa yang pernah discan di mana-mana tetapi belum tamat, walaupun terlepas scan MULA */
    luar: rows.filter(r => r.seen.length && !r.tamat).sort((x, y) => x.last.t - y.last.t),
    tamat: rows.filter(r => r.tamat), tiada: rows.filter(r => !r.seen.length),
    rank: rows.filter(r => r.lengkap && r.ms).sort((x, y) => x.ms - y.ms)
  };
}

/* ---------- fail ---------- */
async function sendFile(name, text) {
  const f = new File([text], name, { type: name.endsWith('.csv') ? 'text/csv' : 'text/plain' });
  if (/Android|iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return p(d.getHours()) + p(d.getMinutes()); };
const eventFile = () => JSON.stringify({ jenis: 'acara', acara: meta.acara, cps: meta.cps, kira: meta.kira, students: [...students.values()] });
const scanFile = () => JSON.stringify({ jenis: 'rekod', cp: meta.cp, scans: [...scans.values()] });

async function importFile(text) {
  let d; try { d = JSON.parse(text); } catch { throw Error('Fail ini bukan fail daripada sistem ini.'); }
  if (d.jenis === 'rekod' && Array.isArray(d.scans)) return `${await mergeScans(d.scans)} rekod baharu digabungkan.`;
  if (d.jenis === 'acara' && Array.isArray(d.students) && Array.isArray(d.cps) && d.cps.length > 1) {
    if (scans.size && !confirm('Telefon ini sudah ada rekod scan. Ganti senarai pelajar? Rekod scan dikekalkan.')) return 'Dibatalkan.';
    await setStudents(d.students.filter(s => s && s.id && s.nama));
    meta.acara = String(d.acara); meta.cps = d.cps.map(String); meta.kira = String(d.kira || 'PUNCAK');
    if (!meta.cps.includes(meta.cp)) meta.cp = '';
    await saveMeta(); return `${students.size} pelajar dan ${meta.cps.length} checkpoint dimuatkan.`;
  }
  throw Error('Jenis fail tidak dikenali.');
}
async function setStudents(list) {
  await tx(['students'], t => { const o = t.objectStore('students'); o.clear(); list.forEach(s => o.put(s)); });
  students = new Map(list.map(s => [s.id, s]));
}
function reportCSV() {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const S = summary(), pos = new Map(S.rank.map((r, i) => [r.s.id, i + 1]));
  const out = [['ID', 'Nama', 'Kelas', 'Jantina', ...meta.cps, `Masa ${first()} ke ${kiraCp()}`, 'Semua checkpoint', 'Kedudukan']];
  for (const r of S.rows) out.push([r.s.id, r.s.nama, r.s.kelas, r.s.jantina, ...meta.cps.map(c => jam((at(r.s.id, c) || {}).t)), r.ms ? tempoh(r.ms) : '', r.lengkap ? 'Ya' : 'Tidak', pos.get(r.s.id) || '']);
  return '\uFEFF' + out.map(r => r.map(q).join(',')).join('\r\n');
}

/* ---------- kamera ---------- */
let stream, busy = false, lastRaw = '', lastAt = 0, wake;
const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
async function startCam() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (e) { show({ type: 'bad', big: 'Kamera tidak dapat dibuka', small: 'Benarkan akses kamera, atau taip nombor di bawah.' }); return; }
  const v = $('#video'); v.srcObject = stream; await v.play();
  $('#cam').classList.add('on'); $('#camBtn').textContent = 'Tutup kamera';
  try { wake = await navigator.wakeLock.request('screen'); } catch { }
  loop();
}
function stopCam() {
  if (stream) stream.getTracks().forEach(t => t.stop()); stream = null;
  if (wake) wake.release().catch(() => { }); wake = null;
  $('#cam').classList.remove('on'); $('#camBtn').textContent = 'Buka kamera';
}
async function loop() {
  if (!stream) return;
  const v = $('#video');
  if (!busy && v.videoWidth) {
    const k = Math.min(1, 800 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k;
    cx.drawImage(v, 0, 0, cv.width, cv.height);
    const r = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
    if (r && r.data && !(r.data === lastRaw && Date.now() - lastAt < 4000)) { lastRaw = r.data; lastAt = Date.now(); await handle(r.data); }
    else if (r && r.data === lastRaw) lastAt = Date.now();
  }
  setTimeout(loop, 90);
}
let ac;
function beep(ok) {
  try {
    ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = ok ? 1100 : 300; g.gain.value = .25; o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + (ok ? .12 : .4));
  } catch { }
  if (navigator.vibrate) navigator.vibrate(ok ? 80 : [120, 80, 120]);
}
async function handle(raw) {
  busy = true;
  try { const r = await record(raw); beep(r.type === 'ok'); show(r); }
  catch (e) { beep(false); show({ type: 'bad', big: 'GAGAL DISIMPAN', small: 'Tulis nombor pelajar atas kertas. ' + e }); }
  busy = false; drawScan();
}
function show(r) { const e = $('#result'); e.className = 'result ' + r.type; e.innerHTML = `<b>${esc(r.big)}</b><span>${esc(r.small)}</span>`; }

/* ---------- paparan ---------- */
function drawScan() {
  $('#cpSel').innerHTML = '<option value="">Pilih checkpoint</option>' + meta.cps.map(c => `<option${c === meta.cp ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('#guru').value = meta.guru;
  const mine = [...scans.values()].filter(r => r.cp === meta.cp).sort((a, b) => b.t - a.t);
  $('#count').textContent = mine.length; $('#total').textContent = students.size;
  $('#recent').innerHTML = mine.slice(0, 8).map(r => `<li><span>${esc((students.get(r.id) || {}).nama || r.id)}<small>${esc(r.id)}</small></span><time>${jam(r.t)}</time><button data-del="${esc(r.key)}">Padam</button></li>`).join('') || '<li class="empty">Belum ada rekod di checkpoint ini.</li>';
}
function drawPusat() {
  $('#kiraT').textContent = `Dikira dari ${first()} ke ${kiraCp()}.`;
  const S = summary(), t = Date.now();
  $('#nLuar').textContent = S.luar.length; $('#nTamat').textContent = S.tamat.length; $('#nTiada').textContent = S.tiada.length;
  $('#cpBars').innerHTML = meta.cps.map(c => { const n = S.rows.filter(r => at(r.s.id, c)).length; return `<div class="bar"><span>${esc(c)}</span><i><u style="width:${students.size ? n / students.size * 100 : 0}%"></u></i><b>${n}</b></div>`; }).join('');
  const f = $('#cari').value.trim().toLowerCase(), hit = r => !f || (r.s.nama + r.s.id + r.s.kelas).toLowerCase().includes(f);
  $('#luar').innerHTML = S.luar.filter(hit).map(r => `<li><span>${esc(r.s.nama)}<small>${esc(r.s.id)} · ${esc(r.s.kelas)}</small></span><time>${esc(r.last.cp)} ${jam(r.last.t)}<small>${Math.max(0, Math.round((t - r.last.t) / 60000))} minit lalu</small></time></li>`).join('') || '<li class="empty">Tiada.</li>';
  $('#tiada').innerHTML = S.tiada.filter(hit).map(r => `<li><span>${esc(r.s.nama)}<small>${esc(r.s.id)} · ${esc(r.s.kelas)}</small></span></li>`).join('') || '<li class="empty">Tiada.</li>';
  const jt = [...new Set(S.rows.map(r => r.s.jantina).filter(Boolean))], sel = $('#jt').value;
  $('#jt').innerHTML = '<option value="">Semua</option>' + jt.map(x => `<option${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
  $('#rank').innerHTML = S.rank.filter(r => !sel || r.s.jantina === sel).slice(0, 20).map((r, i) => `<li><b class="pos">${i + 1}</b><span>${esc(r.s.nama)}<small>${esc(r.s.id)} · ${esc(r.s.kelas)}</small></span><time>${tempoh(r.ms)}</time></li>`).join('') || '<li class="empty">Belum ada pelajar yang lengkap semua checkpoint.</li>';
}
function drawSetup() {
  $('#kira').innerHTML = meta.cps.slice(1).map(c => `<option${c === kiraCp() ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('#acara').value = meta.acara; $('#cps').value = meta.cps.join('\n'); $('#nP').textContent = students.size;
}
function drawBands() {
  $('#print').innerHTML = [...students.values()].map(s => {
    const q = qrcode(0, 'Q'); q.addData(s.id); q.make();
    return `<div class="band">${q.createSvgTag({ cellSize: 2, margin: 4, scalable: true })}<strong>${esc(s.id)}</strong><div><b>${esc(s.nama)}</b><br>${esc(s.kelas)}<br><small>${esc(meta.acara)}</small></div></div>`;
  }).join('');
}
function draw() { $('#title').textContent = meta.acara; drawScan(); drawPusat(); drawSetup(); }
function msg(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(msg.t); msg.t = setTimeout(() => e.classList.remove('on'), 4500); }
function tab(n) {
  document.querySelectorAll('main section').forEach(s => s.hidden = s.id !== 't-' + n);
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.t === n));
  if (n !== 'scan') stopCam(); draw(); scrollTo(0, 0);
}

/* ---------- mula ---------- */
async function init() {
  db = await openDB();
  students = new Map((await all('students')).map(s => [s.id, s]));
  scans = new Map((await all('scans')).map(s => [s.key, s]));
  meta = Object.assign(meta, (await all('meta'))[0]);
  const run = fn => async e => { try { await fn(e); } catch (x) { msg(x.message || String(x)); } };
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => tab(b.dataset.t));
  $('#cpSel').onchange = run(async e => { meta.cp = e.target.value; await saveMeta(); drawScan(); });
  $('#guru').onchange = run(async e => { meta.guru = e.target.value.trim(); await saveMeta(); });
  $('#camBtn').onclick = () => { if (stream) return stopCam(); if (!meta.cp) return msg('Pilih checkpoint dahulu.'); startCam(); };
  $('#manual').onsubmit = e => { e.preventDefault(); const v = $('#no').value; if (v.trim()) handle(v); $('#no').value = ''; };
  $('#recent').onclick = run(async e => {
    const k = e.target.dataset.del; if (!k || !confirm('Padam rekod ini?')) return;
    await tx(['scans'], t => t.objectStore('scans').delete(k)); scans.delete(k); lastRaw = ''; drawScan();
  });
  $('#send').onclick = run(() => scans.size ? sendFile(`rekod-${meta.cp || 'semua'}-${stamp()}.txt`, scanFile()) : msg('Belum ada rekod.'));
  document.querySelectorAll('.imp').forEach(i => i.onchange = run(async e => {
    const out = []; for (const f of e.target.files) { try { out.push(await importFile(await f.text())); } catch (x) { out.push(f.name + ': ' + x.message); } }
    e.target.value = ''; draw(); msg(out.join(' '));
  }));
  $('#cari').oninput = drawPusat; $('#jt').onchange = drawPusat;
  $('#csv').onclick = run(() => sendFile('laporan.csv', reportCSV()));
  $('#saveS').onclick = run(async () => {
    const c = [...new Set($('#cps').value.split('\n').map(x => x.trim().toUpperCase().replace(/\|/g, '')).filter(Boolean))];
    if (c.length < 2) return msg('Perlu sekurang-kurangnya 2 checkpoint: mula dan tamat.');
    if ([...scans.values()].some(r => !c.includes(r.cp)) && !confirm('Ada rekod scan pada checkpoint yang dibuang. Teruskan?')) return;
    meta.cps = c; meta.kira = $('#kira').value; meta.acara = $('#acara').value.trim() || 'Acara'; if (!c.includes(meta.cp)) meta.cp = '';
    await saveMeta(); draw(); msg('Disimpan.');
  });
  $('#loadP').onclick = run(async () => {
    const l = parseStudents($('#paste').value); if (!l.length) return msg('Tampal senarai pelajar dahulu.');
    if (students.size && !confirm(`Ganti ${students.size} pelajar sedia ada? Nombor ID akan disusun semula, jadi wristband yang sudah dicetak mungkin tidak sepadan.`)) return;
    await setStudents(l); $('#paste').value = ''; draw(); msg(l.length + ' pelajar dimuatkan.');
  });
  $('#csvIn').onchange = async e => { if (e.target.files[0]) $('#paste').value = await e.target.files[0].text(); e.target.value = ''; };
  $('#share').onclick = run(() => students.size ? sendFile('acara.txt', eventFile()) : msg('Masukkan senarai pelajar dahulu.'));
  $('#printB').onclick = () => { if (!students.size) return msg('Masukkan senarai pelajar dahulu.'); drawBands(); window.print(); };
  $('#wipe').onclick = run(async () => {
    if (prompt('Semua rekod scan dalam telefon ini akan dipadam dan tidak boleh dikembalikan. Taip PADAM untuk teruskan.') !== 'PADAM') return;
    await tx(['scans'], t => t.objectStore('scans').clear()); scans.clear(); draw(); msg('Rekod scan dipadam.');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); });
  setInterval(() => { if (!$('#t-pusat').hidden) drawPusat(); }, 30000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  tab(students.size ? 'scan' : 'setup');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
    navigator.serviceWorker.ready.then(() => { $('#ready').textContent = 'Sedia offline'; $('#ready').classList.add('on'); });
  }
}
init().catch(e => msg('Storan telefon tidak dapat dibuka: ' + e));
