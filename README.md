# Zona de Flow 🚀

Juego de simulacros por equipos con temática de nave espacial, pensado para sesiones de preparación al examen de admisión a residencia médica. Dos naves (equipos) compiten etapa por etapa: entregan su puntaje del simulacro, el sistema compara quién fue más rápido y quién sacó más puntaje, y cada equipo puede girar una ruleta que le manda una restricción a la nave rival.

- **Torre de control (admin)**: crea la sala, reparte a los tripulantes en dos equipos, abre cada etapa, ve el marcador y activa los cronómetros de penalización.
- **Tripulante (jugador)**: se une con su nombre y el código de sala; una vez asignado a un equipo, ve la misma pantalla compartida que sus compañeros de nave (puntaje, etapas ganadas, ruleta, restricción recibida).

Las preguntas y respuestas de los simulacros se resuelven en la plataforma externa de la empresa — aquí solo se registra el puntaje final y el tiempo de cada equipo.

## Cómo funciona por dentro

```
GitHub Pages (este repo)  →  fetch()  →  Google Apps Script (Web App)  →  Google Sheets
     index / admin / jugador                     Code.gs                  datos del juego
```

No hay base de datos propia: todo el estado vive en una Google Sheet, y un script de Apps Script publicado como "aplicación web" sirve de API intermedia.

## Puesta en marcha (dos pasos, una sola vez)

1. **Backend**: sigue [`/apps-script/README.md`](./apps-script/README.md) para pegar `Code.gs` en la hoja de cálculo y publicarlo como aplicación web. Al final tendrás una URL que termina en `/exec`.
2. **Front-end**: pega esa URL en [`/assets/config.js`](./assets/config.js) (campo `API_URL`), sube el cambio al repositorio, y activa GitHub Pages en **Settings → Pages → Branch: main → /(root)**.

Listo — comparte el enlace de GitHub Pages con el grupo: la torre de control entra por `admin.html` y los tripulantes por `jugador.html` (o por `index.html` para elegir).

## Estructura del repositorio

```
index.html            — pantalla de selección (torre de control / tripulante)
admin.html            — panel de la torre de control
jugador.html          — pantalla del tripulante / equipo
assets/
  style.css           — tema visual (nave espacial)
  config.js           — AQUÍ se pega la URL del backend
  api.js              — cliente que habla con el backend
  admin.js            — lógica de la torre de control
  jugador.js          — lógica del tripulante / equipo
apps-script/
  Code.gs             — backend (se pega en Apps Script, no se ejecuta aquí)
  README.md           — pasos de despliegue del backend
```

## Reglas del juego, en corto

- Cada etapa: ambos equipos resuelven un simulacro en la plataforma externa, y cuando terminan ingresan su puntaje en su pantalla y presionan **Terminar ronda**.
- El sistema mide el tiempo que tardó cada equipo desde que empezó la etapa.
- Quien resolvió **más rápido** gana +0.5 puntos. Quien sacó **mayor puntaje** gana +1 punto. El equipo con más puntos en la ronda se lleva la etapa.
- Cada equipo puede girar su ruleta **una vez por etapa** para mandarle una restricción al equipo rival: límite de tiempo (5 o 10 min), elegir el tema que debe estudiar el rival, que un compañero no pueda ver o no pueda hablar, o "tutti frutti" (temas aleatorios).
- Si la restricción es de tiempo, la torre de control debe presionar el botón para activar el cronómetro de esa penalización.
