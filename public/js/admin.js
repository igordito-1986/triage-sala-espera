(() => {
  const $ = (id) => document.getElementById(id);
  const api = async (url, opciones = {}) => {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opciones,
      body: opciones.body ? JSON.stringify(opciones.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error de servidor.');
    return data;
  };

  function mostrarMensaje(msg, tipo) {
    const el = $('errorPanel');
    el.textContent = msg;
    el.style.color = tipo === 'exito' ? '#34C759' : 'var(--c1)';
    el.hidden = !msg;
    if (msg && tipo === 'exito') setTimeout(() => { el.hidden = true; }, 3000);
  }

  function mostrarError(id, msg) {
    if (id === 'errorPanel') return mostrarMensaje(msg, 'error');
    const el = $(id);
    el.textContent = msg;
    el.hidden = !msg;
  }

  // ---------- Sesión ----------
  async function verificarSesion() {
    try {
      const { usuario } = await api('/api/admin/sesion');
      if (usuario) entrar(usuario); else salirVista();
    } catch (_) { salirVista(); }
  }

  function entrar(usuario) {
    $('vistaLogin').hidden = true;
    $('vistaPanel').hidden = false;
    $('zonaSesion').innerHTML =
      `<span style="margin-right:0.8rem;color:var(--text)">👤 ${usuario.nombre} · <span style="color:var(--text-muted)">${usuario.rol}</span></span>
       <button class="secundario" id="btnSalir" type="button" style="font-size:0.85rem;padding:0.4rem 1rem">Cerrar sesión</button>`;
    $('btnSalir').addEventListener('click', async () => {
      await api('/api/admin/logout', { method: 'POST' });
      location.reload();
    });
    cargarCola();
    cargarMetricas();
  }

  function salirVista() {
    $('vistaLogin').hidden = false;
    $('vistaPanel').hidden = true;
    $('zonaSesion').innerHTML = '';
  }

  $('btnLogin').addEventListener('click', async () => {
    mostrarError('errorLogin', '');
    try {
      const { usuario } = await api('/api/admin/login', {
        method: 'POST',
        body: { username: $('usuario').value, password: $('clave').value },
      });
      entrar(usuario);
    } catch (err) { mostrarError('errorLogin', err.message); }
  });
  $('clave').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnLogin').click(); });

  // ---------- Cola ----------
  function textoEspera(min) { return min <= 0 ? 'Inmediato' : `~ ${min} min`; }

  async function cargarCola() {
    try {
      const estado = await api('/api/admin/cola');
      $('pEspera').textContent = estado.totales.espera;
      $('pAtencion').textContent = estado.totales.atencion;
      $('tablaCola').innerHTML = estado.pacientes.map((p) => {
        const enAtencion = p.estado === 'En atención';
        return `
        <tr data-ticket="${p.ticket}">
          <td style="font-weight:700;color:var(--accent-glow)">${p.ticket}</td>
          <td>
            <div style="font-weight:600">${p.nombre}</div>
            <div style="font-size:0.8rem;color:var(--text-muted)">${p.rut}</div>
          </td>
          <td><span class="chip ${p.categoria.toLowerCase()}" style="background:${p.color}">${p.categoria}</span></td>
          <td>${enAtencion ? '<span style="color:#34C759">—</span>' : `<div>${textoEspera(p.esperaEstimadaMin)}</div><div style="font-size:0.7rem;color:var(--text-muted)">máx ${p.maxEsperaMin} min</div>`}</td>
          <td style="font-weight:600">${p.box}</td>
          <td class="${enAtencion ? 'estado-atencion' : 'estado-espera'}" style="font-weight:700">${enAtencion ? '● En atención' : '◉ Categorizado'}</td>
          <td>
            <div class="acciones-fila">
              <select class="selRecat" style="width:auto;font-size:0.85rem;padding:0.3rem 0.5rem;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:6px">
                ${['C1','C2','C3','C4','C5'].map((c) =>
                  `<option value="${c}" ${c === p.categoria ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
              ${enAtencion
                ? `<button class="btnFin" style="font-size:0.85rem;padding:0.3rem 0.7rem">Finalizar</button>`
                : `<button class="btnRetiro secundario" style="font-size:0.85rem;padding:0.3rem 0.7rem">Retirar</button>`}
            </div>
          </td>
        </tr>`}).join('') ||
        `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:2rem">Cola vacía.</td></tr>`;

      window._estadoCola = estado;
    } catch (err) { mostrarError('errorPanel', err.message); }
  }

  $('tablaCola').addEventListener('change', async (e) => {
    if (!e.target.classList.contains('selRecat')) return;
    const sel = e.target;
    const ticket = sel.closest('tr').dataset.ticket;
    sel.disabled = true;
    try {
      const id = await idPorTicket(ticket);
      await api(`/api/admin/pacientes/${id}/categoria`, { method: 'PATCH', body: { categoria: sel.value } });
      await cargarCola();
      await cargarMetricas();
      mostrarMensaje(`✓ ${ticket} reclasificado a ${sel.value}`, 'exito');
    } catch (err) {
      await cargarCola();
      mostrarMensaje(err.message, 'error');
    }
  });

  $('tablaCola').addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const fila = btn.closest('tr');
    if (!fila) return;
    const ticket = fila.dataset.ticket;
    const accion = btn.classList.contains('btnFin') ? 'atendido' : btn.classList.contains('btnRetiro') ? 'retirado' : null;
    if (!accion) return;
    btn.disabled = true; btn.textContent = '...';
    try {
      const id = await idPorTicket(ticket);
      await api(`/api/admin/pacientes/${id}/estado`, { method: 'PATCH', body: { estado: accion } });
      await cargarCola();
      await cargarMetricas();
      mostrarMensaje(`✓ ${ticket} marcado como ${accion}`, 'exito');
    } catch (err) { mostrarMensaje(err.message, 'error'); }
  });

  const cacheIds = {};
  async function idPorTicket(ticket) {
    if (cacheIds[ticket]) return cacheIds[ticket];
    const data = await api(`/api/admin/id-por-ticket?ticket=${encodeURIComponent(ticket)}`);
    cacheIds[ticket] = data.id;
    return data.id;
  }

  // ---------- Acciones principales ----------
  $('btnIngresar').addEventListener('click', async () => {
    mostrarMensaje('', '');
    const btn = $('btnIngresar');
    btn.disabled = true; btn.textContent = 'Ingresando...';
    try {
      const res = await api('/api/admin/pacientes', {
        method: 'POST',
        body: { rut: $('fRut').value, nombre: $('fNombre').value, categoria: $('fCategoria').value },
      });
      $('fRut').value = ''; $('fNombre').value = '';
      await cargarCola();
      await cargarMetricas();
      mostrarMensaje(`✓ ${res.paciente.ticket} ingresado correctamente`, 'exito');
    } catch (err) { mostrarMensaje(err.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'Ingresar'; }
  });

  $('btnLlamar').addEventListener('click', async () => {
    mostrarMensaje('', '');
    const btn = $('btnLlamar');
    btn.disabled = true; btn.textContent = 'Llamando...';
    try {
      const res = await api('/api/admin/llamar-siguiente', { method: 'POST', body: {} });
      await cargarCola();
      await cargarMetricas();
      mostrarMensaje(`✓ Llamado: ${res.paciente.ticket} (${res.paciente.nombre_display})`, 'exito');
    } catch (err) { mostrarMensaje(err.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'Llamar siguiente'; }
  });

  // ---------- Métricas ----------
  async function cargarMetricas() {
    try {
      const { hoy } = await api('/api/admin/metricas');
      $('tablaMetricas').innerHTML = hoy.map((m) => `
        <tr>
          <td><span class="chip ${m.codigo.toLowerCase()}">${m.codigo}</span></td>
          <td style="font-weight:600">${m.atendidos}</td>
          <td style="font-weight:600">${m.espera_promedio_min} min</td>
        </tr>`).join('');
    } catch (_) { /* métricas no críticas */ }
  }

  const socket = io();
  socket.on('sala:actualizada', async () => {
    if (!$('vistaPanel').hidden) { await cargarCola(); await cargarMetricas(); }
  });

  verificarSesion();
})();