(function () {
  const ROOM_KEY = 'zf_player_room';
  const NAME_KEY = 'zf_player_name';

  const RESTRICCIONES = [
    'Límite de tiempo: 5 minutos',
    'Escoge el tema que debe estudiar el otro grupo en esta ronda',
    'Un compañero no puede ver',
    'Un compañero no puede hablar',
    'Límite de tiempo: 10 minutos',
    'Tutti frutti: deben resolver el simulacro con temas aleatorios'
  ];

  const RESTRICCIONES_CON_OBJETIVO = ['Un compañero no puede ver', 'Un compañero no puede hablar'];
  const RESTRICCIONES_CON_TEMA = ['Escoge el tema que debe estudiar el otro grupo en esta ronda'];

  let codigoSala = localStorage.getItem(ROOM_KEY) || null;
  let miNombre = localStorage.getItem(NAME_KEY) || null;
  let miEquipoId = null;
  let pollHandle = null;
  let timerAutoCleared = false;
  let consolaGirando = false;
  let ultimaRestriccionMostrada = '';
  let beamAbierto = false;
  let ultimoEstado = null;
  let pendienteObjetivo = null;
  let pendienteTema = null;

  const el = (id) => document.getElementById(id);

  function renderEtapasBoxes(numEtapas, historial, equipoId) {
    const porEtapa = {};
    (historial || []).forEach((h) => { porEtapa[h.etapa] = h.ganador; });
    let html = '<div class="etapas-row">';
    for (let i = 1; i <= numEtapas; i++) {
      let clase = '';
      if (Object.prototype.hasOwnProperty.call(porEtapa, i)) {
        const ganador = porEtapa[i];
        clase = ganador === null ? 'empate' : ganador === equipoId ? 'ganada' : 'perdida';
      }
      html += `<div class="etapa-box ${clase}">${i}</div>`;
    }
    html += '</div>';
    return html;
  }

  function fmtMMSS(totalSeconds) {
    totalSeconds = Math.max(0, Math.round(totalSeconds));
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  async function unirse() {
    el('joinError').textContent = '';
    const nombre = el('nombreInput').value.trim();
    const codigo = el('codigoInput').value.trim().toUpperCase();
    if (!nombre) return (el('joinError').textContent = 'Escribe tu nombre.');
    if (!codigo) return (el('joinError').textContent = 'Escribe el código de sala.');

    try {
      const res = await ZonaFlowAPI.joinPlayer(codigo, nombre);
      if (!res.ok) throw new Error(res.error || 'No se pudo abordar la nave');
      codigoSala = codigo;
      miNombre = nombre;
      miEquipoId = res.equipo_id || null;
      localStorage.setItem(ROOM_KEY, codigoSala);
      localStorage.setItem(NAME_KEY, miNombre);
      el('joinPanel').style.display = 'none';
      iniciarPolling();
    } catch (err) {
      el('joinError').textContent = err.message;
    }
  }

  async function terminarRonda() {
    el('rondaError').textContent = '';
    const puntaje = Number(el('puntajeInput').value);
    if (el('puntajeInput').value === '' || isNaN(puntaje) || puntaje < 0) {
      el('rondaError').textContent = 'Ingresa un puntaje válido.';
      return;
    }
    try {
      const res = await ZonaFlowAPI.submitRound(codigoSala, miEquipoId, puntaje);
      if (!res.ok) throw new Error(res.error || 'No se pudo enviar la ronda');
      refrescar();
    } catch (err) {
      el('rondaError').textContent = err.message;
    }
  }

  function abrirSelectorObjetivo(equipoRivalId, restriccion) {
    pendienteObjetivo = { equipoId: equipoRivalId, restriccion };
    el('targetRestrictionText').textContent = `"${restriccion}"`;
    const crew = ((ultimoEstado && ultimoEstado.jugadores) || []).filter((j) => j.equipo_id === equipoRivalId);
    const list = el('targetList');

    if (crew.length === 0) {
      list.innerHTML = `
        <p class="small">No hay tripulantes registrados en la otra nave — se enviará sin elegir a nadie.</p>
        <button class="btn-primary" id="btnSinObjetivo">Continuar</button>`;
      el('targetOverlay').style.display = 'flex';
      document.getElementById('btnSinObjetivo').addEventListener('click', () => {
        cerrarSelectorObjetivo();
        mostrarEnvioConfirmado(restriccion, null);
      });
      return;
    }

    list.innerHTML = crew.map((j) => `<button class="btn-gold" data-nombre="${j.nombre}">${j.nombre}</button>`).join('');
    el('targetOverlay').style.display = 'flex';
  }

  function cerrarSelectorObjetivo() {
    el('targetOverlay').style.display = 'none';
    pendienteObjetivo = null;
  }

  async function elegirObjetivo(nombre) {
    if (!pendienteObjetivo) return;
    const { equipoId, restriccion } = pendienteObjetivo;
    try {
      await ZonaFlowAPI.setRestrictionTarget(codigoSala, equipoId, nombre);
    } catch (err) {
      console.error(err);
    }
    cerrarSelectorObjetivo();
    mostrarEnvioConfirmado(restriccion, nombre);
  }

  function abrirSelectorTema(equipoRivalId, restriccion) {
    pendienteTema = { equipoId: equipoRivalId, restriccion };
    el('topicInput').value = '';
    el('topicError').textContent = '';
    el('topicOverlay').style.display = 'flex';
    setTimeout(() => el('topicInput').focus(), 50);
  }

  function cerrarSelectorTema() {
    el('topicOverlay').style.display = 'none';
    pendienteTema = null;
  }

  async function enviarTema() {
    if (!pendienteTema) return;
    const tema = el('topicInput').value.trim();
    if (!tema) {
      el('topicError').textContent = 'Escribe el tema antes de enviarlo.';
      return;
    }
    const { equipoId, restriccion } = pendienteTema;
    try {
      const res = await ZonaFlowAPI.setRestrictionTopic(codigoSala, equipoId, tema);
      if (!res.ok) {
        el('topicError').textContent = res.error;
        return;
      }
      cerrarSelectorTema();
      mostrarEnvioConfirmado(restriccion, null, tema);
    } catch (err) {
      el('topicError').textContent = err.message;
    }
  }

  function mostrarEnvioConfirmado(restriccion, nombreObjetivo, tema) {
    el('consoleText').textContent = 'LISTO PARA TRANSMITIR';
    el('ruletaResultado').textContent = 'Enviada a la otra nave hace un momento.';
    let texto = `Le mandaste esta restricción a la otra nave:\n"${restriccion}"`;
    if (nombreObjetivo) texto = `Le mandaste esta restricción a la otra nave (aplica a ${nombreObjetivo}):\n"${restriccion}"`;
    if (tema) texto += `\n\nTema asignado: "${tema}"`;
    mostrarBeam({ kicker: '📡 Transmisión enviada', texto, alerta: false });
  }

  function mostrarBeam({ kicker, texto, alerta }) {
    beamAbierto = true;
    el('beamKicker').textContent = kicker;
    el('beamText').textContent = texto;
    el('beamScreen').classList.toggle('alert', !!alerta);
    el('beamOverlay').style.display = 'flex';
  }

  function cerrarBeam() {
    beamAbierto = false;
    el('beamOverlay').style.display = 'none';
  }

  async function girarRuleta() {
    if (consolaGirando) return;
    consolaGirando = true;
    el('btnGirar').disabled = true;
    el('ruletaResultado').textContent = '';
    el('consoleScreen').classList.add('spinning');

    const cicloVisual = setInterval(() => {
      const r = RESTRICCIONES[Math.floor(Math.random() * RESTRICCIONES.length)];
      el('consoleText').textContent = r.toUpperCase();
    }, 90);

    try {
      const [res] = await Promise.all([
        ZonaFlowAPI.spinWheel(codigoSala, miEquipoId),
        new Promise((resolve) => setTimeout(resolve, 1600))
      ]);
      clearInterval(cicloVisual);
      el('consoleScreen').classList.remove('spinning');
      consolaGirando = false;

      if (!res.ok) {
        el('consoleText').textContent = 'LISTO PARA TRANSMITIR';
        el('ruletaResultado').textContent = res.error;
        el('btnGirar').disabled = false;
        return;
      }

      el('consoleText').textContent = res.restriccion.toUpperCase();

      if (res.requiere_objetivo) {
        abrirSelectorObjetivo(res.equipo_afectado, res.restriccion);
      } else if (res.requiere_tema) {
        abrirSelectorTema(res.equipo_afectado, res.restriccion);
      } else {
        mostrarEnvioConfirmado(res.restriccion, null);
      }
    } catch (err) {
      clearInterval(cicloVisual);
      el('consoleScreen').classList.remove('spinning');
      consolaGirando = false;
      el('consoleText').textContent = 'LISTO PARA TRANSMITIR';
      el('ruletaResultado').textContent = err.message;
      el('btnGirar').disabled = false;
    }
  }

  function detectarRestriccionEntrante(mio) {
    const actual = mio.restriccion_texto || '';
    if (!actual) {
      // se limpió la restricción: permite que una futura igual vuelva a disparar el aviso
      if (!beamAbierto) ultimaRestriccionMostrada = '';
      return;
    }
    // Si esta restricción necesita un tripulante objetivo o un tema, esperamos
    // a que el equipo rival lo defina antes de mostrar el aviso.
    const necesitaObjetivo = RESTRICCIONES_CON_OBJETIVO.indexOf(actual) !== -1;
    const necesitaTema = RESTRICCIONES_CON_TEMA.indexOf(actual) !== -1;
    if (necesitaObjetivo && !mio.restriccion_jugador_objetivo) return;
    if (necesitaTema && !mio.restriccion_tema) return;

    if (actual !== ultimaRestriccionMostrada) {
      ultimaRestriccionMostrada = actual;
      const origenTxt = mio.restriccion_origen === 'A' ? 'Nave Alfa' : 'Nave Beta';
      let texto = `${origenTxt} les envió esta restricción:\n"${actual}"`;
      if (mio.restriccion_jugador_objetivo) {
        const soyYo = mio.restriccion_jugador_objetivo.toLowerCase() === (miNombre || '').toLowerCase();
        texto += `\n\nAplica a: ${mio.restriccion_jugador_objetivo}${soyYo ? ' — ¡eres tú! 🎯' : ''}`;
      }
      if (mio.restriccion_tema) {
        texto += `\n\nDeben resolver su simulacro sobre:\n"${mio.restriccion_tema}"`;
      }
      mostrarBeam({ kicker: '🚨 Restricción recibida', texto, alerta: true });
    }
  }

  function renderRestriccion(mio) {
    const panel = el('restriccionPanel');
    if (!mio.restriccion_texto) {
      panel.style.display = 'none';
      timerAutoCleared = false;
      return;
    }
    panel.style.display = '';
    el('restriccionOrigen').textContent = `⚠ Restricción recibida de ${mio.restriccion_origen === 'A' ? 'Nave Alfa' : 'Nave Beta'}`;
    let textoCompleto = mio.restriccion_texto;
    if (mio.restriccion_jugador_objetivo) {
      const soyYo = mio.restriccion_jugador_objetivo.toLowerCase() === (miNombre || '').toLowerCase();
      textoCompleto += ` — Aplica a: ${mio.restriccion_jugador_objetivo}${soyYo ? ' (🎯 ¡eres tú!)' : ''}`;
    }
    if (mio.restriccion_tema) {
      textoCompleto += ` — Tema del simulacro: "${mio.restriccion_tema}"`;
    } else if (RESTRICCIONES_CON_TEMA.indexOf(mio.restriccion_texto) !== -1) {
      textoCompleto += ' — Esperando a que la otra nave elija el tema…';
    }
    el('restriccionTexto').textContent = textoCompleto;

    const zone = el('restriccionTimerZone');
    if (mio.restriccion_minutos) {
      if (mio.timer_activo) {
        const restante = (new Date(mio.timer_fin_ts).getTime() - Date.now()) / 1000;
        if (restante <= 0 && !timerAutoCleared) {
          timerAutoCleared = true;
          ZonaFlowAPI.clearRestriction(codigoSala, miEquipoId).then(refrescar);
        }
        zone.innerHTML = `<div class="timer" data-fin="${mio.timer_fin_ts}">${fmtMMSS(restante)}</div>`;
      } else {
        zone.innerHTML = `<span class="small">Esperando a que la torre de control active el cronómetro (${mio.restriccion_minutos} min).</span>`;
      }
    } else {
      zone.innerHTML = `<button class="btn-gold" id="btnOkRestriccion">✓ Ya la cumplimos</button>`;
      const btn = document.getElementById('btnOkRestriccion');
      if (btn) btn.addEventListener('click', () => ZonaFlowAPI.clearRestriction(codigoSala, miEquipoId).then(refrescar));
    }
  }

  function renderResultadoRonda(mio, rival) {
    const panel = el('resultadoPanel');
    if (mio.puntaje_ingresado === null || rival.puntaje_ingresado === null) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = '';
    const bonoVelMio = mio.tiempo_ronda_seg < rival.tiempo_ronda_seg ? 0.5 : 0;
    // Si el puntaje queda empatado, ambos equipos reciben el punto.
    const bonoPtsMio = mio.puntaje_ingresado >= rival.puntaje_ingresado ? 1 : 0;
    const bonoVelRival = rival.tiempo_ronda_seg < mio.tiempo_ronda_seg ? 0.5 : 0;
    const bonoPtsRival = rival.puntaje_ingresado >= mio.puntaje_ingresado ? 1 : 0;
    const totalMio = bonoVelMio + bonoPtsMio;
    const totalRival = bonoVelRival + bonoPtsRival;
    // El veredicto de la etapa (quién se la lleva) se decide solo por puntaje.
    let veredicto;
    if (mio.puntaje_ingresado > rival.puntaje_ingresado) veredicto = '🏆 ¡Ganaron esta etapa!';
    else if (rival.puntaje_ingresado > mio.puntaje_ingresado) veredicto = 'La otra nave ganó esta etapa.';
    else veredicto = '🟨 Empate en puntaje — ambos ganan el punto de esta etapa.';

    panel.innerHTML = `
      <h3>Resultado de la etapa</h3>
      <p style="margin-top:6px;">${veredicto}</p>
      <div class="row" style="gap:40px; margin-top:6px;">
        <div>
          <div class="small">Ustedes</div>
          <div>Puntaje: ${mio.puntaje_ingresado} · Tiempo: ${fmtMMSS(mio.tiempo_ronda_seg)}</div>
          <div class="small">+${totalMio} pts (velocidad ${bonoVelMio}, puntaje ${bonoPtsMio})</div>
        </div>
        <div>
          <div class="small">Rival</div>
          <div>Puntaje: ${rival.puntaje_ingresado} · Tiempo: ${fmtMMSS(rival.tiempo_ronda_seg)}</div>
          <div class="small">+${totalRival} pts (velocidad ${bonoVelRival}, puntaje ${bonoPtsRival})</div>
        </div>
      </div>`;
  }

  function renderFinal(state, mio, rival) {
    let veredicto;
    if (mio.etapas_ganadas > rival.etapas_ganadas) veredicto = '🏆 ¡Su tripulación ganó la misión!';
    else if (rival.etapas_ganadas > mio.etapas_ganadas) veredicto = 'La otra tripulación ganó la misión.';
    else if (mio.puntos_totales > rival.puntos_totales) veredicto = '🏆 ¡Ganaron por puntos!';
    else if (rival.puntos_totales > mio.puntos_totales) veredicto = 'Perdieron por puntos.';
    else veredicto = 'Misión empatada.';

    el('finalPanel').style.display = '';
    el('finalPanel').innerHTML = `
      <h2>🏁 Misión completada</h2>
      <p style="margin-top:8px;">${veredicto}</p>
      <div class="row" style="gap:40px; margin-top:6px;">
        <div><div class="small">${mio.nombre_equipo} (ustedes)</div><div class="score-big">${mio.puntos_totales} pts · ${mio.etapas_ganadas} etapas</div></div>
        <div><div class="small">${rival.nombre_equipo}</div><div class="score-big">${rival.puntos_totales} pts · ${rival.etapas_ganadas} etapas</div></div>
      </div>`;
  }

  function render(state) {
    ultimoEstado = state;
    // ¿Ya nos asignaron equipo?
    const yo = state.jugadores.find((j) => j.nombre.toLowerCase() === (miNombre || '').toLowerCase());
    miEquipoId = yo ? yo.equipo_id : miEquipoId;

    if (!miEquipoId) {
      el('waitPanel').style.display = '';
      el('teamPanel').style.display = 'none';
      el('waitWho').textContent = `Sala ${state.codigo_sala} · ${state.jugadores.length} tripulante(s) conectados`;
      return;
    }

    el('waitPanel').style.display = 'none';
    el('teamPanel').style.display = '';

    const mio = state.equipos.find((e) => e.equipo_id === miEquipoId);
    const rival = state.equipos.find((e) => e.equipo_id !== miEquipoId);
    if (!mio || !rival) return;

    document.documentElement.style.setProperty('--my-team-color', miEquipoId === 'A' ? 'var(--team-a)' : 'var(--team-b)');
    el('teamHeaderCard').style.setProperty('--team-color', miEquipoId === 'A' ? 'var(--team-a)' : 'var(--team-b)');
    el('teamHeaderCard').style.setProperty('--team-glow', miEquipoId === 'A' ? 'var(--team-a-glow)' : 'var(--team-b-glow)');

    el('nombreEquipoView').textContent = mio.nombre_equipo;
    el('estadoPill').textContent = state.estado_etapa;
    el('puntosTotales').textContent = mio.puntos_totales;
    el('etapasGanadas').textContent = mio.etapas_ganadas;
    el('etapaLabel').textContent = `Etapa ${state.etapa_actual} / ${state.num_etapas}`;
    el('etapasBoxes').innerHTML = renderEtapasBoxes(state.num_etapas, state.historial_etapas, miEquipoId);

    renderRestriccion(mio);
    detectarRestriccionEntrante(mio);

    const juegoTerminado = state.estado_etapa === 'juego_terminado';
    const enCurso = state.estado_etapa === 'en_curso';
    const enLobby = state.estado_etapa === 'lobby';

    el('esperandoEtapaPanel').style.display = enLobby ? '' : 'none';
    el('rondaPanel').style.display = enCurso && !mio.ronda_terminada ? '' : 'none';
    el('esperandoRivalPanel').style.display = enCurso && mio.ronda_terminada ? '' : 'none';

    if (enCurso && !mio.ronda_terminada && mio.inicio_ronda_ts) {
      const transcurrido = (Date.now() - new Date(mio.inicio_ronda_ts).getTime()) / 1000;
      el('cronometro').textContent = fmtMMSS(transcurrido);
    }

    renderResultadoRonda(mio, rival);

    el('btnGirar').disabled = mio.ruleta_usada_etapa || juegoTerminado || consolaGirando;
    if (!consolaGirando) {
      el('btnGirar').textContent = mio.ruleta_usada_etapa ? 'Ya transmitiste esta etapa' : '📡 Activar consola';
    }
    el('ruletaPanel').style.display = juegoTerminado ? 'none' : '';

    if (juegoTerminado) {
      renderFinal(state, mio, rival);
    } else {
      el('finalPanel').style.display = 'none';
    }
  }

  async function refrescar() {
    if (!codigoSala) return;
    try {
      const state = await ZonaFlowAPI.getState(codigoSala);
      if (state.ok) render(state);
    } catch (err) {
      console.error(err);
    }
  }

  function iniciarPolling() {
    refrescar();
    if (pollHandle) clearInterval(pollHandle);
    pollHandle = setInterval(refrescar, 2000);
  }

  el('btnUnirse').addEventListener('click', unirse);
  el('btnTerminarRonda').addEventListener('click', terminarRonda);
  el('btnGirar').addEventListener('click', girarRuleta);
  el('btnCerrarBeam').addEventListener('click', cerrarBeam);
  el('targetList').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-nombre]');
    if (btn) elegirObjetivo(btn.dataset.nombre);
  });
  el('btnEnviarTema').addEventListener('click', enviarTema);
  el('topicInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') enviarTema();
  });

  // Tick local cada segundo para cronómetros visuales
  setInterval(() => {
    document.querySelectorAll('.timer[data-fin]').forEach((elTimer) => {
      const fin = new Date(elTimer.dataset.fin).getTime();
      elTimer.textContent = fmtMMSS((fin - Date.now()) / 1000);
    });
  }, 1000);

  // Retomar sesión guardada
  if (codigoSala && miNombre) {
    el('joinPanel').style.display = 'none';
    ZonaFlowAPI.joinPlayer(codigoSala, miNombre).finally(iniciarPolling);
  }
})();
