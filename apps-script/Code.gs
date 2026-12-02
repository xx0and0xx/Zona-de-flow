/**
 * ZONA DE FLOW — Backend (Google Apps Script Web App)
 * ------------------------------------------------------
 * Este script se publica como aplicación web y sirve de API para el
 * front-end alojado en GitHub Pages. Guarda todo el estado del juego
 * en la hoja de cálculo de Google Sheets indicada en SPREADSHEET_ID.
 *
 * Despliegue: ver /apps-script/README.md en el repositorio.
 */

var SPREADSHEET_ID = '1oVJfn5ekYD8QcL7n7F-eR_n3aguIfc1a11vtZAFnUk0';

var SHEETS = {
  SALAS: 'Salas',
  EQUIPOS: 'Equipos',
  JUGADORES: 'Jugadores',
  HIST_RONDAS: 'Historial_Rondas',
  HIST_RESTRICCIONES: 'Historial_Restricciones'
};

var RESTRICCIONES = [
  { texto: 'Límite de tiempo: 5 minutos', minutos: 5 },
  { texto: 'Escoge el tema que debe estudiar el otro grupo en esta ronda', minutos: null },
  { texto: 'Un compañero no puede ver', minutos: null },
  { texto: 'Un compañero no puede hablar', minutos: null },
  { texto: 'Límite de tiempo: 10 minutos', minutos: 10 },
  { texto: 'Tutti frutti: deben resolver el simulacro con temas aleatorios', minutos: null }
];

var EQUIPO_NOMBRES_DEFAULT = { A: 'Nave Alfa', B: 'Nave Beta' };

// Restricciones que se aplican a un tripulante específico de la otra nave
var RESTRICCIONES_CON_OBJETIVO = ['Un compañero no puede ver', 'Un compañero no puede hablar'];

// Restricciones donde el equipo que la envía define un tema para el rival
var RESTRICCIONES_CON_TEMA = ['Escoge el tema que debe estudiar el otro grupo en esta ronda'];

// ---------------------------------------------------------------
// ENTRY POINTS
// ---------------------------------------------------------------

