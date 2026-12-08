/* mqtt-lite.js — cliente MQTT 3.1.1 mínimo sobre WebSocket + cifrado AES-GCM extremo a extremo.
   Compartido por la extensión (ventana de control) y la página del teléfono. Sin dependencias. */
(function (g) {
  'use strict';
  const BROKERS = [
    // Servidores MQTT públicos con WebSocket seguro (probados el 8 dic 2026). El contenido viaja cifrado (AES-GCM);
    // la llave sólo existe en el QR (fragmento #, que nunca se envía a ningún servidor).
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://broker-cn.emqx.io:8084/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  const te = new TextEncoder(), td = new TextDecoder();

  function encLen(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
  function str(s) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  function packet(type, body) { const u = new Uint8Array(1 + encLen(body.length).length + body.length); const h = [type, ...encLen(body.length)]; u.set(h, 0); u.set(body, h.length); return u; }

  class Client {
    constructor(url, clientId) {
      this.url = url; this.clientId = clientId; this.handlers = {}; this.buf = new Uint8Array(0);
      this.pid = 1; this.connected = false; this.subs = [];
    }
    on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; }
    emit(ev, ...a) { (this.handlers[ev] || []).forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); }
    connect(timeoutMs = 7000) {
      return new Promise((resolve, reject) => {
        let done = false;
        const fail = (e) => { if (!done) { done = true; reject(e); } };
        const t = setTimeout(() => { fail(new Error('timeout')); try { this.ws && this.ws.close(); } catch (_) {} }, timeoutMs);
        let ws;
        try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { clearTimeout(t); return fail(e); }
        this.ws = ws; ws.binaryType = 'arraybuffer';
        ws.onopen = () => {
          const body = [...str('MQTT'), 4, 0x02, 0, 60, ...str(this.clientId)];
          ws.send(packet(0x10, body));
        };
        ws.onmessage = (ev) => this._data(new Uint8Array(ev.data), () => { clearTimeout(t); if (!done) { done = true; resolve(this); } });
        ws.onerror = () => { clearTimeout(t); fail(new Error('ws error')); };
        ws.onclose = () => { clearTimeout(t); fail(new Error('closed')); const was = this.connected; this.connected = false; clearInterval(this.ping); if (was) this.emit('close'); };
      });
    }
    _data(chunk, onConnack) {
      const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
      while (this.buf.length >= 2) {
        let mul = 1, len = 0, i = 1, byte;
        do { if (i >= this.buf.length) return; byte = this.buf[i++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
        if (this.buf.length < i + len) return;
        const type = this.buf[0], body = this.buf.slice(i, i + len);
        this.buf = this.buf.slice(i + len);
        const kind = type >> 4;
        if (kind === 2) { // CONNACK
          if (body[1] === 0) {
            this.connected = true;
            this.ping = setInterval(() => { try { this.ws.send(new Uint8Array([0xC0, 0])); } catch (_) {} }, 30000);
            onConnack();
          } else this.ws.close();
        } else if (kind === 3) { // PUBLISH
          const qos = (type >> 1) & 3; const tl = (body[0] << 8) | body[1];
          const topic = td.decode(body.slice(2, 2 + tl)); let p = 2 + tl; if (qos > 0) p += 2;
          this.emit('message', topic, body.slice(p));
        }
      }
    }
    subscribe(topic) {
      const id = this.pid++ & 0xffff || 1;
      this.ws.send(packet(0x82, [id >> 8, id & 255, ...str(topic), 0]));
    }
    publish(topic, payload, retain = false) {
      if (!this.connected) return false;
      const t = str(topic); const body = new Uint8Array(t.length + payload.length); body.set(t); body.set(payload, t.length);
      this.ws.send(packet(retain ? 0x31 : 0x30, body)); return true;
    }
    close() { try { this.connected = false; clearInterval(this.ping); this.ws.send(new Uint8Array([0xE0, 0])); this.ws.close(); } catch (_) {} }
  }

  // --- cifrado ---
  const b64u = {
    enc: (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0))
  };
  async function importKey(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  async function seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  async function open(key, u8) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12));
    return JSON.parse(td.decode(pt));
  }
  function randomId(n) { return b64u.enc(crypto.getRandomValues(new Uint8Array(n))); }

  g.MqttLite = { BROKERS, Client, importKey, seal, open, b64u, randomId };
})(typeof self !== 'undefined' ? self : this);
