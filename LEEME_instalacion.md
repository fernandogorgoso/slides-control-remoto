# Control remoto móvil para Google Slides

Extensión de Chrome (PC) + página web para el teléfono (sin instalar apps).
En el teléfono: **Siguiente / Anterior**, **ir a lámina N** (toca el número), **temporizador** (toca el reloj para iniciar/pausar; ⏱ para fijar duración objetivo con aviso amarillo al 80 % y rojo al pasarse) y **notas del orador** con **A− / A+**. La pantalla del teléfono se mantiene encendida mientras la página esté abierta.

Probado el 8 dic 2026 contra la presentación de 35 láminas (lectura de lámina actual y notas, siguiente/anterior, salto directo a lámina, relé cifrado ida y vuelta).

## 1 · Publicar la página del teléfono (una sola vez, ~3 min)
El teléfono necesita abrir una página web por https. Usa GitHub Pages:

1. En GitHub crea un repositorio **público** llamado exactamente `slides-control-remoto`.
2. *Add file → Upload files* y sube los 3 archivos de la carpeta `telefono/` (`index.html`, `mqtt-lite.js`, `.nojekyll` si tu sistema lo muestra; es opcional). Commit.
3. *Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save*.
4. En 1–2 min queda en `https://fernandogorgoso.github.io/slides-control-remoto/` (ya es la URL por defecto de la extensión).
   Si usas otro nombre u otro hosting, pega la URL en la ventana del QR → *Avanzado → URL de la página del teléfono → Guardar*.

La página no contiene datos tuyos: las notas viajan cifradas (AES‑GCM) y la llave sólo va en el QR, después del `#`, que el navegador nunca envía a ningún servidor.

## 2 · Instalar la extensión en Chrome
1. Descomprime `extension.zip` (o usa la carpeta `extension/`).
2. Abre `chrome://extensions`, activa **Modo de desarrollador** (arriba a la derecha).
3. **Cargar descomprimida** → elige la carpeta `extension`.
4. Fija el icono (rompecabezas → chincheta).

## 3 · Usarla en la presentación
1. Abre tu presentación en Google Slides (debes ver las notas del orador abajo; si no, *Ver → Mostrar notas del orador*).
2. Pulsa el icono de la extensión → se abre una ventanita con el **QR** y tres indicadores (relé, Slides, teléfono).
3. Escanea el QR con la cámara del teléfono → se abre la página de control.
4. Pulsa **Presentación** en Slides (o “▶ Iniciar presentación” en el teléfono; para pantalla completa pulsa el botón de Slides en la PC).
5. **Deja abierta la ventanita del QR** (puedes minimizarla). Si la cierras, el teléfono deja de controlar.

### Notas de uso
- *Siguiente* se comporta como un clicker: si una lámina tiene animaciones pendientes, el primer toque las completa. **Mantén presionado *Siguiente* 0.6 s** para saltar directo a la siguiente lámina.
- El temporizador arranca solo con el primer *Siguiente* y sobrevive si recargas la página del teléfono.
- Funciona con el teléfono en datos móviles o en otra Wi‑Fi: el relé es un servidor MQTT público (test.mosquitto.org y EMQX como respaldo). Necesitas internet en ambos.
- Usa la presentación en la misma pestaña donde pulsaste el icono. La “Vista del presentador” de Slides también funciona (la pestaña principal sigue siendo la que se controla).
- “Nuevo QR” genera una sesión nueva (otra llave); el QR anterior deja de servir.

## Archivos
- `extension/` · manifest MV3, `content.js` (lee lámina/notas y navega en Slides), `control.html/js` (QR + relé), `lib/mqtt-lite.js` (cliente MQTT/WebSocket + cifrado), `lib/qrcode.js` (qrcode-generator 1.4.4, Kazuhiko Arase, MIT).
- `telefono/` · `index.html` + `mqtt-lite.js` (página del teléfono).

## Limitaciones conocidas
- Depende del DOM de Google Slides (clases `punch-viewer-*`, `#speakernotes`); si Google lo cambia, habría que ajustar `content.js`.
- En modo edición (sin presentar) el número de lámina es aproximado; el control completo es durante la presentación.
