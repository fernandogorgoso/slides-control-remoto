// Al pulsar el icono de la extensión en una pestaña de Google Slides, abre la ventana de control (QR).
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !/^https:\/\/docs\.google\.com\/presentation\//.test(tab.url || '')) {
    await chrome.windows.create({ url: chrome.runtime.getURL('control.html?err=noslides'), type: 'popup', width: 380, height: 560 });
    return;
  }
  // Inyecta el content script si la pestaña se abrió antes de instalar la extensión
  try { await chrome.tabs.sendMessage(tab.id, { type: 'gsr-cmd', c: 'state' }); }
  catch (_) { try { await chrome.scripting?.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); } catch (e) {} }
  const { gsrWin } = await chrome.storage.session.get('gsrWin');
  if (gsrWin) { try { await chrome.windows.remove(gsrWin); } catch (_) {} }
  const w = await chrome.windows.create({ url: chrome.runtime.getURL('control.html?tab=' + tab.id), type: 'popup', width: 380, height: 600 });
  await chrome.storage.session.set({ gsrWin: w.id });
});
