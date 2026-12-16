// ============================================================
// AULA VIVA CO-CREADA — APLICACIÓN
// ============================================================
// La gestión del aula gira en torno al CICLO DE CO-CREACIÓN:
// cada experiencia de aula (un reto o pregunta detonante) se trabaja por
// equipos y recorre Idear → Planificar → Seguir → Revisar → Consolidar.
// Las fases de desarrollo del proyecto de investigación NO aparecen aquí.
//
// Requiere api.js y realtime.js (ver index.html). Sin build step.
// Interacción: los botones llevan data-accion y los formularios
// data-form; un único manejador delegado ejecuta ACCIONES / FORMS.
// ============================================================

const ROLE_MAP = { ADMINISTRADOR: 'coordinador', DOCENTE: 'docente', ESTUDIANTE: 'estudiante', DIRECTIVO: 'directivo' };
const FASES = ['IDEAR', 'PLANIFICAR', 'SEGUIR', 'REVISAR', 'CONSOLIDAR'];
const NOMBRE_FASE = { IDEAR: 'Idear', PLANIFICAR: 'Planificar', SEGUIR: 'Seguir', REVISAR: 'Revisar', CONSOLIDAR: 'Consolidar' };

const state = {
  screen: 'inicio',
  params: {},
  usuario: null,
  role: null,
  marco: null,          // GET /ciclo/marco
  expEstudiante: null,  // experiencia en curso del estudiante
  cache: {},
  loading: false,
  loadError: null,
  sidebarOpen: false,
  notifNoLeidas: 0,
  ui: { tabExp: 'equipos', faseVista: null, alcanceBitacora: 'GRUPAL' },
  _passwordGenerada: null,
};

const ICONS = {
  inicio: '⌂', experiencias: '◇', grupos: '▦', banco: '✦', equipo: '◉', bitacora: '✎',
  evaluaciones: '✓', informes: '▧', docentes: '◈', estudiantes: '◉', notif: '✉',
};

const NAV = {
  coordinador: [
    ['inicio', 'Resumen', 'inicio'], ['experiencias', 'Experiencias de aula', 'experiencias'],
    ['§', 'Institución'],
    ['grupos', 'Grupos', 'grupos'], ['docentes', 'Docentes', 'docentes'], ['estudiantes', 'Estudiantes', 'estudiantes'],
    ['banco', 'Banco de instrumentos', 'banco'], ['informes', 'Informes', 'informes'],
  ],
  docente: [
    ['inicio', 'Mi aula', 'inicio'], ['experiencias', 'Experiencias de aula', 'experiencias'],
    ['grupos', 'Mis grupos', 'grupos'], ['banco', 'Banco de instrumentos', 'banco'],
  ],
  estudiante: [
    ['inicio', 'Mi reto', 'inicio'], ['equipo', 'Mi equipo', 'equipo'], ['bitacora', 'Bitácora', 'bitacora'],
    ['evaluaciones', 'Evaluaciones', 'evaluaciones'], ['notif', 'Retroalimentación', 'notificaciones'],
  ],
  directivo: [
    ['inicio', 'Resumen', 'inicio'], ['informes', 'Informes', 'informes'], ['banco', 'Banco de instrumentos', 'banco'],
  ],
};

const BARRA_MOVIL = {
  coordinador: [['inicio', 'Resumen', 'inicio'], ['experiencias', 'Experiencias', 'experiencias'], ['grupos', 'Grupos', 'grupos']],
  docente: [['inicio', 'Mi aula', 'inicio'], ['experiencias', 'Experiencias', 'experiencias'], ['notif', 'Avisos', 'notificaciones']],
  estudiante: [['inicio', 'Mi reto', 'inicio'], ['equipo', 'Equipo', 'equipo'], ['bitacora', 'Bitácora', 'bitacora'], ['evaluaciones', 'Evaluar', 'evaluaciones']],
  directivo: [['inicio', 'Resumen', 'inicio'], ['informes', 'Informes', 'informes']],
};

// ============================================================
// UTILIDADES
// ============================================================
function el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
function $(sel, root = document) { return root.querySelector(sel); }
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(v) { return v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, (c) => ESC_MAP[c]); }
function archivoUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return API.config.wsBase.replace(/\/$/, '') + (url.startsWith('/') ? url : '/' + url);
}
function fecha(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}
function fechaLarga(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
}
function hace(iso) {
  if (!iso) return '';
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  return `hace ${dias} días`;
}
function isoDia(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
function lineas(txt) { return String(txt || '').split('\n').map((s) => s.trim()).filter(Boolean); }
function nota(n) { return n === null || n === undefined ? '—' : Number(n).toFixed(1).replace('.', ','); }

const ETQ = {
  estadoExp: { BORRADOR: 'En preparación', PREPARADA: 'Lista para iniciar', EN_CURSO: 'En curso', CERRADA: 'Cerrada' },
  estadoPlan: { BORRADOR: 'Plan en construcción', PROPUESTO: 'Plan enviado', APROBADO: 'Plan aprobado', REQUIERE_AJUSTES: 'Plan con ajustes' },
  estadoEquipo: { AL_DIA: 'Al día', ATENCION: 'Atención', EN_RIESGO: 'En riesgo' },
  estadoTarea: { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', HECHA: 'Hecha', BLOQUEADA: 'Bloqueada' },
  prioridad: { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' },
  tipoAporte: { SABER_PREVIO: 'Lo que sé', HIPOTESIS: 'Hipótesis', IDEA: 'Idea', PREGUNTA: 'Pregunta' },
  tipoAcuerdo: { TRABAJO: 'De trabajo', CONVIVENCIA: 'De convivencia' },
  tipoEvidencia: { HALLAZGO: 'Hallazgo', AVANCE: 'Avance', PRODUCTO_FINAL: 'Producto final' },
  estadoEvidencia: { REGISTRADA: 'Sin revisar', REVISADA: 'Revisada', REQUIERE_AJUSTE: 'Requiere ajuste' },
  semaforo: { VERDE: 'Bien', AMARILLO: 'Más o menos', ROJO: 'Mal' },
  nivel: { BAJO: 'Bajo', BASICO: 'Básico', ALTO: 'Alto', SUPERIOR: 'Superior' },
  tipoValoracion: { AUTOEVALUACION: 'Autoevaluación', COEVALUACION: 'Coevaluación', DOCENTE: 'Valoración docente' },
};
function etq(grupo, v) { return esc((ETQ[grupo] && ETQ[grupo][v]) || v || '—'); }
function badge(texto, tipo = 'neutral') { return `<span class="badge badge-${tipo}"><span class="badge-dot-icon"></span>${texto}</span>`; }
const BADGE_EXP = { BORRADOR: 'neutral', PREPARADA: 'info', EN_CURSO: 'ok', CERRADA: 'neutral' };
const BADGE_PLAN = { BORRADOR: 'neutral', PROPUESTO: 'info', APROBADO: 'ok', REQUIERE_AJUSTES: 'warn' };
const BADGE_EQUIPO = { AL_DIA: 'ok', ATENCION: 'warn', EN_RIESGO: 'danger' };
const BADGE_PRIO = { ALTA: 'danger', MEDIA: 'warn', BAJA: 'neutral' };
const BADGE_EVID = { REGISTRADA: 'info', REVISADA: 'ok', REQUIERE_AJUSTE: 'warn' };
function dotSem(color) { return color ? `<span class="dot-sem sem-${color}" title="${etq('semaforo', color)}"></span>` : ''; }

function emptyState(mensaje, ayuda = '', accion = null) {
  return `<div class="card empty-state">
    <div class="empty-icon" aria-hidden="true">○</div>
    <p class="empty-title">${mensaje}</p>
    ${ayuda ? `<p class="empty-help">${ayuda}</p>` : ''}
    ${accion ? `<button type="button" class="btn btn-secondary" data-accion="ir" data-pantalla="${accion[1]}">${accion[0]}</button>` : ''}
  </div>`;
}

function infoFase(fase) { return state.marco?.fases.find((f) => f.clave === fase) || { nombre: NOMBRE_FASE[fase] || fase }; }

/** Las cinco fases del ciclo. Con `clicable`, cada fase abre su panel. */
function cicloHtml(exp, { clicable = false, vista = null } = {}) {
  const i = exp.estado === 'CERRADA' ? FASES.length : FASES.indexOf(exp.faseActual);
  return `<ol class="ciclo" aria-label="Ciclo de co-creación">
    ${FASES.map((f, n) => {
      const clase = n < i ? 'hecha' : n === i ? 'actual' : '';
      const etiqueta = `<span class="ciclo-num">${n + 1}</span>${NOMBRE_FASE[f]}`;
      const sr = n === i ? '<span class="sr-only"> (fase actual)</span>' : n < i ? '<span class="sr-only"> (recorrida)</span>' : '';
      return `<li>${clicable
        ? `<button type="button" class="ciclo-paso ${clase} ${vista === f ? 'vista' : ''}" data-accion="ver-fase" data-fase="${f}" aria-pressed="${vista === f}">${etiqueta}${sr}</button>`
        : `<div class="ciclo-paso ${clase}">${etiqueta}${sr}</div>`}</li>`;
    }).join('')}
  </ol>${exp.iteracion > 1 ? `<p class="field-hint">Iteración ${exp.iteracion} del ciclo.</p>` : ''}`;
}

function toast(msg, tipo = 'ok') {
  let t = document.getElementById('toast');
  if (!t) { t = el('<div id="toast" class="toast" role="status" aria-live="polite"></div>'); document.body.appendChild(t); }
  t.textContent = msg;
  t.className = `toast ${tipo === 'error' ? 'error' : ''}`;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, tipo === 'error' ? 6000 : 3000);
}

function nivelesRadios(nombre, seleccionado) {
  return `<div class="nivel-row">${['BAJO', 'BASICO', 'ALTO', 'SUPERIOR'].map((n) => `
    <label><input type="radio" name="${esc(nombre)}" value="${n}" ${seleccionado === n ? 'checked' : ''} required><span>${ETQ.nivel[n]}</span></label>`).join('')}</div>`;
}

function opcionesRadio(nombre, opciones, seleccionado, requerido = true) {
  return `<div class="opciones-row">${opciones.map(([v, t]) => `
    <label><input type="radio" name="${esc(nombre)}" value="${esc(v)}" ${seleccionado === v ? 'checked' : ''} ${requerido ? 'required' : ''}><span>${t}</span></label>`).join('')}</div>`;
}

// ============================================================
// SESIÓN
// ============================================================
function renderLogin(mensajeError) {
  const root = document.getElementById('root');
  root.innerHTML = '';
  root.appendChild(el(`
    <main class="login-wrap">
      <form class="login-card" id="loginForm" novalidate>
        <div class="login-brand">
          <div class="brand-mark" aria-hidden="true">AV</div>
          <div><h1 class="login-title">Aula Viva</h1><span>Co-creada · Idear, planificar, seguir, revisar, consolidar</span></div>
        </div>
        <p class="login-intro">Ingresa con el correo y la contraseña que te entregó la institución.</p>
        <div class="field">
          <label for="loginEmail">Correo institucional</label>
          <input type="email" id="loginEmail" placeholder="nombre@aulaviva.edu.co" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required>
        </div>
        <div class="field">
          <label for="loginPassword">Contraseña</label>
          <div class="password-wrap">
            <input type="password" id="loginPassword" autocomplete="current-password" required>
            <button type="button" class="btn-ver-password" id="btnVerPassword" aria-pressed="false" aria-controls="loginPassword">Mostrar</button>
          </div>
        </div>
        <div id="loginError" class="msg-error" role="alert" ${mensajeError ? '' : 'hidden'}>${esc(mensajeError || '')}</div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="btnEntrar">Entrar</button>
        <p class="login-ayuda">¿Olvidaste tu contraseña o no tienes cuenta? Pídela a la coordinación. Después de entrar puedes cambiarla en <b>Mi perfil</b>.</p>
      </form>
    </main>`));
  const btn = $('#btnEntrar'), emailEl = $('#loginEmail'), passEl = $('#loginPassword'), errorEl = $('#loginError');
  const mostrarError = (msg, campo) => { errorEl.textContent = msg; errorEl.hidden = false; if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); } };
  [emailEl, passEl].forEach((i) => i.addEventListener('input', () => i.removeAttribute('aria-invalid')));
  $('#btnVerPassword').onclick = (e) => {
    const visible = passEl.type === 'text';
    passEl.type = visible ? 'password' : 'text';
    e.currentTarget.textContent = visible ? 'Mostrar' : 'Ocultar';
    e.currentTarget.setAttribute('aria-pressed', String(!visible));
  };
  $('#loginForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = emailEl.value.trim(), password = passEl.value;
    if (!email) { mostrarError('Escribe tu correo institucional.', emailEl); return; }
    if (!password) { mostrarError('Escribe tu contraseña.', passEl); return; }
    errorEl.hidden = true; btn.textContent = 'Ingresando…'; btn.disabled = true;
    try {
      const datos = await API.auth.login(email, password);
      let perfil = datos && datos.usuario;
      if (!perfil || !perfil.nombre || !perfil.rol) {
        perfil = await API.auth.me();
        API.Sesion.guardar({ ...API.Sesion.obtener(), usuario: perfil });
      }
      await iniciarSesion(perfil);
    } catch (err) {
      const msg = err && err.status === 401 ? 'El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.' : (err.message || 'No se pudo iniciar sesión.');
      passEl.value = '';
      mostrarError(msg, err && err.status === 401 ? passEl : null);
      btn.textContent = 'Entrar'; btn.disabled = false;
    }
  });
  if (!mensajeError) emailEl.focus();
}

async function iniciarSesion(perfil) {
  state.usuario = perfil;
  state.role = ROLE_MAP[perfil.rol] || null;
  onNuevaNotificacion();
  state.marco = await API.marco().catch(() => null);
  Realtime.conectar(onNuevaNotificacion);
  await goto('inicio');
}

function actualizarCampana() {
  const btn = document.getElementById('btnCampana');
  if (!btn) return;
  const n = state.notifNoLeidas || 0;
  const dot = btn.querySelector('.badge-dot');
  dot.hidden = n <= 0;
  dot.textContent = n > 9 ? '9+' : String(n);
  btn.setAttribute('aria-label', n > 0 ? `Notificaciones: ${n} sin leer` : 'Notificaciones: ninguna sin leer');
}

function onNuevaNotificacion() {
  API.notificaciones.contarNoLeidas().then((r) => { state.notifNoLeidas = r.total; actualizarCampana(); }).catch(() => {});
}

async function cerrarSesion() {
  try { await API.auth.logout(); } catch { /* sin conexión: igual se limpia */ }
  Realtime.desconectar();
  Object.assign(state, { screen: 'inicio', params: {}, usuario: null, role: null, cache: {}, notifNoLeidas: 0, expEstudiante: null });
  renderLogin();
}
window.cerrarSesion = cerrarSesion;

