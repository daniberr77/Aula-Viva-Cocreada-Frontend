// ============================================================
// AULA VIVA CO-CREADA — APP LOGIC (integrado con backend real)
// ============================================================
// Requiere que api.js y realtime.js se hayan cargado antes (ver index.html).
// Ya NO usa datos de demostración: toda pantalla que muestra información
// del proyecto la trae de la API en el momento de navegar a ella.
// ============================================================

const ROLE_MAP = { ADMINISTRADOR: 'coordinador', DOCENTE: 'docente', ESTUDIANTE: 'estudiante', DIRECTIVO: 'directivo' };

const state = {
  screen: 'inicio',
  usuario: null,      // perfil real (GET /auth/me): {id, nombre, email, rol, grupoId}
  role: null,          // versión interna en minúscula (ver ROLE_MAP), usada por NAV/ICONS
  proyecto: null,      // proyecto activo (primer resultado de /proyectos, o el EN_IMPLEMENTACION)
  cache: {},           // datos ya cargados por pantalla, para no repetir peticiones en cada render
  loading: false,
  loadError: null,
  sidebarOpen: false,
  checklist: { recursos: false, espacio: false, roles: false, meta: false },
  flowStep: 0, // 0=no iniciado, 1=prep,2=inicio,3=impl,4=evidencia,5=cierre,6=hecho
  cierre: { participacion: null, colaboracion: null, autonomia: null, metaSmart: null, dificultad: null, ajuste: '', evidenciaTexto: '' },
  _indTab: 'INSTITUCIONAL',
  _crear: { docente: false, estudiante: false },
  _passwordGenerada: null,
};

const ICONS = {
  inicio:'⌂', proyecto:'◇', fases:'◷', actividades:'▤', docentes:'◈', estudiantes:'◉',
  grupos:'▦', indicadores:'▲', evaluacion:'✓', evidencias:'▣', riesgos:'⚠', mejora:'↻',
  reportes:'▧', validacion:'✦', config:'⚙', hoy:'☼', bitacora:'✎', asistente:'✺', retro:'✉'
};

const NAV = {
  coordinador: [
    ['inicio','Inicio','inicio'], ['fases','Fases','fases'],
    ['actividades','Actividades','actividades'], ['docentes','Docentes','docentes'], ['estudiantes','Estudiantes','estudiantes'],
    ['grupos','Grupos','grupos'], ['indicadores','Indicadores','indicadores'], ['evaluacion','Evaluación','evaluacion'],
    ['evidencias','Evidencias','evidencias'], ['riesgos','Riesgos','riesgos'], ['mejora','Acciones de mejora','mejora'],
    ['reportes','Reportes','reportes'], ['validacion','Validación de expertos','validacion'], ['config','Configuración','config']
  ],
  // Docente: 11 opciones agrupadas en dos bloques para que lo diario quede arriba
  // (antes era una lista plana donde "Hoy" competía con 10 opciones más).
  docente: [
    ['§','Mi día'],
    ['inicio','Inicio','inicio'], ['hoy','Mi clase de hoy','hoy'], ['grupos','Mis grupos','grupos'],
    ['evidencias','Evidencias','evidencias'], ['bitacora','Bitácoras de estudiantes','bitacora-docente'],
    ['§','Seguimiento del proyecto'],
    ['fases','Fases','fases'], ['actividades','Mis actividades','actividades'], ['indicadores','Indicadores','indicadores'],
    ['evaluacion','Evaluación','evaluacion'], ['mejora','Acciones de mejora','mejora'], ['reportes','Reportes','reportes']
  ],
  estudiante: [
    ['inicio','Inicio','inicio'], ['actividades','Mi actividad','mi-actividad'],
    ['bitacora','Mi bitácora','bitacora'], ['evidencias','Mis evidencias','mis-evidencias'], ['retro','Comentarios recibidos','retro']
  ],
  directivo: [
    ['inicio','Resumen general','inicio'], ['fases','Avance por fases','fases'], ['indicadores','Indicadores','indicadores'],
    ['evidencias','Evidencias','evidencias-agregadas'], ['riesgos','Alertas y riesgos','riesgos'],
    ['mejora','Acciones de mejora','mejora'], ['reportes','Descargar informes','reportes']
  ]
};

// Barra inferior en el celular: las 4 pantallas más usadas por rol + "Más" (abre el menú completo).
const BARRA_MOVIL = {
  coordinador: [['inicio','Inicio','inicio'], ['actividades','Actividades','actividades'], ['indicadores','Indicadores','indicadores'], ['evidencias','Evidencias','evidencias']],
  docente: [['inicio','Inicio','inicio'], ['hoy','Hoy','hoy'], ['evidencias','Evidencias','evidencias'], ['grupos','Grupos','grupos']],
  estudiante: [['inicio','Inicio','inicio'], ['actividades','Actividad','mi-actividad'], ['bitacora','Bitácora','bitacora'], ['evidencias','Evidencias','mis-evidencias']],
  directivo: [['inicio','Resumen','inicio'], ['fases','Fases','fases'], ['indicadores','Indicadores','indicadores'], ['riesgos','Alertas','riesgos']],
};

