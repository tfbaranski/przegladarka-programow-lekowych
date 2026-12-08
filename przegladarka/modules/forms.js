/* Moduł: formularze online dla programów lekowych (wzory z zarządzenia Prezesa NFZ 75/2026/DGL ze zm. 110/2026/DGL).
 * Definicje formularzy: data/forms/index.json + data/forms/<id>.json (generowane z plików Word załączników).
 * Dane: wyłącznie lokalnie w przeglądarce (localStorage), eksport/import JSON, PDF (pdfmake + html-to-pdfmake).
 */
(function () {
  'use strict';
  const STORE = 'pl_forms_docs_v1';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const KIND = { wniosek: 'Wnioski', karta: 'Karty monitorowania / obserwacji', zgoda: 'Załączniki – zgoda pacjenta', decyzja: 'Decyzje zespołu', wspolny: 'Dokumenty wspólne (wszystkie programy)', inny: 'Inne dokumenty' };
  const KIND_ORDER = ['wniosek', 'zgoda', 'karta', 'decyzja', 'inny', 'wspolny'];

  let INDEX = null, defs = {}, dl = null, dlAsked = false;
  const S = { root: null, prog: null, progName: '', cur: null, def: null, timer: null, msg: '', confirmDel: null, showEmpty: false };

  function peselOk(p) {
    if (!/^\d{11}$/.test(p || '')) return false;
    const w = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
    const s = w.reduce((a, x, i) => a + x * +p[i], 0);
    return (10 - (s % 10)) % 10 === +p[10];
  }
  function loadAll() { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; } }
  function saveAll(a) { try { localStorage.setItem(STORE, JSON.stringify(a)); return true; } catch (e) { return false; } }

  async function loadIndex() {
    if (INDEX) return INDEX;
    INDEX = await (await fetch('data/forms/index.json')).json();
    return INDEX;
  }
  async function loadDef(id) {
    if (!defs[id]) defs[id] = await (await fetch('data/forms/' + id + '.json')).json();
    return defs[id];
  }
  function formsFor(code) {
    if (!INDEX) return [];
    return INDEX.forms.filter(f => f.programs.includes(code) || f.programs.includes('*'));
  }
  function specificCount(code) { return INDEX ? INDEX.forms.filter(f => f.programs.includes(code)).length : 0; }
  function ensureDl() {
    if (dlAsked) return;
    dlAsked = true;
    try { if (window.claude && window.claude.use) window.claude.use('downloads').then(x => { dl = x; }).catch(() => { }); } catch (e) { }
  }

  const CSS = `
  .pf{font-family:var(--sans,system-ui)}
  .pf .info{background:var(--acc2,#e7f1ef);border-radius:10px;padding:10px 14px;font-size:13px;margin-bottom:12px;color:var(--ink,#22413d)}
  .pf .grp{margin:14px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted,#666);font-weight:600}
  .pf .fl{display:grid;gap:8px}
  .pf .fcard{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:11px 13px;border:1px solid var(--line,#ddd);border-radius:10px;background:var(--panel,#fff);color:var(--ink,#111)}
  .pf .fcard .tt{font-size:14px;font-weight:500;line-height:1.3}
  .pf .fcard .mm{font-size:12px;color:var(--muted,#666);margin-top:2px}
  .pf .btn{border:1px solid var(--line,#ccc);background:var(--panel,#fff);padding:7px 12px;border-radius:8px;cursor:pointer;font-size:13px;color:var(--ink,#111);white-space:nowrap}
  .pf .btn:hover{border-color:var(--acc,#0f5c55)}
  .pf .btn.p{background:var(--acc,#0f5c55);border-color:var(--acc,#0f5c55);color:var(--on-accent,#fff);font-weight:600}
  .pf .btn.s{padding:4px 9px;font-size:12px}
  .pf .saved{margin-top:6px}
  .pf .sv{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:8px 10px;border-radius:8px;border:1px solid var(--line,#e3e3e3);background:var(--panel,#fff);color:var(--ink,#111);margin-bottom:6px;cursor:pointer}
  .pf .sv:hover{border-color:var(--acc,#0f5c55)}
  .pf .sv .a{font-size:13px;font-weight:600}.pf .sv .b{font-size:11.5px;color:var(--muted,#666)}
  .pf .x{border:0;background:none;color:#a33;cursor:pointer;font-size:12px}
  .pf .bar{position:sticky;top:44px;z-index:4;background:var(--bg,#f4f5f2);padding:8px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--line,#ddd);margin-bottom:12px}
  .pf .status{font-size:12px;color:var(--muted,#666);margin-left:auto}
  .pf .doc{background:var(--panel,#fff);color:var(--ink,#111);border:1px solid var(--line,#ddd);border-radius:12px;padding:22px 26px;font-family:var(--serif,Georgia,serif);font-size:14px;line-height:1.55;overflow-x:auto}
  .pf .doc h2{font-family:var(--sans,system-ui);font-size:16px;margin:0 0 4px}
  .pf .doc .src{font-family:var(--sans,system-ui);font-size:11.5px;color:var(--muted,#666);margin-bottom:14px}
  .pf .doc .p{margin:.3em 0}
  .pf .doc .p.c{text-align:center}.pf .doc .p.r{text-align:right}
  .pf .doc .p.o{margin-left:1.2em}
  .pf .doc table.ft{border-collapse:collapse;margin:8px 0;width:100%;font-size:13.5px}
  .pf .doc table.ft td,.pf .doc table.ft th{border:1px solid var(--line,#c9d1cd);padding:5px 7px;vertical-align:top;text-align:left}
  .pf .doc table.ft th{background:var(--accent-soft,#f3f5f4);font-weight:600}
  .pf .doc .tw{overflow-x:auto}
  .pf input.fi{font:inherit;font-family:var(--sans,system-ui);font-size:13.5px;border:0;border-bottom:1.5px solid var(--muted,#9fb3ad);background:var(--fi-bg);padding:1px 4px;max-width:100%;min-width:4em;color:var(--fi-ink)}
  .pf input.fi-cell{display:block;width:100%;margin-top:3px}
  .pf input.fi:focus,.pf textarea.fa:focus{outline:2px solid var(--acc,#0f5c55);outline-offset:0;background:var(--panel,#fff)}
  .pf textarea.fa{display:block;width:100%;font:inherit;font-family:var(--sans,system-ui);font-size:13.5px;border:1px solid var(--line,#c9d1cd);border-radius:6px;background:var(--fi-bg);padding:5px 7px;resize:vertical;color:var(--fi-ink);margin:4px 0}
  .pf textarea.fa-cell{min-height:32px}
  .pf input.fk{width:16px;height:16px;vertical-align:-3px;margin:0 4px;accent-color:var(--acc,#0f5c55)}
  .pf .fc{display:inline-flex;gap:2px;align-items:center;margin:0 2px}
  .pf .fc i{font-style:normal;color:#999;margin:0 1px}
  .pf .fc button,.pf button.fr{font:inherit;font-family:var(--sans,system-ui);font-size:12.5px;border:1px solid var(--line,#b9c7c2);background:var(--panel,#fff);border-radius:6px;padding:1px 8px;cursor:pointer;color:var(--ink,#333)}
  .pf .fc button.on,.pf button.fr.on{background:var(--acc,#0f5c55);border-color:var(--acc,#0f5c55);color:var(--on-accent,#fff);font-weight:600}
  .pf .fc.has button:not(.on){text-decoration:line-through;color:#999}
  .pf td.yn{text-align:center;vertical-align:middle;width:70px}
  .pf .bad{background:var(--bad-bg)!important;border-color:#c0392b!important}
  .pf .peh{font-family:var(--sans,system-ui);font-size:11px;margin-left:4px}
  .pf .peh.ok{color:#1e7b34}.pf .peh.no{color:#b03a2e}
  .pf .prog{height:6px;background:var(--line,#e5ebe8);border-radius:99px;overflow:hidden;width:140px;display:inline-block;vertical-align:middle}
  .pf .prog b{display:block;height:100%;background:var(--acc,#0f5c55)}
  .pf .pv{margin-top:12px;border:1px solid var(--line,#ddd);border-radius:10px;overflow:hidden;background:var(--panel,#fff)}
  .pf{--fi-bg:#fffbe9;--fi-ink:#0b3fa8;--bad-bg:#fdecea}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .pf{--fi-bg:#3a3426;--fi-ink:#9dbcff;--bad-bg:#4a2522}}
  :root[data-theme=dark] .pf{--fi-bg:#3a3426;--fi-ink:#9dbcff;--bad-bg:#4a2522}
  .pf .pv iframe{width:100%;height:80vh;border:0;display:block}
  @media(max-width:880px){.pf .doc{padding:14px 12px}.pf .bar{top:0}}
  `;

  function css() { if (!document.getElementById('pf-css')) { const s = document.createElement('style'); s.id = 'pf-css'; s.textContent = CSS; document.head.appendChild(s); } }

  // ---------------- lista formularzy programu
  async function mountProgram(el, code, progName) {
    css(); ensureDl();
    S.root = el; S.prog = code; S.progName = progName || code;
    el.innerHTML = '<p class="note">Wczytywanie formularzy…</p>';
    try { await loadIndex(); } catch (e) { el.innerHTML = '<p class="empty">Nie udało się wczytać formularzy.</p>'; return; }
    if (S.cur && S.cur.prog === code) return renderEditor();
    S.cur = null; renderList();
  }

  function renderList() {
    const el = S.root, code = S.prog;
    const forms = formsFor(code);
    const docs = loadAll().filter(d => d.prog === code).sort((a, b) => b.updated.localeCompare(a.updated));
    const byKind = {};
    forms.forEach(f => (byKind[f.kind] = byKind[f.kind] || []).push(f));
    const spec = specificCount(code);
    el.innerHTML = `<div class="pf">
      <div class="info"><b>Formularze online – dane zostają w Twojej przeglądarce.</b> Wypełnione dokumenty zapisują się automatycznie w pamięci tego urządzenia (nie są wysyłane na serwer). Każdy dokument możesz pobrać jako PDF, a całość przenieść na inne urządzenie przez „Eksport / Import JSON”.
      ${spec ? `Wzory dla tego programu pochodzą z zakresu działania zespołu koordynacyjnego (zarządzenie Prezesa NFZ).` : `Ten program nie ma odrębnych wzorów zespołu koordynacyjnego – dostępne są dokumenty wspólne dla wszystkich programów.`}</div>
      ${docs.length ? `<div class="grp">Zapisane dokumenty (${docs.length})</div><div class="saved">${docs.map(d => `<div class="sv" data-open="${d.id}"><div><div class="a">${esc(d.patient || '(bez danych pacjenta)')}</div><div class="b">${esc(d.title)} · ${new Date(d.updated).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div><button class="x" data-del="${d.id}">${S.confirmDel === d.id ? 'Usunąć? ✓' : '✕'}</button></div>`).join('')}</div>` : ''}
      ${KIND_ORDER.filter(k => byKind[k]).map(k => `<div class="grp">${KIND[k]}</div><div class="fl">${byKind[k].map(f => `<div class="fcard"><div><div class="tt">${esc(f.title)}</div><div class="mm">${f.nfields} pól · ${esc(f.src)}${f.pdf ? ` · <a href="${esc(f.pdf)}" target="_blank" rel="noopener">wzór PDF</a>` : ''}</div></div><button class="btn p" data-new="${f.id}">Wypełnij</button></div>`).join('')}</div>`).join('')}
      <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn s" data-act="export">Eksport JSON (wszystkie formularze)</button><label class="btn s" style="cursor:pointer">Import JSON<input type="file" accept=".json,application/json" data-act="import" hidden></label><span class="status">${esc(S.msg)}</span></div>
    </div>`;
    el.querySelectorAll('[data-new]').forEach(b => b.onclick = () => newDoc(b.dataset.new));
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = e => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation(); const id = del.dataset.del;
        if (S.confirmDel === id) { saveAll(loadAll().filter(x => x.id !== id)); S.confirmDel = null; }
        else { S.confirmDel = id; setTimeout(() => { if (S.confirmDel === id) { S.confirmDel = null; if (!S.cur) renderList(); } }, 4000); }
        return renderList();
      }
      openDoc(b.dataset.open);
    });
    el.querySelector('[data-act=export]').onclick = exportJson;
    el.querySelector('[data-act=import]').onchange = importJson;
  }

  async function newDoc(formId) {
    const def = await loadDef(formId);
    S.def = def;
    S.cur = { id: uid(), formId, prog: S.prog, title: def.title, patient: '', created: new Date().toISOString(), updated: new Date().toISOString(), values: {} };
    S.msg = '';
    renderEditor(); window.scrollTo(0, 0); const m = document.getElementById('main'); if (m) m.scrollTop = 0;
  }
  async function openDoc(id) {
    const d = loadAll().find(x => x.id === id); if (!d) return;
    S.cur = JSON.parse(JSON.stringify(d));
    S.def = await loadDef(d.formId);
    S.msg = '';
    renderEditor();
  }

  function persist() {
    const c = S.cur; if (!c) return;
    c.updated = new Date().toISOString();
    c.patient = guessPatient();
    const all = loadAll(); const i = all.findIndex(x => x.id === c.id);
    const empty = !Object.values(c.values).some(v => v !== '' && v !== false && v != null);
    if (empty && i < 0) return;
    if (i >= 0) all[i] = JSON.parse(JSON.stringify(c)); else all.push(JSON.parse(JSON.stringify(c)));
    const ok = saveAll(all);
    S.msg = ok ? 'Zapisano lokalnie ' + new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'Nie można zapisać w tej przeglądarce – użyj „Eksport JSON”.';
    const st = S.root.querySelector('.status'); if (st) st.textContent = S.msg;
    updateProgress();
  }
  function guessPatient() {
    const f = S.def.fields, v = S.cur.values;
    const pick = re => { const x = f.find(ff => re.test(ff.l) && v[ff.id]); return x ? String(v[x.id]).trim() : ''; };
    let name = pick(/imi[eę] i nazwisko(?! lekarza| ojca| matki| opiekuna)|nazwisko i imi[eę](?! lekarza)|inicja/i);
    if (!name) { const im = pick(/^\d*\.?\s*imi[eę]:?$/i), na = pick(/^\d*\.?\s*nazwisko:?$/i); name = [im, na].filter(Boolean).join(' '); }
    const pes = pick(/pesel/i);
    return [name, pes].filter(Boolean).join(' · ');
  }

  // ---------------- edytor
  function renderEditor() {
    const el = S.root, def = S.def, c = S.cur;
    const others = loadAll().filter(d => d.id !== c.id).sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 30);
    el.innerHTML = `<div class="pf">
      <div class="bar"><button class="btn" data-act="back">← Lista formularzy</button><button class="btn p" data-act="pdf">Generuj PDF</button><button class="btn" data-act="save">Zapisz</button>
      ${others.length ? `<select class="btn" data-act="prefill" title="Przenosi dane pacjenta (imię, nazwisko, PESEL, adres itp.) z innego zapisanego dokumentu – tylko do pustych pól"><option value="">Wypełnij danymi z dokumentu…</option>${others.map(o => `<option value="${o.id}">${esc((o.patient || '(bez danych)') + ' – ' + o.title.slice(0, 60))}</option>`).join('')}</select>` : ''}
      <button class="btn" data-act="clear">Wyczyść</button><span class="prog" title="Wypełnione pola"><b style="width:0"></b></span><span class="status">${esc(S.msg)}</span></div>
      <div class="doc"><h2>${esc(def.title)}</h2><div class="src">Program ${esc(S.prog)} · ${esc(def.zespolName)} · wzór: ${esc(def.src)}${def.pdf ? ` · <a href="${esc(def.pdf)}" target="_blank" rel="noopener">oryginał PDF</a>` : ''}</div>
      <form class="fbody" onsubmit="return false" autocomplete="off">${def.html}</form></div>
      <div class="pv"></div></div>`;
    fill();
    bind();
    updateProgress();
  }

  function fill() {
    const v = S.cur.values, body = S.root.querySelector('.fbody');
    body.querySelectorAll('input.fi,textarea.fa').forEach(i => { const x = v[i.dataset.f]; i.value = x == null ? '' : x; });
    body.querySelectorAll('input.fk').forEach(i => { i.checked = !!v[i.dataset.f]; });
    body.querySelectorAll('.fc').forEach(g => { const x = v[g.dataset.f]; g.classList.toggle('has', !!x); g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === x)); });
    body.querySelectorAll('button.fr').forEach(b => b.classList.toggle('on', v[b.dataset.f] === b.dataset.v));
    const pk = new Set(S.def.fields.filter(f => f.k === 'pesel').map(f => f.id));
    body.querySelectorAll('input.fi').forEach(i => { if (pk.has(i.dataset.f)) peselHint(i); });
  }
  function peselHint(i) {
    let h = i.nextElementSibling;
    if (!h || !h.classList || !h.classList.contains('peh')) { h = document.createElement('span'); h.className = 'peh'; i.after(h); }
    const v = (i.value || '').replace(/\s/g, '');
    if (!v) { h.textContent = ''; i.classList.remove('bad'); return; }
    const ok = peselOk(v); h.textContent = ok ? '✓ PESEL poprawny' : '✗ nieprawidłowy PESEL'; h.className = 'peh ' + (ok ? 'ok' : 'no'); i.classList.toggle('bad', !ok);
  }
  function updateProgress() {
    const f = S.def.fields, v = S.cur.values;
    const n = f.length, done = f.filter(x => { const y = v[x.id]; return y !== undefined && y !== '' && y !== false; }).length;
    const b = S.root.querySelector('.prog b'); if (b) { b.style.width = (n ? Math.round(100 * done / n) : 0) + '%'; b.parentElement.title = `Wypełnione pola: ${done} z ${n}`; }
  }
  function sched() { clearTimeout(S.timer); S.timer = setTimeout(persist, 600); }

  function bind() {
    const el = S.root, body = el.querySelector('.fbody'), v = S.cur.values;
    const pk = new Set(S.def.fields.filter(f => f.k === 'pesel').map(f => f.id));
    body.addEventListener('input', e => {
      const t = e.target, f = t.dataset.f; if (!f) return;
      if (t.classList.contains('fk')) return;
      v[f] = t.value;
      if (pk.has(f)) peselHint(t);
      sched();
    });
    body.addEventListener('change', e => { const t = e.target; if (t.classList.contains('fk')) { v[t.dataset.f] = t.checked; sched(); } });
    body.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const g = b.closest('.fc');
      if (g) { const f = g.dataset.f; v[f] = v[f] === b.dataset.v ? '' : b.dataset.v; g.classList.toggle('has', !!v[f]); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === v[f])); sched(); return; }
      if (b.classList.contains('fr')) { const f = b.dataset.f; v[f] = v[f] === b.dataset.v ? '' : b.dataset.v; body.querySelectorAll(`button.fr[data-f="${f}"]`).forEach(x => x.classList.toggle('on', x.dataset.v === v[f])); sched(); }
    });
    el.querySelector('[data-act=back]').onclick = () => { persist(); S.cur = null; renderList(); };
    el.querySelector('[data-act=save]').onclick = () => persist();
    el.querySelector('[data-act=pdf]').onclick = () => makePdf();
    const cl = el.querySelector('[data-act=clear]');
    cl.onclick = () => {
      if (cl.dataset.sure) { S.cur.values = {}; persist(); renderEditor(); }
      else { cl.dataset.sure = 1; cl.textContent = 'Na pewno? Kliknij ponownie'; setTimeout(() => { if (cl.isConnected) { delete cl.dataset.sure; cl.textContent = 'Wyczyść'; } }, 4000); }
    };
    const pf = el.querySelector('[data-act=prefill]'); if (pf) pf.onchange = () => prefill(pf.value);
  }

  // dane pacjenta z innego dokumentu: dopasowanie po etykiecie pola
  const KEYS = [['pesel', /pesel/], ['name', /^(\d+ )?imie i nazwisko( pacjenta)?$|^(\d+ )?nazwisko i imie( pacjenta)?$/], ['first', /^(\d+ )?imie$/], ['last', /^(\d+ )?nazwisko$/],
    ['birth', /data urodzenia/], ['city', /miejscowosc/], ['street', /^(\d+ )?ul(ica)?$/], ['zip', /^(\d+ )?kod( pocztowy)?$/], ['addr', /adres|miejsce zamieszkania/], ['phone', /telefon|^(\d+ )?tel$/],
    ['unit', /swiadczeniodawca|jednostka wystawiajaca|jednostki kierujacej|osrodek wystawiajacy/], ['sex', /^(\d+ )?plec/], ['doctor', /imie i nazwisko lekarza/], ['npwz', /prawa wykonywania zawodu/]];
  function keyOf(label) {
    const n = norm(label).replace(/^\d+\s*/, '');
    for (const [k, re] of KEYS) if (re.test(n)) return k;
    return 'L:' + n;
  }
  async function prefill(id) {
    if (!id) return;
    const src = loadAll().find(x => x.id === id); if (!src) return;
    const sdef = await loadDef(src.formId);
    const map = {};
    sdef.fields.forEach(f => { const val = src.values[f.id]; if (val !== undefined && val !== '' && val !== false) { const k = keyOf(f.l); if (!(k in map)) map[k] = { v: val, t: f.t }; } });
    let n = 0;
    S.def.fields.forEach(f => {
      const cur = S.cur.values[f.id]; if (cur !== undefined && cur !== '' && cur !== false) return;
      const k = keyOf(f.l), m = map[k];
      if (!m || k.startsWith('L:') && k.length < 8) return;
      if ((f.t === 's' || f.t === 'a') && (m.t === 's' || m.t === 'a')) { S.cur.values[f.id] = m.v; n++; }
      else if (f.t === 'c' && m.t === 'c' && (f.o || []).includes(m.v)) { S.cur.values[f.id] = m.v; n++; }
    });
    S.msg = n ? `Przeniesiono ${n} pól z dokumentu „${src.title.slice(0, 50)}…”` : 'Brak pasujących pól do przeniesienia.';
    persist(); renderEditor();
  }

  // ---------------- eksport / import
  function saveLocal(name, blob) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function saveFile(name, blob) {
    if (dl) {
      try { await dl.save({ filename: name, data: blob }); return 'saved'; }
      catch (e) { return e && e.code === 'declined' ? 'declined' : 'fail'; }
    }
    try { saveLocal(name, blob); return 'saved'; } catch (e) { return 'fail'; }
  }
  async function exportJson() {
    const payload = JSON.stringify({ format: 'programy-lekowe-formularze', version: 1, exported: new Date().toISOString(), docs: loadAll() }, null, 1);
    const r = await saveFile('formularze_programy_lekowe_' + today() + '.json', new Blob([payload], { type: 'application/json' }));
    S.msg = r === 'saved' ? `Wyeksportowano ${loadAll().length} dok.` : r === 'declined' ? 'Eksport anulowany.' : 'Eksport niedostępny w tym widoku.';
    renderList();
  }
  function importJson(e) {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const j = JSON.parse(t); const arr = Array.isArray(j) ? j : j.docs; if (!Array.isArray(arr)) throw 0;
      const all = loadAll(); let n = 0;
      for (const x of arr) {
        if (!x || !x.formId || !x.values) continue;
        const i = all.findIndex(d => d.id === x.id);
        if (i >= 0) { if ((x.updated || '') > (all[i].updated || '')) all[i] = x; } else all.push({ ...x, id: x.id || uid() });
        n++;
      }
      saveAll(all); S.msg = `Zaimportowano ${n} dok.`; renderList();
    }).catch(() => { S.msg = 'Nieprawidłowy plik – oczekiwany eksport formularzy (JSON).'; renderList(); });
  }

  // ---------------- PDF
  let libs = null;
  function loadLibs() {
    if (window.pdfMake && window.pdfMake.vfs && window.htmlToPdfmake) return Promise.resolve();
    if (libs) return libs;
    const add = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    libs = (window.pdfMake && window.pdfMake.vfs ? Promise.resolve() : add('vendor/pdfmake.min.js').then(() => add('vendor/vfs_fonts.js'))).then(() => window.htmlToPdfmake ? 0 : add('vendor/html-to-pdfmake.js'));
    return libs;
  }
  function printHtml() {
    const v = S.cur.values;
    const tmp = document.createElement('div');
    tmp.innerHTML = S.def.html;
    const dots = n => '…'.repeat(Math.max(4, Math.min(n, 40)));
    tmp.querySelectorAll('input.fi').forEach(i => {
      const x = v[i.dataset.f]; const s = document.createElement('span');
      if (x) { s.innerHTML = '<b>' + esc(x) + '</b>'; } else { s.textContent = dots(Math.round((parseFloat(i.style.width) || 8) * 1.2)); s.className = 'dots'; }
      if (i.classList.contains('fi-cell')) { const br = document.createElement('br'); i.before(br); }
      i.replaceWith(s);
    });
    tmp.querySelectorAll('textarea.fa').forEach(t => {
      const x = v[t.dataset.f]; const d = document.createElement('div');
      if (x) d.innerHTML = '<b>' + esc(x).replace(/\n/g, '<br>') + '</b>';
      else { d.innerHTML = t.classList.contains('fa-cell') ? '&nbsp;' : Array(Math.min(+t.getAttribute('rows') || 2, 4)).fill('…'.repeat(70)).join('<br>'); d.className = 'dots'; }
      t.replaceWith(d);
    });
    tmp.querySelectorAll('input.fk').forEach(i => { const s = document.createElement('span'); s.innerHTML = v[i.dataset.f] ? '<b>[X]</b> ' : '[  ] '; i.replaceWith(s); });
    tmp.querySelectorAll('.fc').forEach(g => {
      const x = v[g.dataset.f]; const opts = [...g.querySelectorAll('button')].map(b => b.dataset.v);
      const s = document.createElement('span');
      s.innerHTML = opts.map(o => x ? (o === x ? '<b><u>' + esc(o) + '</u></b>' : '<s>' + esc(o) + '</s>') : esc(o)).join(' / ');
      g.replaceWith(s);
    });
    tmp.querySelectorAll('button.fr').forEach(b => { const s = document.createElement('span'); s.innerHTML = v[b.dataset.f] === b.dataset.v ? '<b>[X]</b>' : '[  ]'; b.replaceWith(s); });
    tmp.querySelectorAll('.tw').forEach(w => w.replaceWith(...w.childNodes));
    return tmp.innerHTML;
  }
  function fixTables(node) {
    if (Array.isArray(node)) return node.forEach(fixTables);
    if (!node || typeof node !== 'object') return;
    if (node.table && node.table.body && node.table.body.length) {
      let cols = 0; node.table.body[0].forEach(c => { cols += (c && c.colSpan) || 1; });
      node.table.widths = Array(cols).fill('*');
      node.table.dontBreakRows = false;
      node.layout = { hLineWidth: () => .5, vLineWidth: () => .5, hLineColor: () => '#888', vLineColor: () => '#888', paddingTop: () => 2, paddingBottom: () => 2, paddingLeft: () => 3, paddingRight: () => 3 };
      node.table.body.forEach(r => r.forEach(fixTables));
    }
    ['stack', 'columns', 'text', 'ul', 'ol'].forEach(k => { if (Array.isArray(node[k])) node[k].forEach(fixTables); });
  }
  async function makePdf() {
    persist();
    const st = S.root.querySelector('.status'); if (st) st.textContent = 'Generowanie PDF…';
    try { await loadLibs(); } catch (e) { if (st) st.textContent = 'Nie udało się wczytać generatora PDF.'; return; }
    const content = window.htmlToPdfmake(printHtml(), {
      window, tableAutoSize: false, removeExtraBlanks: true,
      defaultStyles: { p: { margin: [0, 2, 0, 2] }, th: { bold: true, fillColor: '#f0f0f0' }, td: {}, b: { bold: true }, s: { decoration: 'lineThrough', color: '#777' } },
    });
    fixTables(content);
    const dd = {
      pageSize: 'A4', pageMargins: [40, 46, 40, 46],
      info: { title: S.def.title, subject: 'Program ' + S.prog, author: 'Przeglądarka programów lekowych' },
      defaultStyle: { fontSize: 8.8, lineHeight: 1.15 },
      content: [
        { text: S.def.src, fontSize: 7, color: '#666', alignment: 'right', margin: [0, 0, 0, 6] },
        { text: S.def.title, fontSize: 11.5, bold: true, margin: [0, 0, 0, 10] },
        ...content,
      ],
      footer: (cp, pc) => ({ columns: [{ text: `Program ${S.prog} · ${S.def.title.slice(0, 90)}`, fontSize: 6.5, color: '#777' }, { text: `Strona ${cp} z ${pc}`, alignment: 'right', fontSize: 6.5, color: '#777' }], margin: [40, 14, 40, 0] }),
    };
    let blob;
    try { blob = await new Promise((res, rej) => { try { window.pdfMake.createPdf(dd).getBlob(res); } catch (e) { rej(e); } }); }
    catch (e) { if (st) st.textContent = 'Błąd generowania PDF: ' + (e && e.message || e); return; }
    const safe = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const name = `${safe(S.prog)}_${safe(S.def.kind)}_${safe((S.cur.patient || 'pacjent').split('·')[0]).slice(0, 30) || 'pacjent'}_${today()}.pdf`;
    const r = await saveFile(name, blob);
    S.msg = r === 'saved' ? 'PDF zapisany: ' + name : r === 'declined' ? 'Zapis PDF anulowany – podgląd poniżej.' : 'Podgląd PDF poniżej.';
    if (st) st.textContent = S.msg;
    const pv = S.root.querySelector('.pv');
    if (pv && r !== 'saved') {
      const url = URL.createObjectURL(blob);
      pv.innerHTML = `<div style="display:flex;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--line)"><b style="font-size:13px">${esc(name)}</b><button class="btn s">Zamknij</button></div><iframe src="${url}" title="Podgląd PDF"></iframe>`;
      pv.querySelector('button').onclick = () => { pv.innerHTML = ''; URL.revokeObjectURL(url); };
    }
    return blob;
  }

  window.PLForms = { mountProgram, loadIndex, formsFor, specificCount, _test: { printHtml, makePdf, S, loadDef, newDoc } };
})();