// ============================================================
// ARMAZÓN (se construye una vez por sesión)
// ============================================================
function construirShell() {
  const root = document.getElementById('root');
  root.innerHTML = '';
  const shell = el(`
    <div id="app">
      <a class="skip-link" href="#content">Saltar al contenido</a>
      <aside class="sidebar" id="sidebar" aria-label="Menú principal">
        <div class="sidebar-brand">
          <div class="brand-mark" aria-hidden="true">AV</div>
          <div class="brand-text"><b>Aula Viva</b><span>CO-CREADA</span></div>
          <button type="button" class="icon-btn sidebar-close" id="btnCerrarMenu" aria-label="Cerrar menú">✕</button>
        </div>
        <nav class="nav" id="navList"></nav>
        <div class="sidebar-foot"><button type="button" class="btn-logout" id="btnLogout">↪ Cerrar sesión</button></div>
      </aside>
      <div id="sidebarOverlay" hidden></div>
      <div class="main">
        <header class="topbar">
          <button type="button" class="icon-btn" id="btnMenu" aria-label="Abrir menú" aria-controls="sidebar" aria-expanded="false">☰</button>
          <div class="topbar-titles">
            <div class="topbar-title" id="topTitle">Inicio</div>
            <div class="topbar-crumb" id="topCrumb">Aula Viva Co-creada</div>
          </div>
          <div class="topbar-right">
            <button type="button" class="icon-btn" id="btnCampana" aria-label="Notificaciones"><span aria-hidden="true">🔔</span><span class="badge-dot" aria-hidden="true" hidden></span></button>
            <button type="button" class="user-chip" id="userChip" aria-label="Mi perfil">
              <span class="user-avatar" id="userAvatar" aria-hidden="true">--</span>
              <span id="userName" class="user-name">—</span>
            </button>
          </div>
        </header>
        <main class="content" id="content" tabindex="-1"><div class="content-inner" id="contentInner" aria-live="polite"></div></main>
        <nav class="bottom-nav" id="bottomNav" aria-label="Accesos rápidos"></nav>
      </div>
    </div>`);
  root.appendChild(shell);

  const navList = $('#navList');
  (NAV[state.role] || []).forEach((item) => {
    if (item[0] === '§') { navList.appendChild(el(`<div class="nav-section">${esc(item[1])}</div>`)); return; }
    const [icon, label, screenId] = item;
    navList.appendChild(el(`<button type="button" class="nav-item" data-screen="${screenId}"><span class="nav-icon" aria-hidden="true">${ICONS[icon] || '•'}</span>${esc(label)}</button>`));
  });
  const bottom = $('#bottomNav');
  (BARRA_MOVIL[state.role] || []).forEach(([icon, label, screenId]) => {
    bottom.appendChild(el(`<button type="button" class="bottom-item" data-screen="${screenId}"><span class="bottom-icon" aria-hidden="true">${ICONS[icon] || '•'}</span><span>${esc(label)}</span></button>`));
  });
  bottom.appendChild(el('<button type="button" class="bottom-item" id="btnMas" aria-controls="sidebar"><span class="bottom-icon" aria-hidden="true">☰</span><span>Más</span></button>'));

  const onNav = (e) => { const b = e.target.closest('[data-screen]'); if (b) goto(b.dataset.screen); };
  navList.addEventListener('click', onNav);
  bottom.addEventListener('click', onNav);
  $('#btnMenu').onclick = () => abrirMenu(true);
  $('#btnMas').onclick = () => abrirMenu(true);
  $('#btnCerrarMenu').onclick = () => abrirMenu(false);
  $('#sidebarOverlay').onclick = () => abrirMenu(false);
  $('#btnLogout').onclick = cerrarSesion;
  $('#btnCampana').onclick = () => goto('notificaciones');
  $('#userChip').onclick = () => goto('perfil');

  const contenido = $('#contentInner');
  contenido.addEventListener('click', onClickContenido);
  contenido.addEventListener('submit', onSubmitContenido);
  contenido.addEventListener('change', onChangeContenido);

  $('#userName').textContent = state.usuario.nombre || state.usuario.email;
  $('#userAvatar').textContent = (state.usuario.nombre || '??').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  shell.dataset.role = state.role || '';
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.sidebarOpen) abrirMenu(false); });

function abrirMenu(abrir) {
  state.sidebarOpen = abrir;
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  sidebar.classList.toggle('open', abrir);
  document.getElementById('sidebarOverlay').hidden = !abrir;
  document.getElementById('btnMenu').setAttribute('aria-expanded', String(abrir));
  if (abrir) { const activo = sidebar.querySelector('.nav-item.active') || sidebar.querySelector('.nav-item'); if (activo) activo.focus(); }
}

