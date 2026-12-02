(function () {
  const STORAGE_KEY = 'zf_admin_room';
  let codigoSala = localStorage.getItem(STORAGE_KEY) || null;
  let pollHandle = null;
  let lastState = null;

  const el = (id) => document.getElementById(id);

  function fmtMMSS(totalSeconds) {
    totalSeconds = Math.max(0, Math.round(totalSeconds));
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function teamColorVars(equipoId) {
    return equipoId === 'A'
      ? { '--team-color': 'var(--team-a)', '--team-glow': 'var(--team-a-glow)' }
      : { '--team-color': 'var(--team-b)', '--team-glow': 'var(--team-b-glow)' };
  }

  async function crearSala() {
    el('setupError').textContent = '';
    const numEtapas = Number(el('numEtapas').value) || 5;
    try {
      const res = await ZonaFlowAPI.createRoom(numEtapas);
      if (!res.ok) throw new Error(res.error || 'No se pudo crear la sala');
      codigoSala = res.codigo_sala;
      localStorage.setItem(STORAGE_KEY, codigoSala);
      el('setup').style.display = 'none';
      el('salaActiva').style.display = '';
      iniciarPolling();
    } catch (err) {
      el('setupError').textContent = err.message;
    }
  }

  async function asignarEquipos() {
    el('asignarError').textContent = '';
    try {
      const res = await ZonaFlowAPI.assignTeams(codigoSala);
      if (!res.ok) throw new Error(res.error || 'No se pudo asignar equipos');
      refrescar();
    } catch (err) {
      el('asignarError').textContent = err.message;
    }
  }

  async function iniciarEtapa() {
    el('etapaError').textContent = '';
    try {
      const res = await ZonaFlowAPI.startStage(codigoSala);
      if (!res.ok) throw new Error(res.error || 'No se pudo iniciar la etapa');
      refrescar();
    } catch (err) {
      el('etapaError').textContent = err.message;
    }
  }

  async function reiniciarPartida() {
    if (!confirm('¿Reiniciar toda la partida? Se borran los puntos y etapas ganadas.')) return;
    await ZonaFlowAPI.resetGame(codigoSala);
    refrescar();
  }

  async function iniciarTimer(equipoId) {
    await ZonaFlowAPI.startTimer(codigoSala, equipoId);
    refrescar();
  }

  function renderLobby(state) {
    const container = el('listaJugadores');
    if (state.jugadores.length === 0) {
      container.innerHTML = '<p class="small">Nadie se ha unido todavía — compartan el código de sala.</p>';
      return;
    }
    container.innerHTML = state.jugadores.map((j) => `
      <div class="player-row">
        <span class="player-name">${j.nombre}</span>
        <div class="assign-btns">
          <button class="assign-btn ${j.equipo_id === 'A' ? 'active-a' : ''}" data-nombre="${j.nombre}" data-equipo="A">Nave Alfa</button>
          <button class="assign-btn ${j.equipo_id === 'B' ? 'active-b' : ''}" data-nombre="${j.nombre}" data-equipo="B">Nave Beta</button>
          <button class="assign-btn ${!j.equipo_id ? 'active-none' : ''}" data-nombre="${j.nombre}" data-equipo="">Sin equipo</button>
        </div>
      </div>`).join('');
  }

  async function asignarJugador(nombre, equipoId) {
    el('asignarError').textContent = '';
    try {
      const res = await ZonaFlowAPI.setPlayerTeam(codigoSala, nombre, equipoId);
      if (!res.ok) throw new Error(res.error || 'No se pudo reasignar al tripulante');
      refrescar();
    } catch (err) {
      el('asignarError').textContent = err.message;
    }
  }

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

  function renderEquipoCard(eq, state) {
    const vars = teamColorVars(eq.equipo_id);
    const varsStr = Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');

    let restriccionHtml = '';
    if (eq.restriccion_texto) {
      let timerHtml = '';
      if (eq.restriccion_minutos) {
        if (eq.timer_activo) {
          const restante = (new Date(eq.timer_fin_ts).getTime() - Date.now()) / 1000;
          timerHtml = `<div class="timer" data-fin="${eq.timer_fin_ts}">${fmtMMSS(restante)}</div>`;
        } else {
          timerHtml = `<button data-action="timer" data-equipo="${eq.equipo_id}" class="btn-gold">⏱ Iniciar cronómetro (${eq.restriccion_minutos} min)</button>`;
        }
      }
      const objetivoHtml = eq.restriccion_jugador_objetivo
        ? `<p class="small" style="margin:-4px 0 10px;">🎯 Aplica a: <strong>${eq.restriccion_jugador_objetivo}</strong></p>`
        : '';
      const temaHtml = eq.restriccion_tema
        ? `<p class="small" style="margin:-4px 0 10px;">📚 Tema asignado: <strong>${eq.restriccion_tema}</strong></p>`
        : '';
      restriccionHtml = `
        <div class="restriction-banner" style="margin-top:14px;">
          <strong>⚠ Restricción recibida de ${eq.restriccion_origen === 'A' ? 'Nave Alfa' : 'Nave Beta'}</strong>
          <p style="margin:6px 0 10px;">${eq.restriccion_texto}</p>
          ${objetivoHtml}
          ${temaHtml}
          ${timerHtml}
        </div>`;
    }

    return `
      <div class="team-card" style="${varsStr}">
        <div class="row between">
          <span class="team-name">${eq.nombre_equipo}</span>
          <span class="pill ${eq.ronda_terminada ? 'ok' : ''}">${eq.ronda_terminada ? '✅ ronda enviada' : '…resolviendo'}</span>
        </div>
        <div class="row" style="margin-top:14px; gap:28px;">
          <div>
            <div class="small">Puntos</div>
            <div class="score-big">${eq.puntos_totales}</div>
          </div>
          <div>
            <div class="small">Etapas ganadas</div>
            <div class="score-big">${eq.etapas_ganadas}</div>
          </div>
        </div>
        <div style="margin-top:14px;">
          <div class="small" style="margin-bottom:6px;">Etapas</div>
          ${renderEtapasBoxes(state.num_etapas, state.historial_etapas, eq.equipo_id)}
        </div>
        ${restriccionHtml}
      </div>`;
  }

  function renderFinal(state) {
    const equipos = state.equipos;
    const [a, b] = equipos;
    let ganador = null;
    if (a.etapas_ganadas > b.etapas_ganadas) ganador = a;
    else if (b.etapas_ganadas > a.etapas_ganadas) ganador = b;
    else if (a.puntos_totales > b.puntos_totales) ganador = a;
    else if (b.puntos_totales > a.puntos_totales) ganador = b;

    el('finalPanel').style.display = '';
    el('finalPanel').innerHTML = `
      <h2>🏁 Misión completada</h2>
      <p style="margin-top:8px;">
        ${ganador ? `<strong style="color:var(--gold)">${ganador.nombre_equipo}</strong> regresa con la mejor hoja de ruta.` : 'Empate total — ambas tripulaciones llegaron parejas.'}
      </p>
      <div class="row" style="gap:40px; margin-top:10px;">
        <div><div class="small">${a.nombre_equipo}</div><div class="score-big">${a.puntos_totales} pts · ${a.etapas_ganadas} etapas</div></div>
        <div><div class="small">${b.nombre_equipo}</div><div class="score-big">${b.puntos_totales} pts · ${b.etapas_ganadas} etapas</div></div>
      </div>`;
  }

  function render(state) {
    lastState = state;
    el('codigoSala').textContent = state.codigo_sala;
    el('estadoPill').textContent = state.estado_etapa;
    el('etapaInfo').textContent = `Etapa ${state.etapa_actual} / ${state.num_etapas}`;
    el('numEtapasView').textContent = state.num_etapas;

    renderLobby(state);

    el('controlesEtapa').style.display = '';
    const enCurso = state.estado_etapa === 'en_curso';
    const terminado = state.estado_etapa === 'juego_terminado';
    el('btnIniciarEtapa').disabled = !state.equipos_divididos || enCurso || terminado;
    el('btnIniciarEtapa').textContent = enCurso ? '⏳ Etapa en curso…' : `🚀 Iniciar etapa ${state.etapa_actual + 1}`;

    if (state.equipos_divididos) {
      el('equiposPanel').style.display = '';
      el('equiposPanel').innerHTML = state.equipos.map((eq) => renderEquipoCard(eq, state)).join('');
    }

    if (terminado) {
      renderFinal(state);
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

  // Reloj visual de los temporizadores de penalización (tick local cada seg.)
  setInterval(() => {
    document.querySelectorAll('.timer[data-fin]').forEach((elTimer) => {
      const fin = new Date(elTimer.dataset.fin).getTime();
      const restante = (fin - Date.now()) / 1000;
      elTimer.textContent = fmtMMSS(restante);
    });
  }, 1000);

  document.addEventListener('click', (e) => {
    const btnTimer = e.target.closest('[data-action="timer"]');
    if (btnTimer) iniciarTimer(btnTimer.dataset.equipo);

    const btnAsignar = e.target.closest('.assign-btn');
    if (btnAsignar) asignarJugador(btnAsignar.dataset.nombre, btnAsignar.dataset.equipo);
  });

  el('btnCrearSala').addEventListener('click', crearSala);
  el('btnAsignar').addEventListener('click', asignarEquipos);
  el('btnIniciarEtapa').addEventListener('click', iniciarEtapa);
  el('btnReiniciar').addEventListener('click', reiniciarPartida);

  // Retomar sala guardada
  if (codigoSala) {
    el('setup').style.display = 'none';
    el('salaActiva').style.display = '';
    iniciarPolling();
  }
})();
