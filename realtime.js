// ============================================================
// AULA VIVA CO-CREADA — NOTIFICACIONES EN TIEMPO REAL
// ============================================================
// Se conecta al namespace 'notificaciones' del backend (ver
// src/modules/notificaciones/notificaciones.gateway.ts). Requiere que
// index.html haya cargado el cliente de socket.io antes que este archivo.
// ============================================================

const Realtime = {
  socket: null,

  conectar(onNotificacion) {
    if (!window.io) {
      console.warn('socket.io-client no está cargado; las notificaciones en vivo quedarán desactivadas.');
      return;
    }
    const token = API.Sesion.accessToken;
    if (!token) return;

    this.desconectar();

    this.socket = window.io(`${API.config.wsBase}/notificaciones`, {
      auth: { token },
      transports: ['websocket'],
      reconnectionAttempts: 5,
    });

    this.socket.on('notificacion', (payload) => {
      if (typeof onNotificacion === 'function') onNotificacion(payload);
    });

    this.socket.on('connect_error', (err) => {
      // No es crítico: la app sigue funcionando por REST, solo se pierde
      // la actualización instantánea de la campana de alertas.
      console.warn('WebSocket de notificaciones no disponible:', err.message);
    });
  },

  desconectar() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  },
};

window.Realtime = Realtime;
