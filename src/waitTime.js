const pool = require('../db/pool');

const T_PROM = Number(process.env.AVG_ATTENTION_MINUTES || 20);

async function obtenerCola() {
  const { rows } = await pool.query(`
    SELECT p.id, p.ticket, p.nombre_display, p.rut_display, p.categoria,
           p.estado, p.categorizado_en, p.box_id, b.nombre AS box_nombre,
           c.prioridad, c.color_hex, c.nombre AS categoria_nombre, c.max_espera_min
    FROM pacientes p
    JOIN categorias c ON c.codigo = p.categoria
    LEFT JOIN boxes b ON b.id = p.box_id
    WHERE p.estado IN ('espera', 'atencion')
    ORDER BY c.prioridad ASC, p.categorizado_en ASC
  `);
  return rows;
}

async function boxesActivos() {
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM boxes WHERE activo = TRUE`);
  return Math.max(rows[0].n, 1);
}

async function calcularEstadoSala() {
  const [cola, nBoxes] = await Promise.all([obtenerCola(), boxesActivos()]);

  const enEspera = cola.filter((p) => p.estado === 'espera');
  const enAtencion = cola.filter((p) => p.estado === 'atencion');

  const residual = enAtencion.length > 0 ? Math.round(T_PROM / 2) : 0;

  let delante = 0;
  const porCategoria = {};
  const pacientes = [];

  for (const cod of ['C1', 'C2', 'C3', 'C4', 'C5']) {
    porCategoria[cod] = { espera: 0, atencion: 0, tiempoEstimadoMin: 0, maxEsperaMin: 0 };
  }
  for (const p of enAtencion) porCategoria[p.categoria].atencion++;
  for (const p of enEspera) porCategoria[p.categoria].maxEsperaMin = p.max_espera_min;

  let posEnCategoria = {};
  for (const p of enEspera) {
    posEnCategoria[p.categoria] = (posEnCategoria[p.categoria] || 0) + 1;
    let espera = Math.floor(delante / nBoxes) * T_PROM + residual;
    if (p.max_espera_min > 0) espera = Math.min(espera, p.max_espera_min);

    pacientes.push({
      ticket: p.ticket,
      nombre: p.nombre_display,
      rut: p.rut_display,
      categoria: p.categoria,
      categoriaNombre: p.categoria_nombre,
      color: p.color_hex,
      estado: 'Categorizado',
      box: p.box_nombre || '—',
      posicionEnCategoria: posEnCategoria[p.categoria],
      esperaEstimadaMin: espera,
      maxEsperaMin: p.max_espera_min,
      categorizadoEn: p.categorizado_en,
    });

    if (porCategoria[p.categoria].espera === 0) {
      porCategoria[p.categoria].tiempoEstimadoMin = espera;
    }
    porCategoria[p.categoria].espera++;
    delante++;
  }

  let totalEspera = enEspera.length;
  for (const cod of ['C1', 'C2', 'C3', 'C4', 'C5']) {
    if (porCategoria[cod].espera === 0) {
      const mayores = enEspera.filter((p) =>
        ['C1', 'C2', 'C3', 'C4', 'C5'].indexOf(p.categoria) < ['C1', 'C2', 'C3', 'C4', 'C5'].indexOf(cod)
      ).length;
      let est = Math.floor(mayores / nBoxes) * T_PROM + residual;
      const maxRow = cola.find((p) => p.categoria === cod);
      if (maxRow && maxRow.max_espera_min > 0) est = Math.min(est, maxRow.max_espera_min);
      porCategoria[cod].tiempoEstimadoMin = est;
    }
  }

  for (const cod of ['C1', 'C2', 'C3', 'C4', 'C5']) {
    const maxRow = cola.find((p) => p.categoria === cod);
    if (maxRow) porCategoria[cod].maxEsperaMin = maxRow.max_espera_min;
  }

  const atendiendose = enAtencion.map((p) => ({
    ticket: p.ticket,
    nombre: p.nombre_display,
    rut: p.rut_display,
    categoria: p.categoria,
    categoriaNombre: p.categoria_nombre,
    color: p.color_hex,
    estado: 'En atención',
    box: p.box_nombre || '—',
    esperaEstimadaMin: 0,
    maxEsperaMin: p.max_espera_min,
  }));

  return {
    actualizadoEn: new Date().toISOString(),
    boxesActivos: nBoxes,
    totales: { espera: totalEspera, atencion: enAtencion.length },
    porCategoria,
    pacientes: [...atendiendose, ...pacientes],
  };
}

async function estadoPaciente(pacienteRow) {
  const sala = await calcularEstadoSala();
  const item = sala.pacientes.find((p) => p.ticket === pacienteRow.ticket);
  return { sala, item };
}

module.exports = { calcularEstadoSala, estadoPaciente };