function doGet(e) {
  try {
    var action = e.parameter.action;
    if (action === 'health') {
      return jsonOut({ ok: true, message: 'Zona de Flow API activa' });
    }
    if (action === 'getState') {
      return jsonOut(getState(e.parameter.codigo_sala));
    }
    return jsonOut({ ok: false, error: 'Acción GET no reconocida: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var action = body.action;
    var result;
    switch (action) {
      case 'createRoom':
        result = createRoom(body.numEtapas);
        break;
      case 'setNumEtapas':
        result = setNumEtapas(body.codigo_sala, body.numEtapas);
        break;
      case 'joinPlayer':
        result = joinPlayer(body.codigo_sala, body.nombre);
        break;
      case 'assignTeams':
        result = assignTeams(body.codigo_sala);
        break;
      case 'setPlayerTeam':
        result = setPlayerTeam(body.codigo_sala, body.nombre, body.equipo_id);
        break;
      case 'renameTeam':
        result = renameTeam(body.codigo_sala, body.equipo_id, body.nombre);
        break;
      case 'startStage':
        result = startStage(body.codigo_sala);
        break;
      case 'submitRound':
        result = submitRound(body.codigo_sala, body.equipo_id, Number(body.puntaje));
        break;
      case 'spinWheel':
        result = spinWheel(body.codigo_sala, body.equipo_id);
        break;
      case 'setRestrictionTarget':
        result = setRestrictionTarget(body.codigo_sala, body.equipo_id, body.jugador_objetivo);
        break;
      case 'setRestrictionTopic':
        result = setRestrictionTopic(body.codigo_sala, body.equipo_id, body.tema);
        break;
      case 'startTimer':
        result = startTimer(body.codigo_sala, body.equipo_id);
        break;
      case 'clearRestriction':
        result = clearRestriction(body.codigo_sala, body.equipo_id);
        break;
      case 'resetGame':
        result = resetGame(body.codigo_sala);
        break;
      default:
        result = { ok: false, error: 'Acción POST no reconocida: ' + action };
    }
    return jsonOut(result);
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------
// HELPERS DE HOJA
// ---------------------------------------------------------------

function ss() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function sheet(name) {
  var s = ss().getSheetByName(name);
  if (!s) throw new Error('No existe la hoja ' + name);
  return s;
}

/** Lee toda la hoja como arreglo de objetos {col: valor}, con _row = número de fila real (1-based). */
function readAll(name) {
  var s = sheet(name);
  var values = s.getDataRange().getValues();
  var headers = values[0];
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (row.join('') === '') continue;
    var obj = { _row: i + 1 };
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    out.push(obj);
  }
  return out;
}

function headerIndex(name) {
  var s = sheet(name);
  var headers = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0];
  var idx = {};
  for (var c = 0; c < headers.length; c++) idx[headers[c]] = c + 1; // 1-based column
  return idx;
}

function appendRow(name, obj) {
  var s = sheet(name);
  var idx = headerIndex(name);
  var row = new Array(s.getLastColumn()).fill('');
  Object.keys(obj).forEach(function (k) {
    if (idx[k]) row[idx[k] - 1] = obj[k];
  });
  s.appendRow(row);
}

function updateRow(name, rowNumber, obj) {
  var s = sheet(name);
  var idx = headerIndex(name);
  Object.keys(obj).forEach(function (k) {
    if (idx[k]) s.getRange(rowNumber, idx[k]).setValue(obj[k]);
  });
}

function genCode() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var code = '';
  for (var i = 0; i < 5; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function findSala(codigo) {
  var salas = readAll(SHEETS.SALAS);
  for (var i = 0; i < salas.length; i++) {
    if (String(salas[i].codigo_sala) === String(codigo)) return salas[i];
  }
  return null;
}

function findEquipo(codigo, equipoId) {
  var equipos = readAll(SHEETS.EQUIPOS);
  for (var i = 0; i < equipos.length; i++) {
    if (String(equipos[i].codigo_sala) === String(codigo) && String(equipos[i].equipo_id) === String(equipoId)) {
      return equipos[i];
    }
  }
  return null;
}

function equiposDeSala(codigo) {
  return readAll(SHEETS.EQUIPOS).filter(function (eq) {
    return String(eq.codigo_sala) === String(codigo);
  });
}

function otroEquipo(equipoId) {
  return equipoId === 'A' ? 'B' : 'A';
}

// ---------------------------------------------------------------
// ACCIONES
// ---------------------------------------------------------------

function createRoom(numEtapas) {
  var codigo = genCode();
  // aseguramos que no choque con uno existente
  while (findSala(codigo)) codigo = genCode();

  appendRow(SHEETS.SALAS, {
    codigo_sala: codigo,
    creada_en: new Date().toISOString(),
    num_etapas: Number(numEtapas) || 5,
    etapa_actual: 0,
    estado_etapa: 'lobby',
    equipos_divididos: false
  });

  return { ok: true, codigo_sala: codigo };
}

function setNumEtapas(codigo, numEtapas) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };
  updateRow(SHEETS.SALAS, sala._row, { num_etapas: Number(numEtapas) });
  return { ok: true };
}

function joinPlayer(codigo, nombre) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Código de sala no válido' };
  nombre = String(nombre || '').trim();
  if (!nombre) return { ok: false, error: 'Falta el nombre' };

  // Si ya existe un jugador con ese nombre en esa sala, le devolvemos su equipo (reconexión)
  var jugadores = readAll(SHEETS.JUGADORES).filter(function (j) {
    return String(j.codigo_sala) === String(codigo);
  });
  var existente = jugadores.filter(function (j) {
    return String(j.nombre).toLowerCase() === nombre.toLowerCase();
  })[0];

  if (existente) {
    return { ok: true, equipo_id: existente.equipo_id || null, reconectado: true };
  }

  appendRow(SHEETS.JUGADORES, {
    codigo_sala: codigo,
    nombre: nombre,
    equipo_id: '',
    joined_at: new Date().toISOString()
  });

  return { ok: true, equipo_id: null, reconectado: false };
}