function renderApp() {
  const app = document.getElementById('app');
  if (!app || app.dataset.role !== (state.role || '')) construirShell();
  const raiz = { experiencia: 'experiencias', 'nueva-experiencia': 'experiencias', equipo: state.role === 'estudiante' ? 'equipo' : 'experiencias', ficha: 'experiencias' }[state.screen] || state.screen;
  document.querySelectorAll('[data-screen]').forEach((b) => {
    const activo = b.dataset.screen === raiz;
    b.classList.toggle('active', activo);
    if (activo) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  actualizarCampana();
  const t = titulo(state.screen);
  $('#topTitle').textContent = t[0];
  $('#topCrumb').textContent = t[1];
  document.title = `${t[0]} · Aula Viva Co-creada`;
  renderScreen();
}

function titulo(screen) {
  const map = {
    inicio: state.role === 'docente' ? ['Mi aula', 'Experiencias en curso y estado de los equipos'] : state.role === 'estudiante' ? ['Mi reto', 'Lo que te toca ahora'] : ['Resumen', 'Experiencias de aula por fase del ciclo'],
    experiencias: ['Experiencias de aula', 'Retos que recorren el ciclo de co-creación'],
    'nueva-experiencia': [state.params.id ? 'Editar experiencia' : 'Preparar experiencia', 'Reto, objetivos, productos, criterios y recursos'],
    experiencia: ['Experiencia de aula', 'Idear · Planificar · Seguir · Revisar · Consolidar'],
    equipo: [state.role === 'estudiante' ? 'Mi equipo' : 'Equipo', 'Roles, acuerdos, plan, evidencias y bitácora'],
    ficha: ['Ficha del estudiante', 'Seguimiento individual'],
    bitacora: ['Bitácora', 'Metacognición: qué hicimos, qué aprendí y cómo'],
    evaluaciones: ['Evaluaciones', 'Autoevaluación, coevaluación y radar'],
    banco: ['Banco de instrumentos', 'Rúbricas por fase y radar de co-creación'],
    grupos: [state.role === 'docente' ? 'Mis grupos' : 'Grupos', 'Grupos y docentes'],
    docentes: ['Docentes', 'Cuentas de docentes'],
    estudiantes: ['Estudiantes', 'Cuentas de estudiantes'],
    informes: ['Informes', 'Descargas para Excel (CSV)'],
    notificaciones: [state.role === 'estudiante' ? 'Retroalimentación y avisos' : 'Notificaciones', 'Alertas y mensajes'],
    perfil: ['Mi perfil', 'Cuenta y contraseña'],
  };
  return map[screen] || ['Aula Viva', ''];
}

// ============================================================
// NAVEGACIÓN
// ============================================================
let navSeq = 0;
async function goto(screen, params) {
  const miNav = ++navSeq;
  const cambio = screen !== state.screen || JSON.stringify(params || {}) !== JSON.stringify(state.params);
  if (screen === 'experiencia' && params?.id !== state.params.id) state.ui.faseVista = null;
  state.screen = screen;
  state.params = params || {};
  state.loadError = null;
  if (state.sidebarOpen) abrirMenu(false);
  state.loading = true;
  renderApp();
  const content = document.getElementById('content');
  if (content && cambio) content.scrollTop = 0;
  try {
    await cargarDatos(screen);
  } catch (err) {
    if (miNav !== navSeq) return;
    if (err && err.status === 401) { cerrarSesion(); return; }
    state.loadError = (err && err.message) || 'No se pudo cargar la información.';
  }
  if (miNav !== navSeq) return;
  state.loading = false;
  renderScreen();
  if (content && cambio && document.activeElement?.closest?.('#navList, #bottomNav')) content.focus({ preventScroll: true });
}
window.goto = goto;

/** Vuelve a cargar la pantalla actual sin perder la posición del scroll. */
async function refrescar() {
  const content = document.getElementById('content');
  const y = content ? content.scrollTop : 0;
  try { await cargarDatos(state.screen); } catch (err) { state.loadError = err.message; }
  renderScreen();
  if (content) content.scrollTop = y;
  onNuevaNotificacion();
}

function renderScreen() {
  const c = $('#contentInner');
  if (!c) return;
  if (state.loading) {
    c.setAttribute('aria-busy', 'true');
    c.innerHTML = '<div class="loading-box" role="status"><span class="spinner" aria-hidden="true"></span>Cargando…</div>';
    return;
  }
  c.removeAttribute('aria-busy');
  if (state.loadError) {
    c.innerHTML = `<div class="card card-error" role="alert"><div class="card-title">No se pudo cargar esta pantalla</div>
      <p style="font-size:14px; margin-bottom:14px;">${esc(state.loadError)}</p>
      <button type="button" class="btn btn-secondary" data-accion="reintentar">↻ Intentar de nuevo</button></div>`;
    return;
  }
  const pantallas = {
    inicio: () => (state.role === 'docente' ? pMiAula() : state.role === 'estudiante' ? pMiReto() : pResumen()),
    experiencias: pExperiencias,
    'nueva-experiencia': pFormExperiencia,
    experiencia: pExperiencia,
    equipo: pEquipo,
    ficha: pFicha,
    bitacora: pBitacora,
    evaluaciones: pEvaluaciones,
    banco: pBanco,
    grupos: pGrupos,
    docentes: () => pUsuarios('DOCENTE'),
    estudiantes: () => pUsuarios('ESTUDIANTE'),
    informes: pInformes,
    notificaciones: pNotificaciones,
    perfil: pPerfil,
  };
  c.innerHTML = (pantallas[state.screen] || (() => '<p>Pantalla no encontrada.</p>'))();
}

// ============================================================
// CARGA DE DATOS
// ============================================================
async function expDelEstudiante() {
  const lista = await API.experiencias.listar();
  const enCurso = lista.filter((e) => e.estado === 'EN_CURSO');
  const elegida = enCurso.find((e) => e.id === state.expEstudiante?.id) || enCurso[0] || null;
  state.expEstudiante = elegida;
  state.expsEstudiante = enCurso;
  return elegida;
}

/** Si el estudiante tiene más de una experiencia en curso, le deja elegir en cuál trabajar. */
function selectorExp() {
  const lista = state.expsEstudiante || [];
  if (lista.length < 2) return '';
  return `<div class="field selector-exp"><label for="selExp">Experiencia</label>
    <select id="selExp" data-cambio="exp-estudiante">${lista.map((x) => `<option value="${x.id}" ${x.id === state.expEstudiante?.id ? 'selected' : ''}>${esc(x.titulo)}</option>`).join('')}</select></div>`;
}

async function cargarDatos(screen) {
  const p = state.params;
  const C = state.cache;
  switch (screen) {
    case 'inicio': {
      if (state.role === 'docente') C.inicio = await API.seguimiento.miAula();
      else if (state.role === 'estudiante') {
        C.inicio = await API.seguimiento.miReto();
        if (C.inicio.length && !C.inicio.some((r) => r.experiencia.id === state.expEstudiante?.id)) state.expEstudiante = { id: C.inicio[0].experiencia.id };
        C.aportes = {};
        for (const r of C.inicio) {
          if (r.experiencia.faseActual === 'IDEAR') C.aportes[r.experiencia.id] = await API.experiencias.aportes(r.experiencia.id);
        }
      } else C.inicio = await API.seguimiento.resumen();
      break;
    }
    case 'experiencias':
      C.experiencias = await API.experiencias.listar();
      break;
    case 'nueva-experiencia': {
      const esAdmin = state.role === 'coordinador';
      const [grupos, docentes, exp] = await Promise.all([
        esAdmin ? API.grupos.listar() : API.grupos.misGrupos(),
        esAdmin ? API.usuarios.listar({ rol: 'DOCENTE', limit: 100 }).then((r) => r.items || r) : [],
        p.id ? API.experiencias.obtener(p.id) : null,
      ]);
      C.formExp = { grupos, docentes, exp };
      break;
    }
    case 'experiencia': {
      const exp = await API.experiencias.obtener(p.id);
      const faseVista = state.ui.faseVista || exp.faseActual || 'IDEAR';
      state.ui.faseVista = faseVista;
      const gestiona = state.role === 'docente' || state.role === 'coordinador';
      const iniciada = exp.estado === 'EN_CURSO' || exp.estado === 'CERRADA';
      const [tablero, aportes, evaluacion, resumen, emociones] = await Promise.all([
        exp.estado === 'EN_CURSO' ? API.experiencias.tablero(exp.id) : null,
        iniciada ? API.experiencias.aportes(exp.id) : [],
        iniciada ? API.experiencias.evaluacion(exp.id, faseVista) : null,
        iniciada && (faseVista === 'CONSOLIDAR' || exp.estado === 'CERRADA') ? API.experiencias.resumenCierre(exp.id) : null,
        gestiona && exp.estado === 'EN_CURSO' ? API.experiencias.emociones(exp.id) : [],
      ]);
      C.experiencia = { exp, tablero, aportes, evaluacion, resumen, emociones };
      break;
    }
    case 'equipo': {
      let equipo;
      if (state.role === 'estudiante') {
        const exp = await expDelEstudiante();
        if (!exp) { C.equipo = null; break; }
        equipo = await API.experiencias.miEquipo(exp.id).catch((e) => { if (e.status === 404) return null; throw e; });
      } else {
        equipo = await API.equipos.obtener(p.id);
      }
      const diagnostico = equipo && equipo.estadoPlan !== 'APROBADO' ? await API.equipos.diagnostico(equipo.id) : null;
      C.equipo = equipo ? { equipo, diagnostico } : null;
      break;
    }
    case 'ficha': {
      const gestiona = state.role === 'docente' || state.role === 'coordinador';
      const [ficha, exp, rubricas] = await Promise.all([
        API.experiencias.ficha(p.exp, p.est),
        API.experiencias.obtener(p.exp),
        gestiona ? API.rubricas.listar(p.exp) : [],
      ]);
      C.ficha = { ...ficha, exp, rubricas };
      break;
    }
    case 'bitacora': {
      const exp = await expDelEstudiante();
      const [entradas, notifs] = exp ? await Promise.all([API.bitacoras.listar({ experienciaId: exp.id }), API.notificaciones.listar(true)]) : [[], []];
      const pausa = notifs.find((n) => n.entidadTipo === 'Pausa' && n.entidadId === exp?.id) || null;
      C.bitacora = { exp, entradas, pausa };
      break;
    }
    case 'evaluaciones': {
      const exp = await expDelEstudiante();
      C.evaluaciones = exp
        ? { exp, pendientes: await API.experiencias.pendientes(exp.id), ficha: await API.experiencias.ficha(exp.id, state.usuario.id) }
        : { exp: null };
      break;
    }
    case 'banco':
      C.banco = await API.rubricas.listar();
      break;
    case 'grupos': {
      if (state.role === 'coordinador') {
        const [grupos, docentes] = await Promise.all([API.grupos.listar(), API.usuarios.listar({ rol: 'DOCENTE', limit: 100 })]);
        C.grupos = { grupos, docentes: docentes.items || docentes };
      } else {
        C.grupos = { grupos: await API.grupos.misGrupos(), docentes: [] };
      }
      break;
    }
    case 'docentes':
    case 'estudiantes': {
      const rol = screen === 'docentes' ? 'DOCENTE' : 'ESTUDIANTE';
      const [usuarios, grupos] = await Promise.all([API.usuarios.listar({ rol, limit: 100 }), API.grupos.listar()]);
      C.usuarios = { items: usuarios.items || usuarios, grupos };
      break;
    }
    case 'informes':
      C.informes = await API.seguimiento.resumen();
      break;
    case 'notificaciones':
      C.notificaciones = await API.notificaciones.listar();
      break;
    default:
      break;
  }
}

// ============================================================
// DOCENTE · MI AULA
// ============================================================
function tarjetaEquipo(e, expId) {
  return `<div class="card equipo-card estado-${e.estado}">
    <div class="page-head-row" style="margin-bottom:6px;">
      <div><b>${esc(e.nombre)}</b><div class="list-row-sub">${e.integrantes.map((i) => esc(i.nombre.split(' ')[0])).join(', ')}</div></div>
      ${badge(etq('estadoEquipo', e.estado), BADGE_EQUIPO[e.estado])}
    </div>
    <div class="mini-datos">
      <span>${badge(etq('estadoPlan', e.estadoPlan), BADGE_PLAN[e.estadoPlan])}</span>
      <span>Tareas: <b>${e.tareas.hechas}/${e.tareas.total}</b>${e.tareas.vencidas ? ` · <b class="txt-alerta">${e.tareas.vencidas} vencida(s)</b>` : ''}</span>
      <span>Bitácora: ${e.ultimaBitacora ? hace(e.ultimaBitacora) : 'sin registro'}</span>
      <span>Ánimo: ${dotSem('VERDE')}${e.semaforo.VERDE} ${dotSem('AMARILLO')}${e.semaforo.AMARILLO} ${dotSem('ROJO')}${e.semaforo.ROJO}</span>
    </div>
    ${e.alertas.length ? `<ul class="lista-alertas">${e.alertas.map((a) => `<li class="${a.nivel === 'ALTA' ? 'alta' : ''}">${esc(a.mensaje)}</li>`).join('')}</ul>` : '<p class="field-hint">Sin alertas.</p>'}
    <div class="acciones" style="margin-top:10px;">
      <button type="button" class="btn btn-primary btn-sm" data-accion="ir" data-pantalla="equipo" data-id="${e.id}" data-exp="${expId}">Seguimiento del equipo →</button>
    </div>
  </div>`;
}

function pMiAula() {
  const d = state.cache.inicio;
  const nueva = '<button type="button" class="btn btn-primary" data-accion="ir" data-pantalla="nueva-experiencia">+ Preparar experiencia</button>';
  if (!d.enCurso.length && !d.enPreparacion.length) {
    return `<div class="page-head"><h1>Mi aula</h1></div>${emptyState('Todavía no tienes experiencias de aula.', 'Prepara una experiencia: el reto o pregunta detonante, los objetivos, los productos esperados y los equipos. Luego la inicias en la fase Idear.', ['+ Preparar experiencia', 'nueva-experiencia'])}`;
  }
  return `
    <div class="page-head page-head-row"><div><h1>Mi aula</h1><p>Así van tus experiencias. Los colores de cada equipo se calculan solos con sus tareas, bitácora, evidencias y semáforo.</p></div>${nueva}</div>
    ${d.enCurso.map((t) => {
      const x = t.experiencia;
      return `<section class="section-gap">
        <div class="card">
          <div class="page-head-row"><div>
            <h2 class="h2">${esc(x.titulo)}</h2>
            <div class="list-row-sub">Grupo ${esc(t.grupo.nombre)} · ${x.faseInfo ? `Fase <b>${esc(x.faseInfo.nombre)}</b>` : ''}${x.diasRestantesFase !== null ? ` · ${x.diasRestantesFase >= 0 ? `quedan ${x.diasRestantesFase} días previstos` : `${-x.diasRestantesFase} días más de lo previsto`}` : ''}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="experiencia" data-id="${x.id}">Abrir experiencia →</button></div>
          ${cicloHtml(x)}
          ${x.faseInfo ? `<p class="paso-ayuda"><b>Tú:</b> ${esc(x.faseInfo.docente)}</p>` : ''}
          <div class="grid grid-4">
            <div class="stat-card"><div class="stat-label">Equipos</div><div class="stat-value">${t.resumen.equipos}</div></div>
            <div class="stat-card"><div class="stat-label">Al día</div><div class="stat-value txt-ok">${t.resumen.alDia}</div></div>
            <div class="stat-card"><div class="stat-label">Atención</div><div class="stat-value txt-warn">${t.resumen.atencion}</div></div>
            <div class="stat-card"><div class="stat-label">En riesgo</div><div class="stat-value txt-alerta">${t.resumen.enRiesgo}</div></div>
          </div>
        </div>
        <div class="grid grid-2" style="margin-top:14px;">${t.equipos.map((e) => tarjetaEquipo(e, x.id)).join('')}</div>
      </section>`;
    }).join('')}
    ${d.enPreparacion.length ? `<div class="card"><div class="card-title">En preparación</div>
      ${d.enPreparacion.map((x) => `<div class="list-row"><div class="list-row-main"><div><div class="list-row-title">${esc(x.titulo)}</div><div class="list-row-sub">Grupo ${esc(x.grupo.nombre)} · ${x._count.equipos} equipo(s) · inicia ${fecha(x.fechaInicio)}</div></div></div>
      <button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="experiencia" data-id="${x.id}">Abrir</button></div>`).join('')}</div>` : ''}`;
}

// ============================================================
// EXPERIENCIAS: LISTA Y PREPARACIÓN
// ============================================================
function pExperiencias() {
  const lista = state.cache.experiencias || [];
  const puedeCrear = state.role === 'docente' || state.role === 'coordinador';
  return `
    <div class="page-head page-head-row"><div><h1>Experiencias de aula</h1><p>Cada experiencia es un reto o pregunta detonante que los equipos trabajan recorriendo el ciclo de co-creación.</p></div>
    ${puedeCrear ? '<button type="button" class="btn btn-primary" data-accion="ir" data-pantalla="nueva-experiencia">+ Preparar experiencia</button>' : ''}</div>
    ${lista.length ? `<div class="grid grid-2">${lista.map((x) => `
      <div class="card">
        <div class="page-head-row"><b>${esc(x.titulo)}</b>${badge(etq('estadoExp', x.estado), BADGE_EXP[x.estado])}</div>
        <p class="reto-mini">${esc(x.retoPregunta)}</p>
        <div class="list-row-sub">Grupo ${esc(x.grupo.nombre)} · ${esc(x.docente.nombre)} · ${fecha(x.fechaInicio)} – ${fecha(x.fechaFin)} · ${x._count.equipos} equipo(s)</div>
        ${x.estado === 'EN_CURSO' ? cicloHtml(x) : ''}
        <button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px;" data-accion="ir" data-pantalla="experiencia" data-id="${x.id}">Abrir →</button>
      </div>`).join('')}</div>` : emptyState('No hay experiencias todavía.')}`;
}

function pFormExperiencia() {
  const { grupos, docentes, exp } = state.cache.formExp;
  const x = exp || {};
  const hoy = new Date();
  const roles = x.rolesColaborativos || state.marco?.rolesSugeridos || [];
  if (!grupos.length) return emptyState('No tienes grupos asignados.', 'Pide a la coordinación que te asigne un grupo para poder preparar experiencias.');
  return `
    <div class="page-head"><h1>${exp ? 'Editar experiencia' : 'Preparar experiencia de aula'}</h1>
      <p>Antes del ciclo defines el reto, lo que se espera lograr y cómo se valorará. Puedes editarlo después.</p></div>
    <form class="card" data-form="experiencia" ${exp ? `data-id="${x.id}"` : ''} novalidate>
      <div class="card-title">1. El reto</div>
      <div class="field"><label for="fxTitulo">Nombre de la experiencia <span class="req">*</span></label><input type="text" id="fxTitulo" name="titulo" value="${esc(x.titulo)}" required maxlength="150" placeholder="Ej: Energía para mi barrio"></div>
      <div class="field"><label for="fxReto">Pregunta detonante o reto <span class="req">*</span></label><textarea id="fxReto" name="retoPregunta" required placeholder="Ej: ¿Cómo podríamos llevar energía limpia a un espacio del barrio?">${esc(x.retoPregunta)}</textarea></div>
      <div class="grid grid-2">
        <div class="field"><label for="fxGrupo">Grupo <span class="req">*</span></label><select id="fxGrupo" name="grupoId" required ${exp && x.estado === 'EN_CURSO' ? 'disabled' : ''}>
          ${grupos.map((g) => `<option value="${g.id}" ${x.grupoId === g.id || x.grupo?.id === g.id ? 'selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select></div>
        ${state.role === 'coordinador' && !exp ? `<div class="field"><label for="fxDocente">Docente a cargo <span class="req">*</span></label><select id="fxDocente" name="docenteId" required>${docentes.map((d) => `<option value="${d.id}">${esc(d.nombre)}</option>`).join('')}</select></div>` : ''}
      </div>
      <div class="grid grid-2">
        <div class="field"><label for="fxIni">Inicio <span class="req">*</span></label><input type="date" id="fxIni" name="fechaInicio" value="${isoDia(x.fechaInicio || hoy)}" required></div>
        <div class="field"><label for="fxFin">Cierre <span class="req">*</span></label><input type="date" id="fxFin" name="fechaFin" value="${isoDia(x.fechaFin || new Date(hoy.getTime() + 28 * 86400000))}" required></div>
      </div>
      <p class="field-hint">El periodo se reparte entre las cinco fases; luego lo ajustas si lo necesitas.</p>
      <div class="card-title" style="margin-top:18px;">2. Lo que se espera</div>
      <div class="field"><label for="fxObj">Objetivos</label><textarea id="fxObj" name="objetivos">${esc(x.objetivos)}</textarea></div>
      <div class="field"><label for="fxComp">Competencias (una por línea)</label><textarea id="fxComp" name="competencias">${esc((x.competencias || []).join('\n'))}</textarea></div>
      <div class="field"><label for="fxProd">Productos esperados</label><textarea id="fxProd" name="productosEsperados">${esc(x.productosEsperados)}</textarea></div>
      <div class="field"><label for="fxMicro">Micro-entregables sugeridos (uno por línea)</label><textarea id="fxMicro" name="microentregablesSugeridos" placeholder="Ej: Lista de materiales&#10;Boceto del prototipo">${esc((x.microentregablesSugeridos || []).join('\n'))}</textarea>
        <p class="field-hint">Ayudan a los equipos a planificar: aparecen como punto de partida en su plan de acción.</p></div>
      <div class="field"><label for="fxCrit">Criterios de valoración</label><textarea id="fxCrit" name="criteriosValoracion">${esc(x.criteriosValoracion)}</textarea></div>
      <div class="card-title" style="margin-top:18px;">3. Recursos y roles</div>
      <div class="field"><label for="fxRec">Recursos (matriz de trabajo, agenda de aprendizaje, fichas…)</label><textarea id="fxRec" name="recursos">${esc(x.recursos)}</textarea></div>
      <div class="field"><label for="fxRoles">Roles colaborativos (uno por línea)</label><textarea id="fxRoles" name="rolesColaborativos">${esc(roles.join('\n'))}</textarea></div>
      <div class="msg-error" data-error hidden role="alert"></div>
      <div class="acciones">
        <button type="submit" class="btn btn-primary">${exp ? 'Guardar cambios' : 'Guardar y armar equipos →'}</button>
        <button type="button" class="btn btn-secondary" data-accion="volver">Cancelar</button>
      </div>
    </form>`;
}

// ============================================================
// EXPERIENCIA (vista del docente / coordinación)
// ============================================================
function pExperiencia() {
  const { exp, tablero } = state.cache.experiencia;
  const gestiona = (state.role === 'docente' || state.role === 'coordinador') && exp.estado !== 'CERRADA';
  const sinIniciar = exp.estado === 'BORRADOR' || exp.estado === 'PREPARADA';
  const tab = sinIniciar ? 'preparacion' : state.ui.tabExp;
  const sig = exp.faseActual ? FASES[FASES.indexOf(exp.faseActual) + 1] : null;
  const tabs = [['equipos', 'Equipos'], ['fase', `Fase: ${NOMBRE_FASE[state.ui.faseVista]}`], ['evaluacion', 'Evaluación'], ['preparacion', 'Preparación']];

  return `
    <div class="page-head">
      <button type="button" class="btn-link" data-accion="ir" data-pantalla="${state.role === 'docente' ? 'inicio' : 'experiencias'}">← Volver</button>
      <div class="page-head-row"><h1>${esc(exp.titulo)}</h1>${badge(etq('estadoExp', exp.estado), BADGE_EXP[exp.estado])}</div>
      <p class="reto">${esc(exp.retoPregunta)}</p>
      <p class="list-row-sub">Grupo ${esc(exp.grupo.nombre)} · ${esc(exp.docente.nombre)} · ${fechaLarga(exp.fechaInicio)} – ${fechaLarga(exp.fechaFin)}</p>
    </div>
    ${!sinIniciar ? `<div class="card section-gap">
      ${cicloHtml(exp, { clicable: true, vista: state.ui.faseVista })}
      ${exp.faseInfo ? `<p class="paso-ayuda"><b>${esc(exp.faseInfo.nombre)}:</b> ${esc(exp.faseInfo.proposito)}<br><b>Estudiantes:</b> ${esc(exp.faseInfo.estudiante)}<br><b>Docente:</b> ${esc(exp.faseInfo.docente)}</p>` : ''}
      ${gestiona && exp.estado === 'EN_CURSO' ? `<div class="acciones">
        ${sig ? `<button type="button" class="btn btn-primary" data-accion="avanzar">Pasar a ${NOMBRE_FASE[sig]} →</button>` : ''}
        <button type="button" class="btn btn-secondary" data-accion="mostrar" data-objetivo="panelIterar">↺ Iterar</button>
        <button type="button" class="btn btn-secondary" data-accion="mostrar" data-objetivo="panelPausa">⏸ Pausa metacognitiva</button>
        <button type="button" class="btn btn-secondary" data-accion="alertas">Revisar alertas ahora</button>
        <button type="button" class="btn btn-secondary" data-accion="informe" data-id="${exp.id}">⬇ Informe</button>
      </div>
      <form class="subpanel" id="panelIterar" data-form="iterar" hidden>
        <p class="paso-ayuda">Iterar es volver a una fase para mejorar lo hecho. Se abre una nueva vuelta del ciclo y se conserva todo lo anterior.</p>
        <div class="field"><label for="itFase">Volver a</label><select id="itFase" name="fase">${FASES.slice(0, FASES.indexOf(exp.faseActual) + 1).map((f) => `<option value="${f}">${NOMBRE_FASE[f]}</option>`).join('')}</select></div>
        <div class="field"><label for="itMotivo">¿Por qué?</label><input type="text" id="itMotivo" name="motivo" placeholder="Ej: falta medir en la tarde"></div>
        <button type="submit" class="btn btn-primary btn-sm">Iterar</button>
      </form>
      <form class="subpanel" id="panelPausa" data-form="pausa" hidden>
        <p class="paso-ayuda">Llega como aviso a cada estudiante y la responde en su bitácora.</p>
        <div class="chips">${['¿Qué estrategia te está funcionando?', '¿Qué no has entendido todavía?', '¿Cómo te estás sintiendo con tu equipo?', '¿Qué harías distinto si empezaras hoy?'].map((q) => `<button type="button" class="chip" data-accion="chip" data-destino="pausaPregunta" data-texto="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="field" style="margin-top:10px;"><label for="pausaPregunta">Pregunta</label><input type="text" id="pausaPregunta" name="pregunta" required minlength="5"></div>
        <button type="submit" class="btn btn-primary btn-sm">Enviar a los estudiantes</button>
      </form>` : ''}
      ${exp.estado === 'CERRADA' ? `<div class="acciones"><button type="button" class="btn btn-secondary" data-accion="informe" data-id="${exp.id}">⬇ Informe</button></div>` : ''}
    </div>
    <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button type="button" class="tab ${tab === k ? 'active' : ''}" role="tab" aria-selected="${tab === k}" data-accion="tab-exp" data-tab="${k}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${tab === 'equipos' ? panelEquipos(exp, tablero)
      : tab === 'fase' ? panelFase(exp)
      : tab === 'evaluacion' ? panelEvaluacion(exp)
      : panelPreparacion(exp, gestiona)}`;
}

function panelEquipos(exp, tablero) {
  if (!tablero) {
    return `<div class="grid grid-2">${exp.equipos.map((e) => `<div class="card"><b>${esc(e.nombre)}</b>${badge(etq('estadoPlan', e.estadoPlan), BADGE_PLAN[e.estadoPlan])}
      <div class="list-row-sub">${e.miembros.map((m) => esc(m.estudiante.nombre)).join(', ')}</div>
      <button type="button" class="btn btn-secondary btn-sm" style="margin-top:8px;" data-accion="ir" data-pantalla="equipo" data-id="${e.id}">Ver equipo →</button></div>`).join('')}</div>`;
  }
  const emo = state.cache.experiencia.emociones || [];
  const ultimos = {};
  emo.forEach((r) => { if (!ultimos[r.estudiante.id]) ultimos[r.estudiante.id] = r; });
  const rojos = Object.values(ultimos).filter((r) => r.color === 'ROJO');
  return `
    ${rojos.length ? `<div class="msg-aviso"><b>Semáforo en rojo:</b> ${rojos.map((r) => `${esc(r.estudiante.nombre)}${r.nota ? ` («${esc(r.nota)}»)` : ''}`).join('; ')}</div>` : ''}
    <div class="grid grid-2">${tablero.equipos.map((e) => tarjetaEquipo(e, exp.id)).join('')}</div>`;
}

function muroAportes(aportes, gestiona) {
  if (!aportes.length) return '<p class="field-hint">Todavía no hay aportes.</p>';
  return `<div class="muro">${aportes.map((a) => `
    <div class="aporte ${a.destacado ? 'destacado' : ''}">
      <div class="list-row-sub">${etq('tipoAporte', a.tipo)} · ${esc(a.autor.nombre)}${a.equipo ? ` · ${esc(a.equipo.nombre)}` : ''}</div>
      <p>${esc(a.texto)}</p>
      ${gestiona ? `<button type="button" class="btn-link" data-accion="destacar" data-id="${a.id}">${a.destacado ? '★ Destacado' : '☆ Destacar'}</button>` : a.destacado ? '<span class="list-row-sub">★ Destacado por el docente</span>' : ''}
    </div>`).join('')}</div>`;
}

function panelFase(exp) {
  const { aportes, tablero, resumen } = state.cache.experiencia;
  const f = state.ui.faseVista;
  const gestiona = (state.role === 'docente' || state.role === 'coordinador') && exp.estado === 'EN_CURSO';
  const info = infoFase(f);
  const instrumentos = (info.instrumentos || []).map((k) => state.marco?.instrumentos[k]?.nombre).filter(Boolean);
  let cuerpo = '';
  if (f === 'IDEAR') {
    cuerpo = `<div class="card section-gap"><div class="card-title">Muro de ideas (${aportes.length})</div>${muroAportes(aportes, gestiona)}</div>
      <form class="card" data-form="diagnostica">
        <div class="card-title">Valoración diagnóstica del grupo</div>
        <div class="field"><label for="vDiag" class="sr-only">Valoración diagnóstica</label><textarea id="vDiag" name="valoracionDiagnostica" placeholder="¿Qué saben? ¿Qué confunden? ¿Qué les interesa?" ${gestiona ? '' : 'readonly'}>${esc(exp.valoracionDiagnostica)}</textarea></div>
        ${gestiona ? '<button type="submit" class="btn btn-primary btn-sm">Guardar</button>' : ''}
      </form>`;
  } else if (f === 'PLANIFICAR') {
    cuerpo = `<div class="card"><div class="card-title">Planes de los equipos</div>
      ${exp.equipos.map((e) => `<div class="list-row"><div class="list-row-main"><div><div class="list-row-title">${esc(e.nombre)}</div><div class="list-row-sub">${e.miembros.map((m) => `${esc(m.estudiante.nombre)}${m.rol ? ` (${esc(m.rol)})` : ''}`).join(', ')}</div></div></div>
        <div class="acciones">${badge(etq('estadoPlan', e.estadoPlan), BADGE_PLAN[e.estadoPlan])}<button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="equipo" data-id="${e.id}">${e.estadoPlan === 'PROPUESTO' ? 'Revisar plan' : 'Ver plan'}</button></div></div>`).join('')}
      <p class="field-hint" style="margin-top:10px;">Para pasar a Seguir, los planes deben estar aprobados (puedes pasar de todos modos si lo decides).</p></div>`;
  } else if (f === 'SEGUIR') {
    cuerpo = tablero ? panelEquipos(exp, tablero) : '<p class="field-hint">El tablero aparece mientras la experiencia está en curso.</p>';
  } else if (f === 'REVISAR') {
    cuerpo = tablaEvaluacion(exp, 'REVISAR');
  } else if (f === 'CONSOLIDAR') {
    cuerpo = `${tablaEvaluacion(exp, 'CONSOLIDAR')}${resumen ? panelCierre(exp, resumen, gestiona && exp.faseActual === 'CONSOLIDAR') : ''}`;
  }
  return `<div class="card section-gap"><div class="card-title">${esc(info.nombre)}</div>
      <p class="paso-ayuda">${esc(info.proposito || '')}</p>
      ${instrumentos.length ? `<p class="list-row-sub">Instrumentos: ${instrumentos.map(esc).join(' · ')}</p>` : ''}
    </div>${cuerpo}`;
}

function tablaEvaluacion(exp, fase) {
  const ev = state.cache.experiencia.evaluacion;
  if (!ev || !ev.filas.length) return '<p class="field-hint">Sin valoraciones todavía.</p>';
  const gestiona = (state.role === 'docente' || state.role === 'coordinador') && exp.estado === 'EN_CURSO' && exp.faseActual === fase;
  return `<div class="card section-gap"><div class="card-title">Evaluación de ${NOMBRE_FASE[fase]}</div>
    <p class="field-hint">Nota = autoevaluación ${Math.round(ev.pesos.AUTOEVALUACION * 100)}% + coevaluación ${Math.round(ev.pesos.COEVALUACION * 100)}% + docente ${Math.round(ev.pesos.DOCENTE * 100)}% (si falta una parte se reparte su peso). Escala 1,0–5,0.</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Evaluación por estudiante"><table class="data-table">
      <thead><tr><th>Estudiante</th><th>Equipo</th><th>Auto</th><th>Co</th><th>Docente</th><th>Nota</th><th>Brecha</th>${gestiona ? '<th></th>' : ''}</tr></thead>
      <tbody>${ev.filas.map((r) => `<tr>
        <td><button type="button" class="btn-link" data-accion="ir" data-pantalla="ficha" data-exp="${exp.id}" data-est="${r.estudiante.id}">${esc(r.estudiante.nombre)}</button></td>
        <td>${esc(r.equipo.nombre)}</td><td>${nota(r.autoevaluacion)}</td><td>${nota(r.coevaluacion)}</td><td>${nota(r.docente)}</td>
        <td><b>${nota(r.nota)}</b> ${r.nivel ? `<span class="list-row-sub">${etq('nivel', r.nivel)}</span>` : ''}</td>
        <td>${r.brechaAutoCo === null ? '—' : `<span class="${Math.abs(r.brechaAutoCo) >= 1 ? 'txt-alerta' : ''}">${r.brechaAutoCo > 0 ? '+' : ''}${nota(r.brechaAutoCo)}</span>`}</td>
        ${gestiona ? `<td><button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="ficha" data-exp="${exp.id}" data-est="${r.estudiante.id}">Valorar</button></td>` : ''}
      </tr>`).join('')}</tbody></table></div>
    <p class="field-hint">Una brecha grande (±1,0) entre autoevaluación y coevaluación es una buena conversación para Revisar.</p></div>`;
}

function panelEvaluacion(exp) {
  return `<div class="tabs" role="tablist" aria-label="Fase evaluada">${FASES.map((f) => `<button type="button" class="tab ${state.ui.faseVista === f ? 'active' : ''}" data-accion="ver-fase" data-fase="${f}" data-mantener-tab="1">${NOMBRE_FASE[f]}</button>`).join('')}</div>${tablaEvaluacion(exp, state.ui.faseVista)}`;
}

function panelCierre(exp, r, editable) {
  const filasTiempo = r.tiempos.map((t) => `<tr><td>${NOMBRE_FASE[t.fase]}${t.iteracion > 1 ? ` (vuelta ${t.iteracion})` : ''}</td><td>${t.diasPrevistos ?? '—'}</td><td>${t.diasReales ?? '—'}</td></tr>`).join('');
  const cierre = exp.cierre;
  return `<div class="card section-gap"><div class="card-title">Datos para el cierre (se calculan solos)</div>
    <div class="grid grid-4">
      <div class="stat-card"><div class="stat-label">Tareas hechas</div><div class="stat-value">${r.tareas.hechas}/${r.tareas.total}</div><div class="stat-sub">${r.tareas.aTiempo} a tiempo</div></div>
      <div class="stat-card"><div class="stat-label">Evidencias</div><div class="stat-value">${Object.values(r.evidencias).reduce((a, b) => a + b, 0)}</div><div class="stat-sub">${Object.entries(r.evidencias).map(([k, v]) => `${etq('tipoEvidencia', k)}: ${v}`).join(' · ')}</div></div>
      <div class="stat-card"><div class="stat-label">Radar inicial → final</div><div class="stat-value">${nota(r.radar.inicial)} → ${nota(r.radar.final)}</div></div>
      <div class="stat-card"><div class="stat-label">Semáforo</div><div class="stat-value" style="font-size:16px;">${dotSem('VERDE')} ${r.semaforo.VERDE || 0} ${dotSem('AMARILLO')} ${r.semaforo.AMARILLO || 0} ${dotSem('ROJO')} ${r.semaforo.ROJO || 0}</div></div>
    </div>
    <div class="table-wrap" style="margin-top:12px;"><table class="data-table"><thead><tr><th>Fase</th><th>Días previstos</th><th>Días reales</th></tr></thead><tbody>${filasTiempo}</tbody></table></div>
  </div>
  ${cierre ? `<div class="card"><div class="card-title">Cierre del docente</div>
      ${[['Evidencias', cierre.analisisEvidencias], ['Tiempos', cierre.analisisTiempos], ['Recursos', cierre.analisisRecursos], ['Lecciones', cierre.lecciones]].map(([t, v]) => `<p><b>${t}:</b> ${esc(v || '—')}</p>`).join('')}</div>`
    : editable ? `<form class="card" data-form="cerrar">
      <div class="card-title">Cerrar la experiencia</div>
      <div class="field"><label for="ciEvid">Análisis de evidencias</label><textarea id="ciEvid" name="analisisEvidencias"></textarea></div>
      <div class="field"><label for="ciTiempo">Análisis de tiempos</label><textarea id="ciTiempo" name="analisisTiempos" placeholder="Compara días previstos y reales."></textarea></div>
      <div class="field"><label for="ciRec">Análisis de recursos</label><textarea id="ciRec" name="analisisRecursos"></textarea></div>
      <div class="field"><label for="ciLec">Lecciones para la próxima experiencia</label><textarea id="ciLec" name="lecciones"></textarea></div>
      <div class="msg-error" data-error hidden role="alert"></div>
      <button type="submit" class="btn btn-primary">Cerrar experiencia</button></form>` : ''}`;
}

function panelPreparacion(exp, gestiona) {
  const asignados = new Set(exp.equipos.flatMap((e) => e.miembros.map((m) => m.estudianteId)));
  const libres = (exp.grupo.estudiantes || []).filter((s) => !asignados.has(s.id));
  const editableEquipos = gestiona && exp.estado !== 'CERRADA';
  const datos = [['Objetivos', exp.objetivos], ['Competencias', (exp.competencias || []).join(' · ')], ['Productos esperados', exp.productosEsperados], ['Micro-entregables sugeridos', (exp.microentregablesSugeridos || []).join(' · ')], ['Criterios de valoración', exp.criteriosValoracion], ['Recursos', exp.recursos], ['Roles colaborativos', (exp.rolesColaborativos || []).join(' · ')]];
  return `
    <div class="card section-gap">
      <div class="page-head-row"><div class="card-title">Preparación</div>${gestiona ? `<button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="nueva-experiencia" data-id="${exp.id}">Editar</button>` : ''}</div>
      ${datos.map(([t, v]) => `<p class="dato"><b>${t}:</b> ${esc(v || '—')}</p>`).join('')}
      <p class="dato"><b>Fechas previstas:</b> ${exp.fases.filter((f) => f.iteracion === 1).map((f) => `${NOMBRE_FASE[f.fase]} ${fecha(f.fechaInicioPrevista)}–${fecha(f.fechaFinPrevista)}`).join(' · ')}</p>
    </div>
    <div class="card section-gap">
      <div class="card-title">Equipos (${exp.equipos.length})</div>
      ${exp.equipos.map((e) => `<div class="list-row"><div class="list-row-main"><div><div class="list-row-title">${esc(e.nombre)}</div><div class="list-row-sub">${e.miembros.map((m) => esc(m.estudiante.nombre)).join(', ') || 'Sin integrantes'}</div></div></div>
        ${editableEquipos && exp.estado !== 'EN_CURSO' ? `<button type="button" class="btn-link" data-accion="eliminar-equipo" data-id="${e.id}">Quitar</button>` : ''}</div>`).join('') || '<p class="field-hint">Aún no hay equipos.</p>'}
      ${editableEquipos && libres.length ? `
        <form class="subpanel" data-form="equipo">
          <div class="card-title">Nuevo equipo</div>
          <div class="field"><label for="eqNombre">Nombre</label><input type="text" id="eqNombre" name="nombre" required maxlength="60" value="Equipo ${exp.equipos.length + 1}"></div>
          <fieldset class="field"><legend class="field-label">Integrantes sin equipo (${libres.length})</legend>
            <div class="checks">${libres.map((s) => `<label class="check"><input type="checkbox" name="miembro" value="${s.id}"> ${esc(s.nombre)}</label>`).join('')}</div></fieldset>
          <div class="msg-error" data-error hidden role="alert"></div>
          <div class="acciones"><button type="submit" class="btn btn-primary btn-sm">Crear equipo</button></div>
        </form>
        <form class="subpanel" data-form="equipos-auto">
          <div class="card-title">O armarlos al azar</div>
          <div class="field"><label for="eqTam">Estudiantes por equipo</label><input type="number" id="eqTam" name="tam" min="2" max="8" value="4" style="max-width:120px;"></div>
          <button type="submit" class="btn btn-secondary btn-sm">Repartir a los ${libres.length} estudiantes sin equipo</button>
        </form>` : ''}
      ${editableEquipos && !libres.length && exp.grupo.estudiantes ? '<p class="msg-ok">Todos los estudiantes del grupo tienen equipo.</p>' : ''}
    </div>
    ${gestiona && (exp.estado === 'BORRADOR' || exp.estado === 'PREPARADA') ? `<div class="card">
      <div class="card-title">Iniciar el ciclo</div>
      <p class="paso-ayuda">Al iniciar, la experiencia entra en <b>Idear</b> y los estudiantes reciben un aviso.</p>
      <div class="acciones"><button type="button" class="btn btn-primary" data-accion="iniciar" ${exp.equipos.length ? '' : 'disabled'}>Iniciar en Idear →</button>
      <button type="button" class="btn btn-secondary" data-accion="eliminar-exp">Eliminar experiencia</button></div>
    </div>` : ''}`;
}

// ============================================================
// EQUIPO (estudiante: trabajar · docente: acompañar)
// ============================================================
function tareaHtml(t, editable) {
  const vencida = t.estado !== 'HECHA' && new Date(t.fechaLimite) < new Date();
  return `<div class="tarea ${vencida ? 'vencida' : ''} ${t.estado === 'HECHA' ? 'hecha' : ''}">
    <div class="tarea-main">
      <div class="list-row-title">${esc(t.titulo)}</div>
      <div class="list-row-sub">${esc(t.responsable?.nombre)} · <span class="tarea-fecha">${vencida ? 'venció ' : 'para el '}${fecha(t.fechaLimite)}</span>${t.entregable ? ` · ${esc(t.entregable)}` : ''}</div>
    </div>
    ${badge(etq('prioridad', t.prioridad), BADGE_PRIO[t.prioridad])}
    ${editable ? `<label class="sr-only" for="est-${t.id}">Estado de ${esc(t.titulo)}</label><select id="est-${t.id}" class="select-sm" data-cambio="estado-tarea" data-id="${t.id}">${Object.keys(ETQ.estadoTarea).map((k) => `<option value="${k}" ${t.estado === k ? 'selected' : ''}>${ETQ.estadoTarea[k]}</option>`).join('')}</select>` : badge(etq('estadoTarea', t.estado), t.estado === 'HECHA' ? 'ok' : t.estado === 'BLOQUEADA' ? 'danger' : 'neutral')}
  </div>`;
}

function grafoHtml(e) {
  const g = e.grafo;
  if (!g && !e.grafoImagenUrl) return '<p class="field-hint">Sin grafo todavía.</p>';
  return `${g ? `<div class="chips">${(g.conceptos || []).map((c) => `<span class="chip chip-estatico">${esc(c)}</span>`).join('')}</div>
    <ul class="relaciones">${(g.relaciones || []).map((r) => `<li><b>${esc(r.desde)}</b> <span class="flecha">— ${esc(r.tipo || 'se relaciona con')} →</span> <b>${esc(r.hacia)}</b></li>`).join('')}</ul>` : ''}
    ${e.grafoImagenUrl ? `<a href="${esc(archivoUrl(e.grafoImagenUrl))}" target="_blank" rel="noopener"><img class="foto" src="${esc(archivoUrl(e.grafoImagenUrl))}" alt="Foto del grafo del equipo"></a>` : ''}`;
}

function adjuntoHtml(url) {
  if (!url) return '';
  const u = esc(archivoUrl(url));
  if (/\.(jpe?g|png|webp|heic)$/i.test(url)) return `<a href="${u}" target="_blank" rel="noopener"><img class="foto" src="${u}" alt="Archivo adjunto"></a>`;
  if (/\.(mp3|m4a|wav|ogg|webm)$/i.test(url)) return `<audio controls src="${u}"></audio>`;
  return `<a href="${u}" target="_blank" rel="noopener">Ver archivo adjunto</a>`;
}

function bitacoraEntradaHtml(b, gestiona) {
  const preguntas = Object.fromEntries((state.marco?.fases || []).flatMap((f) => f.preguntasBitacora.map((q) => [q.clave, q.texto])));
  const r = b.respuestas || {};
  return `<div class="entrada">
    <div class="list-row-sub">${esc(b.autor?.nombre)} · ${NOMBRE_FASE[b.fase]} · ${fechaLarga(b.createdAt)}${b.esPausa ? ' · pausa metacognitiva' : ''}${b.alcance === 'INDIVIDUAL' ? ' · personal' : ''}</div>
    ${b.esPausa ? `<p><b>${esc(r.pregunta || 'Pausa')}</b><br>${esc(r.pausa)}</p>` : Object.entries(r).map(([k, v]) => `<p><b>${esc(preguntas[k] || k)}</b><br>${esc(v)}</p>`).join('')}
    ${adjuntoHtml(b.archivoUrl)}
    ${b.retroalimentacion ? `<p class="retro">💬 ${esc(b.retroalimentacion)}</p>` : gestiona ? `<form class="form-inline" data-form="retro-bitacora" data-id="${b.id}"><label class="sr-only" for="rb-${b.id}">Comentario</label><input type="text" id="rb-${b.id}" name="texto" placeholder="Comentario para el equipo" required minlength="2"><button type="submit" class="btn btn-secondary btn-sm">Comentar</button></form>` : ''}
  </div>`;
}

function pEquipo() {
  const d = state.cache.equipo;
  const esEst = state.role === 'estudiante';
  if (!d) {
    return esEst
      ? selectorExp() + emptyState(state.expEstudiante ? 'Todavía no perteneces a un equipo.' : 'No tienes una experiencia en curso.', 'Tu docente arma los equipos al preparar la experiencia.')
      : emptyState('No se encontró el equipo.');
  }
  const { equipo: e, diagnostico } = d;
  const x = e.experiencia;
  const enCurso = x.estado === 'EN_CURSO';
  const fase = x.faseActual;
  const iFase = FASES.indexOf(fase);
  const trabaja = enCurso && (esEst || state.role === 'docente' || state.role === 'coordinador');
  const docente = !esEst && state.role !== 'directivo';
  const planEditable = trabaja && esEst && e.estadoPlan !== 'PROPUESTO';
  const pendientesSugeridos = (x.microentregablesSugeridos || []).filter((m) => !e.tareas.some((t) => t.titulo.toLowerCase() === m.toLowerCase()));
  const roles = x.rolesColaborativos || [];

  const seccionPlan = `
    <div class="card section-gap" id="plan">
      <div class="page-head-row"><div class="card-title">Plan de acción</div>${badge(etq('estadoPlan', e.estadoPlan), BADGE_PLAN[e.estadoPlan])}</div>
      ${e.comentarioPlan ? `<p class="retro">💬 ${esc(e.comentarioPlan)}</p>` : ''}
      ${diagnostico ? `<div class="${diagnostico.listo ? 'msg-ok' : 'msg-aviso'}">
        ${diagnostico.listo ? '✓ El plan está completo.' : '<b>Le falta al plan:</b>'}
        ${diagnostico.problemas.length ? `<ul>${diagnostico.problemas.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${diagnostico.sugerencias.length ? `<p style="margin-top:6px;"><b>Sugerencias:</b></p><ul>${diagnostico.sugerencias.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <p class="carga">Tareas por integrante: ${diagnostico.cargaPorIntegrante.map((c) => `${esc(c.nombre.split(' ')[0])} <b>${c.tareas}</b>`).join(' · ')}</p>
      </div>` : ''}
      ${e.tareas.length ? e.tareas.map((t) => tareaHtml(t, trabaja && (esEst || docente))).join('') : '<p class="field-hint">Sin tareas todavía.</p>'}
      ${trabaja && esEst && iFase >= 1 ? `
        <form class="subpanel" data-form="tarea">
          <div class="card-title">Nueva tarea (micro-entregable)</div>
          ${pendientesSugeridos.length ? `<p class="field-hint">Sugeridos por el docente:</p><div class="chips">${pendientesSugeridos.map((m) => `<button type="button" class="chip" data-accion="chip" data-destino="taTitulo" data-texto="${esc(m)}">+ ${esc(m)}</button>`).join('')}</div>` : ''}
          <div class="field" style="margin-top:10px;"><label for="taTitulo">¿Qué hay que entregar? <span class="req">*</span></label><input type="text" id="taTitulo" name="titulo" required minlength="3" maxlength="200"></div>
          <div class="grid grid-2">
            <div class="field"><label for="taResp">Responsable (una persona) <span class="req">*</span></label><select id="taResp" name="responsableId" required><option value="">Elige</option>${e.miembros.map((m) => `<option value="${m.estudianteId}">${esc(m.estudiante.nombre)}</option>`).join('')}</select></div>
            <div class="field"><label for="taFecha">Fecha límite <span class="req">*</span></label><input type="date" id="taFecha" name="fechaLimite" required max="${isoDia(x.fechaFin)}"></div>
          </div>
          <fieldset class="field"><legend class="field-label">Prioridad <span class="req">*</span></legend>${opcionesRadio('prioridad', [['ALTA', 'Alta: no puede faltar'], ['MEDIA', 'Media'], ['BAJA', 'Baja: si hay tiempo']])}</fieldset>
          <div class="field"><label for="taRec">Recursos</label><input type="text" id="taRec" name="recursos" maxlength="500"></div>
          <div class="msg-error" data-error hidden role="alert"></div>
          <button type="submit" class="btn btn-primary btn-sm">Agregar tarea</button>
        </form>` : ''}
      ${trabaja && esEst && fase === 'PLANIFICAR' && (e.estadoPlan === 'BORRADOR' || e.estadoPlan === 'REQUIERE_AJUSTES') ? `<div class="acciones" style="margin-top:12px;"><button type="button" class="btn btn-primary" data-accion="proponer-plan" ${diagnostico && !diagnostico.listo ? 'aria-describedby="plan"' : ''}>Enviar plan al docente</button></div>` : ''}
      ${docente && enCurso && e.estadoPlan === 'PROPUESTO' ? `<form class="subpanel" data-form="revisar-plan">
          <div class="card-title">Revisar el plan</div>
          <div class="field"><label for="rpCom">Comentario para el equipo</label><textarea id="rpCom" name="comentario" placeholder="Ej: buen reparto; adelanten la primera prueba."></textarea></div>
          <div class="acciones"><button type="submit" class="btn btn-primary" value="si">✓ Aprobar plan</button><button type="submit" class="btn btn-secondary" value="no">Pedir ajustes</button></div>
        </form>` : ''}
    </div>`;

  const seccionRoles = `
    <div class="card section-gap">
      <div class="card-title">Integrantes y roles</div>
      ${planEditable && iFase <= 1 ? `<form data-form="roles">
          ${e.miembros.map((m) => `<div class="field fila-rol"><label for="rol-${m.estudianteId}">${esc(m.estudiante.nombre)}</label>
            <select id="rol-${m.estudianteId}" name="${m.estudianteId}"><option value="">Sin rol</option>${roles.map((r) => `<option ${m.rol === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`).join('')}
          <button type="submit" class="btn btn-secondary btn-sm">Guardar roles</button></form>`
        : e.miembros.map((m) => `<div class="list-row"><div class="list-row-main"><div><div class="list-row-title">${esc(m.estudiante.nombre)}</div><div class="list-row-sub">${esc(m.rol || 'Sin rol')}</div></div></div>
            ${docente ? `<button type="button" class="btn-link" data-accion="ir" data-pantalla="ficha" data-exp="${x.id}" data-est="${m.estudianteId}">Ficha</button>` : ''}</div>`).join('')}
    </div>`;

  const seccionAcuerdos = `
    <div class="card section-gap">
      <div class="card-title">Acuerdos</div>
      ${e.acuerdos.length ? e.acuerdos.map((a) => `<div class="list-row"><div><div class="list-row-sub">${etq('tipoAcuerdo', a.tipo)}</div>${esc(a.texto)}</div>${planEditable ? `<button type="button" class="btn-link" data-accion="eliminar-acuerdo" data-id="${a.id}" aria-label="Quitar acuerdo">Quitar</button>` : ''}</div>`).join('') : '<p class="field-hint">Sin acuerdos todavía.</p>'}
      ${planEditable ? `<form class="subpanel" data-form="acuerdo">
        <fieldset class="field"><legend class="field-label">Tipo</legend>${opcionesRadio('tipo', [['TRABAJO', 'De trabajo'], ['CONVIVENCIA', 'De convivencia']], 'TRABAJO')}</fieldset>
        <div class="field"><label for="acTexto">Acuerdo</label><input type="text" id="acTexto" name="texto" required minlength="3" maxlength="500" placeholder="Ej: avisamos en la bitácora si no alcanzamos una tarea"></div>
        <button type="submit" class="btn btn-secondary btn-sm">Agregar acuerdo</button></form>` : ''}
    </div>`;

  const g = e.grafo || { conceptos: [], relaciones: [] };
  const seccionGrafo = `
    <div class="card section-gap">
      <div class="card-title">Grafo de conceptos</div>
      ${grafoHtml(e)}
      ${trabaja && esEst ? `<details class="subpanel"><summary>Editar grafo</summary>
        <form data-form="grafo" style="margin-top:10px;">
          <div class="field"><label for="grConc">Conceptos (uno por línea)</label><textarea id="grConc" name="conceptos">${esc((g.conceptos || []).join('\n'))}</textarea></div>
          <div class="field"><label for="grRel">Relaciones (una por línea: Concepto A -> Concepto B : cómo se relacionan)</label><textarea id="grRel" name="relaciones">${esc((g.relaciones || []).map((r) => `${r.desde} -> ${r.hacia}${r.tipo ? ` : ${r.tipo}` : ''}`).join('\n'))}</textarea></div>
          <div class="field"><label for="grFoto">O sube una foto del grafo hecho en papel</label><input type="file" id="grFoto" name="foto" accept="image/*"></div>
          <div class="msg-error" data-error hidden role="alert"></div>
          <button type="submit" class="btn btn-secondary btn-sm">Guardar grafo</button>
        </form></details>` : ''}
    </div>`;

  const seccionEvidencias = `
    <div class="card section-gap">
      <div class="card-title">Hallazgos y evidencias</div>
      ${e.evidencias.length ? e.evidencias.map((v) => `<div class="entrada">
        <div class="page-head-row"><div class="list-row-sub">${etq('tipoEvidencia', v.tipo)} · ${esc(v.responsable.nombre)} · ${NOMBRE_FASE[v.fase]} · ${fecha(v.createdAt)}</div>${badge(etq('estadoEvidencia', v.estado), BADGE_EVID[v.estado])}</div>
        <p>${esc(v.descripcion)}</p>
        ${v.fuentes ? `<p class="list-row-sub">Fuentes: ${esc(v.fuentes)} ${v.fuentesVerificadas ? '✓ verificadas' : '(sin verificar)'}</p>` : ''}
        ${adjuntoHtml(v.archivoUrl)}
        ${v.retroalimentacion ? `<p class="retro">💬 ${esc(v.retroalimentacion)}</p>` : ''}
        ${docente && enCurso && v.estado === 'REGISTRADA' ? `<form class="form-inline" data-form="retro-evidencia" data-id="${v.id}"><label class="sr-only" for="re-${v.id}">Retroalimentación</label><input type="text" id="re-${v.id}" name="retroalimentacion" placeholder="Retroalimentación"><button type="submit" class="btn btn-secondary btn-sm" value="REVISADA">✓ Revisada</button><button type="submit" class="btn btn-secondary btn-sm" value="REQUIERE_AJUSTE">Pedir ajuste</button></form>` : ''}
      </div>`).join('') : '<p class="field-hint">Todavía no hay evidencias.</p>'}
      ${trabaja && esEst ? `<details class="subpanel" ${e.evidencias.length ? '' : 'open'}><summary>Registrar hallazgo o evidencia</summary>
        <form data-form="evidencia" style="margin-top:10px;">
          <fieldset class="field"><legend class="field-label">Tipo</legend>${opcionesRadio('tipo', [['HALLAZGO', 'Hallazgo'], ['AVANCE', 'Avance'], ['PRODUCTO_FINAL', 'Producto final']], 'HALLAZGO')}</fieldset>
          <div class="field"><label for="evDesc">¿Qué encontraron o produjeron? <span class="req">*</span></label><textarea id="evDesc" name="descripcion" required minlength="3"></textarea></div>
          <div class="field"><label for="evTarea">Tarea relacionada</label><select id="evTarea" name="tareaId"><option value="">Ninguna</option>${e.tareas.map((t) => `<option value="${t.id}">${esc(t.titulo)}</option>`).join('')}</select></div>
          <div class="field"><label for="evArchivo">Foto, video, audio o documento</label><input type="file" id="evArchivo" name="archivo" accept="image/*,video/*,audio/*,application/pdf,.doc,.docx"></div>
          <div class="field"><label for="evFuentes">Fuentes consultadas</label><input type="text" id="evFuentes" name="fuentes" placeholder="¿De dónde sale la información?"></div>
          <label class="check"><input type="checkbox" name="fuentesVerificadas"> Verificamos las fuentes (quién publica, cuándo, y la contrastamos con otra)</label>
          <div class="msg-error" data-error hidden role="alert"></div>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-top:10px;">Guardar evidencia</button>
        </form></details>` : ''}
    </div>`;

  const seccionBitacora = `
    <div class="card section-gap">
      <div class="page-head-row"><div class="card-title">Bitácora del equipo</div>${esEst && enCurso ? '<button type="button" class="btn btn-secondary btn-sm" data-accion="ir" data-pantalla="bitacora">Escribir</button>' : ''}</div>
      ${e.bitacoras.length ? e.bitacoras.slice(0, 8).map((b) => bitacoraEntradaHtml(b, docente && enCurso)).join('') : '<p class="field-hint">Sin entradas todavía.</p>'}
    </div>`;

  const seccionSeguimiento = `
    <div class="card section-gap">
      <div class="card-title">${docente ? 'Seguimiento docente' : 'Retroalimentación del docente'}</div>
      ${docente && enCurso ? `<form class="subpanel" data-form="seguimiento">
        <fieldset class="field"><legend class="field-label">¿Cómo ves al equipo hoy?</legend>${opcionesRadio('avance', [['VERDE', '🟢 Avanza bien'], ['AMARILLO', '🟡 Necesita apoyo'], ['ROJO', '🔴 Está detenido']])}</fieldset>
        <div class="field"><label for="sgObs">Nota interna (solo tú la ves)</label><input type="text" id="sgObs" name="observacion"></div>
        <div class="chips">${['Van muy bien: registren cada prueba.', 'Repartan mejor las tareas.', 'Revisen la fecha de su próximo entregable.', 'Verifiquen las fuentes antes de usarlas.'].map((q) => `<button type="button" class="chip" data-accion="chip" data-destino="sgRetro" data-texto="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="field" style="margin-top:8px;"><label for="sgRetro">Retroalimentación para el equipo</label><textarea id="sgRetro" name="retroalimentacion"></textarea></div>
        <div class="msg-error" data-error hidden role="alert"></div>
        <button type="submit" class="btn btn-primary btn-sm">Guardar y enviar</button></form>` : ''}
      ${e.seguimientos.length ? e.seguimientos.map((s) => `<div class="entrada"><div class="list-row-sub">${dotSem(s.avance)} ${NOMBRE_FASE[s.fase]} · ${fechaLarga(s.createdAt)}</div>
        ${s.retroalimentacion ? `<p>💬 ${esc(s.retroalimentacion)}</p>` : ''}${docente && s.observacion ? `<p class="list-row-sub">Nota: ${esc(s.observacion)}</p>` : ''}</div>`).join('') : '<p class="field-hint">Sin registros todavía.</p>'}
    </div>`;

  const seccionRevisar = iFase >= 3 ? `
    <div class="card section-gap">
      <div class="card-title">Ajustes${fase === 'REVISAR' ? ' (Revisar)' : ''}</div>
      ${e.ajustes.length ? e.ajustes.map((a) => `<div class="entrada"><div class="list-row-sub">${esc(a.autor.nombre)} · ${fecha(a.createdAt)}</div><p>${esc(a.descripcion)}</p>${a.motivo ? `<p class="list-row-sub">Por qué: ${esc(a.motivo)}</p>` : ''}</div>`).join('') : '<p class="field-hint">Sin ajustes.</p>'}
      ${trabaja && esEst && fase === 'REVISAR' ? `<form class="subpanel" data-form="ajuste">
        <p class="paso-ayuda">Comparen lo logrado con la meta y los acuerdos. ¿Qué cambiarían?</p>
        <div class="field"><label for="ajDesc">Ajuste</label><input type="text" id="ajDesc" name="descripcion" required minlength="3"></div>
        <div class="field"><label for="ajMot">¿Por qué?</label><input type="text" id="ajMot" name="motivo"></div>
        <button type="submit" class="btn btn-secondary btn-sm">Registrar ajuste</button></form>` : ''}
    </div>` : '';

  const seccionSintesis = iFase >= 4 || e.sintesis ? `
    <div class="card section-gap">
      <div class="card-title">Síntesis conceptual</div>
      ${trabaja && esEst && fase === 'CONSOLIDAR' ? `<form data-form="sintesis"><div class="field"><label for="siTexto" class="sr-only">Síntesis</label><textarea id="siTexto" name="sintesis" required minlength="3" placeholder="¿Qué conceptos clave aprendimos y cómo se relacionan con el reto?">${esc(e.sintesis)}</textarea></div><button type="submit" class="btn btn-primary btn-sm">Guardar síntesis</button></form>` : `<p>${esc(e.sintesis || 'Pendiente.')}</p>`}
    </div>` : '';

  return `${esEst ? selectorExp() : ''}
    <div class="page-head">
      ${!esEst ? `<button type="button" class="btn-link" data-accion="ir" data-pantalla="experiencia" data-id="${x.id}">← ${esc(x.titulo)}</button>` : ''}
      <div class="page-head-row"><h1>${esc(e.nombre)}</h1>${fase ? badge(`Fase ${NOMBRE_FASE[fase]}`, 'info') : ''}</div>
      <p class="reto">${esc(x.retoPregunta)}</p>
    </div>
    ${cicloHtml(x)}
    ${fase === 'PLANIFICAR' || e.estadoPlan !== 'APROBADO' ? seccionRoles + seccionAcuerdos + seccionGrafo + seccionPlan : seccionPlan + seccionEvidencias + seccionSeguimiento + seccionBitacora + seccionRevisar + seccionSintesis + seccionRoles + seccionAcuerdos + seccionGrafo}
    ${fase === 'PLANIFICAR' || e.estadoPlan !== 'APROBADO' ? seccionSeguimiento : ''}`;
}

// ============================================================
// FICHA INDIVIDUAL (docente) + valoración docente
// ============================================================
function radarHtml(radar) {
  if (!radar || !radar.dimensiones.length) return '<p class="field-hint">Sin radar registrado.</p>';
  return `<div class="barras-radar">${radar.dimensiones.map((d) => {
    const i = radar.inicial[d.id], f = radar.final[d.id];
    return `<div class="dim">${esc(d.nombre)}</div><div>
      <div class="barra" title="Inicial ${nota(i)}"><i style="width:${i ? (i / 5) * 100 : 0}%"></i></div>
      <div class="barra" title="Final ${nota(f)}"><i class="final" style="width:${f ? (f / 5) * 100 : 0}%"></i></div></div>`;
  }).join('')}</div><p class="field-hint"><span class="ley inicial"></span> Inicial (Idear) <span class="ley final"></span> Final (Consolidar)</p>`;
}

function formValoracion(rubrica, extra) {
  return `<form class="subpanel" data-form="valorar" data-rubrica="${rubrica.id}" ${Object.entries(extra).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
    ${(rubrica.criterios || []).map((c) => `<fieldset class="criterio"><legend>${esc(c.nombre)}</legend>${nivelesRadios(c.id)}</fieldset>`).join('')}
    <div class="field"><label for="com-${rubrica.id}-${esc(extra.evaluado || extra.tipo)}">Comentario</label><input type="text" id="com-${rubrica.id}-${esc(extra.evaluado || extra.tipo)}" name="comentario" maxlength="1000"></div>
    <div class="msg-error" data-error hidden role="alert"></div>
    <button type="submit" class="btn btn-primary btn-sm">Guardar valoración</button>
  </form>`;
}

function pFicha() {
  const f = state.cache.ficha;
  const fase = f.exp.estado === 'EN_CURSO' ? f.exp.faseActual : null;
  const rubricaFase = f.rubricas.find((r) => r.tipo === 'FASE' && r.fase === fase && r.experienciaId) || f.rubricas.find((r) => r.tipo === 'FASE' && r.fase === fase);
  return `
    <div class="page-head"><button type="button" class="btn-link" data-accion="volver">← Volver</button>
      <h1>${esc(f.estudiante?.nombre)}</h1><p>${esc(f.exp.titulo)} · ${f.equipo ? `${esc(f.equipo.nombre)} · ${esc(f.rol || 'sin rol')}` : 'Sin equipo'}</p></div>
    <div class="grid grid-4 section-gap">
      <div class="stat-card"><div class="stat-label">Tareas hechas</div><div class="stat-value">${f.resumenTareas.hechas}/${f.resumenTareas.total}</div><div class="stat-sub">${f.resumenTareas.aTiempo} a tiempo</div></div>
      <div class="stat-card"><div class="stat-label">Aportes en Idear</div><div class="stat-value">${f.aportes}</div></div>
      <div class="stat-card"><div class="stat-label">Bitácoras</div><div class="stat-value">${f.bitacoras.length}</div></div>
      <div class="stat-card"><div class="stat-label">Ánimo reciente</div><div class="stat-value" style="font-size:18px;">${f.emociones.slice(0, 5).map((r) => dotSem(r.color)).join(' ') || '—'}</div><div class="stat-sub">${f.emociones[0]?.nota ? esc(f.emociones[0].nota) : ''}</div></div>
    </div>
    <div class="grid grid-2">
      <div class="card"><div class="card-title">Evaluación por fase</div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Fase</th><th>Auto</th><th>Co</th><th>Docente</th><th>Nota</th></tr></thead><tbody>
        ${f.evaluacionPorFase.map((r) => `<tr><td>${NOMBRE_FASE[r.fase]}</td><td>${nota(r.autoevaluacion)}</td><td>${nota(r.coevaluacion)}</td><td>${nota(r.docente)}</td><td><b>${nota(r.nota)}</b></td></tr>`).join('')}</tbody></table></div>
      </div>
      <div class="card"><div class="card-title">Radar de co-creación</div>${radarHtml(f.radar)}</div>
    </div>
    ${state.role !== 'estudiante' && state.role !== 'directivo' && fase ? `<div class="card section-gap" style="margin-top:16px;"><div class="card-title">Valoración docente · ${NOMBRE_FASE[fase]}</div>
      ${rubricaFase ? formValoracion(rubricaFase, { tipo: 'DOCENTE', evaluado: f.estudiante.id, exp: state.params.exp }) : '<p class="field-hint">No hay rúbrica para esta fase en el banco.</p>'}</div>` : ''}
    <div class="card" style="margin-top:16px;"><div class="card-title">Tareas</div>${f.tareas.map((t) => tareaHtml({ ...t, responsable: { nombre: f.estudiante.nombre } }, false)).join('') || '<p class="field-hint">Sin tareas.</p>'}</div>
    <div class="card" style="margin-top:16px;"><div class="card-title">Bitácora personal</div>${f.bitacoras.filter((b) => b.alcance === 'INDIVIDUAL').map((b) => bitacoraEntradaHtml(b, false)).join('') || '<p class="field-hint">Sin entradas personales.</p>'}</div>`;
}

// ============================================================
// ESTUDIANTE · MI RETO
// ============================================================
const ACCION_POR_HACER = { semaforo: null, aporte: null, plan: 'equipo', bitacora_grupal: 'bitacora', bitacora_individual: 'bitacora', tareas: 'equipo', valoracion: 'evaluaciones', sintesis: 'equipo' };

function pMiReto() {
  const lista = state.cache.inicio || [];
  if (!lista.length) return `<div class="page-head"><h1>Mi reto</h1></div>${emptyState('No tienes una experiencia en curso.', 'Cuando tu docente inicie una experiencia de aula para tu grupo, aquí verás el reto y lo que te toca en cada fase.')}`;
  return lista.map((r) => {
    const x = r.experiencia;
    const aportes = state.cache.aportes?.[x.id];
    return `
    <section class="section-gap">
      <div class="card reto-card">
        <div class="list-row-sub">${esc(x.titulo)}${r.equipo ? ` · ${esc(r.equipo.nombre)}` : ''}${r.miRol ? ` · tu rol: <b>${esc(r.miRol)}</b>` : ''}</div>
        <p class="reto">${esc(x.retoPregunta)}</p>
        ${cicloHtml(x)}
        <p class="paso-ayuda"><b>Ahora: ${esc(r.faseInfo.nombre)}.</b> ${esc(r.faseInfo.estudiante)}</p>
        ${lista.length > 1 ? `<button type="button" class="btn btn-secondary btn-sm" data-accion="trabajar-en" data-id="${x.id}" ${state.expEstudiante?.id === x.id ? 'aria-pressed="true" disabled' : ''}>${state.expEstudiante?.id === x.id ? '✓ Trabajando en este reto' : 'Trabajar en este reto'}</button>` : ''}
      </div>
      <div class="card section-gap">
        <div class="card-title">Qué me toca ahora</div>
        ${r.porHacer.length ? `<ul class="por-hacer">${r.porHacer.map((p) => `<li>${ACCION_POR_HACER[p.clave] ? `<button type="button" class="btn-tarea" data-accion="ir" data-pantalla="${ACCION_POR_HACER[p.clave]}" data-exp="${x.id}">${esc(p.texto)} <span aria-hidden="true">→</span></button>` : `<span>${esc(p.texto)}</span>`}</li>`).join('')}</ul>` : '<p class="msg-ok">¡Estás al día!</p>'}
      </div>
      <div class="card section-gap">
        <div class="card-title">¿Cómo te sientes con el reto?</div>
        ${r.ultimaEmocion ? `<p class="list-row-sub">Último registro: ${dotSem(r.ultimaEmocion.color)} ${etq('semaforo', r.ultimaEmocion.color)} (${hace(r.ultimaEmocion.createdAt)})</p>` : ''}
        <div class="field" style="margin-top:8px;"><label for="nota-${x.id}">¿Quieres contar algo? (opcional)</label><input type="text" id="nota-${x.id}" maxlength="300"></div>
        <div class="semaforo-row">${['VERDE', 'AMARILLO', 'ROJO'].map((c) => `<button type="button" class="semaforo-btn sem-${c}" data-accion="semaforo" data-exp="${x.id}" data-color="${c}">${dotSem(c)} ${etq('semaforo', c)}</button>`).join('')}</div>
      </div>
      ${x.faseActual === 'IDEAR' ? `<div class="card section-gap">
        <div class="card-title">Idear: comparte lo que sabes</div>
        <form data-form="aporte" data-exp="${x.id}">
          <fieldset class="field"><legend class="field-label">¿Qué vas a compartir?</legend>${opcionesRadio('tipo', Object.entries(ETQ.tipoAporte), 'IDEA')}</fieldset>
          <div class="field"><label for="apTexto-${x.id}">Tu aporte</label><textarea id="apTexto-${x.id}" name="texto" required minlength="2" maxlength="1000"></textarea></div>
          <div class="msg-error" data-error hidden role="alert"></div>
          <button type="submit" class="btn btn-primary btn-sm">Compartir</button>
        </form>
        <div class="card-title" style="margin-top:16px;">Ideas del grupo</div>${muroAportes(aportes || [], false)}
      </div>` : ''}
      <div class="card section-gap">
        <div class="card-title">Mis tareas</div>
        ${r.misTareas.length ? r.misTareas.map((t) => `<div class="tarea ${t.vencida ? 'vencida' : ''}"><div class="tarea-main"><div class="list-row-title">${esc(t.titulo)}</div><div class="list-row-sub"><span class="tarea-fecha">${t.vencida ? 'venció' : 'para el'} ${fecha(t.fechaLimite)}</span> · ${etq('estadoTarea', t.estado)}</div></div>
          ${badge(etq('prioridad', t.prioridad), BADGE_PRIO[t.prioridad])}<button type="button" class="btn btn-secondary btn-sm" data-accion="tarea-hecha" data-id="${t.id}">✓ Hecha</button></div>`).join('') : '<p class="field-hint">No tienes tareas pendientes.</p>'}
      </div>
      ${r.retroalimentacion.length ? `<div class="card"><div class="card-title">Retroalimentación reciente</div>${r.retroalimentacion.map((s) => `<p class="retro">💬 ${esc(s.retroalimentacion)} <span class="list-row-sub">· ${hace(s.createdAt)}</span></p>`).join('')}</div>` : ''}
    </section>`;
  }).join('');
}

// ============================================================
// ESTUDIANTE · BITÁCORA DUA
// ============================================================
function pBitacora() {
  const { exp, entradas, pausa } = state.cache.bitacora;
  if (!exp) return emptyState('No tienes una experiencia en curso.');
  const fase = exp.faseActual;
  const preguntas = infoFase(fase).preguntasBitacora || [];
  const alcance = fase === 'CONSOLIDAR' && state.ui.alcanceBitacora === 'GRUPAL' && !state.ui._alcanceElegido ? 'INDIVIDUAL' : state.ui.alcanceBitacora;
  return `${selectorExp()}
    <div class="page-head"><h1>Bitácora</h1><p>${esc(exp.titulo)} · fase <b>${NOMBRE_FASE[fase]}</b>. Escribe, graba un audio o sube una foto: lo que te quede más fácil.</p></div>
    ${pausa ? `<form class="card section-gap destacada" data-form="pausa-respuesta" data-notif="${pausa.id}">
      <div class="card-title">Pausa metacognitiva</div>
      <p><b>${esc(pausa.mensaje.replace(/^Pausa metacognitiva:\s*/, ''))}</b></p>
      <input type="hidden" name="pregunta" value="${esc(pausa.mensaje.replace(/^Pausa metacognitiva:\s*/, ''))}">
      <div class="field"><label for="pzResp">Tu respuesta</label><textarea id="pzResp" name="pausa" required></textarea></div>
      <button type="submit" class="btn btn-primary btn-sm">Responder</button>
    </form>` : ''}
    <form class="card section-gap" data-form="bitacora">
      <div class="tabs" role="group" aria-label="Tipo de bitácora">
        <button type="button" class="tab ${alcance === 'GRUPAL' ? 'active' : ''}" aria-pressed="${alcance === 'GRUPAL'}" data-accion="alcance" data-valor="GRUPAL">Del equipo</button>
        <button type="button" class="tab ${alcance === 'INDIVIDUAL' ? 'active' : ''}" aria-pressed="${alcance === 'INDIVIDUAL'}" data-accion="alcance" data-valor="INDIVIDUAL">Personal (metacognición)</button>
      </div>
      <input type="hidden" name="alcance" value="${alcance}">
      ${preguntas.map((q) => `<div class="field"><label for="bq-${q.clave}">${esc(q.texto)}</label><textarea id="bq-${q.clave}" name="r_${q.clave}"></textarea></div>`).join('')}
      <div class="field"><label for="bqArchivo">Adjuntar audio, foto o video (opcional)</label><input type="file" id="bqArchivo" name="archivo" accept="audio/*,image/*,video/*"></div>
      <div class="msg-error" data-error hidden role="alert"></div>
      <button type="submit" class="btn btn-primary">Guardar en la bitácora</button>
    </form>
    <div class="card"><div class="card-title">Entradas anteriores</div>
      ${entradas.length ? entradas.map((b) => bitacoraEntradaHtml(b, false)).join('') : '<p class="field-hint">Todavía no hay entradas.</p>'}</div>`;
}

// ============================================================
// ESTUDIANTE · EVALUACIONES
// ============================================================
function pEvaluaciones() {
  const d = state.cache.evaluaciones;
  if (!d.exp) return emptyState('No tienes una experiencia en curso.');
  const { pendientes, ficha } = d;
  return `${selectorExp()}
    <div class="page-head"><h1>Evaluaciones</h1><p>${esc(d.exp.titulo)}. Niveles: Bajo, Básico, Alto y Superior.</p></div>
    ${pendientes.length ? pendientes.map((p) => `<div class="card section-gap">
        <div class="card-title">${p.rubrica.tipo === 'RADAR' ? 'Radar de co-creación: ¿cómo te ves?' : p.tipo === 'COEVALUACION' ? `Coevaluación: ${esc(p.evaluado.nombre)}` : `Autoevaluación · ${esc(p.rubrica.nombre)}`}</div>
        ${formValoracion(p.rubrica, { tipo: p.tipo, exp: d.exp.id, ...(p.evaluado ? { evaluado: p.evaluado.id } : {}) })}
      </div>`).join('') : '<p class="msg-ok">No tienes valoraciones pendientes en esta fase.</p>'}
    <div class="grid grid-2" style="margin-top:16px;">
      <div class="card"><div class="card-title">Mis resultados por fase</div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Fase</th><th>Auto</th><th>Co</th><th>Docente</th><th>Nota</th></tr></thead><tbody>
        ${ficha.evaluacionPorFase.map((r) => `<tr><td>${NOMBRE_FASE[r.fase]}</td><td>${nota(r.autoevaluacion)}</td><td>${nota(r.coevaluacion)}</td><td>${nota(r.docente)}</td><td><b>${nota(r.nota)}</b>${r.nivel ? ` ${etq('nivel', r.nivel)}` : ''}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-title">Mi radar de co-creación</div>${radarHtml(ficha.radar)}</div>
    </div>`;
}

// ============================================================
// RESUMEN (directivo y coordinación) e INFORMES
// ============================================================
function pResumen() {
  const d = state.cache.inicio;
  const activas = d.experiencias.filter((x) => x.estado === 'EN_CURSO');
  return `
    <div class="page-head"><h1>Resumen</h1><p>Experiencias de aula y en qué fase del ciclo de co-creación están. Datos agregados, sin información individual de estudiantes.</p></div>
    <div class="grid grid-4 section-gap">
      <div class="stat-card"><div class="stat-label">En curso</div><div class="stat-value">${d.porEstado.EN_CURSO}</div></div>
      <div class="stat-card"><div class="stat-label">En preparación</div><div class="stat-value">${d.porEstado.BORRADOR + d.porEstado.PREPARADA}</div></div>
      <div class="stat-card"><div class="stat-label">Cerradas</div><div class="stat-value">${d.porEstado.CERRADA}</div></div>
      <div class="stat-card"><div class="stat-label">Equipos en riesgo</div><div class="stat-value txt-alerta">${activas.reduce((a, x) => a + (x.equipos?.enRiesgo || 0), 0)}</div></div>
    </div>
    <div class="card section-gap"><div class="card-title">Experiencias en curso por fase</div>
      <div class="fases-conteo">${FASES.map((f) => `<div><span class="fc-num">${d.porFase[f]}</span><span>${NOMBRE_FASE[f]}</span></div>`).join('')}</div></div>
    <div class="card"><div class="card-title">Experiencias</div>
      ${d.experiencias.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Experiencias"><table class="data-table">
        <thead><tr><th>Experiencia</th><th>Grupo</th><th>Estado / fase</th><th>Equipos (al día · atención · riesgo)</th><th>Autoevaluación</th><th>Tareas a tiempo</th></tr></thead>
        <tbody>${d.experiencias.map((x) => `<tr><td><b>${esc(x.titulo)}</b><div class="list-row-sub">${esc(x.docente)}</div></td><td>${esc(x.grupo)}</td>
          <td>${x.estado === 'EN_CURSO' ? `${NOMBRE_FASE[x.faseActual]}${x.iteracion > 1 ? ` (vuelta ${x.iteracion})` : ''}` : etq('estadoExp', x.estado)}</td>
          <td>${x.equipos ? `${x.equipos.alDia} · ${x.equipos.atencion} · <span class="${x.equipos.enRiesgo ? 'txt-alerta' : ''}">${x.equipos.enRiesgo}</span>` : '—'}</td>
          <td>${x.participacionAutoevaluacion === null ? '—' : `${x.participacionAutoevaluacion}%`}</td><td>${x.tareasATiempo === null ? '—' : `${x.tareasATiempo}%`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="field-hint">Todavía no hay experiencias.</p>'}
    </div>`;
}

function pInformes() {
  const d = state.cache.informes;
  return `
    <div class="page-head"><h1>Informes</h1><p>Un archivo CSV (se abre en Excel) por experiencia: tareas, aportes, bitácoras y nota por fase de cada estudiante.${state.role === 'directivo' ? ' Para directivos los estudiantes aparecen anonimizados.' : ''}</p></div>
    <div class="card">${d.experiencias.length ? d.experiencias.map((x) => `<div class="list-row"><div class="list-row-main"><div><div class="list-row-title">${esc(x.titulo)}</div><div class="list-row-sub">Grupo ${esc(x.grupo)} · ${etq('estadoExp', x.estado)}</div></div></div>
      <button type="button" class="btn btn-secondary btn-sm" data-accion="informe" data-id="${x.id}">⬇ Descargar</button></div>`).join('') : '<p class="field-hint">No hay experiencias con datos.</p>'}</div>`;
}

// ============================================================
// BANCO DE INSTRUMENTOS
// ============================================================
function pBanco() {
  const rubricas = state.cache.banco || [];
  const inst = state.marco?.instrumentos || {};
  return `
    <div class="page-head"><h1>Banco de instrumentos</h1><p>Instrumentos del marco Aula Viva Co-creada y en qué fase del ciclo se usan.</p></div>
    <div class="card section-gap"><div class="card-title">Instrumentos por fase</div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Instrumento</th><th>Para qué</th><th>Fases</th></tr></thead><tbody>
      ${Object.entries(inst).map(([k, v]) => `<tr><td><b>${esc(v.nombre)}</b></td><td>${esc(v.uso)}</td><td>${(state.marco.fases || []).filter((f) => f.instrumentos.includes(k)).map((f) => f.nombre).join(', ')}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="grid grid-2">${rubricas.map((r) => `<div class="card"><div class="card-title">${esc(r.nombre)}</div>
      <div class="list-row-sub">${r.tipo === 'RADAR' ? 'Se aplica en Idear y en Consolidar' : `Fase ${NOMBRE_FASE[r.fase]}`}${r.experienciaId ? ' · propia de una experiencia' : ' · banco institucional'}</div>
      <ul class="criterios">${(r.criterios || []).map((c) => `<li>${esc(c.nombre)}</li>`).join('')}</ul></div>`).join('')}</div>`;
}

// ============================================================
// GRUPOS Y USUARIOS (coordinación)
// ============================================================
function pGrupos() {
  const { grupos, docentes } = state.cache.grupos;
  const admin = state.role === 'coordinador';
  return `
    <div class="page-head"><h1>${admin ? 'Grupos' : 'Mis grupos'}</h1></div>
    ${admin ? `<form class="card section-gap form-inline" data-form="grupo"><label for="grNombre">Nuevo grupo</label><input type="text" id="grNombre" name="nombre" placeholder="Ej: 9B" required maxlength="40"><button type="submit" class="btn btn-primary btn-sm">Crear</button></form>` : ''}
    ${grupos.length ? `<div class="grid grid-3">${grupos.map((g) => `<div class="card"><div class="card-title">Grupo ${esc(g.nombre)}</div>
      <div class="list-row-sub">${g._count?.estudiantes ?? 0} estudiantes · ${g._count?.experiencias ?? 0} experiencias</div>
      ${(g.docentes || []).map((dg) => `<div class="list-row-sub">Docente: <b>${esc(dg.docente.nombre)}</b></div>`).join('')}
      ${admin ? `<form class="form-inline" data-form="asignar-docente" data-id="${g.id}" style="margin-top:8px;"><label class="sr-only" for="ad-${g.id}">Asignar docente</label><select id="ad-${g.id}" name="docenteId" required><option value="">Asignar docente…</option>${docentes.map((d) => `<option value="${d.id}">${esc(d.nombre)}</option>`).join('')}</select><button type="submit" class="btn btn-secondary btn-sm">Asignar</button></form>` : ''}
    </div>`).join('')}</div>` : emptyState('No hay grupos.')}`;
}

function generarPasswordTemporal() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const azar = new Uint32Array(10);
  crypto.getRandomValues(azar);
  return Array.from(azar, (n) => chars[n % chars.length]).join('') + '!';
}

function pUsuarios(rol) {
  const { items, grupos } = state.cache.usuarios;
  const p = state._passwordGenerada;
  return `
    <div class="page-head"><h1>${rol === 'DOCENTE' ? 'Docentes' : 'Estudiantes'}</h1></div>
    ${p ? `<div class="msg-ok section-gap">Cuenta creada para <b>${esc(p.nombre)}</b> (${esc(p.email)}). Contraseña temporal: <code>${esc(p.password)}</code>. Cópiala y entrégala de forma segura: no se vuelve a mostrar.</div>` : ''}
    <form class="card section-gap" data-form="usuario" data-rol="${rol}">
      <div class="card-title">Nueva cuenta</div>
      <div class="grid grid-2">
        <div class="field"><label for="usNombre">Nombre completo</label><input type="text" id="usNombre" name="nombre" required minlength="2"></div>
        <div class="field"><label for="usEmail">Correo</label><input type="email" id="usEmail" name="email" required></div>
      </div>
      ${rol === 'ESTUDIANTE' ? `<div class="field"><label for="usGrupo">Grupo</label><select id="usGrupo" name="grupoId" required><option value="">Selecciona</option>${grupos.map((g) => `<option value="${g.id}">${esc(g.nombre)}</option>`).join('')}</select></div>` : ''}
      <div class="msg-error" data-error hidden role="alert"></div>
      <button type="submit" class="btn btn-primary btn-sm">Crear cuenta</button>
    </form>
    <div class="card"><div class="table-wrap"><table class="data-table"><thead><tr><th>Nombre</th><th>Correo</th><th>Estado</th></tr></thead><tbody>
      ${items.map((u) => `<tr><td>${esc(u.nombre)}</td><td>${esc(u.email)}</td><td>${badge(u.activo ? 'Activo' : 'Inactivo', u.activo ? 'ok' : 'neutral')}</td></tr>`).join('') || '<tr><td colspan="3">Sin cuentas.</td></tr>'}</tbody></table></div></div>`;
}

// ============================================================
// NOTIFICACIONES Y PERFIL
// ============================================================
function pNotificaciones() {
  const notifs = state.cache.notificaciones || [];
  if (!notifs.length) return emptyState('No tienes notificaciones.', 'Aquí llegan los cambios de fase, la retroalimentación del docente y las alertas del seguimiento.');
  const sinLeer = notifs.filter((n) => !n.leida).length;
  return `
    <div class="page-head page-head-row"><div><h1>${titulo('notificaciones')[0]}</h1><p>${sinLeer ? `Tienes ${sinLeer} sin leer.` : 'Estás al día.'}</p></div>
      ${sinLeer ? '<button type="button" class="btn btn-secondary" data-accion="leer-todas">✓ Marcar todas como leídas</button>' : ''}</div>
    <ul class="lista-limpia">${notifs.map((n) => `<li class="alert-item ${n.nivel === 'ALTA' ? 'alta' : ''} ${n.leida ? 'leida' : ''}">
      <span aria-hidden="true">${n.leida ? '✓' : '•'}</span>
      <span class="alert-text">${esc(n.mensaje)} <span class="list-row-sub">· ${hace(n.createdAt)}</span></span>
      ${n.entidadTipo === 'Pausa' && state.role === 'estudiante' && !n.leida ? '<button type="button" class="btn-link" data-accion="ir" data-pantalla="bitacora">Responder</button>' : ''}
      ${n.leida ? '' : `<button type="button" class="btn-link" data-accion="leer" data-id="${n.id}">Marcar como leída</button>`}
    </li>`).join('')}</ul>`;
}

function pPerfil() {
  const u = state.usuario;
  const rolLabel = { ADMINISTRADOR: 'Coordinación', DOCENTE: 'Docente', ESTUDIANTE: 'Estudiante', DIRECTIVO: 'Directivo' }[u.rol] || u.rol;
  return `
    <div class="page-head"><h1>Mi perfil</h1></div>
    <div class="grid grid-2">
      <div class="card"><div class="card-title">Datos de la cuenta</div>
        <dl class="datos-cuenta"><dt>Nombre</dt><dd>${esc(u.nombre)}</dd><dt>Correo</dt><dd>${esc(u.email)}</dd><dt>Rol</dt><dd>${esc(rolLabel)}</dd></dl>
        <p class="field-hint">Si algún dato está mal, pide a la coordinación que lo corrija.</p>
        <button type="button" class="btn btn-secondary" style="margin-top:16px;" data-accion="salir">↪ Cerrar sesión</button></div>
      <form class="card" data-form="password">
        <div class="card-title">Cambiar contraseña</div>
        <div class="field"><label for="pwActual">Contraseña actual</label><input type="password" id="pwActual" name="actual" autocomplete="current-password" required></div>
        <div class="field"><label for="pwNueva">Contraseña nueva</label><input type="password" id="pwNueva" name="nueva" autocomplete="new-password" minlength="8" required><p class="field-hint">Mínimo 8 caracteres.</p></div>
        <div class="field"><label for="pwConfirmar">Repite la contraseña nueva</label><input type="password" id="pwConfirmar" name="confirmar" autocomplete="new-password" required></div>
        <div class="msg-error" data-error hidden role="alert"></div>
        <button type="submit" class="btn btn-primary">Actualizar contraseña</button>
      </form>
    </div>`;
}

// ============================================================
// INTERACCIÓN: ACCIONES (clics) y FORMS (envíos)
// ============================================================
const expId = () => state.cache.experiencia?.exp?.id || state.params.id;

const ACCIONES = {
  reintentar: () => goto(state.screen, state.params),
  volver: () => (state._anterior ? goto(state._anterior.screen, state._anterior.params) : goto('inicio')),
  ir: (b) => {
    state._anterior = { screen: state.screen, params: state.params };
    const { pantalla, accion, ...params } = b.dataset;
    if (state.role === 'estudiante' && params.exp) { state.expEstudiante = { id: params.exp }; delete params.exp; }
    return goto(pantalla, params);
  },
  salir: () => cerrarSesion(),
  'trabajar-en': (b) => { state.expEstudiante = { id: b.dataset.id }; renderScreen(); toast('Mi equipo, Bitácora y Evaluaciones muestran ahora este reto.'); },
  'ver-fase': (b) => {
    state.ui.faseVista = b.dataset.fase;
    if (!b.dataset.mantenerTab) state.ui.tabExp = 'fase';
    return refrescar();
  },
  'tab-exp': (b) => { state.ui.tabExp = b.dataset.tab; renderScreen(); },
  mostrar: (b) => { const p = document.getElementById(b.dataset.objetivo); if (p) { p.hidden = !p.hidden; if (!p.hidden) p.querySelector('input,select,textarea')?.focus(); } },
  chip: (b) => { const d = document.getElementById(b.dataset.destino); if (d) { d.value = d.value && d.tagName === 'TEXTAREA' ? `${d.value} ${b.dataset.texto}` : b.dataset.texto; d.focus(); } },
  alcance: (b) => { state.ui.alcanceBitacora = b.dataset.valor; state.ui._alcanceElegido = true; renderScreen(); },
  async avanzar() {
    const exp = state.cache.experiencia.exp;
    const sig = FASES[FASES.indexOf(exp.faseActual) + 1];
    if (!confirm(`¿Pasar toda la experiencia a ${NOMBRE_FASE[sig]}? Los estudiantes recibirán un aviso.`)) return;
    try {
      await API.experiencias.avanzar(exp.id);
    } catch (err) {
      if (err.status !== 409) throw err;
      if (!confirm(`${err.message}\n\n¿Pasar de todos modos?`)) return;
      await API.experiencias.avanzar(exp.id, true);
    }
    state.ui.faseVista = sig;
    toast(`La experiencia pasó a ${NOMBRE_FASE[sig]}.`);
    return refrescar();
  },
  async iniciar() {
    await API.experiencias.iniciar(expId());
    state.ui.faseVista = 'IDEAR'; state.ui.tabExp = 'fase';
    toast('¡Ciclo iniciado en Idear!');
    return refrescar();
  },
  async 'eliminar-exp'() {
    if (!confirm('¿Eliminar esta experiencia? No se puede deshacer.')) return;
    await API.experiencias.eliminar(expId());
    toast('Experiencia eliminada.');
    return goto('experiencias');
  },
  async 'eliminar-equipo'(b) {
    if (!confirm('¿Quitar este equipo? Sus integrantes quedan libres.')) return;
    await API.equipos.eliminar(b.dataset.id);
    return refrescar();
  },
  async alertas() {
    const r = await API.experiencias.evaluarAlertas(expId());
    toast(r.creadas ? `Se revisaron las alertas (${r.creadas}). Mira tus notificaciones.` : 'Sin alertas nuevas.');
    onNuevaNotificacion();
  },
  async informe(b) {
    await API.experiencias.descargarInforme(b.dataset.id, `informe-${b.dataset.id.slice(0, 8)}.csv`);
  },
  async destacar(b) { await API.aportes.destacar(b.dataset.id); return refrescar(); },
  async 'proponer-plan'() {
    await API.equipos.proponerPlan(state.cache.equipo.equipo.id);
    toast('Plan enviado al docente.');
    return refrescar();
  },
  async 'eliminar-acuerdo'(b) { await API.acuerdos.eliminar(b.dataset.id); return refrescar(); },
  async 'tarea-hecha'(b) { await API.tareas.actualizar(b.dataset.id, { estado: 'HECHA' }); toast('¡Tarea hecha!'); return refrescar(); },
  async semaforo(b) {
    const notaEl = document.getElementById(`nota-${b.dataset.exp}`);
    await API.emociones.registrar({ experienciaId: b.dataset.exp, color: b.dataset.color, nota: notaEl?.value.trim() || undefined });
    toast('Gracias por contarnos cómo te sientes.');
    return refrescar();
  },
  async leer(b) { await API.notificaciones.marcarLeida(b.dataset.id); return refrescar(); },
  async 'leer-todas'() { await API.notificaciones.marcarTodasLeidas(); return refrescar(); },
};

const CAMBIOS = {
  'exp-estudiante'(s) { state.expEstudiante = { id: s.value }; return refrescar(); },
  async 'estado-tarea'(s) { await API.tareas.actualizar(s.dataset.id, { estado: s.value }); toast('Tarea actualizada.'); return refrescar(); },
};

function datos(form) { return Object.fromEntries(new FormData(form).entries()); }
async function subirSiHay(form, nombre) {
  const archivo = form.elements[nombre]?.files?.[0];
  if (!archivo) return undefined;
  const r = await API.evidencias.subir(archivo);
  return r.url;
}

const FORMS = {
  async experiencia(f) {
    const d = datos(f);
    const dto = {
      titulo: d.titulo, retoPregunta: d.retoPregunta, objetivos: d.objetivos || undefined,
      competencias: lineas(d.competencias), productosEsperados: d.productosEsperados || undefined,
      microentregablesSugeridos: lineas(d.microentregablesSugeridos), criteriosValoracion: d.criteriosValoracion || undefined,
      recursos: d.recursos || undefined, rolesColaborativos: lineas(d.rolesColaborativos),
      fechaInicio: d.fechaInicio, fechaFin: d.fechaFin,
      ...(d.grupoId ? { grupoId: d.grupoId } : {}), ...(d.docenteId ? { docenteId: d.docenteId } : {}),
    };
    const x = f.dataset.id ? await API.experiencias.actualizar(f.dataset.id, dto) : await API.experiencias.crear(dto);
    toast(f.dataset.id ? 'Cambios guardados.' : 'Experiencia creada. Ahora arma los equipos.');
    state.ui.tabExp = 'preparacion';
    return goto('experiencia', { id: x.id });
  },
  async equipo(f) {
    const d = new FormData(f);
    const miembros = d.getAll('miembro').map((estudianteId) => ({ estudianteId }));
    if (!miembros.length) throw new Error('Marca al menos un integrante.');
    await API.experiencias.crearEquipo(expId(), { nombre: d.get('nombre'), miembros });
    toast('Equipo creado.');
    return refrescar();
  },
  async 'equipos-auto'(f) {
    const tam = Math.max(2, Number(datos(f).tam) || 4);
    const exp = state.cache.experiencia.exp;
    const asignados = new Set(exp.equipos.flatMap((e) => e.miembros.map((m) => m.estudianteId)));
    const libres = exp.grupo.estudiantes.filter((s) => !asignados.has(s.id)).map((s) => s.id);
    for (let i = libres.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [libres[i], libres[j]] = [libres[j], libres[i]]; }
    const nEquipos = Math.max(1, Math.round(libres.length / tam));
    let n = exp.equipos.length;
    const nombres = new Set(exp.equipos.map((e) => e.nombre));
    for (let k = 0; k < nEquipos; k++) {
      const miembros = libres.filter((_, i) => i % nEquipos === k).map((estudianteId) => ({ estudianteId }));
      let nombre;
      do { nombre = `Equipo ${++n}`; } while (nombres.has(nombre));
      await API.experiencias.crearEquipo(exp.id, { nombre, miembros });
    }
    toast(`${nEquipos} equipo(s) creados.`);
    return refrescar();
  },
  async iterar(f) {
    const d = datos(f);
    await API.experiencias.iterar(expId(), d.fase, d.motivo || undefined);
    state.ui.faseVista = d.fase;
    toast(`Nueva vuelta del ciclo desde ${NOMBRE_FASE[d.fase]}.`);
    return refrescar();
  },
  async pausa(f) {
    const r = await API.experiencias.pausa(expId(), datos(f).pregunta);
    toast(`Pausa enviada a ${r.enviadas} estudiante(s).`);
    f.reset(); f.hidden = true;
  },
  async diagnostica(f) { await API.experiencias.actualizar(expId(), { valoracionDiagnostica: datos(f).valoracionDiagnostica }); toast('Valoración guardada.'); },
  async cerrar(f) {
    if (!confirm('¿Cerrar la experiencia? Después no se podrán registrar más datos.')) return;
    const d = datos(f);
    await API.experiencias.cerrar(expId(), Object.fromEntries(Object.entries(d).filter(([, v]) => v)));
    toast('Experiencia cerrada.');
    return refrescar();
  },
  async aporte(f) { const d = datos(f); await API.experiencias.aportar(f.dataset.exp, { tipo: d.tipo, texto: d.texto }); toast('¡Gracias por tu aporte!'); return refrescar(); },
  async roles(f) {
    const roles = Object.entries(datos(f)).map(([estudianteId, rol]) => ({ estudianteId, rol: rol || undefined }));
    await API.equipos.roles(state.cache.equipo.equipo.id, roles);
    toast('Roles guardados.');
    return refrescar();
  },
  async acuerdo(f) { await API.equipos.acuerdo(state.cache.equipo.equipo.id, datos(f)); return refrescar(); },
  async tarea(f) {
    const d = datos(f);
    await API.equipos.tarea(state.cache.equipo.equipo.id, { titulo: d.titulo, responsableId: d.responsableId, prioridad: d.prioridad, fechaLimite: d.fechaLimite, recursos: d.recursos || undefined });
    toast('Tarea agregada.');
    return refrescar();
  },
  async grafo(f) {
    const d = datos(f);
    const relaciones = lineas(d.relaciones).map((l) => {
      const [par, tipo] = l.split(':');
      const [desde, hacia] = (par || '').split('->').map((s) => (s || '').trim());
      return desde && hacia ? { desde, hacia, ...(tipo?.trim() ? { tipo: tipo.trim() } : {}) } : null;
    }).filter(Boolean);
    const imagenUrl = await subirSiHay(f, 'foto');
    await API.equipos.grafo(state.cache.equipo.equipo.id, { conceptos: lineas(d.conceptos), relaciones, ...(imagenUrl ? { imagenUrl } : {}) });
    toast('Grafo guardado.');
    return refrescar();
  },
  async 'revisar-plan'(f, sub) {
    await API.equipos.revisarPlan(state.cache.equipo.equipo.id, sub?.value === 'si', datos(f).comentario || undefined);
    toast(sub?.value === 'si' ? 'Plan aprobado.' : 'Se pidieron ajustes al equipo.');
    return refrescar();
  },
  async seguimiento(f) {
    const d = datos(f);
    await API.equipos.seguimiento(state.cache.equipo.equipo.id, { avance: d.avance, observacion: d.observacion || undefined, retroalimentacion: d.retroalimentacion || undefined });
    toast(d.retroalimentacion ? 'Registrado y enviado al equipo.' : 'Registrado.');
    return refrescar();
  },
  async evidencia(f) {
    const d = datos(f);
    const archivoUrl = await subirSiHay(f, 'archivo');
    await API.evidencias.crear({ equipoId: state.cache.equipo.equipo.id, tipo: d.tipo, descripcion: d.descripcion, tareaId: d.tareaId || undefined, archivoUrl, fuentes: d.fuentes || undefined, fuentesVerificadas: !!d.fuentesVerificadas });
    toast('Evidencia guardada.');
    return refrescar();
  },
  async 'retro-evidencia'(f, sub) {
    await API.evidencias.revisar(f.dataset.id, { estado: sub?.value || 'REVISADA', retroalimentacion: datos(f).retroalimentacion || undefined });
    toast('Retroalimentación enviada.');
    return refrescar();
  },
  async 'retro-bitacora'(f) { await API.bitacoras.retro(f.dataset.id, datos(f).texto); toast('Comentario enviado.'); return refrescar(); },
  async ajuste(f) { await API.equipos.ajuste(state.cache.equipo.equipo.id, datos(f)); return refrescar(); },
  async sintesis(f) { await API.equipos.sintesis(state.cache.equipo.equipo.id, datos(f).sintesis); toast('Síntesis guardada.'); return refrescar(); },
  async bitacora(f) {
    const d = datos(f);
    const respuestas = Object.fromEntries(Object.entries(d).filter(([k, v]) => k.startsWith('r_') && v.trim()).map(([k, v]) => [k.slice(2), v.trim()]));
    const archivoUrl = await subirSiHay(f, 'archivo');
    if (!Object.keys(respuestas).length && archivoUrl) respuestas.adjunto = 'Ver archivo adjunto';
    if (!Object.keys(respuestas).length) throw new Error('Responde al menos una pregunta o adjunta un archivo.');
    await API.bitacoras.crear({ experienciaId: state.cache.bitacora.exp.id, alcance: d.alcance, respuestas, archivoUrl });
    toast('Guardado en la bitácora.');
    return refrescar();
  },
  async 'pausa-respuesta'(f) {
    const d = datos(f);
    await API.bitacoras.crear({ experienciaId: state.cache.bitacora.exp.id, alcance: 'INDIVIDUAL', esPausa: true, respuestas: { pregunta: d.pregunta, pausa: d.pausa } });
    await API.notificaciones.marcarLeida(f.dataset.notif).catch(() => {});
    toast('Respuesta guardada.');
    return refrescar();
  },
  async valorar(f) {
    const d = datos(f);
    const { comentario, ...niveles } = d;
    await API.valoraciones.crear({ experienciaId: f.dataset.exp, rubricaId: f.dataset.rubrica, tipo: f.dataset.tipo, evaluadoId: f.dataset.evaluado || undefined, niveles, comentario: comentario || undefined });
    toast('Valoración guardada.');
    return refrescar();
  },
  async grupo(f) { await API.grupos.crear(datos(f).nombre); toast('Grupo creado.'); return refrescar(); },
  async 'asignar-docente'(f) { await API.grupos.asignarDocente(f.dataset.id, datos(f).docenteId); toast('Docente asignado.'); return refrescar(); },
  async usuario(f) {
    const d = datos(f);
    const password = generarPasswordTemporal();
    await API.usuarios.crear({ nombre: d.nombre, email: d.email, password, rol: f.dataset.rol, grupoId: d.grupoId || undefined });
    state._passwordGenerada = { nombre: d.nombre, email: d.email, password };
    return refrescar();
  },
  async password(f) {
    const d = datos(f);
    if (d.nueva !== d.confirmar) throw new Error('La confirmación no coincide con la contraseña nueva.');
    await API.usuarios.cambiarPassword(state.usuario.id, d.actual, d.nueva);
    f.reset();
    toast('Contraseña actualizada.');
  },
};

async function ejecutar(fn, elemento, ...args) {
  const form = elemento.closest('form');
  const caja = form?.querySelector('[data-error]');
  if (caja) caja.hidden = true;
  const botones = form ? form.querySelectorAll('button[type=submit]') : [elemento];
  botones.forEach((b) => { b.disabled = true; });
  try {
    await fn(elemento, ...args);
  } catch (err) {
    if (err && err.status === 401) { cerrarSesion(); return; }
    const msg = (err && err.message) || 'No se pudo completar la acción.';
    if (caja && document.body.contains(caja)) { caja.textContent = msg; caja.hidden = false; caja.scrollIntoView({ block: 'nearest' }); } else toast(msg, 'error');
  } finally {
    botones.forEach((b) => { if (document.body.contains(b)) b.disabled = false; });
  }
}

function onClickContenido(e) {
  const b = e.target.closest('[data-accion]');
  if (!b || b.disabled) return;
  const fn = ACCIONES[b.dataset.accion];
  if (fn) ejecutar(fn, b);
}

function onSubmitContenido(e) {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  if (!f.checkValidity()) { f.reportValidity(); return; }
  const fn = FORMS[f.dataset.form];
  if (fn) ejecutar((form) => fn(form, e.submitter), f);
}

function onChangeContenido(e) {
  const s = e.target.closest('[data-cambio]');
  if (!s) return;
  const fn = CAMBIOS[s.dataset.cambio];
  if (fn) ejecutar(fn, s);
}

// ============================================================
// INICIO: restaurar sesión
// ============================================================
async function init() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (API.Sesion.obtener()?.accessToken) {
    try {
      const perfil = await API.auth.me();
      await iniciarSesion(perfil);
      return;
    } catch {
      API.Sesion.limpiar();
    }
  }
  renderLogin();
}
init();
