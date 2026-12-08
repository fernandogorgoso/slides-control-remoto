/* content.js — corre dentro de Google Slides (docs.google.com/presentation/...).
   Lee lámina actual + notas del orador del DOM y ejecuta comandos de navegación. */
(() => {
  'use strict';
  const presId = (location.pathname.match(/\/presentation\/d\/([^/]+)/) || [])[1];

  function presentIframe() {
    const f = document.querySelector('iframe.punch-present-iframe');
    if (!f) return null;
    const r = f.getBoundingClientRect();
    if (r.width < 50 || r.height < 50 || getComputedStyle(f).display === 'none' || getComputedStyle(f).visibility === 'hidden') return null;
    try { const d = f.contentDocument; if (d && d.querySelector('.punch-viewer-navbar-page')) return f; } catch (_) {}
    return null;
  }

  function fire(el, win) {
    if (!el) return false;
    win = win || window;
    const r = el.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: win, clientX: r.x + Math.min(10, r.width / 2), clientY: r.y + Math.min(5, r.height / 2), button: 0 };
    for (const t of ['pointerover', 'mouseover', 'pointerenter', 'mouseenter', 'pointermove', 'mousemove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
      el.dispatchEvent(t.startsWith('pointer') ? new win.PointerEvent(t, opt) : new win.MouseEvent(t, opt));
    return true;
  }

  function currentSlideId() {
    const m = location.href.match(/slide=id\.([^&#]+)/);
    return m ? m[1] : null;
  }

  function readNotes() {
    const sn = document.querySelector('#speakernotes');
    if (!sn) return '';
    const paras = [...sn.querySelectorAll('g[id*="-paragraph-"]')];
    if (paras.length) {
      return paras.map(p => [...p.querySelectorAll('text')].map(t => t.textContent).join(' ')
        .replace(/\s+([,.;:)\]!?…])/g, '$1').replace(/([(\[¿¡])\s+/g, '$1')).join('\n').trim();
    }
    return (sn.innerText || '').replace(/\n+/g, ' ').trim();
  }

  function filmstripIndex(id) {
    const thumbs = [...document.querySelectorAll('.punch-filmstrip-thumbnail')];
    const g = thumbs.find(t => t.getAttribute('data-slide-page-id') === id);
    if (!g) return null;
    const m = (g.getAttribute('transform') || '').match(/translate\(\s*[-\d.]+[ ,]+([-\d.]+)/);
    if (!m || thumbs.length < 2) return null;
    const ys = thumbs.map(t => +((t.getAttribute('transform') || '').match(/translate\(\s*[-\d.]+[ ,]+([-\d.]+)/) || [0, 0])[1]).sort((a, b) => a - b);
    const step = ys[1] - ys[0];
    return step > 0 ? Math.round((+m[1] - ys[0]) / step) + 1 : null;
  }

  function getState() {
    const f = presentIframe();
    const slideId = currentSlideId();
    let idx = null, total = null;
    if (f) {
      const d = f.contentDocument;
      idx = parseInt(d.querySelector('.punch-viewer-navbar-page')?.textContent, 10) || null;
      const a = d.querySelector('.punch-viewer-svgpage-a11yelement')?.getAttribute('aria-label') || '';
      const m = a.match(/(\d+)\D+(\d+)/); if (m) total = +m[2];
    } else {
      idx = filmstripIndex(slideId);
    }
    if (!total) total = parseInt(sessionStorage.getItem('gsr_total') || '', 10) || null;
    else sessionStorage.setItem('gsr_total', total);
    return {
      presId, title: document.title.replace(/ - (Presentaciones de Google|Google Slides)$/, ''),
      presenting: !!f, idx, total, slideId, notes: readNotes()
    };
  }

  function nav(dir) {
    const f = presentIframe();
    if (f) {
      const d = f.contentDocument;
      return fire(d.querySelector(dir > 0 ? '.punch-viewer-navbar-next' : '.punch-viewer-navbar-prev'), d.defaultView);
    }
    // Modo editor: seleccionar la miniatura vecina en la tira de láminas
    const id = currentSlideId();
    const thumbs = [...document.querySelectorAll('.punch-filmstrip-thumbnail')];
    const i = thumbs.findIndex(t => t.getAttribute('data-slide-page-id') === id);
    const target = thumbs[i + dir];
    if (target) return fire(target.querySelector('rect') || target);
    return false;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Salto directo con el menú de número de lámina de la barra de presentación ("Diapositiva N")
  async function gotoViaMenu(n) {
    const f = presentIframe(); if (!f) return false;
    const d = f.contentDocument;
    fire(d.querySelector('.punch-viewer-navbar-page'), d.defaultView);
    await sleep(350);
    const items = [...d.querySelectorAll('.goog-menuitem')].filter(e => e.offsetParent);
    const it = items.find(e => +((e.textContent.match(/(\d+)/) || [])[1]) === n) || items[n - 1];
    if (!it) { d.body.dispatchEvent(new d.defaultView.MouseEvent('mousedown', { bubbles: true })); return false; }
    fire(it, d.defaultView);
    await sleep(500);
    return getState().idx === n;
  }

  async function gotoSlide(n) {
    if (!n || n < 1) return false;
    if (getState().idx === n) return true;
    try { if (await gotoViaMenu(n)) return true; } catch (_) {}
    // Respaldo: avanzar/retroceder paso a paso esperando a que cambie el número
    for (let guard = 0; guard < 150; guard++) {
      const s = getState();
      if (!s.idx || s.idx === n) return s.idx === n;
      if (!nav(n > s.idx ? 1 : -1)) return false;
      for (let w = 0; w < 10 && getState().idx === s.idx; w++) await sleep(80);
    }
    return false;
  }

  function startPresentation() {
    if (presentIframe()) return true;
    return fire(document.querySelector('#punch-start-presentation-left'));
  }

  let last = '';
  function push() {
    const s = getState(); const k = JSON.stringify(s);
    if (k !== last) { last = k; try { chrome.runtime.sendMessage({ type: 'gsr-state', state: s }).catch(() => {}); } catch (_) {} }
  }
  setInterval(push, 400);

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || msg.type !== 'gsr-cmd') return;
    (async () => {
      let ok = true;
      switch (msg.c) {
        case 'next': ok = nav(1); break;
        case 'prev': ok = nav(-1); break;
        case 'goto': ok = await gotoSlide(+msg.n); break;
        case 'skip': { const i = getState().idx; ok = i ? await gotoSlide(i + 1) : nav(1); break; }
        case 'start': ok = startPresentation(); break;
        case 'state': break;
      }
      setTimeout(() => { last = ''; push(); }, 250);
      reply({ ok, state: getState() });
    })();
    return true;
  });
})();