function assignTeams(codigo) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };

  var jugadores = readAll(SHEETS.JUGADORES).filter(function (j) {
    return String(j.codigo_sala) === String(codigo);
  });
  if (jugadores.length < 2) {
    return { ok: false, error: 'Se necesitan al menos 2 jugadores para dividir equipos' };
  }

  // Barajar (Fisher-Yates)
  var shuffled = jugadores.slice();
  for (var i = shuffled.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  var mitad = Math.ceil(shuffled.length / 2);
  var jSheet = sheet(SHEETS.JUGADORES);
  var idx = headerIndex(SHEETS.JUGADORES);

  shuffled.forEach(function (jug, pos) {
    var equipoId = pos < mitad ? 'A' : 'B';
    jSheet.getRange(jug._row, idx.equipo_id).setValue(equipoId);
  });

  asegurarEquipos(codigo);
  updateRow(SHEETS.SALAS, sala._row, { equipos_divididos: true });

  return { ok: true };
}

/** Crea las filas de Equipos A y B para la sala si todavía no existen. */
function asegurarEquipos(codigo) {
  ['A', 'B'].forEach(function (equipoId) {
    var eq = findEquipo(codigo, equipoId);
    if (!eq) {
      appendRow(SHEETS.EQUIPOS, {
        codigo_sala: codigo,
        equipo_id: equipoId,
        nombre_equipo: EQUIPO_NOMBRES_DEFAULT[equipoId],
        puntos_totales: 0,
        etapas_ganadas: 0,
        inicio_ronda_ts: '',
        puntaje_ingresado: '',
        tiempo_ronda_seg: '',
        ronda_terminada: false,
        ruleta_usada_etapa: false,
        restriccion_texto: '',
        restriccion_minutos: '',
        restriccion_origen: '',
        restriccion_jugador_objetivo: '',
        restriccion_tema: '',
        timer_activo: false,
        timer_fin_ts: '',
        ultima_actualizacion: new Date().toISOString()
      });
    }
  });
}

/** Asigna (o quita, con equipoId vacío) manualmente a un jugador a un equipo. */
function setPlayerTeam(codigo, nombre, equipoId) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };

  equipoId = String(equipoId || '').trim();
  if (equipoId && equipoId !== 'A' && equipoId !== 'B') {
    return { ok: false, error: 'Equipo inválido' };
  }

  var jugadores = readAll(SHEETS.JUGADORES).filter(function (j) {
    return String(j.codigo_sala) === String(codigo);
  });
  var jugador = jugadores.filter(function (j) {
    return String(j.nombre) === String(nombre);
  })[0];
  if (!jugador) return { ok: false, error: 'Jugador no encontrado' };

  updateRow(SHEETS.JUGADORES, jugador._row, { equipo_id: equipoId });

  if (equipoId) {
    asegurarEquipos(codigo);
    updateRow(SHEETS.SALAS, sala._row, { equipos_divididos: true });
  }

  return { ok: true };
}

function renameTeam(codigo, equipoId, nombre) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  nombre = String(nombre || '').trim();
  if (!nombre) return { ok: false, error: 'Nombre vacío' };
  updateRow(SHEETS.EQUIPOS, eq._row, { nombre_equipo: nombre });
  return { ok: true };
}

function startStage(codigo) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };
  if (!sala.equipos_divididos) return { ok: false, error: 'Primero divide los equipos' };

  var siguienteEtapa = Number(sala.etapa_actual || 0) + 1;
  if (siguienteEtapa > Number(sala.num_etapas)) {
    return { ok: false, error: 'Ya se jugaron todas las etapas' };
  }

  updateRow(SHEETS.SALAS, sala._row, {
    etapa_actual: siguienteEtapa,
    estado_etapa: 'en_curso'
  });

  var ahora = new Date().toISOString();
  equiposDeSala(codigo).forEach(function (eq) {
    updateRow(SHEETS.EQUIPOS, eq._row, {
      inicio_ronda_ts: ahora,
      puntaje_ingresado: '',
      tiempo_ronda_seg: '',
      ronda_terminada: false,
      ruleta_usada_etapa: false,
      restriccion_texto: '',
      restriccion_minutos: '',
      restriccion_origen: '',
      restriccion_jugador_objetivo: '',
      restriccion_tema: '',
      timer_activo: false,
      timer_fin_ts: ''
    });
  });

  return { ok: true, etapa: siguienteEtapa };
}

