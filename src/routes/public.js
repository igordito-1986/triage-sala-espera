const express = require('express');
const pool = require('../../db/pool');
const { calcularEstadoSala } = require('../waitTime');
const { normalizarRut, validarRut } = require('../rut');
const { hashRut } = require('../crypto');

const router = express.Router();

// Estado completo de la sala (lo consume la pantalla proyectada)
router.get('/sala', async (_req, res) => {
  try {
    res.json(await calcularEstadoSala());
  } catch (err) {
    console.error('[api/sala]', err.message);
    res.status(500).json({ error: 'No fue posible obtener el estado de la sala.' });
  }
});

// Consulta de estado individual por RUT o número de ticket
router.get('/consulta', async (req, res) => {
  try {
    const { rut, ticket } = req.query;
    let row;

    if (ticket) {
      const q = await pool.query(
        `SELECT id, ticket FROM pacientes
         WHERE ticket = $1 AND estado IN ('espera','atencion')`,
        [String(ticket).trim().toUpperCase()]
      );
      row = q.rows[0];
    } else if (rut) {
      if (!validarRut(rut)) {
        return res.status(400).json({ error: 'El RUT ingresado no es válido. Revisa el dígito verificador.' });
      }
      const q = await pool.query(
        `SELECT id, ticket FROM pacientes
         WHERE rut_hash = $1 AND estado IN ('espera','atencion')
         ORDER BY categorizado_en DESC LIMIT 1`,
        [hashRut(normalizarRut(rut))]
      );
      row = q.rows[0];
    } else {
      return res.status(400).json({ error: 'Ingresa tu RUT o tu número de ticket.' });
    }

    if (!row) {
      return res.status(404).json({ error: 'No encontramos un episodio activo con esos datos. Acércate al mesón de admisión.' });
    }

    const sala = await calcularEstadoSala();
    const item = sala.pacientes.find((p) => p.ticket === row.ticket);
    res.json({
      paciente: item,
      contexto: {
        boxesActivos: sala.boxesActivos,
        porCategoria: sala.porCategoria,
        nota: 'Pacientes de categorías de mayor gravedad (C1–C2) pueden ser atendidos antes por prioridad clínica, aunque hayan llegado después.',
      },
    });
  } catch (err) {
    console.error('[api/consulta]', err.message);
    res.status(500).json({ error: 'No fue posible realizar la consulta.' });
  }
});

module.exports = router;
