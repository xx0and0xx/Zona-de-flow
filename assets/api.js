// Cliente ligero para hablar con el backend (Google Apps Script Web App).
// Usamos GET para lecturas y POST con text/plain para escrituras:
// así evitamos el preflight CORS que Apps Script no puede responder.

const ZonaFlowAPI = (function () {
  function apiUrl() {
    const url = (window.ZONA_FLOW_CONFIG || {}).API_URL;
    if (!url || url.indexOf('PEGA_AQUI') === 0) {
      throw new Error(
        'Falta configurar la URL del backend en assets/config.js (API_URL).'
      );
    }
    return url;
  }

  async function get(action, params) {
    params = params || {};
    const u = new URL(apiUrl());
    u.searchParams.set('action', action);
    Object.keys(params).forEach((k) => {
      if (params[k] !== undefined && params[k] !== null) {
        u.searchParams.set(k, params[k]);
      }
    });
    const res = await fetch(u.toString(), { method: 'GET' });
    return res.json();
  }

  async function post(action, payload) {
    payload = payload || {};
    const res = await fetch(apiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload))
    });
    return res.json();
  }

  return {
    health: () => get('health'),
    getState: (codigo_sala) => get('getState', { codigo_sala }),
    createRoom: (numEtapas) => post('createRoom', { numEtapas }),
    setNumEtapas: (codigo_sala, numEtapas) => post('setNumEtapas', { codigo_sala, numEtapas }),
    joinPlayer: (codigo_sala, nombre) => post('joinPlayer', { codigo_sala, nombre }),
    assignTeams: (codigo_sala) => post('assignTeams', { codigo_sala }),
    setPlayerTeam: (codigo_sala, nombre, equipo_id) => post('setPlayerTeam', { codigo_sala, nombre, equipo_id }),
    renameTeam: (codigo_sala, equipo_id, nombre) => post('renameTeam', { codigo_sala, equipo_id, nombre }),
    startStage: (codigo_sala) => post('startStage', { codigo_sala }),
    submitRound: (codigo_sala, equipo_id, puntaje) => post('submitRound', { codigo_sala, equipo_id, puntaje }),
    spinWheel: (codigo_sala, equipo_id) => post('spinWheel', { codigo_sala, equipo_id }),
    setRestrictionTarget: (codigo_sala, equipo_id, jugador_objetivo) => post('setRestrictionTarget', { codigo_sala, equipo_id, jugador_objetivo }),
    setRestrictionTopic: (codigo_sala, equipo_id, tema) => post('setRestrictionTopic', { codigo_sala, equipo_id, tema }),
    startTimer: (codigo_sala, equipo_id) => post('startTimer', { codigo_sala, equipo_id }),
    clearRestriction: (codigo_sala, equipo_id) => post('clearRestriction', { codigo_sala, equipo_id }),
    resetGame: (codigo_sala) => post('resetGame', { codigo_sala })
  };
})();