function submitRound(codigo, equipoId, puntaje) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  if (eq.ronda_terminada) return { ok: false, error: 'Esta ronda ya fue registrada' };
  if (isNaN(puntaje)) return { ok: false, error: 'Puntaje inválido' };

  var inicio = eq.inicio_ronda_ts ? new Date(eq.inicio_ronda_ts).getTime() : Date.now();
  var tiempoSeg = Math.round((Date.now() - inicio) / 1000);

  updateRow(SHEETS.EQUIPOS, eq._row, {
    puntaje_ingresado: puntaje,
    tiempo_ronda_seg: tiempoSeg,
    ronda_terminada: true,
    ultima_actualizacion: new Date().toISOString()
  });

  // ¿Ya terminaron ambos equipos?
  var equipos = equiposDeSala(codigo);
  var actualizado = equipos.map(function (e) {
    return String(e.equipo_id) === String(equipoId)
      ? Object.assign({}, e, { puntaje_ingresado: puntaje, tiempo_ronda_seg: tiempoSeg, ronda_terminada: true })
      : e;
  });
  var ambosListos = actualizado.length === 2 && actualizado.every(function (e) { return e.ronda_terminada; });

  if (ambosListos) {
    resolveRound(codigo, actualizado);
  }

  return { ok: true, esperando_al_otro_equipo: !ambosListos };
}

function resolveRound(codigo, equipos) {
  var sala = findSala(codigo);
  var a = equipos.filter(function (e) { return e.equipo_id === 'A'; })[0];
  var b = equipos.filter(function (e) { return e.equipo_id === 'B'; })[0];
  if (!a || !b) return;

  var puntajeA = Number(a.puntaje_ingresado);
  var puntajeB = Number(b.puntaje_ingresado);
  var tiempoA = Number(a.tiempo_ronda_seg);
  var tiempoB = Number(b.tiempo_ronda_seg);

  var bonoVelocidadA = 0, bonoVelocidadB = 0;
  if (tiempoA < tiempoB) bonoVelocidadA = 0.5;
  else if (tiempoB < tiempoA) bonoVelocidadB = 0.5;

  // Si el puntaje queda empatado, AMBOS equipos reciben el punto de puntaje.
  var bonoPuntajeA = puntajeA >= puntajeB ? 1 : 0;
  var bonoPuntajeB = puntajeB >= puntajeA ? 1 : 0;

  var rondaA = bonoVelocidadA + bonoPuntajeA;
  var rondaB = bonoVelocidadB + bonoPuntajeB;

  var nuevoPuntosA = Number(a.puntos_totales || 0) + rondaA;
  var nuevoPuntosB = Number(b.puntos_totales || 0) + rondaB;

  // Quién "gana" la etapa (para el contador de etapas y el color en pantalla)
  // se decide solo por el puntaje del simulacro, no por el bono de tiempo.
  // Si el puntaje empata, la etapa queda marcada como empate (amarillo).
  var ganadorEtapa = null;
  if (puntajeA > puntajeB) ganadorEtapa = 'A';
  else if (puntajeB > puntajeA) ganadorEtapa = 'B';

  var etapasGanadasA = Number(a.etapas_ganadas || 0) + (ganadorEtapa === 'A' ? 1 : 0);
  var etapasGanadasB = Number(b.etapas_ganadas || 0) + (ganadorEtapa === 'B' ? 1 : 0);

  updateRow(SHEETS.EQUIPOS, a._row, {
    puntos_totales: nuevoPuntosA,
    etapas_ganadas: etapasGanadasA
  });
  updateRow(SHEETS.EQUIPOS, b._row, {
    puntos_totales: nuevoPuntosB,
    etapas_ganadas: etapasGanadasB
  });

  var ts = new Date().toISOString();
  appendRow(SHEETS.HIST_RONDAS, {
    codigo_sala: codigo, etapa: sala.etapa_actual, equipo_id: 'A', nombre_equipo: a.nombre_equipo,
    puntaje_simulacro: puntajeA, tiempo_seg: tiempoA, bono_velocidad: bonoVelocidadA,
    bono_puntaje: bonoPuntajeA, puntos_ronda_total: rondaA, ganador_etapa: ganadorEtapa || '', timestamp: ts
  });
  appendRow(SHEETS.HIST_RONDAS, {
    codigo_sala: codigo, etapa: sala.etapa_actual, equipo_id: 'B', nombre_equipo: b.nombre_equipo,
    puntaje_simulacro: puntajeB, tiempo_seg: tiempoB, bono_velocidad: bonoVelocidadB,
    bono_puntaje: bonoPuntajeB, puntos_ronda_total: rondaB, ganador_etapa: ganadorEtapa || '', timestamp: ts
  });

  var estadoFinal = Number(sala.etapa_actual) >= Number(sala.num_etapas) ? 'juego_terminado' : 'etapa_finalizada';
  updateRow(SHEETS.SALAS, sala._row, { estado_etapa: estadoFinal });
}

