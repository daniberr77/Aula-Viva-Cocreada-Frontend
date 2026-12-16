// ============================================================
// AULA VIVA CO-CREADA — CLIENTE DE API
// ============================================================
// Llamadas al backend NestJS (rama ciclo-cocreacion). Sin build step:
// se carga como <script> plano y expone `window.API`.
//
// Contrato (ver backend /src/modules/*):
//   - Todas las rutas cuelgan de {BASE}/api/v1/...
//   - Error: { statusCode, timestamp, path, method, message, error };
//     `message` puede ser una lista (p. ej. lo que le falta a un plan).
//   - Las respuestas de éxito no van envueltas.
// ============================================================

const AULA_VIVA_CONFIG = {
  // Cambiar por la URL real del backend desplegado (ver docs/DEPLOYMENT.md
  // del backend). En desarrollo local con docker-compose apunta aquí:
  apiBase: window.AULA_VIVA_API_BASE || 'http://localhost:3000/api/v1',
  wsBase: window.AULA_VIVA_WS_BASE || 'http://localhost:3000',
};

// ------------------------------------------------------------
// Almacenamiento de sesión
// ------------------------------------------------------------
// En localStorage solo se guardan el access token (15 min) y los datos del
// usuario, para que la sesión sobreviva al cerrar y reabrir la PWA en el
// teléfono. El refresh token (7 días) lo guarda el backend en una cookie
// httpOnly (aulaviva_refresh, ruta /auth): ningún script de la página puede
// leerlo, así que un XSS ya no puede robar una sesión larga. Por eso las
// llamadas a /auth/* van con credentials: 'include'.
// En desarrollo, abre el frontend en http://localhost:<puerto> (no en
// 127.0.0.1): la cookie es SameSite=Lax y localhost:3000 debe ser el mismo
// "sitio" que la página; si no, la sesión dura solo los 15 min del access token.
const Sesion = {
  KEY: 'aulaviva_session',

  guardar(data) {
    // El refresh token nunca se guarda aquí (versiones anteriores lo hacían).
    const { refreshToken, ...resto } = data || {};
    localStorage.setItem(this.KEY, JSON.stringify(resto));
  },
  obtener() {
    try {
      const raw = localStorage.getItem(this.KEY);
      const sesion = raw ? JSON.parse(raw) : null;
      if (sesion && 'refreshToken' in sesion) {
        // Sesión guardada por una versión anterior: se borra el token expuesto.
        this.guardar(sesion);
        delete sesion.refreshToken;
      }
      return sesion;
    } catch {
      return null;
    }
  },
  limpiar() {
    localStorage.removeItem(this.KEY);
  },
  get accessToken() {
    return this.obtener()?.accessToken ?? null;
  },
  // Hay sesión local (aunque el access token haya vencido): se puede intentar
  // renovar con la cookie httpOnly.
  get activa() {
    return !!this.obtener()?.accessToken;
  },
  get usuario() {
    return this.obtener()?.usuario ?? null;
  },
};

// ------------------------------------------------------------
// Cliente HTTP de bajo nivel con reintento automático de token
// ------------------------------------------------------------
class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

const MENSAJE_SIN_CONEXION =
  'No hay conexión con el servidor de Aula Viva. Revisa tu internet e inténtalo de nuevo en unos segundos.';

