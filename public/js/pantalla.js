(() => {
  const NOMBRES = { C1: 'Inmediato', C2: 'Muy urgente', C3: 'Urgente', C4: 'Menos urgente', C5: 'No urgente' };

  const $ = (id) => document.getElementById(id);

  function textoEspera(min) {
    if (min <= 0) return 'Inmediato';
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h}h ${m}min` : `${h}h`;
  }

  function pctTiempo(esperaMin, maxEsperaMin) {
    if (!maxEsperaMin || esperaMin <= 0) return 0;
    return Math.min(Math.round((esperaMin / maxEsperaMin) * 100), 100);
  }

  function colorBarra(pct) {
    if (pct >= 90) return '#FF2D55';
    if (pct >= 70) return '#FF9500';
    if (pct >= 40) return '#FFCC00';
    return '#34C759';
  }

  function render(estado) {
    $('totalEspera').textContent = estado.totales.espera;
    $('totalAtencion').textContent = estado.totales.atencion;

    $('categorias').innerHTML = ['C1', 'C2', 'C3', 'C4', 'C5'].map((cod) => {
      const c = estado.porCategoria[cod];
      const tiempo = c.tiempoEstimadoMin;
      const maxMin = c.maxEsperaMin || 0;
      const pct = pctTiempo(tiempo, maxMin);
      const barColor = colorBarra(pct);
      return `
        <div class="cat ${cod.toLowerCase()}">
          <div class="codigo">${cod}</div>
          <div class="nombre">${NOMBRES[cod]}</div>
          <div class="tiempo">${textoEspera(tiempo)}</div>
          <div class="barra-tiempo" style="margin-top:8px;background:rgba(0,0,0,0.2)">
            <div class="relleno" style="width:${pct}%;background:${barColor};box-shadow:0 0 8px ${barColor}40"></div>
          </div>
          <div class="en-cola">${c.espera} paciente${c.espera === 1 ? '' : 's'} · máx. ${maxMin} min</div>
        </div>`;
    }).join('');

    const atencion = estado.pacientes.filter(p => p.estado === 'En atención');
    const espera = estado.pacientes.filter(p => p.estado !== 'En atención');
    const ordenados = [...atencion, ...espera];

    const filas = ordenados.map((p) => {
      const enAtencion = p.estado === 'En atención';
      const maxMin = p.maxEsperaMin || 0;
      const pct = enAtencion ? 0 : pctTiempo(p.esperaEstimadaMin, maxMin);
      const barColor = colorBarra(pct);
      return `
        <tr>
          <td style="font-weight:700;color:var(--accent-glow)">${p.ticket}</td>
          <td>
            <div style="font-weight:600">${p.nombre}</div>
            <div style="font-size:0.8rem;color:var(--text-muted)">${p.rut}</div>
          </td>
          <td><span class="chip ${p.categoria.toLowerCase()}" style="background:${p.color}">${p.categoria}</span></td>
          <td>
            ${enAtencion
              ? '<span style="color:#34C759;font-weight:600">—</span>'
              : `<div style="font-weight:600">~ ${textoEspera(p.esperaEstimadaMin)}</div>
                 <div class="barra-tiempo" style="width:120px;background:rgba(255,255,255,0.1)">
                   <div class="relleno" style="width:${pct}%;background:${barColor}"></div>
                 </div>
                 <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px">máx. ${maxMin} min</div>`}
          </td>
          <td style="font-weight:600">${p.box}</td>
          <td class="${enAtencion ? 'estado-atencion' : 'estado-espera'}"
              style="font-weight:700">${enAtencion ? '● En atención' : '◉ Categorizado'}</td>
        </tr>`;
    }).join('');

    $('tablaPacientes').innerHTML = filas ||
      `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:3rem;font-size:1.2rem">
        🏥 No hay pacientes en este momento
      </td></tr>`;

    const hora = new Date(estado.actualizadoEn).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('pie').textContent = `Última actualización: ${hora} · Actualización cada 1 min + tiempo real`;
  }

  const socket = io();
  socket.on('sala:actualizada', render);

  async function refrescar() {
    try {
      const res = await fetch('/api/sala');
      if (res.ok) render(await res.json());
    } catch (_) { /* reintenta */ }
  }
  refrescar();
  setInterval(refrescar, 60 * 1000);

  function reloj() {
    $('reloj').textContent =
      new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  reloj();
  setInterval(reloj, 1000);
})();