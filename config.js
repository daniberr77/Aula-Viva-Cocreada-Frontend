// ============================================================
// AULA VIVA CO-CREADA — DÓNDE ESTÁ EL BACKEND
// ============================================================
// En producción el backend sirve esta misma app, así que la API está en el
// mismo dominio (/api/v1): sin CORS y con la cookie de sesión de primera
// parte (necesario para que Safari en iPhone no cierre la sesión).
// En desarrollo (frontend en http://localhost:5500) apunta al backend local.
// Para un backend en otro dominio, definir window.AULA_VIVA_API_BASE y
// window.AULA_VIVA_WS_BASE antes de cargar este archivo.
(function () {
  const desarrollo = location.protocol === 'file:' || location.port === '5500';
  const origen = desarrollo ? 'http://localhost:3000' : location.origin;
  window.AULA_VIVA_API_BASE = window.AULA_VIVA_API_BASE || `${origen}/api/v1`;
  window.AULA_VIVA_WS_BASE = window.AULA_VIVA_WS_BASE || origen;
})();