function spinWheel(codigo, equipoId) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  if (eq.ruleta_usada_etapa === true) {
    return { ok: false, error: 'Ya giraste la ruleta en esta etapa' };
  }

  var elegido = RESTRICCIONES[Math.floor(Math.random() * RESTRICCIONES.length)];
  var destinoId = otroEquipo(equipoId);
  var destino = findEquipo(codigo, destinoId);
  if (!destino) return { ok: false, error: 'Equipo rival no encontrado' };

  updateRow(SHEETS.EQUIPOS, eq._row, { ruleta_usada_etapa: true });
  updateRow(SHEETS.EQUIPOS, destino._row, {
    restriccion_texto: elegido.texto,
    restriccion_minutos: elegido.minutos || '',
    restriccion_origen: equipoId,
    restriccion_jugador_objetivo: '',
    restriccion_tema: '',
    timer_activo: false,
    timer_fin_ts: ''
  });

  var sala = findSala(codigo);
  appendRow(SHEETS.HIST_RESTRICCIONES, {
    codigo_sala: codigo,
    etapa: sala ? sala.etapa_actual : '',
    equipo_origen: equipoId,
    equipo_destino: destinoId,
    restriccion: elegido.texto,
    timestamp: new Date().toISOString()
  });

  var requiereObjetivo = RESTRICCIONES_CON_OBJETIVO.indexOf(elegido.texto) !== -1;
  var requiereTema = RESTRICCIONES_CON_TEMA.indexOf(elegido.texto) !== -1;
  return {
    ok: true,
    restriccion: elegido.texto,
    equipo_afectado: destinoId,
    requiere_objetivo: requiereObjetivo,
    requiere_tema: requiereTema
  };
}

function setRestrictionTarget(codigo, equipoId, jugadorObjetivo) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  if (!eq.restriccion_texto) return { ok: false, error: 'Este equipo no tiene una restricción activa' };

  jugadorObjetivo = String(jugadorObjetivo || '').trim();
  if (!jugadorObjetivo) return { ok: false, error: 'Falta elegir un tripulante' };

  updateRow(SHEETS.EQUIPOS, eq._row, { restriccion_jugador_objetivo: jugadorObjetivo });
  return { ok: true };
}

function setRestrictionTopic(codigo, equipoId, tema) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  if (!eq.restriccion_texto) return { ok: false, error: 'Este equipo no tiene una restricción activa' };

  tema = String(tema || '').trim();
  if (!tema) return { ok: false, error: 'Falta escribir el tema' };

  updateRow(SHEETS.EQUIPOS, eq._row, { restriccion_tema: tema });
  return { ok: true };
}

function startTimer(codigo, equipoId) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  if (!eq.restriccion_minutos) return { ok: false, error: 'Este equipo no tiene una restricción de tiempo activa' };

  var finTs = Date.now() + Number(eq.restriccion_minutos) * 60 * 1000;
  updateRow(SHEETS.EQUIPOS, eq._row, {
    timer_activo: true,
    timer_fin_ts: new Date(finTs).toISOString()
  });
  return { ok: true };
}

