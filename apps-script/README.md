# Backend — Apps Script + Google Sheets

Este backend guarda todo el estado del juego en esta hoja de cálculo:

👉 **Google Sheet**: https://docs.google.com/spreadsheets/d/1oVJfn5ekYD8QcL7n7F-eR_n3aguIfc1a11vtZAFnUk0/edit

Tiene 5 pestañas ya preparadas: `Salas`, `Equipos`, `Jugadores`, `Historial_Rondas`, `Historial_Restricciones`. No hay que tocarlas a mano, el script las lee y escribe solo.

## Cómo desplegar el backend (una sola vez)

1. Abre la hoja de cálculo del enlace de arriba.
2. Ve a **Extensiones → Apps Script**.
3. Borra el contenido del archivo `Código.gs` que aparece por defecto y pega **todo** el contenido de [`Code.gs`](./Code.gs) de este repositorio.
4. Guarda (ícono de disquete o `Ctrl/Cmd + S`).
5. Arriba a la derecha, haz clic en **Implementar → Nueva implementación**.
6. En "Seleccionar tipo", elige el ícono de engranaje y selecciona **Aplicación web**.
7. Configura:
   - **Ejecutar como**: Yo (tu cuenta)
   - **Quién tiene acceso**: Cualquier usuario
8. Haz clic en **Implementar**. Google te pedirá autorizar permisos la primera vez — acepta (verás una advertencia de "app no verificada", es normal porque es tu propio script; dale en "Avanzado" → "Ir a... (no seguro)").
9. Copia la **URL de la aplicación web** que te entrega (termina en `/exec`).
10. Pega esa URL en el archivo [`/assets/config.js`](../assets/config.js) del repositorio, en el campo `API_URL`.

## Si necesitas volver a desplegar (cambios al script)

Cuando edites `Code.gs` más adelante, no te servirá con guardar: debes ir a **Implementar → Administrar implementaciones**, elegir la implementación activa, y usar el ícono de lápiz para subir una **Nueva versión**. Así la URL `/exec` se mantiene igual y no hay que volver a tocar `config.js`.

## Notas técnicas

- El front-end llama a este backend con `fetch`: `GET` para leer el estado (`?action=getState&codigo_sala=XXXX`) y `POST` con `Content-Type: text/plain` para todas las acciones que escriben. Esto evita el preflight CORS que Apps Script no puede responder — no cambies el `Content-Type` del lado del front-end o dejará de funcionar.
- Todo el estado se recalcula desde la hoja en cada llamada; no hay caché ni base de datos adicional.
- Las preguntas y respuestas de los simulacros NO se manejan aquí — eso ocurre en la plataforma externa de la empresa. Este sistema solo registra el puntaje final que cada equipo obtuvo y el tiempo que tardó.
