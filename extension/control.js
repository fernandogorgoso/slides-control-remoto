/* control.js — ventana de control: QR, conexión al relé MQTT (cifrado) y puente con la pestaña de Slides. */
(async () => {
  'use strict';
  const { Client, BROKERS, importKey, seal, open, b64u, randomId } = MqttLite;
  const DEFAULT_PHONE_URL = 'https://fernandogorgoso.github.io/slides-control-remoto/';
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const tabId = +qs.get('tab');
  const setDot = (id, cls, txt, sid) => { $(id).className = 'dot ' + cls; $(sid).textContent = txt; };

  if (qs.get('err') === 'noslides' || !tabId) {
    $('qr').style.display = 'none';
    setDot('dSlides', 'err', 'Abre tu presentación de Google Slides y pulsa el icono de la extensión desde esa pestaña.', 'sSlides');
    return;
  }

  let { phoneUrl, sess } = await chrome.storage.local.get(['phoneUrl', 'sess']);
  phoneUrl = phoneUrl || DEFAULT_PHONE_URL;
  $('phoneUrl').value = phoneUrl;
  if (!sess || qs.get('new')) { sess = { room: randomId(12), key: b64u.enc(crypto.getRandomValues(new Uint8Array(16))) }; await chrome.storage.local.set({ sess }); }
  const key = await importKey(b64u.dec(sess.key));
  const T_PC = `gsr1/${sess.room}/pc`, T_TEL = `gsr1/${sess.room}/tel`;
  const link = () => `${phoneUrl}#r=${sess.room}&k=${sess.key}`;

  function drawQR() {
    const q = qrcode(0, 'M'); q.addData(link()); q.make();
    $('qr').innerHTML = q.createImgTag(6, 8);
    $('link').textContent = link();
  }
  drawQR();

  $('btnSave').onclick = async () => { phoneUrl = $('phoneUrl').value.trim(); if (!/\/$/.test(phoneUrl) && !/\.html?$/.test(phoneUrl)) phoneUrl += '/'; await chrome.storage.local.set({ phoneUrl }); drawQR(); };
  $('btnCopy').onclick = () => navigator.clipboard.writeText(link());
  $('btnNew').onclick = async () => { await chrome.storage.local.remove('sess'); location.search = `?tab=${tabId}&new=1`; };

  // --- relé: conectamos a todos los brokers disponibles; el teléfono usa el primero que le funcione ---
  const clients = new Map(); // url -> Client
  let state = null, lastPhone = 0;
  const seen = new Set();

  function relayStatus() {
    const n = [...clients.values()].filter(c => c.connected).length;
    if (n) setDot('dRelay', 'ok', `Relé conectado (${n}/${BROKERS.length} servidores)`, 'sRelay');
    else setDot('dRelay', 'err', 'Sin conexión al relé. Reintentando… (revisa internet)', 'sRelay');
  }
  async function connectBroker(url) {
    const c = new Client(url, 'gsr-pc-' + randomId(6));
    try {
      await c.connect();
      clients.set(url, c);
      c.subscribe(T_TEL);
      c.on('message', onMessage);
      c.on('close', () => { clients.delete(url); relayStatus(); setTimeout(() => connectBroker(url), 3000); });
      relayStatus(); publishState();
    } catch (e) {
      relayStatus(); setTimeout(() => connectBroker(url), 8000);
    }
  }
  BROKERS.forEach(connectBroker);

  async function publish(obj, retain) {
    const payload = await seal(key, obj);
    for (const c of clients.values()) c.publish(T_PC, payload, retain);
  }
  function publishState() { if (state) publish({ t: 'state', s: state, ts: Date.now() }, true); }
  setInterval(publishState, 5000);

  async function onMessage(topic, payload) {
    let m; try { m = await open(key, payload); } catch (_) { return; }
    if (m.id) { if (seen.has(m.id)) return; seen.add(m.id); if (seen.size > 500) seen.clear(); }
    lastPhone = Date.now(); phoneStatus();
    if (m.t === 'hello') { publishState(); return; }
    if (m.t === 'cmd') {
      try {
        const r = await chrome.tabs.sendMessage(tabId, { type: 'gsr-cmd', c: m.c, n: m.n });
        if (r && r.state) { state = r.state; publishState(); }
        publish({ t: 'ack', id: m.id, ok: !!(r && r.ok) }, false);
      } catch (e) {
        setDot('dSlides', 'err', 'La pestaña de Slides no responde. Recárgala y vuelve a abrir esta ventana.', 'sSlides');
        publish({ t: 'ack', id: m.id, ok: false, err: 'slides' }, false);
      }
    }
  }
  function phoneStatus() {
    const ago = Date.now() - lastPhone;
    if (lastPhone && ago < 15000) setDot('dPhone', 'ok', 'Teléfono conectado', 'sPhone');
    else if (lastPhone) setDot('dPhone', 'warn', 'Teléfono inactivo (pantalla apagada o sin red)', 'sPhone');
  }
  setInterval(phoneStatus, 3000);

  // --- puente con la pestaña de Slides ---
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg && msg.type === 'gsr-state' && sender.tab && sender.tab.id === tabId) { state = msg.state; slidesStatus(); publishState(); }
  });
  function slidesStatus() {
    if (!state) return;
    $('pres').textContent = state.title || '';
    const where = state.presenting ? `Presentando · lámina ${state.idx ?? '?'} de ${state.total ?? '?'}` : `Modo edición · lámina ${state.idx ?? '?'} (inicia la presentación para controlar)`;
    setDot('dSlides', state.presenting ? 'ok' : 'warn', where, 'sSlides');
  }
  async function poll() {
    try { const r = await chrome.tabs.sendMessage(tabId, { type: 'gsr-cmd', c: 'state' }); if (r && r.state) { const k = JSON.stringify(r.state); if (k !== JSON.stringify(state)) { state = r.state; publishState(); } slidesStatus(); } }
    catch (_) { setDot('dSlides', 'err', 'No encuentro la pestaña de Slides (¿se cerró o recargó?).', 'sSlides'); }
  }
  poll(); setInterval(poll, 2000);
})();