// Traduce los códigos HTTP más comunes a mensajes que cualquier persona entienda.
function mensajePorEstado(status) {
  if (status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  if (status === 403) return 'Tu rol no tiene permiso para hacer esta acción.';
  if (status === 404) return 'No encontramos esa información. Puede que haya sido eliminada.';
  if (status === 429) return 'Hiciste demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.';
  if (status >= 500) return 'El servidor tuvo un problema. Inténtalo de nuevo en unos minutos.';
  return `No se pudo completar la acción (código ${status}).`;
}

let refrescandoPromise = null;

async function refrescarToken() {
  if (!Sesion.activa) throw new ApiError('No hay sesión activa.', 401);

  if (!refrescandoPromise) {
    // Sin cuerpo: el refresh token viaja solo en la cookie httpOnly.
    refrescandoPromise = fetch(`${AULA_VIVA_CONFIG.apiBase}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) throw new ApiError('Sesión expirada.', res.status);
        const data = await res.json();
        Sesion.guardar({ ...Sesion.obtener(), ...data });
        return data;
      })
      .finally(() => {
        refrescandoPromise = null;
      });
  }
  return refrescandoPromise;
}

async function apiFetch(path, { method = 'GET', body, auth = true, query } = {}) {
  let url = `${AULA_VIVA_CONFIG.apiBase}${path}`;
  if (query) {
    const params = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
    );
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const doRequest = async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (auth && Sesion.accessToken) headers.Authorization = `Bearer ${Sesion.accessToken}`;
    try {
      return await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        // /auth/* recibe o borra la cookie httpOnly del refresh token.
        credentials: path.startsWith('/auth/') ? 'include' : 'same-origin',
      });
    } catch {
      // fetch solo lanza cuando no hay respuesta (sin internet, servidor apagado,
      // CORS). El mensaje nativo ("Failed to fetch") está en inglés y no orienta.
      throw new ApiError(MENSAJE_SIN_CONEXION, 0);
    }
  };

  let res = await doRequest();

  // 401 con sesión activa -> intentar refrescar UNA vez y reintentar.
  if (res.status === 401 && auth && Sesion.activa) {
    try {
      await refrescarToken();
      res = await doRequest();
    } catch {
      Sesion.limpiar();
      throw new ApiError('Tu sesión expiró. Vuelve a iniciar sesión.', 401);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    // 429 (límite de intentos): el mensaje del servidor viene en inglés
    // ("ThrottlerException: Too Many Requests"), así que se usa el propio.
    const mensaje = res.status === 429
      ? mensajePorEstado(429)
      : Array.isArray(payload?.message)
      ? payload.message.join(' · ')
      : payload?.message || mensajePorEstado(res.status);
    throw new ApiError(mensaje, res.status, payload);
  }

  return payload;
}

// ------------------------------------------------------------
// Descargas y archivos (necesitan el token, así que no sirven <a href>)
// ------------------------------------------------------------
async function fetchConToken(url, opciones = {}) {
  const pedir = async () => {
    try {
      return await fetch(url, { ...opciones, headers: { ...(opciones.headers || {}), Authorization: `Bearer ${Sesion.accessToken}` } });
    } catch {
      throw new ApiError(MENSAJE_SIN_CONEXION, 0);
    }
  };
  let res = await pedir();
  if (res.status === 401 && Sesion.activa) {
    await refrescarToken();
    res = await pedir();
  }
  return res;
}

// ------------------------------------------------------------
// API pública
// ------------------------------------------------------------
const API = {
  ApiError,
  Sesion,
  config: AULA_VIVA_CONFIG,

  auth: {
    async login(email, password) {
      const data = await apiFetch('/auth/login', { method: 'POST', body: { email, password }, auth: false });
      Sesion.guardar(data);
      return data;
    },
    async logout() {
      try {
        await apiFetch('/auth/logout', { method: 'POST' });
      } finally {
        Sesion.limpiar();
      }
    },
    me: () => apiFetch('/auth/me'),
  },

  // Marco metodológico: fases, instrumentos, preguntas de bitácora, escala.
  marco: () => apiFetch('/ciclo/marco'),

  grupos: {
    listar: () => apiFetch('/grupos'),
    misGrupos: () => apiFetch('/grupos/mis-grupos'),
    obtener: (id) => apiFetch(`/grupos/${id}`),
    crear: (nombre) => apiFetch('/grupos', { method: 'POST', body: { nombre } }),
    asignarDocente: (id, docenteId) => apiFetch(`/grupos/${id}/docentes`, { method: 'POST', body: { docenteId } }),
  },

  experiencias: {
    listar: () => apiFetch('/experiencias'),
    obtener: (id) => apiFetch(`/experiencias/${id}`),
    crear: (dto) => apiFetch('/experiencias', { method: 'POST', body: dto }),
    actualizar: (id, dto) => apiFetch(`/experiencias/${id}`, { method: 'PATCH', body: dto }),
    eliminar: (id) => apiFetch(`/experiencias/${id}`, { method: 'DELETE' }),
    iniciar: (id) => apiFetch(`/experiencias/${id}/iniciar`, { method: 'POST' }),
    avanzar: (id, forzar = false) => apiFetch(`/experiencias/${id}/avanzar-fase`, { method: 'POST', body: { forzar } }),
    iterar: (id, fase, motivo) => apiFetch(`/experiencias/${id}/iterar`, { method: 'POST', body: { fase, motivo } }),
    resumenCierre: (id) => apiFetch(`/experiencias/${id}/resumen-cierre`),
    cerrar: (id, dto) => apiFetch(`/experiencias/${id}/cerrar`, { method: 'POST', body: dto }),
    crearEquipo: (id, dto) => apiFetch(`/experiencias/${id}/equipos`, { method: 'POST', body: dto }),
    miEquipo: (id) => apiFetch(`/experiencias/${id}/mi-equipo`),
    aportes: (id) => apiFetch(`/experiencias/${id}/aportes`),
    aportar: (id, dto) => apiFetch(`/experiencias/${id}/aportes`, { method: 'POST', body: dto }),
    pausa: (id, pregunta) => apiFetch(`/experiencias/${id}/pausa`, { method: 'POST', body: { pregunta } }),
    emociones: (id) => apiFetch(`/experiencias/${id}/emociones`),
    tablero: (id) => apiFetch(`/experiencias/${id}/tablero`),
    ficha: (id, estudianteId) => apiFetch(`/experiencias/${id}/estudiantes/${estudianteId}`),
    evaluarAlertas: (id) => apiFetch(`/experiencias/${id}/alertas/evaluar`, { method: 'POST' }),
    pendientes: (id) => apiFetch(`/experiencias/${id}/valoraciones/pendientes`),
    evaluacion: (id, fase) => apiFetch(`/experiencias/${id}/evaluacion`, { query: { fase } }),
    radar: (id, estudianteId) => apiFetch(`/experiencias/${id}/radar`, { query: { estudianteId } }),
    async descargarInforme(id, nombreArchivo) {
      const res = await fetchConToken(`${AULA_VIVA_CONFIG.apiBase}/experiencias/${id}/informe.csv`);
      if (!res.ok) throw new ApiError(mensajePorEstado(res.status), res.status);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
  },

  aportes: {
    destacar: (id) => apiFetch(`/aportes/${id}/destacar`, { method: 'PATCH' }),
  },

  equipos: {
    obtener: (id) => apiFetch(`/equipos/${id}`),
    actualizar: (id, dto) => apiFetch(`/equipos/${id}`, { method: 'PATCH', body: dto }),
    eliminar: (id) => apiFetch(`/equipos/${id}`, { method: 'DELETE' }),
    roles: (id, roles) => apiFetch(`/equipos/${id}/roles`, { method: 'PATCH', body: { roles } }),
    acuerdo: (id, dto) => apiFetch(`/equipos/${id}/acuerdos`, { method: 'POST', body: dto }),
    tarea: (id, dto) => apiFetch(`/equipos/${id}/tareas`, { method: 'POST', body: dto }),
    grafo: (id, dto) => apiFetch(`/equipos/${id}/grafo`, { method: 'PUT', body: dto }),
    diagnostico: (id) => apiFetch(`/equipos/${id}/plan/diagnostico`),
    proponerPlan: (id) => apiFetch(`/equipos/${id}/plan/proponer`, { method: 'POST' }),
    revisarPlan: (id, aprobado, comentario) => apiFetch(`/equipos/${id}/plan/revisar`, { method: 'POST', body: { aprobado, comentario } }),
    seguimiento: (id, dto) => apiFetch(`/equipos/${id}/seguimiento`, { method: 'POST', body: dto }),
    ajuste: (id, dto) => apiFetch(`/equipos/${id}/ajustes`, { method: 'POST', body: dto }),
    sintesis: (id, sintesis) => apiFetch(`/equipos/${id}/sintesis`, { method: 'PATCH', body: { sintesis } }),
  },

  acuerdos: { eliminar: (id) => apiFetch(`/acuerdos/${id}`, { method: 'DELETE' }) },

  tareas: {
    actualizar: (id, dto) => apiFetch(`/tareas/${id}`, { method: 'PATCH', body: dto }),
    eliminar: (id) => apiFetch(`/tareas/${id}`, { method: 'DELETE' }),
  },

  bitacoras: {
    crear: (dto) => apiFetch('/bitacoras', { method: 'POST', body: dto }),
    listar: (filtro) => apiFetch('/bitacoras', { query: filtro }),
    retro: (id, texto) => apiFetch(`/bitacoras/${id}/retroalimentacion`, { method: 'PATCH', body: { texto } }),
  },

  emociones: { registrar: (dto) => apiFetch('/emociones', { method: 'POST', body: dto }) },

  evidencias: {
    listar: (filtro) => apiFetch('/evidencias', { query: filtro }),
    crear: (dto) => apiFetch('/evidencias', { method: 'POST', body: dto }),
    revisar: (id, dto) => apiFetch(`/evidencias/${id}/revision`, { method: 'PATCH', body: dto }),
    // Sube el archivo y devuelve { url }; luego se crea el registro con archivoUrl.
    async subir(archivo) {
      const fd = new FormData();
      fd.append('archivo', archivo);
      const res = await fetchConToken(`${AULA_VIVA_CONFIG.apiBase}/evidencias/upload`, { method: 'POST', body: fd });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const m = Array.isArray(payload?.message) ? payload.message.join(' · ') : payload?.message;
        throw new ApiError(m || mensajePorEstado(res.status), res.status, payload);
      }
      return payload;
    },
  },

  rubricas: {
    listar: (experienciaId) => apiFetch('/rubricas', { query: { experienciaId } }),
    crear: (dto) => apiFetch('/rubricas', { method: 'POST', body: dto }),
  },

  valoraciones: { crear: (dto) => apiFetch('/valoraciones', { method: 'POST', body: dto }) },

  seguimiento: {
    miAula: () => apiFetch('/seguimiento/mi-aula'),
    miReto: () => apiFetch('/seguimiento/mi-reto'),
    resumen: () => apiFetch('/seguimiento/resumen'),
  },

  notificaciones: {
    listar: (soloNoLeidas = false) => apiFetch('/notificaciones', { query: { soloNoLeidas } }),
    contarNoLeidas: () => apiFetch('/notificaciones/no-leidas/conteo'),
    marcarLeida: (id) => apiFetch(`/notificaciones/${id}/leida`, { method: 'PATCH' }),
    marcarTodasLeidas: () => apiFetch('/notificaciones/leer-todas', { method: 'PATCH' }),
  },

  usuarios: {
    listar: (pagination = {}) => apiFetch('/usuarios', { query: pagination }),
    crear: (dto) => apiFetch('/usuarios', { method: 'POST', body: dto }),
    cambiarPassword: (id, passwordActual, passwordNueva) =>
      apiFetch(`/usuarios/${id}/password`, { method: 'PATCH', body: { passwordActual, passwordNueva } }),
  },

  health: () => apiFetch('/health', { auth: false }),
};

window.API = API;
