require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');

const { calcularEstadoSala } = require('./src/waitTime');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'cambiar-en-produccion',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }, // turno de 8 horas
}));

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

// --- Tiempo real: emitir estado de la sala a todos los clientes conectados ---
async function emitirSala() {
  try {
    const estado = await calcularEstadoSala();
    io.emit('sala:actualizada', estado);
  } catch (err) {
    console.error('[socket] Error al emitir estado:', err.message);
  }
}
app.set('emitirSala', emitirSala);

io.on('connection', () => emitirSala());

// Refresco garantizado cada N minutos (por defecto 1), además del push por eventos
const refreshMin = Number(process.env.DISPLAY_REFRESH_MINUTES || 1);
setInterval(emitirSala, refreshMin * 60 * 1000);

const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, () => {
  console.log('====================================================');
  console.log('  TRIAGE Sala de Espera — módulo anexo');
  console.log(`  Pantalla sala de espera:  http://localhost:${PORT}/pantalla.html`);
  console.log(`  Consulta de pacientes:    http://localhost:${PORT}/consulta.html`);
  console.log(`  Panel de gestión:         http://localhost:${PORT}/admin.html`);
  console.log(`  Refresco de pantalla: cada ${refreshMin} min + tiempo real`);
  console.log('====================================================');
});