function clearRestriction(codigo, equipoId) {
  var eq = findEquipo(codigo, equipoId);
  if (!eq) return { ok: false, error: 'Equipo no encontrado' };
  updateRow(SHEETS.EQUIPOS, eq._row, {
    restriccion_texto: '',
    restriccion_minutos: '',
    restriccion_origen: '',
    restriccion_jugador_objetivo: '',
    restriccion_tema: '',
    timer_activo: false,
    timer_fin_ts: ''
  });
  return { ok: true };
}

function resetGame(codigo) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Sala no encontrada' };
  updateRow(SHEETS.SALAS, sala._row, { etapa_actual: 0, estado_etapa: 'lobby' });
  equiposDeSala(codigo).forEach(function (eq) {
    updateRow(SHEETS.EQUIPOS, eq._row, {
      puntos_totales: 0,
      etapas_ganadas: 0,
      inicio_ronda_ts: '',
      puntaje_ingresado: '',
      tiempo_ronda_seg: '',
      ronda_terminada: false,
      ruleta_usada_etapa: false,
      restriccion_texto: '',
      restriccion_minutos: '',
      restriccion_origen: '',
      restriccion_jugador_objetivo: '',
      restriccion_tema: '',
      timer_activo: false,
      timer_fin_ts: ''
    });
  });
  return { ok: true };
}

// ---------------------------------------------------------------
// ESTADO PARA EL FRONT-END
// ---------------------------------------------------------------

function getState(codigo) {
  var sala = findSala(codigo);
  if (!sala) return { ok: false, error: 'Código de sala no válido' };

  var equipos = equiposDeSala(codigo).map(function (eq) {
    return {
      equipo_id: eq.equipo_id,
      nombre_equipo: eq.nombre_equipo,
      puntos_totales: Number(eq.puntos_totales || 0),
      etapas_ganadas: Number(eq.etapas_ganadas || 0),
      inicio_ronda_ts: eq.inicio_ronda_ts || '',
      puntaje_ingresado: eq.puntaje_ingresado === '' ? null : Number(eq.puntaje_ingresado),
      tiempo_ronda_seg: eq.tiempo_ronda_seg === '' ? null : Number(eq.tiempo_ronda_seg),
      ronda_terminada: eq.ronda_terminada === true,
      ruleta_usada_etapa: eq.ruleta_usada_etapa === true,
      restriccion_texto: eq.restriccion_texto || '',
      restriccion_minutos: eq.restriccion_minutos || '',
      restriccion_origen: eq.restriccion_origen || '',
      restriccion_jugador_objetivo: eq.restriccion_jugador_objetivo || '',
      restriccion_tema: eq.restriccion_tema || '',
      timer_activo: eq.timer_activo === true,
      timer_fin_ts: eq.timer_fin_ts || ''
    };
  });

  var jugadores = readAll(SHEETS.JUGADORES)
    .filter(function (j) { return String(j.codigo_sala) === String(codigo); })
    .map(function (j) { return { nombre: j.nombre, equipo_id: j.equipo_id || null }; });

  return {
    ok: true,
    codigo_sala: sala.codigo_sala,
    num_etapas: Number(sala.num_etapas),
    etapa_actual: Number(sala.etapa_actual || 0),
    estado_etapa: sala.estado_etapa,
    equipos_divididos: sala.equipos_divididos === true,
    equipos: equipos,
    jugadores: jugadores,
    historial_etapas: getHistorialEtapas(codigo)
  };
}

/** Devuelve, por cada etapa ya jugada, qué equipo la ganó por puntaje ('A', 'B' o null si empate). */
function getHistorialEtapas(codigo) {
  var registros = readAll(SHEETS.HIST_RONDAS).filter(function (r) {
    return String(r.codigo_sala) === String(codigo);
  });

  var porEtapa = {};
  registros.forEach(function (r) {
    porEtapa[Number(r.etapa)] = r.ganador_etapa || null;
  });

  return Object.keys(porEtapa).map(function (etapaStr) {
    var etapa = Number(etapaStr);
    return { etapa: etapa, ganador: porEtapa[etapa] };
  }).sort(function (a, b) { return a.etapa - b.etapa; });
}
