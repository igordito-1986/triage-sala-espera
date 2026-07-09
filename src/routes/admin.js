const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../../db/pool');
const { calcularEstadoSala } = require('../waitTime');
const { normalizarRut, validarRut, enmascararRut, enmascararNombre, nombreCompleto } = require('../rut');
const { cifrar, hashRut } = require('../crypto');

const router = express.Router();

// ---------- Autenticación ----------
function requiereSesion(req, res, next) {
  if (req.session && req.session.usuario) return next();
  return res.status(401).json({ error: 'Sesión no iniciada.' });
}

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const q = await pool.query(
      `SELECT id, username, password_hash, nombre, rol
       FROM usuarios WHERE username = $1 AND activo = TRUE`,
      [String(username || '').trim().toLowerCase()]
    );
    const u = q.rows[0];
    if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash))) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }
    req.session.usuario = { id: u.id, username: u.username, nombre: u.nombre, rol: u.rol };
    res.json({ ok: true, usuario: req.session.usuario });
  } catch (err) {
    console.error('[admin/login]', err.message);
    res.status(500).json({ error: 'No fue posible iniciar sesión.' });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/sesion', (req, res) => {
  res.json({ usuario: (req.session && req.session.usuario) || null });
});

// ---------- Gestión de cola (requiere sesión) ----------
router.use(requiereSesion);

// Cola completa
router.get('/cola', async (_req, res) => {
  try {
    res.json(await calcularEstadoSala());
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener la cola.' });
  }
});

// Resolver id interno a partir del ticket (para acciones del panel)
router.get('/id-por-ticket', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id FROM pacientes WHERE ticket = $1 AND estado IN ('espera','atencion')`,
      [String(req.query.ticket || '').trim().toUpperCase()]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Ticket no encontrado.' });
    res.json({ id: rows[0].id });
  } catch (err) {
    res.status(500).json({ error: 'Error al resolver el ticket.' });
  }
});

// Generar siguiente ticket correlativo del día: A-001, A-002...
async function siguienteTicket(client) {
  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS n FROM pacientes WHERE categorizado_en::date = CURRENT_DATE`
  );
  return 'A-' + String(rows[0].n + 1).padStart(3, '0');
}

// Ingresar paciente categorizado
router.post('/pacientes', async (req, res) => {
  const client = await pool.connect();
  try {
    const { rut, nombre, categoria } = req.body || {};
    if (!validarRut(rut)) return res.status(400).json({ error: 'RUT inválido.' });
    if (!/^C[1-5]$/.test(categoria)) return res.status(400).json({ error: 'Categoría inválida (C1–C5).' });
    if (!nombre || String(nombre).trim().length < 3) return res.status(400).json({ error: 'Nombre requerido.' });

    const rutNorm = normalizarRut(rut);
    await client.query('BEGIN');
    const ticket = await siguienteTicket(client);
    const { rows } = await client.query(
      `INSERT INTO pacientes
         (ticket, rut_hash, rut_cifrado, nombre_cifrado, nombre_display, rut_display, categoria)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, ticket, categoria`,
      [ticket, hashRut(rutNorm), cifrar(rutNorm), cifrar(String(nombre).trim()),
       nombreCompleto(nombre), enmascararRut(rutNorm), categoria]
    );
    await client.query('COMMIT');
    req.app.get('emitirSala')();
    res.status(201).json({ ok: true, paciente: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[admin/pacientes POST]', err.message);
    res.status(500).json({ error: 'No fue posible ingresar al paciente.' });
  } finally {
    client.release();
  }
});

// Llamar al siguiente paciente (mayor prioridad, FIFO) a un box
router.post('/llamar-siguiente', async (req, res) => {
  try {
    const { boxId } = req.body || {};
    const { rows } = await pool.query(`
      UPDATE pacientes SET estado = 'atencion', box_id = $1, llamado_en = now()
      WHERE id = (
        SELECT p.id FROM pacientes p
        JOIN categorias c ON c.codigo = p.categoria
        WHERE p.estado = 'espera'
        ORDER BY c.prioridad ASC, p.categorizado_en ASC
        LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id, ticket, nombre_display, categoria`,
      [boxId || null]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'No hay pacientes en espera.' });
    req.app.get('emitirSala')();
    res.json({ ok: true, paciente: rows[0] });
  } catch (err) {
    console.error('[admin/llamar]', err.message);
    res.status(500).json({ error: 'No fue posible llamar al siguiente paciente.' });
  }
});

// Reclasificar paciente
router.patch('/pacientes/:id/categoria', async (req, res) => {
  const client = await pool.connect();
  try {
    const { categoria } = req.body || {};
    if (!/^C[1-5]$/.test(categoria)) return res.status(400).json({ error: 'Categoría inválida.' });
    await client.query('BEGIN');
    const prev = await client.query(`SELECT categoria FROM pacientes WHERE id = $1 FOR UPDATE`, [req.params.id]);
    if (prev.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Paciente no encontrado.' }); }
    await client.query(`UPDATE pacientes SET categoria = $1 WHERE id = $2`, [categoria, req.params.id]);
    await client.query(
      `INSERT INTO reclasificaciones (paciente_id, categoria_ant, categoria_new, usuario_id)
       VALUES ($1,$2,$3,$4)`,
      [req.params.id, prev.rows[0].categoria, categoria, req.session.usuario.id]
    );
    await client.query('COMMIT');
    req.app.get('emitirSala')();
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'No fue posible reclasificar.' });
  } finally {
    client.release();
  }
});

// Finalizar atención / marcar retirado
router.patch('/pacientes/:id/estado', async (req, res) => {
  try {
    const { estado } = req.body || {};
    if (!['atendido', 'retirado'].includes(estado)) return res.status(400).json({ error: 'Estado inválido.' });
    const { rowCount } = await pool.query(
      `UPDATE pacientes SET estado = $1, finalizado_en = now(), box_id = NULL WHERE id = $2`,
      [estado, req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'Paciente no encontrado.' });
    req.app.get('emitirSala')();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'No fue posible actualizar el estado.' });
  }
});

// Métricas del día
router.get('/metricas', async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT c.codigo,
             COUNT(*) FILTER (WHERE p.estado = 'atendido')::int AS atendidos,
             COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (p.llamado_en - p.categorizado_en)) / 60)
               FILTER (WHERE p.llamado_en IS NOT NULL))::int, 0) AS espera_promedio_min
      FROM categorias c
      LEFT JOIN pacientes p ON p.categoria = c.codigo AND p.categorizado_en::date = CURRENT_DATE
      GROUP BY c.codigo, c.prioridad
      ORDER BY c.prioridad`);
    res.json({ hoy: rows });
  } catch (err) {
    res.status(500).json({ error: 'No fue posible obtener las métricas.' });
  }
});

module.exports = router;
