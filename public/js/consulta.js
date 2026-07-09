(() => {
  const $ = (id) => document.getElementById(id);
  let ultimaConsulta = null;

  function textoEspera(min) {
    if (min <= 0) return 'Serás llamado de inmediato';
    if (min < 60) return `~ ${min} minutos`;
    const h = Math.floor(min / 60), m = min % 60;
    return `~ ${h}h ${m ? m + 'min' : ''}`.trim();
  }

  function esRut(valor) {
    return /^[\d.]{7,10}-?[\dkK]$/.test(valor.replace(/\s/g, ''));
  }

  async function consultar() {
    const valor = $('entrada').value.trim();
    const errorEl = $('mensajeError');
    errorEl.hidden = true;
    if (!valor) {
      errorEl.textContent = 'Ingresa tu RUT o tu número de ticket para consultar.';
      errorEl.hidden = false;
      return;
    }
    const param = esRut(valor) ? `rut=${encodeURIComponent(valor)}` : `ticket=${encodeURIComponent(valor)}`;
    try {
      const res = await fetch(`/api/consulta?${param}`);
      const data = await res.json();
      if (!res.ok) {
        errorEl.textContent = data.error || 'No fue posible realizar la consulta.';
        errorEl.hidden = false;
        $('resultado').hidden = true;
        return;
      }
      ultimaConsulta = param;
      render(data);
    } catch (_) {
      errorEl.textContent = 'Sin conexión con el servidor. Intenta nuevamente.';
      errorEl.hidden = false;
    }
  }

  function render({ paciente, contexto }) {
    const enAtencion = paciente.estado === 'En atención';
    const delante = (paciente.posicionEnCategoria || 1) - 1;
    $('resultado').innerHTML = `
      <div style="font-size:0.85rem;color:var(--text-muted);margin-bottom:0.3rem">
        Ticket <span style="color:var(--accent-glow);font-weight:700;font-size:1.1rem">${paciente.ticket}</span>
      </div>
      <div style="font-size:2rem;font-weight:800;margin:0.3rem 0;letter-spacing:-0.5px">${paciente.nombre}</div>
      <div style="font-size:1rem;color:var(--text-muted);margin-bottom:0.6rem">${paciente.rut}</div>
      <div class="cat-grande" style="background:${paciente.color};${paciente.categoria === 'C3' ? 'color:#4A3000' : ''};border-radius:var(--radius);padding:0.5rem 1.5rem;font-size:1.4rem">
        ${paciente.categoria} · ${paciente.categoriaNombre}
      </div>
      ${enAtencion
        ? `<div style="margin-top:1rem">
             <div class="espera" style="font-size:2.5rem">● En atención</div>
             <p style="font-size:1.3rem;color:var(--text-muted);margin-top:0.3rem">Box ${paciente.box}</p>
           </div>`
        : `<div style="margin-top:1rem">
             <div class="espera">${textoEspera(paciente.esperaEstimadaMin)}</div>
             <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0.2rem">Tiempo máximo de espera para tu categoría: ${paciente.maxEsperaMin} min</p>
             <p class="posicion">${delante === 0
               ? 'Eres el siguiente de tu categoría.'
               : `Hay <strong>${delante}</strong> paciente${delante === 1 ? '' : 's'} delante de ti.`}</p>
           </div>`}
      <div class="nota-prioridad">
        <strong>📋 ¿Por qué otros pueden pasar antes?</strong><br>
        ${contexto.nota}
        El tiempo se calcula con la cola real y ${contexto.boxesActivos} box${contexto.boxesActivos === 1 ? '' : 'es'} disponibles.
      </div>`;
    $('resultado').hidden = false;
  }

  $('btnConsultar').addEventListener('click', consultar);
  $('entrada').addEventListener('keydown', (e) => { if (e.key === 'Enter') consultar(); });

  $('btnOscuro').addEventListener('click', () => {
    document.body.classList.toggle('oscuro');
    $('btnOscuro').textContent = document.body.classList.contains('oscuro') ? '☀️ Modo claro' : '🌙 Modo oscuro';
  });

  const socket = io();
  socket.on('sala:actualizada', async () => {
    if (!ultimaConsulta) return;
    try {
      const res = await fetch(`/api/consulta?${ultimaConsulta}`);
      if (res.ok) render(await res.json());
    } catch (_) { /* silencioso */ }
  });
})();