function el(html){ const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
function $(sel, root=document){ return root.querySelector(sel); }

// Las rutas de archivo del backend (/uploads/...) son relativas a su dominio.
function archivoUrl(url){
  if(/^https?:\/\//i.test(url)) return url;
  return API.config.wsBase.replace(/\/$/,'') + (url.startsWith('/') ? url : '/'+url);
}

// Actividad "actual" del estudiante: la que está en curso; si no, la próxima.
function actividadActualDe(actividades){
  const lista = actividades || [];
  return lista.find(a=>a.estado==='EN_EJECUCION')
    || lista.find(a=>['NO_INICIADA','PROGRAMADA'].includes(a.estado))
    || null;
}

// Escapa texto que viene del servidor antes de meterlo en innerHTML: evita que
// un nombre o una descripción con "<" rompa la pantalla (o inyecte código).
const ESC_MAP = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
function esc(valor){ return valor === null || valor === undefined ? '' : String(valor).replace(/[&<>"']/g, c=>ESC_MAP[c]); }

// ------------------------------------------------------------
// Etiquetas en español para los valores técnicos del backend.
// La API sigue enviando y recibiendo los mismos códigos; solo cambia lo que se muestra.
// ------------------------------------------------------------
const ETIQUETAS = {
  estadoActividad: { NO_INICIADA:'No iniciada', PROGRAMADA:'Programada', EN_EJECUCION:'En curso', COMPLETADA:'Completada', REQUIERE_AJUSTE:'Requiere ajuste', CANCELADA:'Cancelada' },
  estadoEvidencia: { PENDIENTE:'Pendiente', REGISTRADA:'Registrada', EN_REVISION:'En revisión', VALIDADA:'Aprobada', REQUIERE_CORRECCION:'Debe corregirse' },
  tipoEvidencia: { FOTOGRAFIA:'Fotografía', DOCUMENTO:'Documento', VIDEO:'Video', PRODUCTO:'Producto', ENCUESTA:'Encuesta', RUBRICA:'Rúbrica', BITACORA:'Bitácora', REGISTRO_ASISTENCIA:'Registro de asistencia', OBSERVACION:'Observación' },
  estadoAccion: { PROPUESTA:'Propuesta', APROBADA:'Aprobada', EN_EJECUCION:'En curso', COMPLETADA:'Completada', VERIFICADA:'Verificada' },
  nivelRiesgo: { BAJO:'Bajo', MEDIO:'Medio', ALTO:'Alto', CRITICO:'Crítico' },
  probImpacto: { BAJA:'baja', MEDIA:'media', ALTA:'alta' },
  fuente: { REGISTRO_DOCENTE:'Registro del docente', BITACORA_SMART:'Bitácora SMART', ENCUESTA:'Encuesta', RUBRICA:'Rúbrica', LISTA_CHEQUEO:'Lista de chequeo', PRODUCTO_ESTUDIANTIL:'Producto de estudiantes', GRUPO_FOCAL:'Grupo focal', OBSERVACION:'Observación', REGISTRO_INSTITUCIONAL:'Registro institucional' },
  metaSmart: { SI:'Sí', PARCIALMENTE:'Parcialmente', NO:'No' },
};
function etiqueta(grupo, valor){ return esc((ETIQUETAS[grupo] && ETIQUETAS[grupo][valor]) || valor || '—'); }

function formatDate(iso){
  if(!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if(isNaN(d)) return '—';
  return d.toLocaleDateString('es-CO', {day:'2-digit', month:'long', year:'numeric'});
}
// "PM" = pendiente de medición (sección 36): se muestra en palabras para que se entienda sin manual.
const PM_TAG = '<span class="pm-tag" title="PM: pendiente de medición. Todavía no hay un dato registrado.">Pendiente</span>';
function pm(valor, sufijo=''){
  // Nunca se sustituye un dato faltante por 0 (sección 36 de la especificación).
  return (valor === null || valor === undefined) ? PM_TAG : `${valor}${sufijo}`;
}
function fmtVal(valor, unidad){
  // Igual que pm(), pero inserta un espacio antes de la unidad salvo que
  // sea un símbolo pegado como "%" (ej. "3.6 escala 1-5" vs "76%").
  if(valor === null || valor === undefined) return PM_TAG;
  if(!unidad) return String(valor);
  unidad = esc(unidad);
  const sep = unidad.trim().startsWith('%') ? '' : ' ';
  return `${valor}${sep}${unidad}`;
}

// ============================================================
// SESIÓN / LOGIN REAL
// ============================================================
function renderLogin(mensajeError){
  const root = document.getElementById('root');
  root.innerHTML = '';
  const wrap = el(`
    <main class="login-wrap">
      <form class="login-card" id="loginForm" novalidate>
        <div class="login-brand">
          <div class="brand-mark" aria-hidden="true">AV</div>
          <div><h1 class="login-title">Aula Viva</h1><span>Co-Creada · Asistente de implementación</span></div>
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
        <div id="loginError" class="msg-error" role="alert" ${mensajeError?'':'hidden'}>${esc(mensajeError||'')}</div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="btnEntrar">Entrar</button>
        <p class="login-ayuda">¿Olvidaste tu contraseña o no tienes cuenta? Pídela a la coordinación del proyecto. Después de entrar puedes cambiarla en <b>Mi perfil</b>.</p>
      </form>
    </main>
  `);
  root.appendChild(wrap);

  const btn = $('#btnEntrar');
  const emailEl = $('#loginEmail');
  const passEl = $('#loginPassword');
  const errorEl = $('#loginError');
  const mostrarError = (msg, campo)=>{
    errorEl.textContent = msg; errorEl.hidden = false;
    if(campo){ campo.setAttribute('aria-invalid','true'); campo.focus(); }
  };
  [emailEl, passEl].forEach(i=> i.addEventListener('input', ()=> i.removeAttribute('aria-invalid')));

  $('#btnVerPassword').onclick = (e)=>{
    const visible = passEl.type === 'text';
    passEl.type = visible ? 'password' : 'text';
    e.currentTarget.textContent = visible ? 'Mostrar' : 'Ocultar';
    e.currentTarget.setAttribute('aria-pressed', String(!visible));
  };

  // Un <form> real: Enter funciona en ambos campos y el gestor de contraseñas lo reconoce.
  $('#loginForm').addEventListener('submit', async (ev)=>{
    ev.preventDefault();
    const email = emailEl.value.trim();
    const password = passEl.value;
    if(!email){ mostrarError('Escribe tu correo institucional.', emailEl); return; }
    if(!password){ mostrarError('Escribe tu contraseña.', passEl); return; }
    errorEl.hidden = true;
    btn.textContent = 'Ingresando…';
    btn.disabled = true;
    try{
      const datos = await API.auth.login(email, password);
      // El login ya devuelve {id, nombre, email, rol, grupoId}; solo se pide
      // /auth/me si un backend antiguo no lo incluye.
      let perfil = datos && datos.usuario;
      if(!perfil || !perfil.nombre || !perfil.rol){
        perfil = await API.auth.me();
        API.Sesion.guardar({ ...API.Sesion.obtener(), usuario: perfil });
      }
      state.usuario = perfil;
      state.role = ROLE_MAP[perfil.rol] || null;
      await bootstrapProyecto();
      Realtime.conectar(onNuevaNotificacion);
      goto('inicio');
    }catch(err){
      // Ya no se redibuja el formulario: el correo escrito se conserva.
      const msg = err && err.status === 401
        ? 'El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.'
        : (err.message || 'No se pudo iniciar sesión.');
      passEl.value = '';
      mostrarError(msg, err && err.status === 401 ? passEl : null);
      btn.textContent = 'Entrar';
      btn.disabled = false;
    }
  });
  if(!mensajeError) emailEl.focus();
}

async function bootstrapProyecto(){
  // La campana mostraba el punto rojo solo si llegaba una notificación por
  // WebSocket; ahora el conteo se pide al entrar (en paralelo, sin demorar).
  onNuevaNotificacion();
  try{
    const proyectos = await API.proyectos.listar();
    state.proyecto = proyectos.find(p=>p.estado==='EN_IMPLEMENTACION') || proyectos[0] || null;
  }catch{
    state.proyecto = null;
  }
}

function actualizarCampana(){
  const btn = document.getElementById('btnCampana');
  if(!btn) return;
  const n = state.notifNoLeidas || 0;
  const dot = btn.querySelector('.badge-dot');
  dot.hidden = n <= 0;
  dot.textContent = n > 9 ? '9+' : String(n);
  btn.setAttribute('aria-label', n > 0 ? `Notificaciones: ${n} sin leer` : 'Notificaciones: ninguna sin leer');
  btn.title = btn.getAttribute('aria-label');
}

function onNuevaNotificacion(){
  // Refresca el contador de la campana sin recargar toda la pantalla.
  API.notificaciones.contarNoLeidas().then(r=>{
    state.notifNoLeidas = r.total;
    actualizarCampana();
  }).catch(()=>{});
}

async function cerrarSesion(){
  try{ await API.auth.logout(); }catch{}
  Realtime.desconectar();
  Object.assign(state, { screen:'inicio', usuario:null, role:null, proyecto:null, cache:{}, flowStep:0, notifNoLeidas:0 });
  renderLogin();
}
window.cerrarSesion = cerrarSesion;

// ============================================================
// SHELL
// ============================================================
// El armazón (menú lateral, barra superior, barra inferior móvil) se construye
// UNA sola vez por sesión. Al navegar solo se actualizan el elemento activo,
// los títulos y el contenido (antes se reconstruía todo dos veces por clic).
function construirShell(){
  const root = document.getElementById('root');
  const nav = NAV[state.role] || [];
  const barra = BARRA_MOVIL[state.role] || [];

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
        <div class="sidebar-foot">
          <button type="button" class="btn-logout" id="btnLogout">↪ Cerrar sesión</button>
        </div>
      </aside>
      <div id="sidebarOverlay" hidden></div>
      <div class="main">
        <header class="topbar">
          <button type="button" class="icon-btn" id="btnMenu" aria-label="Abrir menú" aria-controls="sidebar" aria-expanded="false">☰</button>
          <div class="topbar-titles">
            <div class="topbar-title" id="topTitle">Inicio</div>
            <div class="topbar-crumb" id="topCrumb">Aula Viva Co-Creada</div>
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
    </div>
  `);
  root.appendChild(shell);

  const navList = $('#navList');
  nav.forEach((item)=>{
    if(item[0]==='§'){ navList.appendChild(el(`<div class="nav-section">${esc(item[1])}</div>`)); return; }
    const [icon,label,screenId] = item;
    const btn = el(`<button type="button" class="nav-item" data-screen="${screenId}"><span class="nav-icon" aria-hidden="true">${ICONS[icon]||'•'}</span>${esc(label)}</button>`);
    navList.appendChild(btn);
  });

  const bottom = $('#bottomNav');
  barra.forEach(([icon,label,screenId])=>{
    bottom.appendChild(el(`<button type="button" class="bottom-item" data-screen="${screenId}"><span class="bottom-icon" aria-hidden="true">${ICONS[icon]||'•'}</span><span>${esc(label)}</span></button>`));
  });
  bottom.appendChild(el(`<button type="button" class="bottom-item" id="btnMas" aria-controls="sidebar"><span class="bottom-icon" aria-hidden="true">☰</span><span>Más</span></button>`));

  // Un único listener por contenedor (delegación) en lugar de uno por botón.
  const onNav = (e)=>{ const b = e.target.closest('[data-screen]'); if(b) goto(b.dataset.screen); };
  navList.addEventListener('click', onNav);
  bottom.addEventListener('click', onNav);

  $('#btnMenu').onclick = ()=> abrirMenu(true);
  $('#btnMas').onclick = ()=> abrirMenu(true);
  $('#btnCerrarMenu').onclick = ()=> abrirMenu(false);
  $('#sidebarOverlay').onclick = ()=> abrirMenu(false);
  document.addEventListener('keydown', (e)=>{ if(e.key==='Escape' && state.sidebarOpen) abrirMenu(false); });

  $('#btnLogout').onclick = cerrarSesion;
  $('#btnCampana').onclick = ()=> goto('notificaciones');
  $('#userChip').onclick = ()=> goto('perfil');

  if(state.usuario){
    $('#userName').textContent = state.usuario.nombre || state.usuario.email;
    $('#userAvatar').textContent = (state.usuario.nombre||state.usuario.email||'??').split(' ').map(p=>p[0]).slice(0,2).join('').toUpperCase();
  }
  shell.dataset.role = state.role || '';
}

function abrirMenu(abrir){
  state.sidebarOpen = abrir;
  const sidebar = document.getElementById('sidebar');
  if(!sidebar) return;
  sidebar.classList.toggle('open', abrir);
  document.getElementById('sidebarOverlay').hidden = !abrir;
  document.getElementById('btnMenu').setAttribute('aria-expanded', String(abrir));
  if(abrir){ const activo = sidebar.querySelector('.nav-item.active') || sidebar.querySelector('.nav-item'); if(activo) activo.focus(); }
}

function renderApp(){
  const app = document.getElementById('app');
  if(!app || app.dataset.role !== (state.role || '')) construirShell();

  document.querySelectorAll('[data-screen]').forEach(b=>{
    const activo = b.dataset.screen === state.screen;
    b.classList.toggle('active', activo);
    if(activo) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });
  actualizarCampana();

  const titles = screenTitle(state.screen);
  $('#topTitle').textContent = titles.title;
  $('#topCrumb').textContent = titles.crumb;
  document.title = `${titles.title} · Aula Viva Co-Creada`;

  renderScreen();
}

function screenTitle(screen){
  const map = {
    inicio: {title: state.role==='docente' ? 'Mi implementación' : state.role==='directivo' ? 'Resumen general' : 'Inicio', crumb:'Panel principal'},
    hoy: {title:'Mi clase de hoy', crumb:'Paso a paso de la sesión'},
    fases: {title:'Las siete fases', crumb:'Línea de tiempo de implementación'},
    actividades: {title: state.role==='docente' ? 'Mis actividades' : 'Actividades', crumb:'Gestión de actividades'},
    'mi-actividad': {title:'Mi actividad', crumb:'Lo que trabaja tu equipo'},
    docentes: {title:'Docentes', crumb:'Gestión de personal docente'},
    estudiantes: {title:'Estudiantes', crumb:'Gestión de estudiantes'},
    grupos: {title: state.role==='docente' ? 'Mis grupos' : 'Grupos', crumb:'Grupos del proyecto'},
    indicadores: {title:'Indicadores', crumb:'Sistema de indicadores'},
    evaluacion: {title:'Evaluación', crumb:'Institucional · Docente · Estudiantil'},
    evidencias: {title:'Evidencias', crumb:'Registro de evidencias'},
    'evidencias-agregadas': {title:'Evidencias', crumb:'Vista directiva · Solo lectura'},
    'mis-evidencias': {title:'Mis evidencias', crumb:'Lo que has entregado'},
    riesgos: {title: state.role==='directivo' ? 'Alertas y riesgos' : 'Gestión de riesgos', crumb:'Riesgos del proyecto'},
    mejora: {title:'Acciones de mejora', crumb:'Ciclo de mejoramiento continuo'},
    reportes: {title: state.role==='directivo' ? 'Descargar informes' : 'Reportes', crumb:'Archivos para Excel (CSV)'},
    validacion: {title:'Validación de expertos', crumb:'Etapa previa del proyecto'},
    config: {title:'Configuración', crumb:'Parámetros del proyecto'},
    bitacora: {title:'Mi bitácora SMART', crumb:'Tus metas y aprendizajes'},
    'bitacora-docente': {title:'Bitácoras de estudiantes', crumb:'Quién ha actualizado su bitácora'},
    retro: {title:'Comentarios recibidos', crumb:'Sobre tus evidencias'},
    notificaciones: {title:'Notificaciones', crumb:'Alertas del asistente'},
    perfil: {title:'Mi perfil', crumb:'Cuenta y contraseña'},
  };
  return map[screen] || {title:'Aula Viva', crumb:''};
}

// ============================================================
// ENRUTADOR CON CARGA ASÍNCRONA
// ============================================================
let navSeq = 0;
async function goto(screen){
  const miNav = ++navSeq;
  const cambioDePantalla = screen !== state.screen;
  state.screen = screen;
  state.loadError = null;
  if(state.sidebarOpen) abrirMenu(false);

  // Reinicia el flujo de ejecución de actividad al salir de "hoy".
  if(screen !== 'hoy'){ state.flowStep = 0; }

  state.loading = true;
  renderApp();
  const content = document.getElementById('content');
  if(content && cambioDePantalla) content.scrollTop = 0;
  try{
    await cargarDatosPantalla(screen);
  }catch(err){
    if(miNav !== navSeq) return;
    if(err && err.status === 401){ cerrarSesion(); return; }
    state.loadError = (err && err.message) || 'No se pudo cargar la información. Verifica tu conexión con el servidor.';
  }
  // Si el usuario ya navegó a otra pantalla mientras esta cargaba, se descarta
  // la respuesta vieja para que no "salte" a una pantalla que ya dejó.
  if(miNav !== navSeq) return;
  state.loading = false;
  renderScreen();
  // Lleva el foco al contenido para lectores de pantalla y teclado.
  if(content && cambioDePantalla && document.activeElement && document.activeElement.closest && document.activeElement.closest('#navList, #bottomNav')){
    content.focus({ preventScroll:true });
  }
}
window.goto = goto;

async function recargarPantallaActual(){
  await goto(state.screen);
}
window.recargarPantallaActual = recargarPantallaActual;

function renderScreen(){
  const c = $('#contentInner');

  if(state.loading){
    c.setAttribute('aria-busy','true');
    c.innerHTML = `<div class="loading-box" role="status"><span class="spinner" aria-hidden="true"></span>Cargando tu información…</div>`;
    return;
  }
  c.removeAttribute('aria-busy');
  if(state.loadError){
    c.innerHTML = `
      <div class="card card-error" role="alert">
        <div class="card-title">No se pudo cargar esta pantalla</div>
        <p style="font-size:14px; margin-bottom:14px;">${esc(state.loadError)}</p>
        <button type="button" class="btn btn-secondary" onclick="recargarPantallaActual()">↻ Intentar de nuevo</button>
      </div>`;
    return;
  }
  let html = '';
  switch(state.screen){
    case 'inicio':
      if(state.role==='docente') html = screenDocenteInicio();
      else if(state.role==='estudiante') html = screenEstudianteInicio();
      else if(state.role==='directivo') html = screenDashboardEjecutivo();
      else html = screenDashboardInstitucional();
      break;
    case 'hoy': html = screenHoyEnAulaViva(); break;
    case 'fases': html = screenFases(); break;
    case 'actividades': html = screenActividades(); break;
    case 'mi-actividad': html = screenMiActividad(); break;
    case 'docentes': html = screenDocentes(); break;
    case 'estudiantes': html = screenEstudiantes(); break;
    case 'grupos': html = screenGrupos(); break;
    case 'indicadores': html = screenIndicadores(); break;
    case 'evaluacion': html = screenEvaluacion(); break;
    case 'evidencias': case 'evidencias-agregadas': case 'mis-evidencias': html = screenEvidencias(); break;
    case 'riesgos': html = screenRiesgos(); break;
    case 'mejora': html = screenAccionesMejora(); break;
    case 'reportes': html = screenReportes(); break;
    case 'validacion': html = screenValidacionExpertos(); break;
    case 'config': html = screenConfig(); break;
    case 'bitacora': html = screenBitacoraSmart(); break;
    case 'bitacora-docente': html = screenBitacoraDocenteVista(); break;
    case 'retro': html = screenRetroalimentacion(); break;
    case 'notificaciones': html = screenNotificaciones(); break;
    case 'perfil': html = screenPerfil(); break;
    default: html = `<p>Pantalla no encontrada.</p>`;
  }
  c.innerHTML = html;
  bindScreenEvents();
}

// ============================================================
// CARGA DE DATOS POR PANTALLA
// ============================================================
// Se ejecuta UNA vez al navegar a la pantalla (goto). Los renders
// posteriores disparados por interacciones locales (checklist, escalas,
// tabs) leen de state.cache sin volver a pedir datos al servidor.
async function cargarDatosPantalla(screen){
  const proyectoId = state.proyecto?.id;

  switch(screen){
    case 'inicio': {
      if(state.role==='docente'){
        const [recomendacion, actividadesHoy, actividadesDocente, notifs] = await Promise.all([
          API.asistente.queHagoAhora().catch(()=>null),
          API.actividades.hoy().catch(()=>[]),
          // Solo se necesitan los conteos: el reporte docente trae las filas sin
          // relaciones (fase, grupo, indicadores…), mucho más liviano que
          // GET /actividades?responsableId= con todo el detalle.
          API.reportes.docente(state.usuario.id).then(r=>r.actividades || []).catch(()=>[]),
          API.notificaciones.listar(true).catch(()=>[]),
        ]);
        let tendencia = null;
        const indicadorRef = actividadesHoy[0]?.indicadores?.[0]?.indicador;
        if(indicadorRef){ tendencia = await API.asistente.queEstaPasando(indicadorRef.id).catch(()=>null); }
        state.cache.inicio = { recomendacion, actividadesHoy, actividadesDocente, notifs, tendencia };
      } else if(state.role==='estudiante'){
        const [actividades, bitacora, notifs] = await Promise.all([
          state.usuario.grupoId ? API.actividades.listar({ grupoId: state.usuario.grupoId }).catch(()=>[]) : [],
          API.bitacoras.miBitacora().catch(()=>null),
          API.notificaciones.listar(true).catch(()=>[]),
        ]);
        state.cache.inicio = { actividades, bitacora, notifs };
      } else if(proyectoId){
        const [panel, indInst, indDoc, indEst, riesgos, notifs] = await Promise.all([
          API.proyectos.panelImplementacion(proyectoId).catch(()=>null),
          API.indicadores.listar({ nivel:'INSTITUCIONAL' }).catch(()=>[]),
          API.indicadores.listar({ nivel:'DOCENTE' }).catch(()=>[]),
          API.indicadores.listar({ nivel:'ESTUDIANTIL' }).catch(()=>[]),
          API.riesgos.listar(proyectoId).catch(()=>[]),
          API.notificaciones.listar(true).catch(()=>[]),
        ]);
        state.cache.inicio = { panel, indInst, indDoc, indEst, riesgos, notifs };
      } else {
        state.cache.inicio = null;
      }
      break;
    }

    case 'hoy': {
      const actividades = await API.actividades.hoy();
      state.cache.actividadHoy = actividades[0] || null;
      break;
    }

    case 'fases': {
      state.cache.fases = proyectoId ? await API.fases.listar(proyectoId) : [];
      break;
    }

    case 'actividades': {
      const filtro = state.role==='docente' ? { responsableId: state.usuario.id } : {};
      state.cache.actividades = await API.actividades.listar(filtro);
      break;
    }

    case 'mi-actividad': {
      const actividades = await API.actividades.listar({ grupoId: state.usuario.grupoId });
      const enEjecucion = actividades.find(a=>a.estado==='EN_EJECUCION');
      const proxima = actividades.find(a=>['NO_INICIADA','PROGRAMADA'].includes(a.estado));
      state.cache.miActividad = enEjecucion || proxima || actividades[0] || null;
      break;
    }

    case 'docentes': {
      state.cache.docentes = await API.usuarios.listar({ rol:'DOCENTE', limit:100 });
      break;
    }

    case 'estudiantes': {
      const [estudiantes, grupos] = await Promise.all([
        API.usuarios.listar({ rol:'ESTUDIANTE', limit:200 }),
        proyectoId ? API.grupos.listar(proyectoId) : [],
      ]);
      state.cache.estudiantes = { total: estudiantes.total, grupos };
      break;
    }

    case 'grupos': {
      state.cache.grupos = state.role==='docente'
        ? await API.grupos.misGrupos()
        : (proyectoId ? await API.grupos.listar(proyectoId) : []);
      break;
    }

    case 'indicadores': {
      state.cache.indicadores = await API.indicadores.listar({ nivel: state._indTab });
      break;
    }

    case 'evaluacion': {
      state.cache.evaluacion = await API.indicadores.evaluacion();
      break;
    }

    case 'evidencias': case 'evidencias-agregadas': {
      state.cache.evidencias = await API.evidencias.listar({});
      break;
    }

    case 'mis-evidencias': {
      const todas = await API.evidencias.listar({ grupoId: state.usuario.grupoId });
      state.cache.evidencias = todas.filter(e => e.responsable?.id === state.usuario.id);
      break;
    }

    case 'riesgos': {
      state.cache.riesgos = proyectoId ? await API.riesgos.listar(proyectoId) : [];
      break;
    }

    case 'mejora': {
      const filtro = state.role==='docente' ? { responsableId: state.usuario.id } : {};
      state.cache.acciones = await API.accionesMejora.listar(filtro);
      break;
    }

    case 'reportes': {
      // No requiere datos previos: los enlaces de descarga se arman al vuelo.
      break;
    }

    case 'validacion': {
      state.cache.validacion = proyectoId ? await API.validacionExpertos.ultima(proyectoId) : null;
      break;
    }

    case 'config': {
      state.cache.config = state.proyecto;
      break;
    }

    case 'bitacora': {
      // La bitácora se vincula a la actividad actual del estudiante (misma regla
      // que "Mi actividad"): con actividadId el backend actualiza la existente en
      // lugar de crear un registro nuevo en cada guardado.
      const [ultima, actividades] = await Promise.all([
        API.bitacoras.miBitacora().catch(()=>null),
        state.usuario.grupoId ? API.actividades.listar({ grupoId: state.usuario.grupoId }).catch(()=>[]) : [],
      ]);
      const actividad = actividadActualDe(actividades);
      const esDeEstaActividad = !!(ultima && actividad && ultima.actividadId === actividad.id);
      state.cache.bitacora = {
        actividad,
        // Si la última bitácora es de esta actividad se edita; si no, se empieza una nueva.
        datos: esDeEstaActividad || !actividad ? (ultima || {}) : {},
        anterior: !esDeEstaActividad && actividad ? ultima : null,
        editando: esDeEstaActividad || (!actividad && !!ultima),
      };
      break;
    }

    case 'bitacora-docente': {
      // Antes solo se cargaba el primer grupo: un docente con 8A y 8B nunca veía 8B.
      const grupos = await API.grupos.misGrupos();
      const resumenes = await Promise.all(grupos.map(g=>API.bitacoras.resumenGrupo(g.id)));
      state.cache.bitacoraDocente = grupos.length ? grupos.map((grupo,i)=>({ grupo, resumen: resumenes[i] || [] })) : null;
      break;
    }

    case 'retro': {
      const evidencias = await API.evidencias.listar({ grupoId: state.usuario.grupoId });
      const propias = evidencias
        .filter(e => e.responsable?.id === state.usuario.id && e.estado !== 'PENDIENTE')
        .sort((a,b)=> new Date(b.fecha) - new Date(a.fecha));
      state.cache.retro = propias[0] || null;
      break;
    }

    case 'notificaciones': {
      state.cache.notificaciones = await API.notificaciones.listar();
      break;
    }

    default:
      break;
  }
}

// ============================================================
// PANTALLA: INICIO DEL DOCENTE ("Mi implementación")
// ============================================================
function screenDocenteInicio(){
  const d = state.cache.inicio;
  if(!d) return emptyState('Aún no hay datos para mostrar.');

  const completadas = d.actividadesDocente.filter(a=>a.estado==='COMPLETADA').length;
  const total = d.actividadesDocente.length;
  const faseActual = d.actividadesHoy[0]?.fase;

  return `
    <div class="page-head">
      <h1>Mi implementación</h1>
      <p>Hola, ${esc(state.usuario.nombre)}. Este es el estado actual de tu implementación en Aula Viva Co-Creada.</p>
    </div>

    <div class="grid grid-4 section-gap">
      <div class="stat-card">
        <div class="stat-label">Fase actual</div>
        <div class="stat-value" style="font-size:18px;">${faseActual ? 'Fase '+faseActual.numero : '—'}</div>
        <div class="stat-sub">${faseActual ? faseActual.nombre : 'Sin actividad activa hoy'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Actividades</div>
        <div class="stat-value">${completadas}/${total}</div>
        <div class="stat-sub">completadas / asignadas</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Actividades hoy</div>
        <div class="stat-value">${d.actividadesHoy.length}</div>
        <div class="stat-sub">programadas para hoy</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Notificaciones</div>
        <div class="stat-value">${d.notifs.length}</div>
        <div class="stat-sub">sin leer</div>
      </div>
    </div>

    <div class="two-col section-gap">
      <div>
        <div class="card section-gap">
          <div class="card-title">¿Qué hago ahora?</div>
          <div class="assistant-box">
            <div class="assistant-label"><span class="assistant-pulse"></span>Recomendación del asistente</div>
            <div class="assistant-msg">${esc(d.recomendacion?.mensaje || 'No hay recomendaciones en este momento.')}</div>
          </div>
          <button type="button" class="btn btn-primary" style="margin-top:14px;" id="btnIrHoy">Ir a Mi clase de hoy →</button>
        </div>

        ${d.tendencia ? `
        <div class="card">
          <div class="card-title">¿Qué está pasando?</div>
          <p style="font-size:13.5px; line-height:1.6; color:var(--ink-900);">${esc(d.tendencia.mensaje)}</p>
        </div>` : ''}
      </div>

      <div>
        <div class="card section-gap">
          <div class="card-title">Alertas</div>
          ${d.notifs.length
            ? d.notifs.map(n=>`<div class="alert-item ${n.nivel==='ALTA'?'alta':''}">⚠ ${esc(n.mensaje)}</div>`).join('')
            : `<p style="font-size:12.5px; color:var(--ink-600);">No tienes alertas pendientes.</p>`}
        </div>
      </div>
    </div>
  `;
}

// ============================================================
// PANTALLA: HOY EN AULA VIVA
// ============================================================
function screenHoyEnAulaViva(){
  if(state.flowStep > 0) return renderFlujoActividad();

  const a = state.cache.actividadHoy;
  if(!a){
    return `
      <div class="page-head"><h1>Mi clase de hoy</h1><p>Todo lo que necesitas para la jornada de hoy, en un solo lugar.</p></div>
      ${emptyState('No tienes ninguna actividad programada para hoy.', 'Puedes revisar las próximas en "Mis actividades".', ['Ver mis actividades','actividades'])}
    `;
  }

  return `
    <div class="page-head">
      <h1>Mi clase de hoy</h1>
      <p>Revisa la actividad y, cuando estés en el salón, pulsa <b>Comenzar la clase</b>. Te guiaremos en 5 pasos.</p>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px;">
        <div>
          <span class="badge badge-info"><span class="badge-dot-icon"></span>Fase ${a.fase.numero} · ${esc(a.fase.nombre)}</span>
          <h2 style="font-family:var(--font-display); font-size:20px; margin-top:10px; color:var(--moss-900);">${esc(a.nombre)}</h2>
          <div class="stat-sub" style="margin-top:4px;">Grupo ${esc(a.grupo?.nombre||'—')} · ${formatDate(a.fechaProgramada)} ${a.duracion?'· '+a.duracion:''}</div>
        </div>
      </div>

      <p style="font-size:13.5px; line-height:1.6; margin-bottom:18px;"><b>Objetivo:</b> ${esc(a.objetivo)}</p>

      <div class="grid grid-2 section-gap">
        <div>
          <div class="card-title">Recursos</div>
          <ul style="font-size:12.5px; line-height:1.9; padding-left:18px; color:var(--ink-900);">
            ${(a.recursos||[]).map(r=>`<li>${esc(r)}</li>`).join('') || '<li>Sin recursos configurados</li>'}
          </ul>
        </div>
        <div>
          <div class="card-title">Roles</div>
          <ul style="font-size:12.5px; line-height:1.9; padding-left:18px; color:var(--ink-900);">
            ${(a.roles||[]).map(r=>`<li>${esc(r)}</li>`).join('') || '<li>Sin roles configurados</li>'}
          </ul>
        </div>
      </div>

      <div class="grid grid-2 section-gap">
        <div>
          <div class="card-title">Metodología</div>
          <p style="font-size:12.5px; color:var(--ink-900);">${esc(a.metodologia || '—')}</p>
        </div>
        <div>
          <div class="card-title">Evidencia esperada</div>
          <p style="font-size:12.5px; color:var(--ink-900);">${a.evidenciaRequerida ? (a.productoEsperado || 'Sí, ver instrucciones al cerrar la sesión') : 'No requiere evidencia'}</p>
        </div>
      </div>

      <div class="card" style="background:var(--paper-100); border:1px dashed var(--line);">
        <div class="card-title">Meta SMART</div>
        <p style="font-size:12.5px; color:var(--ink-900);">${esc(a.metaSmart || 'Sin definir')}</p>
      </div>

      <button type="button" class="btn btn-primary btn-lg btn-block" style="margin-top:20px;" id="btnComenzar">▶ Comenzar la clase (5 pasos)</button>
    </div>
  `;
}

// ============================================================
// FLUJO DE EJECUCIÓN DE ACTIVIDAD (pasos 1-5) — con backend real
// ============================================================
function renderFlujoActividad(){
  const a = state.cache.actividadHoy;
  const steps = ['Preparación','Inicio','Implementación','Evidencia','Cierre'];
  const pasoActual = Math.min(state.flowStep, 5);
  const stepper = state.flowStep <= 5 ? `
    <p class="flow-counter" aria-live="polite">Paso ${pasoActual} de 5 · <b>${steps[pasoActual-1]}</b></p>
    <ol class="stepper" aria-label="Pasos de la sesión">
      ${steps.map((s,i)=>{
        const n = i+1;
        const st = n < state.flowStep ? 'done' : n===state.flowStep ? 'active' : 'pending';
        return `<li class="step ${st}" ${st==='active'?'aria-current="step"':''}><span class="step-bar"></span><span class="step-label">${n}. ${s}</span></li>`;
      }).join('')}
    </ol>` : '';

  let body = '';
  if(state.flowStep===1) body = pasoPreparacion();
  else if(state.flowStep===2) body = pasoInicio();
  else if(state.flowStep===3) body = pasoImplementacion();
  else if(state.flowStep===4) body = pasoEvidencia();
  else if(state.flowStep===5) body = pasoCierre();
  else if(state.flowStep===6) body = pasoConfirmacion();

  const aviso = state._avisoFlujo ? `<div class="msg-aviso" role="status">${esc(state._avisoFlujo)}</div>` : '';
  return `<div class="page-head"><h1>${esc(a.nombre)}</h1><p>Grupo ${esc(a.grupo?.nombre||'—')} · ${formatDate(a.fechaProgramada)}</p></div>${stepper}${aviso}<div class="card" id="flujoCard">${body}</div>`;
}

// Botones de navegación del flujo: siempre "Atrás" + "Siguiente" en el mismo lugar.
function accionesPaso(textoSiguiente, deshabilitado=false){
  return `
    <div class="flow-actions">
      <button type="button" class="btn btn-secondary" id="btnPrevStep">← Atrás</button>
      <button type="button" class="btn btn-primary" id="btnNextStep" ${deshabilitado?'disabled aria-describedby="ayudaPaso"':''}>${textoSiguiente}</button>
    </div>`;
}

function pasoPreparacion(){
  const items = [
    ['recursos','Tengo listos los recursos y materiales'], ['espacio','El salón está organizado'],
    ['roles','Los roles de los equipos están definidos'], ['meta','La meta SMART está lista para compartir'],
  ];
  const listos = Object.values(state.checklist).every(Boolean);
  return `
    <h2 class="card-title">Paso 1 · Preparación</h2>
    <p class="paso-ayuda">Antes de empezar, marca lo que ya tienes listo.</p>
    <div role="group" aria-label="Lista de preparación">
    ${items.map(([key,label])=>`
      <button type="button" class="checklist-item" role="checkbox" aria-checked="${state.checklist[key]?'true':'false'}" data-check="${key}">
        <span class="check-box ${state.checklist[key]?'checked':''}" aria-hidden="true"></span>
        <span>${label}</span>
      </button>
    `).join('')}
    </div>
    <p class="field-hint" id="ayudaPaso" ${listos?'hidden':''}>Marca las cuatro casillas para continuar.</p>
    ${accionesPaso('Continuar a Inicio →', !listos)}
  `;
}

function pasoInicio(){
  const a = state.cache.actividadHoy;
  return `
    <h2 class="card-title">Paso 2 · Inicio</h2>
    <p class="paso-ayuda">Lee o proyecta estas instrucciones para el grupo:</p>
    <div class="card" style="background:var(--paper-100);">
      <p style="font-size:15px; line-height:1.7;">${esc(a.descripcion || a.objetivo)}</p>
    </div>
    ${accionesPaso('Iniciar implementación →')}
  `;
}

function pasoImplementacion(){
  return `
    <h2 class="card-title">Paso 3 · Implementación</h2>
    <p class="paso-ayuda">Observa el trabajo de los equipos. La participación, colaboración y autonomía se califican al final, en el cierre.</p>
    <div class="field">
      <label for="observacionesLibres">Notas de lo que observas (opcional)</label>
      <textarea id="observacionesLibres" placeholder="Ej: El equipo 2 tuvo dificultad para ponerse de acuerdo en el diseño inicial...">${esc(state._observaciones || '')}</textarea>
      <p class="field-hint">Estas notas son solo para ti durante la sesión.</p>
    </div>
    ${accionesPaso('Continuar a Evidencia →')}
  `;
}

function pasoEvidencia(){
  return `
    <h2 class="card-title">Paso 4 · Evidencia</h2>
    <p class="paso-ayuda">Describe en pocas palabras qué produjo el grupo. Por ahora la evidencia se registra como texto (subir fotos llegará más adelante).</p>
    <div class="field">
      <label for="evidenciaDescripcion">Descripción de la evidencia</label>
      <textarea id="evidenciaDescripcion" placeholder="Ej: Prototipo funcional construido por el equipo 2, generó 1.2W en la prueba final.">${esc(state._evidenciaDescripcion || '')}</textarea>
    </div>
    ${accionesPaso('Continuar a Cierre →')}
  `;
}

function pasoCierre(){
  const scales = ['participacion','colaboracion','autonomia'];
  const scaleLabels = {
    participacion:'¿Cómo fue la participación?',
    colaboracion:'¿Cómo fue la colaboración?',
    autonomia:'¿Cómo fue la autonomía (trabajo sin ayuda) del grupo?'
  };
  const nivelTexto = { 1:'muy baja', 2:'baja', 3:'media', 4:'alta', 5:'muy alta' };
  const dificultades = ['Tiempo insuficiente','Falta de materiales','Conflicto en equipos','Dificultad técnica','Ninguna'];

  return `
    <h2 class="card-title">Paso 5 · Cierre de la sesión</h2>
    <p class="paso-ayuda">Toma menos de dos minutos. Los campos con <span class="req">*</span> son obligatorios.</p>

    ${scales.map(key=>`
      <div class="field" id="campo_${key}">
        <p class="field-label" id="lbl_${key}">${scaleLabels[key]} <span class="req" aria-hidden="true">*</span></p>
        <div class="scale-row" data-scale="${key}" role="group" aria-labelledby="lbl_${key}">
          ${[1,2,3,4,5].map(n=>`<button type="button" class="scale-opt ${state.cierre[key]===n?'selected':''}" data-val="${n}" aria-pressed="${state.cierre[key]===n}" aria-label="${n} de 5, ${nivelTexto[n]}">${n}</button>`).join('')}
        </div>
        <div class="scale-anchors" aria-hidden="true"><span>1 = muy baja</span><span>5 = muy alta</span></div>
      </div>
    `).join('')}

    <div class="field" id="campo_metaSmart">
      <p class="field-label" id="lbl_metaSmart">¿Se cumplió la meta SMART? <span class="req" aria-hidden="true">*</span></p>
      <div class="choice-row" data-choice="metaSmart" role="group" aria-labelledby="lbl_metaSmart">
        ${['Sí','Parcialmente','No'].map(v=>`<button type="button" class="choice-pill ${state.cierre.metaSmart===v?'selected':''}" data-val="${v}" aria-pressed="${state.cierre.metaSmart===v}">${v}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <p class="field-label" id="lbl_dificultad">¿Cuál fue la principal dificultad? (opcional)</p>
      <div class="choice-row" data-choice="dificultad" role="group" aria-labelledby="lbl_dificultad">
        ${dificultades.map(v=>`<button type="button" class="choice-pill ${state.cierre.dificultad===v?'selected':''}" data-val="${v}" aria-pressed="${state.cierre.dificultad===v}">${v}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <label for="ajusteText">¿Qué ajustarías para la próxima sesión? (opcional)</label>
      <textarea id="ajusteText" placeholder="Ej: Dar 10 minutos más para la prueba del prototipo.">${esc(state.cierre.ajuste)}</textarea>
    </div>

    <div id="cierreErrorBox" class="msg-error" role="alert" hidden></div>
    <div class="flow-actions">
      <button type="button" class="btn btn-secondary" id="btnPrevStep">← Atrás</button>
      <button type="button" class="btn btn-primary btn-lg" id="btnGuardarCierre">Guardar cierre</button>
    </div>
  `;
}

function pasoConfirmacion(){
  const r = state.cache.ultimoCierre;
  if(!r) return emptyState('No se encontró el resultado del cierre.');
  const { resumen, paraLaProximaSesion } = r;
  const metaLabel = { SI:'Sí', PARCIALMENTE:'Parcialmente', NO:'No' }[resumen.metaSmartCumplida] || resumen.metaSmartCumplida;
  return `
    <div style="text-align:center; padding:30px 10px;">
      <div class="ok-icon" aria-hidden="true">✓</div>
      <h2 style="font-family:var(--font-display); font-size:20px; color:var(--moss-900); margin-bottom:10px;" tabindex="-1" id="tituloConfirmacion">Cierre guardado correctamente</h2>
      <p style="font-size:14px; color:var(--ink-600); max-width:420px; margin:0 auto 20px;">
        Se actualizaron los indicadores, se registró la evidencia y el asistente revisó la sesión.
      </p>

      ${(()=>{ const c = state.cache.cierreActividad; if(!c) return '';
        return c.ok
          ? `<div class="msg-ok" role="status" style="max-width:460px; margin:0 auto 16px; text-align:left;">✓ La actividad quedó marcada como <b>completada</b>.</div>`
          : `<div class="msg-aviso" role="status" style="max-width:460px; margin:0 auto 16px; text-align:left;">El cierre se guardó, pero la actividad <b>sigue abierta</b>: ${esc(c.mensaje)}</div>`; })()}
      <div class="card" style="text-align:left; max-width:460px; margin:0 auto 20px;">
        <div class="card-title">Lo registrado hoy</div>
        <div class="ind-row"><div class="ind-top"><span class="ind-name">Participación</span><span class="ind-nums"><b>${esc(resumen.participacion)}</b>/5</span></div></div>
        <div class="ind-row"><div class="ind-top"><span class="ind-name">Colaboración</span><span class="ind-nums"><b>${esc(resumen.colaboracion)}</b>/5</span></div></div>
        <div class="ind-row"><div class="ind-top"><span class="ind-name">Autonomía</span><span class="ind-nums"><b>${esc(resumen.autonomia)}</b>/5</span></div></div>
        <div class="ind-row"><div class="ind-top"><span class="ind-name">Meta SMART</span><span class="ind-nums">${esc(metaLabel)}</span></div></div>
      </div>

      <div class="assistant-box" style="text-align:left; max-width:460px; margin:0 auto;">
        <div class="assistant-label"><span class="assistant-pulse"></span>Para la próxima sesión</div>
        <div class="assistant-msg">${esc(paraLaProximaSesion)}</div>
      </div>

      <button type="button" class="btn btn-secondary" style="margin-top:22px;" id="btnVolverInicio">Volver a Mi implementación</button>
    </div>
  `;
}

// Estado vacío con explicación y, si aplica, un siguiente paso.
function emptyState(mensaje, ayuda='', accion=null){
  return `<div class="card empty-state">
    <div class="empty-icon" aria-hidden="true">○</div>
    <p class="empty-title">${mensaje}</p>
    ${ayuda ? `<p class="empty-help">${ayuda}</p>` : ''}
    ${accion ? `<button type="button" class="btn btn-secondary" onclick="goto('${accion[1]}')">${accion[0]}</button>` : ''}
  </div>`;
}

// ============================================================
// PANTALLA: LAS SIETE FASES
// ============================================================
function screenFases(){
  const fases = state.cache.fases || [];
  if(!fases.length) return emptyState('Aún no hay un proyecto configurado con fases.');

  const estadoInfo = { COMPLETADA:['done','✓','Completada','badge-ok'], EN_EJECUCION:['active',null,'En ejecución','badge-info'], NO_INICIADA:['pending',null,'No iniciada','badge-neutral'] };

  let ringsWithConnectors = '';
  fases.forEach((f,i)=>{
    const [cls, mark] = estadoInfo[f.estado] || estadoInfo.NO_INICIADA;
    ringsWithConnectors += `<div class="phase-node ${cls}"><div class="phase-ring">${mark || f.numero}</div><div class="phase-node-label">${esc(f.nombre)}</div><div class="phase-node-period">${esc(f.periodo)}</div></div>`;
    if(i < fases.length-1) ringsWithConnectors += `<div class="phase-connector ${f.estado==='COMPLETADA'?'filled':''}"></div>`;
  });

  return `
    <div class="page-head"><h1>Las siete fases</h1><p>Ciclo de implementación: planificar → preparar → implementar → observar → registrar → evaluar → interpretar → ajustar → volver a implementar.</p></div>

    <div class="card section-gap"><div class="phase-ring-wrap">${ringsWithConnectors}</div></div>

    <div class="grid grid-2">
      ${fases.map(f=>{
        const [,, label, badgeClass] = estadoInfo[f.estado] || estadoInfo.NO_INICIADA;
        return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div>
              <span class="badge ${badgeClass}"><span class="badge-dot-icon"></span>${label}</span>
              <h3 style="font-family:var(--font-display); font-size:16px; margin-top:8px; color:var(--moss-900);">Fase ${f.numero}: ${esc(f.nombre)}</h3>
            </div>
            <span class="stat-sub">${esc(f.periodo)}</span>
          </div>
          <p style="font-size:12.5px; color:var(--ink-600); margin:10px 0;">${esc(f.objetivo)}</p>
          <div class="progress-track" style="margin-bottom:8px;"><div class="progress-fill" style="width:${f.avance}%"></div></div>
          <div class="stat-sub">${f.avance}% de avance · ${f._count?.actividades ?? 0} actividad(es)</div>
        </div>`;
      }).join('')}
    </div>
  `;
}

// ============================================================
// PANTALLA: ACTIVIDADES
// ============================================================
function screenActividades(){
  const actividades = state.cache.actividades || [];
  const estadoBadge = (e)=>({COMPLETADA:'badge-ok', EN_EJECUCION:'badge-info', REQUIERE_AJUSTE:'badge-danger'}[e] || 'badge-neutral');
  const estadoLabel = (e)=> etiqueta('estadoActividad', e);

  if(!actividades.length) return `<div class="page-head"><h1>Actividades</h1></div>${emptyState('No hay actividades registradas todavía.', state.role==='docente' ? 'Cuando la coordinación te asigne actividades, aparecerán aquí.' : '')}`;

  return `
    <div class="page-head"><h1>Actividades</h1><p>Cada actividad está vinculada a una fase y produce evidencias asociadas a indicadores.</p></div>
    <div class="card">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla (desliza para ver más)"><table class="data-table">
        <thead><tr><th>Actividad</th><th>Fase</th><th>Grupo</th><th>Fecha</th><th>Estado</th></tr></thead>
        <tbody>
          ${actividades.map(a=>`
            <tr>
              <td style="font-weight:600;">${esc(a.nombre)}</td>
              <td>Fase ${a.fase?.numero ?? '—'}</td>
              <td>${esc(a.grupo?.nombre ?? '—')}</td>
              <td>${formatDate(a.fechaProgramada)}</td>
              <td><span class="badge ${estadoBadge(a.estado)}"><span class="badge-dot-icon"></span>${estadoLabel(a.estado)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table></div>
    </div>
  `;
}

function screenMiActividad(){
  const a = state.cache.miActividad;
  if(!a) return `<div class="page-head"><h1>Mi actividad</h1></div>${emptyState('No hay actividades registradas para tu grupo todavía.')}`;
  return `
    <div class="page-head"><h1>Mi actividad</h1><p>Lo que tu equipo está trabajando.</p></div>
    <div class="card">
      <h3 style="font-family:var(--font-display); font-size:18px; color:var(--moss-900);">${esc(a.nombre)}</h3>
      <p style="font-size:13px; color:var(--ink-600); margin:8px 0 16px;">${esc(a.objetivo)}</p>
      <div class="card-title">Meta SMART</div>
      <p style="font-size:13px; line-height:1.7;">${esc(a.metaSmart || 'Sin definir todavía.')}</p>
      <button type="button" class="btn btn-primary" style="margin-top:16px;" onclick="goto('bitacora')">Escribir en mi bitácora →</button>
    </div>
  `;
}

// ============================================================
// PANTALLAS: DOCENTES / ESTUDIANTES / GRUPOS
// ============================================================
function generarPasswordTemporal(){
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for(let i=0;i<10;i++) out += chars[Math.floor(Math.random()*chars.length)];
  return out + '!';
}

function avisoPasswordGenerada(){
  const p = state._passwordGenerada;
  if(!p) return '';
  return `
    <div class="assistant-box section-gap">
      <div class="assistant-label"><span class="assistant-pulse"></span>Cuenta creada</div>
      <div class="assistant-msg">
        <b>${esc(p.nombre)}</b> (${esc(p.email)})<br>
        Contraseña temporal: <code style="background:rgba(255,255,255,.15); padding:2px 8px; border-radius:4px;">${esc(p.password)}</code><br>
        <span style="font-size:11.5px; opacity:.85;">Cópiala y compártela de forma segura por fuera de la app — no vuelve a mostrarse. La persona podrá cambiarla luego desde su perfil.</span>
      </div>
    </div>
  `;
}

function formularioCrearUsuario(rol, grupos){
  const etiqueta = rol==='DOCENTE' ? 'docente' : 'estudiante';
  return `
    <div class="card section-gap" style="border:1px dashed var(--line); background:var(--paper-100);">
      <div class="card-title">Nuevo ${etiqueta}</div>
      <div class="grid grid-2">
        <div class="field"><label for="nuevoNombre">Nombre completo</label><input type="text" id="nuevoNombre" placeholder="Ej: Ana Torres" autocomplete="off"></div>
        <div class="field"><label for="nuevoEmail">Correo</label><input type="email" id="nuevoEmail" placeholder="ana.torres@aulaviva.edu.co" autocomplete="off"></div>
      </div>
      ${rol==='ESTUDIANTE' ? `
      <div class="field">
        <label for="nuevoGrupo">Grupo</label>
        <select id="nuevoGrupo">
          <option value="">Selecciona un grupo</option>
          ${(grupos||[]).map(g=>`<option value="${g.id}">${esc(g.nombre)}</option>`).join('')}
        </select>
      </div>` : ''}
      <div id="crearUsuarioError" class="msg-error" role="alert" hidden></div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-primary" id="btnCrearUsuario" data-rol="${rol}">Crear ${etiqueta}</button>
        <button class="btn btn-secondary" id="btnCancelarCrear">Cancelar</button>
      </div>
    </div>
  `;
}

function screenDocentes(){
  const docentes = state.cache.docentes?.items || [];
  return `
    <div class="page-head" style="display:flex; justify-content:space-between; align-items:flex-start;">
      <div><h1>Docentes</h1><p>Docentes vinculados a la implementación.</p></div>
      ${!state._crear.docente ? `<button class="btn btn-primary" id="btnMostrarCrearDocente">+ Nuevo docente</button>` : ''}
    </div>
    ${state._crear.docente ? formularioCrearUsuario('DOCENTE') : ''}
    ${avisoPasswordGenerada()}
    <div class="card">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla (desliza para ver más)"><table class="data-table">
        <thead><tr><th>Docente</th><th>Correo</th><th>Estado</th></tr></thead>
        <tbody>${docentes.map(d=>`<tr><td style="font-weight:600;">${esc(d.nombre)}</td><td>${esc(d.email)}</td><td><span class="badge ${d.activo?'badge-ok':'badge-neutral'}"><span class="badge-dot-icon"></span>${d.activo?'Activo':'Inactivo'}</span></td></tr>`).join('') || '<tr><td colspan="3">Sin docentes registrados.</td></tr>'}</tbody>
      </table></div>
    </div>
  `;
}

function screenEstudiantes(){
  const d = state.cache.estudiantes;
  return `
    <div class="page-head" style="display:flex; justify-content:space-between; align-items:flex-start;">
      <div><h1>Estudiantes</h1><p>La información individual de estudiantes está protegida; esta vista muestra datos agregados.</p></div>
      ${!state._crear.estudiante ? `<button class="btn btn-primary" id="btnMostrarCrearEstudiante">+ Nuevo estudiante</button>` : ''}
    </div>
    ${state._crear.estudiante ? formularioCrearUsuario('ESTUDIANTE', d?.grupos) : ''}
    ${avisoPasswordGenerada()}
    <div class="grid grid-3">
      <div class="stat-card"><div class="stat-label">Total estudiantes</div><div class="stat-value">${d?.total ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Grupos activos</div><div class="stat-value">${d?.grupos?.length ?? 0}</div></div>
    </div>
  `;
}

function screenGrupos(){
  const grupos = state.cache.grupos || [];
  if(!grupos.length) return `<div class="page-head"><h1>Grupos</h1></div>${emptyState('No hay grupos configurados todavía.')}`;
  return `
    <div class="page-head"><h1>Grupos</h1><p>Grupos participantes en la implementación.</p></div>
    <div class="grid grid-3">
      ${grupos.map(g=>`
        <div class="card">
          <div class="card-title">Grupo ${esc(g.nombre)}</div>
          <div class="stat-sub" style="margin-bottom:10px;">${g._count?.estudiantes ?? 0} estudiantes · ${g._count?.actividades ?? 0} actividades</div>
          ${(g.docentes||[]).map(dg=>`<div style="font-size:12px;">Docente: <b>${esc(dg.docente.nombre)}</b></div>`).join('')}
        </div>
      `).join('')}
    </div>
  `;
}

// ============================================================
// PANTALLA: INDICADORES
// ============================================================
function screenIndicadores(){
  const tabs = ['INSTITUCIONAL','DOCENTE','ESTUDIANTIL'];
  const tabLabel = { INSTITUCIONAL:'Institucional', DOCENTE:'Docente', ESTUDIANTIL:'Estudiantil' };
  const indicadores = state.cache.indicadores || [];
  const cuantitativos = indicadores.filter(i=>i.tipo==='CUANTITATIVO');
  const cualitativos = indicadores.filter(i=>i.tipo==='CUALITATIVO');

  return `
    <div class="page-head"><h1>Sistema de indicadores</h1><p>Los indicadores cuantitativos y cualitativos permanecen separados por nivel: institucional, docente y estudiantil.</p></div>
    <div class="tabs" role="group" aria-label="Nivel de los indicadores">${tabs.map(t=>`<button type="button" class="tab ${state._indTab===t?'active':''}" aria-pressed="${state._indTab===t}" data-indtab="${t}">${tabLabel[t]}</button>`).join('')}</div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">Cuantitativos</div>
        ${cuantitativos.length ? cuantitativos.map(i=>`
          <div class="ind-row">
            <div class="ind-top"><span class="ind-name">${esc(i.nombre)}</span><span class="ind-nums"><b>${fmtVal(i.valorActual, i.unidad)}</b> / meta ${fmtVal(i.meta, i.unidad)}</span></div>
            ${i.meta!=null && i.valorActual!=null ? `<div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,(i.valorActual/i.meta)*100)}%; background:${i.valorActual>=i.meta?'linear-gradient(90deg, var(--moss-500), var(--growth-500))':'linear-gradient(90deg, var(--clay-500), var(--amber-500))'}"></div></div>` : ''}
            <div class="stat-sub" style="margin-top:5px;">Fuente: ${etiqueta('fuente', i.fuente)}</div>
          </div>
        `).join('') : '<p style="font-size:12.5px;color:var(--ink-600);">Sin indicadores cuantitativos en este nivel.</p>'}
      </div>
      <div class="card">
        <div class="card-title">Cualitativos</div>
        ${cualitativos.length ? cualitativos.map(i=>`
          <div class="ind-row"><div class="ind-top"><span class="ind-name">${esc(i.nombre)}</span></div><div class="stat-sub">Fuente: ${etiqueta('fuente', i.fuente)}</div></div>
        `).join('') : '<p style="font-size:12.5px;color:var(--ink-600);">Sin indicadores cualitativos en este nivel.</p>'}
      </div>
    </div>
  `;
}

function screenEvaluacion(){
  const indicadores = state.cache.evaluacion || [];
  const niveles = [['INSTITUCIONAL','Institucional'], ['DOCENTE','Docente'], ['ESTUDIANTIL','Estudiantil']];
  return `
    <div class="page-head"><h1>Evaluación</h1><p>Línea base, meta y resultado actual por nivel. Nunca se sustituye un dato faltante por cero.</p></div>
    ${niveles.map(([key,label])=>{
      const items = indicadores.filter(i=>i.nivel===key);
      return `
      <div class="card section-gap">
        <div class="card-title">${label}</div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla (desliza para ver más)"><table class="data-table">
          <thead><tr><th>Indicador</th><th>Línea base</th><th>Meta</th><th>Resultado actual</th></tr></thead>
          <tbody>
            ${items.length ? items.map(i=>`
              <tr>
                <td style="font-weight:600;">${esc(i.nombre)}</td>
                <td>${fmtVal(i.lineaBase, i.unidad)}</td>
                <td>${fmtVal(i.meta, i.unidad)}</td>
                <td>${fmtVal(i.resultadoActual, i.unidad)}</td>
              </tr>
            `).join('') : '<tr><td colspan="4">Sin indicadores en este nivel.</td></tr>'}
          </tbody>
        </table></div>
      </div>`;
    }).join('')}
  `;
}

// ============================================================
// PANTALLA: EVIDENCIAS
// ============================================================
function screenEvidencias(){
  const evidencias = state.cache.evidencias || [];
  const estadoBadge = (e)=>({VALIDADA:'badge-ok', EN_REVISION:'badge-info', PENDIENTE:'badge-warn', REQUIERE_CORRECCION:'badge-danger'}[e] || 'badge-neutral');
  if(!evidencias.length) return `<div class="page-head"><h1>${state.screen==='mis-evidencias'?'Mis evidencias':'Evidencias'}</h1></div>${emptyState(state.screen==='mis-evidencias' ? 'Todavía no has entregado evidencias.' : 'No hay evidencias registradas todavía.', state.role==='docente' ? 'Las evidencias se registran al cerrar cada clase en "Mi clase de hoy".' : '')}`;
  return `
    <div class="page-head"><h1>${state.screen==='mis-evidencias'?'Mis evidencias':'Evidencias'}</h1><p>${state.screen==='mis-evidencias' ? 'Lo que has entregado y en qué estado está.' : state.role==='directivo' ? 'Vista de solo lectura de las evidencias del proyecto.' : 'Evidencias registradas por actividad y grupo, con su estado de revisión.'}</p></div>
    <div class="card">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla (desliza para ver más)"><table class="data-table">
        <thead><tr><th>Tipo</th><th>Descripción</th><th>Actividad</th><th>Grupo</th><th>Fecha</th><th>Estado</th></tr></thead>
        <tbody>
          ${evidencias.map(e=>`
            <tr>
              <td>${etiqueta('tipoEvidencia', e.tipo)}</td>
              <td class="td-descripcion">${e.descripcion ? esc(e.descripcion) : '<span class="stat-sub">Sin descripción</span>'}${e.archivoUrl ? ` <a href="${esc(archivoUrl(e.archivoUrl))}" target="_blank" rel="noopener">Ver archivo</a>` : ''}</td>
              <td>${esc(e.actividad?.nombre ?? '—')}</td>
              <td>${esc(e.grupo?.nombre ?? '—')}</td>
              <td>${formatDate(e.fecha)}</td>
              <td><span class="badge ${estadoBadge(e.estado)}"><span class="badge-dot-icon"></span>${etiqueta('estadoEvidencia', e.estado)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table></div>
    </div>
  `;
}

// ============================================================
// PANTALLA: RIESGOS
// ============================================================
function screenRiesgos(){
  const riesgos = state.cache.riesgos || [];
  const nivelBadge = (n)=>({BAJO:'badge-ok', MEDIO:'badge-warn', ALTO:'badge-danger', CRITICO:'badge-danger'}[n] || 'badge-neutral');
  if(!riesgos.length) return `<div class="page-head"><h1>Gestión de riesgos</h1></div>${emptyState('No hay riesgos registrados todavía.')}`;
  return `
    <div class="page-head"><h1>${state.role==='directivo'?'Alertas y riesgos':'Gestión de riesgos'}</h1><p>Riesgos identificados en el proyecto, con probabilidad, impacto y acciones preventivas.</p></div>
    <div class="grid grid-3">
      ${riesgos.map(r=>`
        <div class="card">
          <span class="badge ${nivelBadge(r.nivel)}"><span class="badge-dot-icon"></span>Riesgo ${etiqueta('nivelRiesgo', r.nivel).toLowerCase()}</span>
          <h4 style="font-size:13.5px; font-weight:600; margin:10px 0 8px;">${esc(r.descripcion)}</h4>
          <div class="stat-sub" style="margin-bottom:4px;">Probabilidad ${etiqueta('probImpacto', r.probabilidad)} · Impacto ${etiqueta('probImpacto', r.impacto)}</div>
          <div class="stat-sub" style="margin-bottom:10px;">Responsable: ${esc(r.responsable?.nombre ?? '—')}</div>
          ${r.accionPreventiva ? `<div style="font-size:12px; padding-top:10px; border-top:1px solid var(--line);"><b>Acción preventiva:</b> ${esc(r.accionPreventiva)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

// ============================================================
// PANTALLA: ACCIONES DE MEJORA
// ============================================================
function screenAccionesMejora(){
  const acciones = state.cache.acciones || [];
  const estadoBadge = (e)=>({COMPLETADA:'badge-ok', VERIFICADA:'badge-ok', EN_EJECUCION:'badge-info', PROPUESTA:'badge-neutral', APROBADA:'badge-warn'}[e] || 'badge-neutral');
  if(!acciones.length) return `<div class="page-head"><h1>Acciones de mejora</h1></div>${emptyState('No hay acciones de mejora registradas todavía.')}`;
  return `
    <div class="page-head"><h1>Acciones de mejora</h1><p>El ciclo de mejora continua: problema → evidencia → causa → acción → resultado.</p></div>
    ${acciones.map(a=>`
      <div class="card section-gap">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <h4 style="font-size:14px; font-weight:600; max-width:70%;">${esc(a.problema)}</h4>
          <span class="badge ${estadoBadge(a.estado)}"><span class="badge-dot-icon"></span>${etiqueta('estadoAccion', a.estado)}</span>
        </div>
        <div class="hairline"></div>
        <div class="grid grid-2">
          <div><div class="card-title">Evidencia</div><p style="font-size:12.5px;">${esc(a.evidencia || '—')}</p></div>
          <div><div class="card-title">Causa identificada</div><p style="font-size:12.5px;">${esc(a.causa || '—')}</p></div>
          <div><div class="card-title">Acción</div><p style="font-size:12.5px;">${esc(a.accion)}</p></div>
          <div><div class="card-title">Responsable</div><p style="font-size:12.5px;">${esc(a.responsable?.nombre ?? '—')}</p></div>
        </div>
        ${a.indicador ? `<div class="stat-sub" style="margin-top:10px;">Indicador relacionado: ${esc(a.indicador.nombre)}</div>` : ''}
      </div>
    `).join('')}
  `;
}

// ============================================================
// PANTALLA: REPORTES
// ============================================================
function screenReportes(){
  const todos = [
    ['Indicadores','indicadores','Valor actual y meta de cada indicador.'],
    ['Evidencias','evidencias','Todas las evidencias con su actividad, grupo y estado.'],
    ...(state.proyecto ? [['Riesgos','riesgos/'+state.proyecto.id,'Riesgos del proyecto con su nivel y responsable.']] : []),
    ['Acciones de mejora','acciones-mejora','Problema, causa, acción y estado de cada mejora.'],
  ];

  return `
    <div class="page-head"><h1>${state.role==='directivo'?'Descargar informes':'Reportes'}</h1><p>Cada botón descarga un archivo CSV que se abre con Excel o Google Sheets. Los formatos PDF y Excel llegarán más adelante.</p></div>
    <div id="reportesError" class="msg-error" role="alert" hidden></div>
    <div class="grid grid-3">
      ${todos.map(([label,tipo,desc])=>`
        <div class="card">
          <h2 style="font-weight:600; font-size:15px; margin-bottom:6px;">${label}</h2>
          <p class="stat-sub" style="margin-bottom:14px;">${desc}</p>
          <button type="button" class="btn btn-secondary btn-block" data-reporte="${esc(tipo)}" data-archivo="reporte-${label.toLowerCase().replace(/ /g,'-')}.csv">⬇ Descargar ${label.toLowerCase()}</button>
        </div>
      `).join('')}
    </div>
  `;
}

// ============================================================
// PANTALLA: VALIDACIÓN DE EXPERTOS
// ============================================================
function screenValidacionExpertos(){
  const v = state.cache.validacion;
  if(!v) return `<div class="page-head"><h1>Validación inicial del proyecto</h1></div>${emptyState('No se ha registrado una validación de expertos todavía.')}`;
  return `
    <div class="page-head"><h1>Validación inicial del proyecto</h1><p>Estos datos pertenecen a la etapa de validación previa del proyecto y no alimentan automáticamente los indicadores de impacto de la implementación.</p></div>
    <div class="grid grid-4 section-gap">
      <div class="stat-card"><div class="stat-label">Expertos</div><div class="stat-value">${v.numExpertos}</div></div>
      <div class="stat-card"><div class="stat-label">Promedio (1-5)</div><div class="stat-value">${v.promedio}</div></div>
      <div class="stat-card"><div class="stat-label">V de Aiken</div><div class="stat-value">${v.vAiken}</div></div>
      <div class="stat-card"><div class="stat-label">Consenso</div><div class="stat-value">${v.consenso}%</div></div>
    </div>
    <div class="card">
      <div class="card-title">Concepto final</div>
      <div style="display:flex; align-items:center; gap:12px;">
        <span class="badge badge-ok" style="font-size:13px; padding:8px 16px;"><span class="badge-dot-icon"></span>${esc(v.concepto)}</span>
        <span class="stat-sub">Aprobación global: ${v.aprobacion}%</span>
      </div>
    </div>
  `;
}

// ============================================================
// PANTALLA: CONFIGURACIÓN
// ============================================================
function screenConfig(){
  const p = state.cache.config;
  if(!p) return `<div class="page-head"><h1>Configuración</h1></div>${emptyState('No hay un proyecto configurado todavía.')}`;
  return `
    <div class="page-head"><h1>Configuración</h1><p>Parámetros generales del proyecto (solo coordinación).</p></div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">Datos del proyecto</div>
        <div class="field"><label for="cfgNombre">Nombre del proyecto</label><input type="text" id="cfgNombre" value="${esc(p.nombre)}"></div>
        <div class="field"><label for="cfgPoblacion">Población inicial</label><input type="text" id="cfgPoblacion" value="${esc(p.poblacionInicial)}"></div>
        <div id="configError" class="msg-error" role="alert" hidden></div>
        <div id="configOk" class="msg-ok" role="status" hidden></div>
        <button type="button" class="btn btn-primary" id="btnGuardarConfig">Guardar cambios</button>
      </div>
      <div class="card">
        <div class="card-title">Fases y actividades</div>
        <p style="font-size:12.5px; color:var(--ink-600); margin-bottom:12px;">Consulta y ajusta las siete fases del proyecto.</p>
        <button class="btn btn-secondary btn-block" onclick="goto('fases')">Ver fases →</button>
      </div>
    </div>
  `;
}

// ============================================================
// PANTALLA: BITÁCORA SMART
// ============================================================
function screenBitacoraSmart(){
  const info = state.cache.bitacora || { datos:{} };
  const b = info.datos || {};
  const fields = [
    ['objetivo','Mi objetivo', 'Ej: Hablar al menos una vez en cada clase.'],
    ['medicion','¿Cómo sabré que lo logré?', 'Ej: Lo anoto al final de cada clase.'],
    ['acciones','¿Qué voy a hacer para lograrlo?', 'Ej: Preparar una pregunta antes de la clase.'],
    ['recursos','¿Qué necesito?', 'Ej: La guía del reto, ayuda de mi equipo.'],
    ['dificultades','¿Qué se me dificultó?', ''],
    ['aprendizajes','¿Qué aprendí?', ''],
    ['ajustes','¿Qué voy a cambiar?', ''],
    ['evidencia','¿Qué prueba tengo de mi avance?', 'Ej: Foto del prototipo, mis notas.'],
  ];
  return `
    <div class="page-head"><h1>Mi bitácora SMART</h1><p>Escribe tu meta y cómo vas avanzando. Puedes completarla poco a poco: lo que guardes queda para la próxima vez.</p></div>
    <div class="msg-aviso" role="note">
      ${info.actividad
        ? `Bitácora de la actividad <b>${esc(info.actividad.nombre)}</b>. ${info.editando
            ? 'Estás <b>editando</b> la que ya guardaste: al guardar, lo que escribas <b>reemplaza</b> lo anterior.'
            : 'Es una bitácora <b>nueva</b> para esta actividad.'}`
        : 'No tienes una actividad en curso. Lo que guardes quedará como una bitácora general.'}
    </div>
    ${info.anterior && info.anterior.objetivo ? `<p class="field-hint" style="margin-bottom:14px;">Tu objetivo en la bitácora anterior fue: “${esc(info.anterior.objetivo)}”.</p>` : ''}
    <div class="card">
      <h2 class="card-title">Mi meta</h2>
      ${fields.slice(0,4).map(([key,label,ph])=>`
        <div class="field">
          <label for="bit_${key}">${label}</label>
          <textarea id="bit_${key}" placeholder="${ph}">${esc(b[key] || '')}</textarea>
        </div>
      `).join('')}
      <h2 class="card-title" style="margin-top:22px;">Cómo me fue</h2>
      ${fields.slice(4).map(([key,label,ph])=>`
        <div class="field">
          <label for="bit_${key}">${label}</label>
          <textarea id="bit_${key}" placeholder="${ph}">${esc(b[key] || '')}</textarea>
        </div>
      `).join('')}
      <div id="bitacoraError" class="msg-error" role="alert" hidden></div>
      <div id="bitacoraOk" class="msg-ok" role="status" hidden></div>
      <button type="button" class="btn btn-primary btn-block-mobile" id="btnGuardarBitacora">Guardar bitácora</button>
    </div>
  `;
}

function screenBitacoraDocenteVista(){
  const d = state.cache.bitacoraDocente;
  if(!d) return `<div class="page-head"><h1>Bitácoras de estudiantes</h1></div>${emptyState('No tienes grupos asignados todavía.', 'Pide a la coordinación que te asigne tus grupos.')}`;
  return `
    <div class="page-head"><h1>Bitácoras de estudiantes</h1><p>Quién ha actualizado su bitácora SMART y cuándo. Los marcados "Sin registro" aún no la han empezado.</p></div>
    ${d.map(({grupo, resumen})=>{
      const sinRegistro = resumen.filter(r=>!r.tieneRegistro).length;
      return `
    <div class="card section-gap">
      <h2 class="card-title">Grupo ${esc(grupo.nombre)} · ${resumen.length - sinRegistro} de ${resumen.length} con bitácora</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla (desliza para ver más)"><table class="data-table">
        <thead><tr><th>Estudiante</th><th>Última actualización</th><th>Estado</th></tr></thead>
        <tbody>
          ${resumen.map(r=>`
            <tr>
              <td>${esc(r.nombre)}</td>
              <td>${r.ultimaActualizacion ? formatDate(r.ultimaActualizacion) : '—'}</td>
              <td><span class="badge ${r.tieneRegistro?'badge-ok':'badge-warn'}"><span class="badge-dot-icon"></span>${r.tieneRegistro?'Actualizada':'Sin registro'}</span></td>
            </tr>
          `).join('') || '<tr><td colspan="3">Este grupo aún no tiene estudiantes.</td></tr>'}
        </tbody>
      </table></div>
    </div>`;
    }).join('')}
  `;
}

function screenRetroalimentacion(){
  const r = state.cache.retro;
  return `
    <div class="page-head"><h1>Comentarios recibidos</h1><p>Estado de tu última evidencia revisada por tu docente.</p></div>
    <div class="card">
      ${r ? `
      <div class="assistant-box">
        <div class="assistant-label">✎ Tu evidencia: ${etiqueta('tipoEvidencia', r.tipo)} · ${formatDate(r.fecha)}</div>
        <div class="assistant-msg"><b>Estado: ${etiqueta('estadoEvidencia', r.estado)}.</b> ${esc(r.descripcion || 'Sin comentario adicional.')}</div>
      </div>` : emptyState('Aún no tienes evidencias revisadas.', 'Cuando tu docente revise una evidencia tuya, verás aquí si fue aprobada o si debes corregir algo.', ['Ver mis evidencias','mis-evidencias'])}
    </div>
  `;
}

function screenNotificaciones(){
  const notifs = state.cache.notificaciones || [];
  if(!notifs.length) return `<div class="page-head"><h1>Notificaciones</h1></div>${emptyState('No tienes notificaciones.', 'Aquí aparecerán los avisos del asistente: actividades próximas, evidencias por revisar y alertas.')}`;
  const sinLeer = notifs.filter(n=>!n.leida).length;
  return `
    <div class="page-head page-head-row">
      <div><h1>Notificaciones</h1><p>${sinLeer ? `Tienes ${sinLeer} sin leer.` : 'Estás al día: todas están leídas.'}</p></div>
      ${sinLeer ? `<button type="button" class="btn btn-secondary" id="btnMarcarTodasLeidas">✓ Marcar todas como leídas</button>` : ''}
    </div>
    <div id="notifError" class="msg-error" role="alert" hidden></div>
    <ul class="lista-limpia">
    ${notifs.map(n=>`<li class="alert-item ${n.nivel==='ALTA'?'alta':''} ${n.leida?'leida':''}">
      <span aria-hidden="true">${n.leida?'✓':'⚠'}</span>
      <span class="alert-text">${n.leida?'<span class="sr-only">Leída: </span>':''}${esc(n.mensaje)}</span>
      ${n.leida ? '' : `<button type="button" class="btn-link" data-leer="${esc(n.id)}">Marcar como leída</button>`}
    </li>`).join('')}
    </ul>
  `;
}

// ============================================================
// PANTALLA: MI PERFIL (datos de cuenta + cambio de contraseña)
// ============================================================
function screenPerfil(){
  const u = state.usuario;
  const rolLabel = { ADMINISTRADOR:'Coordinación', DOCENTE:'Docente', ESTUDIANTE:'Estudiante', DIRECTIVO:'Directivo' }[u.rol] || u.rol;
  return `
    <div class="page-head"><h1>Mi perfil</h1><p>Datos de tu cuenta y cambio de contraseña.</p></div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">Datos de la cuenta</div>
        <dl class="datos-cuenta">
          <dt>Nombre</dt><dd>${esc(u.nombre)}</dd>
          <dt>Correo</dt><dd>${esc(u.email)}</dd>
          <dt>Rol</dt><dd>${esc(rolLabel)}</dd>
        </dl>
        <p class="field-hint">Si algún dato está mal, pide a la coordinación que lo corrija.</p>
        <button type="button" class="btn btn-secondary" style="margin-top:16px;" onclick="cerrarSesion()">↪ Cerrar sesión</button>
      </div>
      <div class="card">
        <div class="card-title">Cambiar contraseña</div>
        <div class="field"><label for="pwActual">Contraseña actual</label><input type="password" id="pwActual" autocomplete="current-password"></div>
        <div class="field"><label for="pwNueva">Contraseña nueva</label><input type="password" id="pwNueva" autocomplete="new-password" aria-describedby="pwAyuda"><p class="field-hint" id="pwAyuda">Mínimo 8 caracteres.</p></div>
        <div class="field"><label for="pwConfirmar">Repite la contraseña nueva</label><input type="password" id="pwConfirmar" autocomplete="new-password"></div>
        <div id="perfilError" class="msg-error" role="alert" hidden></div>
        <div id="perfilOk" class="msg-ok" role="status" hidden></div>
        <button class="btn btn-primary" id="btnCambiarPassword">Actualizar contraseña</button>
      </div>
    </div>
  `;
}

// ============================================================
// DASHBOARD INSTITUCIONAL (coordinador) — "Panel de implementación"
// ============================================================
function screenDashboardInstitucional(){
  const d = state.cache.inicio;
  if(!d || !d.panel) return emptyState('No hay un proyecto configurado todavía. Ve a Configuración para crear uno.');
  const { panel, indInst, indDoc, indEst, riesgos, notifs } = d;
  const fases = panel.fases || [];
  const estadoInfo = { COMPLETADA:['done','✓'], EN_EJECUCION:['active',null], NO_INICIADA:['pending',null] };

  return `
    <div class="page-head"><h1>Panel de implementación</h1><p>Vista integral del proyecto Aula Viva Co-Creada.</p></div>

    <div class="grid grid-4 section-gap">
      <div class="stat-card"><div class="stat-label">Fases completadas</div><div class="stat-value">${panel.resumen.fasesCompletadas}/${panel.resumen.totalFases}</div></div>
      <div class="stat-card"><div class="stat-label">Evidencias pendientes</div><div class="stat-value">${panel.resumen.evidenciasPendientes}</div></div>
      <div class="stat-card"><div class="stat-label">Riesgos altos</div><div class="stat-value">${panel.resumen.riesgosAltos}</div></div>
      <div class="stat-card"><div class="stat-label">Acciones en curso</div><div class="stat-value">${panel.resumen.accionesEnCurso}</div></div>
    </div>

    <div class="card section-gap">
      <div class="card-title">Estado de las siete fases</div>
      <div class="phase-ring-wrap">
        ${fases.map((f,i)=>{
          const [cls, mark] = estadoInfo[f.estado] || estadoInfo.NO_INICIADA;
          let html = `<div class="phase-node ${cls}"><div class="phase-ring">${mark||f.numero}</div><div class="phase-node-label">${esc(f.nombre)}</div></div>`;
          if(i<fases.length-1) html += `<div class="phase-connector ${f.estado==='COMPLETADA'?'filled':''}"></div>`;
          return html;
        }).join('')}
      </div>
    </div>

    <div class="grid grid-3 section-gap">
      <div class="card"><div class="card-title">Impacto institucional</div>${indInst.slice(0,3).map(i=>`<div class="ind-row"><div class="ind-top"><span class="ind-name" style="font-size:12px;">${esc(i.nombre)}</span><span class="ind-nums"><b>${fmtVal(i.valorActual, i.unidad)}</b></span></div></div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin indicadores.</p>'}</div>
      <div class="card"><div class="card-title">Impacto docente</div>${indDoc.slice(0,3).map(i=>`<div class="ind-row"><div class="ind-top"><span class="ind-name" style="font-size:12px;">${esc(i.nombre)}</span><span class="ind-nums"><b>${fmtVal(i.valorActual, i.unidad)}</b></span></div></div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin indicadores.</p>'}</div>
      <div class="card"><div class="card-title">Impacto estudiantil</div>${indEst.slice(0,3).map(i=>`<div class="ind-row"><div class="ind-top"><span class="ind-name" style="font-size:12px;">${esc(i.nombre)}</span><span class="ind-nums"><b>${fmtVal(i.valorActual, i.unidad)}</b></span></div></div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin indicadores.</p>'}</div>
    </div>

    <div class="grid grid-2">
      <div class="card"><div class="card-title">Riesgos</div>${riesgos.slice(0,3).map(r=>`<div class="alert-item ${r.nivel==='ALTO'||r.nivel==='CRITICO'?'alta':''}">⚠ ${esc(r.descripcion)}</div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin riesgos registrados.</p>'}</div>
      <div class="card"><div class="card-title">Alertas</div>${notifs.map(n=>`<div class="alert-item ${n.nivel==='ALTA'?'alta':''}">⚠ ${esc(n.mensaje)}</div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin alertas activas.</p>'}</div>
    </div>
  `;
}

// ============================================================
// DASHBOARD EJECUTIVO (directivo — solo lectura, alto nivel)
// ============================================================
function screenDashboardEjecutivo(){
  const d = state.cache.inicio;
  if(!d || !d.panel) return emptyState('No hay un proyecto configurado todavía.');
  const { panel, indInst, indDoc, indEst, riesgos, notifs } = d;
  const principales = [...indInst.slice(0,2), ...indDoc.slice(0,1), ...indEst.slice(0,1)];

  return `
    <div class="page-head"><h1>Resumen general</h1><p>Cómo va el proyecto en una mirada. Vista de solo consulta: no se muestran datos individuales de estudiantes.</p></div>
    <div class="grid grid-4 section-gap">
      <div class="stat-card"><div class="stat-label">Fases completadas</div><div class="stat-value">${panel.resumen.fasesCompletadas}/${panel.resumen.totalFases}</div></div>
      <div class="stat-card"><div class="stat-label">Riesgos altos</div><div class="stat-value">${panel.resumen.riesgosAltos}</div></div>
      <div class="stat-card"><div class="stat-label">Evidencias pendientes</div><div class="stat-value">${panel.resumen.evidenciasPendientes}</div></div>
      <div class="stat-card"><div class="stat-label">Acciones en curso</div><div class="stat-value">${panel.resumen.accionesEnCurso}</div></div>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">Indicadores principales (actual / meta)</div>
        ${principales.map(i=>`
          <div class="ind-row"><div class="ind-top"><span class="ind-name">${esc(i.nombre)}</span><span class="ind-nums"><b>${fmtVal(i.valorActual, i.unidad)}</b> / ${fmtVal(i.meta, i.unidad)}</span></div>
          ${i.meta!=null && i.valorActual!=null ? `<div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,(i.valorActual/i.meta)*100)}%"></div></div>` : ''}</div>
        `).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin indicadores configurados.</p>'}
      </div>
      <div class="card">
        <div class="card-title">Alertas y riesgos altos</div>
        ${[...notifs.map(n=>n.mensaje), ...riesgos.filter(r=>r.nivel==='ALTO'||r.nivel==='CRITICO').map(r=>r.descripcion)].map(m=>`<div class="alert-item alta">⚠ ${esc(m)}</div>`).join('') || '<p style="font-size:12px;color:var(--ink-600);">Sin alertas activas.</p>'}
      </div>
    </div>
    <p class="field-hint" style="margin-top:16px;">¿Necesitas el detalle? Usa <a href="#" onclick="goto('reportes');return false;">Descargar informes</a> para abrirlo en Excel.</p>
  `;
}

// ============================================================
// DASHBOARD ESTUDIANTE
// ============================================================
function screenEstudianteInicio(){
  const d = state.cache.inicio;
  if(!d) return emptyState('Aún no hay datos para mostrar.');
  // Misma regla que "Mi actividad": la que está en curso, si no la próxima.
  const actividadActual = actividadActualDe(d.actividades) || d.actividades[0];
  const primerNombre = esc((state.usuario.nombre||'').split(' ')[0]);
  return `
    <div class="page-head"><h1>Hola${primerNombre ? ', '+primerNombre : ''} 👋</h1><p>Este es tu espacio en Aula Viva Co-Creada.</p></div>
    <div class="card section-gap">
      <div class="card-title">Actividad actual</div>
      ${actividadActual ? `
        <h3 style="font-family:var(--font-display); font-size:17px; color:var(--moss-900);">${esc(actividadActual.nombre)}</h3>
        <p style="font-size:12.5px; color:var(--ink-600); margin:6px 0 12px;">${formatDate(actividadActual.fechaProgramada)}</p>
        <button class="btn btn-primary" onclick="goto('mi-actividad')">Ver mi actividad →</button>
      ` : '<p style="font-size:14px;color:var(--ink-600);">Todavía no tienes actividades. Tu docente las publicará aquí.</p>'}
    </div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-title">Mi meta SMART</div>
        <p style="font-size:12.5px; line-height:1.6;">${esc(d.bitacora?.objetivo || 'Aún no has registrado tu meta.')}</p>
        <button class="btn btn-ghost" onclick="goto('bitacora')">Ver mi bitácora →</button>
      </div>
      <div class="card">
        <div class="card-title">Comentarios recibidos</div>
        <p style="font-size:14px; line-height:1.6; color:var(--ink-600);">Mira el estado de tu última evidencia revisada.</p>
        <button class="btn btn-ghost" onclick="goto('retro')">Ver comentarios →</button>
      </div>
    </div>
  `;
}

// ============================================================
// EVENT BINDING — ahora con llamadas reales a la API
// ============================================================
function mostrarErrorEnCaja(id, mensaje){
  const box = document.getElementById(id);
  if(box){ box.textContent = mensaje; box.hidden = false; box.style.display = 'block'; }
}
function ocultarCaja(id){ const box = document.getElementById(id); if(box){ box.hidden = true; box.style.display = 'none'; } }
function horaActual(){ return new Date().toLocaleTimeString('es-CO', {hour:'numeric', minute:'2-digit'}); }

function bindScreenEvents(){
  const btnIrHoy = document.getElementById('btnIrHoy');
  if(btnIrHoy) btnIrHoy.onclick = ()=> goto('hoy');

  // Comenzar actividad -> marca EN_EJECUCION en el backend de una vez.
  const btnComenzar = document.getElementById('btnComenzar');
  if(btnComenzar) btnComenzar.onclick = async ()=>{
    btnComenzar.disabled = true; btnComenzar.textContent = 'Iniciando…';
    state._avisoFlujo = null;
    try{
      await API.actividades.iniciar(state.cache.actividadHoy.id);
    }catch(err){
      // No bloquea la clase, pero ahora el docente se entera en lugar de solo la consola.
      state._avisoFlujo = 'No se pudo marcar la actividad como iniciada en el servidor (' + (err.message || 'error') + '). Puedes continuar: el cierre se guardará igual.';
    }
    state.flowStep = 1;
    renderScreen();
  };

  // Lista de preparación: se actualiza solo la casilla tocada (sin redibujar la
  // pantalla), así el foco del teclado no se pierde.
  document.querySelectorAll('[data-check]').forEach(item=>{
    item.onclick = ()=>{
      const key = item.dataset.check;
      state.checklist[key] = !state.checklist[key];
      item.setAttribute('aria-checked', String(state.checklist[key]));
      item.querySelector('.check-box').classList.toggle('checked', state.checklist[key]);
      const listos = Object.values(state.checklist).every(Boolean);
      const next = document.getElementById('btnNextStep');
      if(next){ next.disabled = !listos; }
      const ayuda = document.getElementById('ayudaPaso');
      if(ayuda) ayuda.hidden = listos;
    };
  });

  // Guarda lo escrito en el paso actual antes de moverse (adelante o atrás).
  const guardarTextosPaso = ()=>{
    const obs = document.getElementById('observacionesLibres');
    if(obs) state._observaciones = obs.value;
    const ev = document.getElementById('evidenciaDescripcion');
    if(ev) state._evidenciaDescripcion = ev.value;
    const aj = document.getElementById('ajusteText');
    if(aj) state.cierre.ajuste = aj.value;
  };
  const irAPaso = (n)=>{
    guardarTextosPaso();
    state._avisoFlujo = null;
    if(n < 1){ state.flowStep = 0; renderScreen(); return; }
    state.flowStep = n;
    renderScreen();
    const card = document.getElementById('flujoCard');
    const titulo = card && card.querySelector('h2');
    if(titulo){ titulo.setAttribute('tabindex','-1'); titulo.focus(); }
  };

  const btnNext = document.getElementById('btnNextStep');
  if(btnNext) btnNext.onclick = ()=> irAPaso(state.flowStep + 1);
  const btnPrev = document.getElementById('btnPrevStep');
  if(btnPrev) btnPrev.onclick = ()=> irAPaso(state.flowStep - 1);

  // Escalas y opciones: actualización en el lugar, sin perder lo escrito en
  // "¿Qué ajustarías?" (antes cada clic redibujaba y borraba ese texto).
  const marcarSeleccion = (row, opt)=>{
    row.querySelectorAll('button').forEach(b=>{
      const sel = b === opt;
      b.classList.toggle('selected', sel);
      b.setAttribute('aria-pressed', String(sel));
    });
    const campo = row.closest('.field');
    if(campo) campo.classList.remove('field-invalid');
  };
  document.querySelectorAll('[data-scale]').forEach(row=>{
    row.querySelectorAll('.scale-opt').forEach(opt=>{
      opt.onclick = ()=>{ state.cierre[row.dataset.scale] = parseInt(opt.dataset.val); marcarSeleccion(row, opt); };
    });
  });

  document.querySelectorAll('[data-choice]').forEach(row=>{
    row.querySelectorAll('.choice-pill').forEach(opt=>{
      opt.onclick = ()=>{ state.cierre[row.dataset.choice] = opt.dataset.val; marcarSeleccion(row, opt); };
    });
  });

  // Guardar cierre de sesión — llamada real, el corazón del producto.
  const btnGuardar = document.getElementById('btnGuardarCierre');
  if(btnGuardar) btnGuardar.onclick = async ()=>{
    const ajusteEl = document.getElementById('ajusteText');
    state.cierre.ajuste = ajusteEl ? ajusteEl.value : '';

    const nombresCampos = { participacion:'participación', colaboracion:'colaboración', autonomia:'autonomía', metaSmart:'meta SMART' };
    const faltan = Object.keys(nombresCampos).filter(k=>!state.cierre[k]);
    document.querySelectorAll('.field-invalid').forEach(f=>f.classList.remove('field-invalid'));
    if(faltan.length){
      faltan.forEach(k=>{ const f = document.getElementById('campo_'+k); if(f) f.classList.add('field-invalid'); });
      mostrarErrorEnCaja('cierreErrorBox', 'Falta responder: ' + faltan.map(k=>nombresCampos[k]).join(', ') + '.');
      const primero = document.querySelector('#campo_'+faltan[0]+' button');
      if(primero) primero.focus();
      return;
    }

    const mapaMeta = { 'Sí':'SI', 'Parcialmente':'PARCIALMENTE', 'No':'NO' };
    btnGuardar.disabled = true; btnGuardar.textContent = 'Guardando…';
    try{
      const dto = {
        actividadId: state.cache.actividadHoy.id,
        participacion: state.cierre.participacion,
        colaboracion: state.cierre.colaboracion,
        autonomia: state.cierre.autonomia,
        metaSmartCumplida: mapaMeta[state.cierre.metaSmart],
        dificultadPrincipal: state.cierre.dificultad || undefined,
        ajusteSugerido: state.cierre.ajuste || undefined,
        evidenciaTexto: state._evidenciaDescripcion || undefined,
      };
      const resultado = await API.cierresSesion.crear(dto);
      state.cache.ultimoCierre = resultado;
      // Marca la actividad como COMPLETADA (antes quedaba EN_EJECUCION para
      // siempre y la fase no avanzaba). El backend valida evidencia e
      // instrumento: si responde 400 se muestra su motivo en la confirmación.
      state.cache.cierreActividad = null;
      try{
        await API.actividades.cerrar(state.cache.actividadHoy.id);
        state.cache.cierreActividad = { ok:true };
      }catch(errCerrar){
        state.cache.cierreActividad = { ok:false, mensaje: errCerrar.message || 'No se pudo marcar la actividad como completada.' };
      }
      state.flowStep = 6;
      state._observaciones = ''; state._evidenciaDescripcion = '';
      renderScreen();
      const t = document.getElementById('tituloConfirmacion'); if(t) t.focus();
      onNuevaNotificacion();
    }catch(err){
      mostrarErrorEnCaja('cierreErrorBox', err.message || 'No se pudo guardar el cierre de sesión.');
      btnGuardar.disabled = false; btnGuardar.textContent = 'Guardar cierre';
    }
  };

  const btnVolver = document.getElementById('btnVolverInicio');
  if(btnVolver) btnVolver.onclick = ()=>{
    state.flowStep = 0;
    state.checklist = { recursos:false, espacio:false, roles:false, meta:false };
    state.cierre = { participacion:null, colaboracion:null, autonomia:null, metaSmart:null, dificultad:null, ajuste:'', evidenciaTexto:'' };
    goto('inicio');
  };

  document.querySelectorAll('[data-indtab]').forEach(tab=>{
    tab.onclick = async ()=>{
      state._indTab = tab.dataset.indtab;
      state.loading = true; renderScreen();
      try{ await cargarDatosPantalla('indicadores'); } catch(e){ state.loadError = e.message; }
      state.loading = false; renderScreen();
      const activa = document.querySelector(`[data-indtab="${state._indTab}"]`); if(activa) activa.focus();
    };
  });

  const btnGuardarBitacora = document.getElementById('btnGuardarBitacora');
  if(btnGuardarBitacora) btnGuardarBitacora.onclick = async ()=>{
    const dto = {};
    ['objetivo','medicion','acciones','recursos','dificultades','aprendizajes','ajustes','evidencia'].forEach(k=>{
      const elx = document.getElementById('bit_'+k);
      if(elx) dto[k] = elx.value;
    });
    const infoBit = state.cache.bitacora || {};
    if(infoBit.actividad) dto.actividadId = infoBit.actividad.id;
    btnGuardarBitacora.disabled = true; btnGuardarBitacora.textContent = 'Guardando…';
    ocultarCaja('bitacoraError'); ocultarCaja('bitacoraOk');
    try{
      await API.bitacoras.guardar(dto);
      const yaEditaba = !!infoBit.editando;
      state.cache.bitacora = { ...infoBit, datos: { ...(infoBit.datos||{}), ...dto }, editando: !!infoBit.actividad || yaEditaba };
      mostrarErrorEnCaja('bitacoraOk', `✓ Bitácora guardada (${horaActual()})`);
    }catch(err){
      mostrarErrorEnCaja('bitacoraError', err.message || 'No se pudo guardar la bitácora. Lo que escribiste sigue aquí; inténtalo de nuevo.');
    }
    btnGuardarBitacora.disabled = false; btnGuardarBitacora.textContent = 'Guardar bitácora';
  };

  const btnGuardarConfig = document.getElementById('btnGuardarConfig');
  if(btnGuardarConfig) btnGuardarConfig.onclick = async ()=>{
    const nombre = document.getElementById('cfgNombre').value;
    const poblacionInicial = document.getElementById('cfgPoblacion').value;
    btnGuardarConfig.disabled = true;
    ocultarCaja('configError'); ocultarCaja('configOk');
    try{
      await API.proyectos.actualizar(state.proyecto.id, { nombre, poblacionInicial });
      await bootstrapProyecto();
      mostrarErrorEnCaja('configOk', `✓ Cambios guardados (${horaActual()})`);
    }catch(err){ mostrarErrorEnCaja('configError', err.message || 'No se pudo guardar la configuración.'); }
    btnGuardarConfig.disabled = false;
  };

  const btnMarcarTodas = document.getElementById('btnMarcarTodasLeidas');
  if(btnMarcarTodas) btnMarcarTodas.onclick = async ()=>{
    btnMarcarTodas.disabled = true;
    try{
      await API.notificaciones.marcarTodasLeidas();
      state.notifNoLeidas = 0; actualizarCampana();
      recargarPantallaActual();
    }catch(err){ btnMarcarTodas.disabled = false; mostrarErrorEnCaja('notifError', err.message); }
  };

  document.querySelectorAll('[data-leer]').forEach(b=>{
    b.onclick = async ()=>{
      b.disabled = true;
      try{
        await API.notificaciones.marcarLeida(b.dataset.leer);
        const n = (state.cache.notificaciones||[]).find(x=>x.id===b.dataset.leer); if(n) n.leida = true;
        state.notifNoLeidas = Math.max(0, (state.notifNoLeidas||1) - 1); actualizarCampana();
        renderScreen();
      }catch(err){ b.disabled = false; mostrarErrorEnCaja('notifError', err.message); }
    };
  });

  // Reportes: descarga autenticada con aviso de progreso y de error.
  document.querySelectorAll('[data-reporte]').forEach(b=>{
    b.onclick = async ()=>{
      const original = b.textContent;
      b.disabled = true; b.textContent = 'Preparando archivo…';
      ocultarCaja('reportesError');
      try{
        await API.reportes.descargarCsv(b.dataset.reporte, b.dataset.archivo);
        b.textContent = '✓ Descargado';
        setTimeout(()=>{ b.textContent = original; b.disabled = false; }, 2500);
      }catch(err){
        mostrarErrorEnCaja('reportesError', err.message || 'No se pudo descargar el reporte.');
        b.textContent = original; b.disabled = false;
      }
    };
  });

  // Crear usuario (docente/estudiante) desde coordinación.
  const btnMostrarCrearDocente = document.getElementById('btnMostrarCrearDocente');
  if(btnMostrarCrearDocente) btnMostrarCrearDocente.onclick = ()=>{ state._crear.docente = true; state._passwordGenerada = null; renderScreen(); };

  const btnMostrarCrearEstudiante = document.getElementById('btnMostrarCrearEstudiante');
  if(btnMostrarCrearEstudiante) btnMostrarCrearEstudiante.onclick = ()=>{ state._crear.estudiante = true; state._passwordGenerada = null; renderScreen(); };

  const btnCancelarCrear = document.getElementById('btnCancelarCrear');
  if(btnCancelarCrear) btnCancelarCrear.onclick = ()=>{ state._crear.docente = false; state._crear.estudiante = false; renderScreen(); };

  const btnCrearUsuario = document.getElementById('btnCrearUsuario');
  if(btnCrearUsuario) btnCrearUsuario.onclick = async ()=>{
    const rol = btnCrearUsuario.dataset.rol;
    const nombre = document.getElementById('nuevoNombre').value.trim();
    const email = document.getElementById('nuevoEmail').value.trim();
    const grupoSel = document.getElementById('nuevoGrupo');
    const grupoId = grupoSel ? grupoSel.value : undefined;

    if(!nombre || !email){ mostrarErrorEnCaja('crearUsuarioError', 'Completa nombre y correo.'); return; }
    if(rol==='ESTUDIANTE' && !grupoId){ mostrarErrorEnCaja('crearUsuarioError', 'Selecciona un grupo.'); return; }

    const password = generarPasswordTemporal();
    btnCrearUsuario.disabled = true; btnCrearUsuario.textContent = 'Creando…';
    try{
      await API.usuarios.crear({ nombre, email, password, rol, grupoId: rol==='ESTUDIANTE' ? grupoId : undefined });
      state._crear.docente = false; state._crear.estudiante = false;
      state._passwordGenerada = { nombre, email, password };
      await cargarDatosPantalla(state.screen);
      renderApp();
    }catch(err){
      mostrarErrorEnCaja('crearUsuarioError', err.message || 'No se pudo crear el usuario.');
      btnCrearUsuario.disabled = false;
      btnCrearUsuario.textContent = rol==='DOCENTE' ? 'Crear docente' : 'Crear estudiante';
    }
  };

  // Cambiar mi contraseña (pantalla "Mi perfil").
  const btnCambiarPassword = document.getElementById('btnCambiarPassword');
  if(btnCambiarPassword) btnCambiarPassword.onclick = async ()=>{
    const actual = document.getElementById('pwActual').value;
    const nueva = document.getElementById('pwNueva').value;
    const confirmar = document.getElementById('pwConfirmar').value;
    ocultarCaja('perfilOk');

    if(!actual || !nueva || !confirmar){ mostrarErrorEnCaja('perfilError', 'Completa los tres campos.'); return; }
    if(nueva.length < 8){ mostrarErrorEnCaja('perfilError', 'La contraseña nueva debe tener al menos 8 caracteres.'); return; }
    if(nueva !== confirmar){ mostrarErrorEnCaja('perfilError', 'La confirmación no coincide con la contraseña nueva.'); return; }

    ocultarCaja('perfilError');
    btnCambiarPassword.disabled = true; btnCambiarPassword.textContent = 'Actualizando…';
    try{
      await API.usuarios.cambiarPassword(state.usuario.id, actual, nueva);
      ['pwActual','pwNueva','pwConfirmar'].forEach(id=> document.getElementById(id).value = '');
      mostrarErrorEnCaja('perfilOk', '✓ Contraseña actualizada correctamente.');
    }catch(err){
      mostrarErrorEnCaja('perfilError', err.message || 'No se pudo actualizar la contraseña.');
    }
    btnCambiarPassword.disabled = false; btnCambiarPassword.textContent = 'Actualizar contraseña';
  };
}

// ============================================================
// INIT — intenta restaurar sesión antes de mostrar el login
// ============================================================
async function init(){
  const sesion = API.Sesion.obtener();
  if(sesion?.accessToken){
    try{
      const perfil = await API.auth.me();
      state.usuario = perfil;
      state.role = ROLE_MAP[perfil.rol] || null;
      await bootstrapProyecto();
      Realtime.conectar(onNuevaNotificacion);
      await goto('inicio');
      return;
    }catch{
      API.Sesion.limpiar();
    }
  }
  renderLogin();
}
init();
