// ============================================================
// AULA VIVA CO-CREADA — NOTIFICACIONES EN TIEMPO REAL
// ============================================================
// Se conecta al namespace 'notificaciones' del backend (ver
// src/modules/notificaciones/notificaciones.gateway.ts). El cliente de
// socket.io lo entrega el mismo backend (/socket.io/socket.io.js): no
// depende de un CDN externo y se carga solo cuando hay sesión.
// ============================================================

const Realtime = {
  socket: null,

  conectar(onNotificacion) {
    if (!window.io) {
      if (this._cargando) return;
      this._cargando = true;
      const script = document.createElement('script');
      script.src = `${API.config.wsBase}/socket.io/socket.io.js`;
      script.onload = () => { this._cargando = false; this.conectar(onNotificacion); };
      script.onerror = () => {
        this._cargando = false;
        console.warn('No se pudo cargar socket.io; las notificaciones en vivo quedan desactivadas.');
      };
      document.head.appendChild(script);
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
