// ============================================================
// AULA VIVA CO-CREADA — CLIENTE DE API
// ============================================================
// Reemplaza los datos de demostración de data.js por llamadas reales
// al backend NestJS construido en este mismo proyecto. Sin build step:
// se carga como <script> plano, expone `window.API`.
//
// Contrato exacto contra el que apunta (ver backend /src/modules/*):
//   - Todas las rutas cuelgan de {BASE}/api/v1/...
//   - Las respuestas de error tienen forma:
//       { statusCode, timestamp, path, method, message, error }
//   - Las respuestas de éxito NO están envueltas en { data: ... }
//     EXCEPTO los reportes tabulares (indicadores/evidencias/riesgos/
//     acciones-mejora) con ?formato=json, que sí devuelven { data: [...] }.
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
// API pública
// ------------------------------------------------------------
const API = {
  ApiError,
  Sesion,
  config: AULA_VIVA_CONFIG,

  // ---- Auth ----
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
    me() {
      return apiFetch('/auth/me');
    },
  },

  // ---- Proyecto ----
  proyectos: {
    listar() {
      return apiFetch('/proyectos');
    },
    obtener(id) {
      return apiFetch(`/proyectos/${id}`);
    },
    actualizar(id, dto) {
      return apiFetch(`/proyectos/${id}`, { method: 'PATCH', body: dto });
    },
    panelImplementacion(id) {
      return apiFetch(`/proyectos/${id}/panel-implementacion`);
    },
  },

  // ---- Fases ----
  fases: {
    listar(proyectoId) {
      return apiFetch('/fases', { query: { proyectoId } });
    },
    obtener(id) {
      return apiFetch(`/fases/${id}`);
    },
    cerrar(id, forzar = false) {
      return apiFetch(`/fases/${id}/cerrar`, { method: 'POST', body: { forzar } });
    },
  },

  // ---- Grupos ----
  grupos: {
    listar(proyectoId) {
      return apiFetch('/grupos', { query: { proyectoId } });
    },
    misGrupos() {
      return apiFetch('/grupos/mis-grupos');
    },
    obtener(id) {
      return apiFetch(`/grupos/${id}`);
    },
  },

  // ---- Actividades ----
  actividades: {
    listar(filtro = {}) {
      return apiFetch('/actividades', { query: filtro });
    },
    hoy() {
      return apiFetch('/actividades/hoy');
    },
    obtener(id) {
      return apiFetch(`/actividades/${id}`);
    },
    crear(dto) {
      return apiFetch('/actividades', { method: 'POST', body: dto });
    },
    actualizar(id, dto) {
      return apiFetch(`/actividades/${id}`, { method: 'PATCH', body: dto });
    },
    iniciar(id) {
      return apiFetch(`/actividades/${id}/iniciar`, { method: 'POST' });
    },
    cerrar(id) {
      return apiFetch(`/actividades/${id}/cerrar`, { method: 'POST' });
    },
    requiereAjuste(id, observaciones) {
      return apiFetch(`/actividades/${id}/requiere-ajuste`, { method: 'PATCH', body: { observaciones } });
    },
  },

  // ---- Indicadores ----
  indicadores: {
    listar(filtro = {}) {
      return apiFetch('/indicadores', { query: filtro });
    },
    evaluacion(nivel) {
      return apiFetch('/indicadores/evaluacion', { query: { nivel } });
    },
    obtener(id) {
      return apiFetch(`/indicadores/${id}`);
    },
    registrarMedicion(id, dto) {
      return apiFetch(`/indicadores/${id}/mediciones`, { method: 'POST', body: dto });
    },
  },

  // ---- Evidencias ----
  evidencias: {
    listar(filtro = {}) {
      return apiFetch('/evidencias', { query: filtro });
    },
    obtener(id) {
      return apiFetch(`/evidencias/${id}`);
    },
    crear(dto) {
      return apiFetch('/evidencias', { method: 'POST', body: dto });
    },
    revisar(id, dto) {
      return apiFetch(`/evidencias/${id}/revision`, { method: 'PATCH', body: dto });
    },
  },

  // ---- Cierre de sesión de aula ----
  cierresSesion: {
    crear(dto) {
      return apiFetch('/cierres-sesion', { method: 'POST', body: dto });
    },
    porActividad(actividadId) {
      return apiFetch(`/cierres-sesion/actividad/${actividadId}`);
    },
    misCierres() {
      return apiFetch('/cierres-sesion/mis-cierres');
    },
  },

  // ---- Bitácoras SMART ----
  bitacoras: {
    guardar(dto) {
      return apiFetch('/bitacoras-smart', { method: 'POST', body: dto });
    },
    miBitacora() {
      return apiFetch('/bitacoras-smart/mi-bitacora');
    },
    historial(estudianteId) {
      return apiFetch(`/bitacoras-smart/estudiante/${estudianteId}/historial`);
    },
    resumenGrupo(grupoId) {
      return apiFetch(`/bitacoras-smart/grupo/${grupoId}/resumen`);
    },
  },

  // ---- Riesgos ----
  riesgos: {
    listar(proyectoId, nivel) {
      return apiFetch('/riesgos', { query: { proyectoId, nivel } });
    },
    crear(dto) {
      return apiFetch('/riesgos', { method: 'POST', body: dto });
    },
    actualizar(id, dto) {
      return apiFetch(`/riesgos/${id}`, { method: 'PATCH', body: dto });
    },
  },

  // ---- Acciones de mejora ----
  accionesMejora: {
    listar(filtro = {}) {
      return apiFetch('/acciones-mejora', { query: filtro });
    },
    crear(dto) {
      return apiFetch('/acciones-mejora', { method: 'POST', body: dto });
    },
    actualizar(id, dto) {
      return apiFetch(`/acciones-mejora/${id}`, { method: 'PATCH', body: dto });
    },
  },

  // ---- Validación de expertos ----
  validacionExpertos: {
    listar(proyectoId) {
      return apiFetch('/validacion-expertos', { query: { proyectoId } });
    },
    ultima(proyectoId) {
      return apiFetch('/validacion-expertos/ultima', { query: { proyectoId } });
    },
  },

  // ---- Asistente pedagógico ----
  asistente: {
    reglas() {
      return apiFetch('/asistente/reglas', { auth: false });
    },
    queHagoAhora() {
      return apiFetch('/asistente/que-hago-ahora');
    },
    queDeboAjustar() {
      return apiFetch('/asistente/que-debo-ajustar');
    },
    queEstaPasando(indicadorId) {
      return apiFetch(`/asistente/que-esta-pasando/${indicadorId}`);
    },
  },

  // ---- Notificaciones ----
  notificaciones: {
    listar(soloNoLeidas = false) {
      return apiFetch('/notificaciones', { query: { soloNoLeidas } });
    },
    contarNoLeidas() {
      return apiFetch('/notificaciones/no-leidas/conteo');
    },
    marcarLeida(id) {
      return apiFetch(`/notificaciones/${id}/leida`, { method: 'PATCH' });
    },
    marcarTodasLeidas() {
      return apiFetch('/notificaciones/leer-todas', { method: 'PATCH' });
    },
  },

  // ---- Reportes ----
  reportes: {
    fase(faseId) {
      return apiFetch(`/reportes/fase/${faseId}`);
    },
    docente(docenteId) {
      return apiFetch(`/reportes/docente/${docenteId}`);
    },
    grupo(grupoId) {
      return apiFetch(`/reportes/grupo/${grupoId}`);
    },
    institucional(proyectoId) {
      return apiFetch(`/reportes/institucional/${proyectoId}`);
    },
    // Los siguientes tres devuelven { data: [...] } (ver nota de contrato arriba).
    async indicadores(nivel) {
      const r = await apiFetch('/reportes/indicadores', { query: { nivel, formato: 'json' } });
      return r?.data ?? r;
    },
    async evidencias(faseId) {
      const r = await apiFetch('/reportes/evidencias', { query: { faseId, formato: 'json' } });
      return r?.data ?? r;
    },
    async riesgos(proyectoId) {
      const r = await apiFetch(`/reportes/riesgos/${proyectoId}`, { query: { formato: 'json' } });
      return r?.data ?? r;
    },
    csvUrl(tipo, params = {}) {
      const qs = new URLSearchParams({ ...params, formato: 'csv' }).toString();
      return `${AULA_VIVA_CONFIG.apiBase}/reportes/${tipo}?${qs}`;
    },
    // Un <a href> no envía el token Bearer, así que el backend respondía 401.
    // Se descarga con fetch autenticado (mismo endpoint y parámetros) y se
    // entrega el archivo al navegador como blob.
    async descargarCsv(tipo, nombreArchivo, params = {}) {
      const url = this.csvUrl(tipo, params);
      const pedir = async () => {
        try {
          return await fetch(url, { headers: { Authorization: `Bearer ${Sesion.accessToken}` } });
        } catch {
          throw new ApiError(MENSAJE_SIN_CONEXION, 0);
        }
      };
      let res = await pedir();
      if (res.status === 401 && Sesion.activa) {
        await refrescarToken();
        res = await pedir();
      }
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
    informeFinal(proyectoId) {
      return apiFetch(`/reportes/informe-final/${proyectoId}`);
    },
  },

  // ---- Usuarios (coordinación) ----
  usuarios: {
    listar(pagination = {}) {
      return apiFetch('/usuarios', { query: pagination });
    },
    crear(dto) {
      return apiFetch('/usuarios', { method: 'POST', body: dto });
    },
    cambiarPassword(id, passwordActual, passwordNueva) {
      return apiFetch(`/usuarios/${id}/password`, { method: 'PATCH', body: { passwordActual, passwordNueva } });
    },
  },

  // ---- Salud ----
  health() {
    return apiFetch('/health', { auth: false });
  },
};

window.API = API;
