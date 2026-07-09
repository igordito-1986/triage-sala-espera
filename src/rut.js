// Utilidades de RUT chileno: validación módulo-11, normalización y enmascarado.

/** Normaliza '12.345.678-k' -> '12345678K' */
function normalizarRut(rut) {
  return String(rut || '').replace(/[.\-\s]/g, '').toUpperCase();
}

/** Calcula el dígito verificador (módulo 11) del cuerpo numérico */
function digitoVerificador(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  if (resto === 11) return '0';
  if (resto === 10) return 'K';
  return String(resto);
}

/** Valida un RUT completo (con o sin puntos/guion) */
function validarRut(rut) {
  const limpio = normalizarRut(rut);
  if (!/^\d{7,8}[0-9K]$/.test(limpio)) return false;
  const cuerpo = limpio.slice(0, -1);
  const dv = limpio.slice(-1);
  return digitoVerificador(cuerpo) === dv;
}

/** '12345678K' -> '12.345.678-K' */
function formatearRut(rutNormalizado) {
  const cuerpo = rutNormalizado.slice(0, -1);
  const dv = rutNormalizado.slice(-1);
  return cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
}

/** '12345678K' -> '12.***.***-K' (para pantalla pública) */
function enmascararRut(rutNormalizado) {
  const cuerpo = rutNormalizado.slice(0, -1);
  const dv = rutNormalizado.slice(-1);
  const prefijo = cuerpo.length === 8 ? cuerpo.slice(0, 2) : cuerpo.slice(0, 1);
  return `${prefijo}.***.***-${dv}`;
}

/** 'Juana Pérez Soto' -> 'J***** P.' (primera letra del nombre + inicial del apellido) */
function enmascararNombre(nombreCompleto) {
  const partes = String(nombreCompleto || '').trim().split(/\s+/);
  if (partes.length === 0 || !partes[0]) return '******';
  const nombre = partes[0];
  const oculto = nombre[0].toUpperCase() + '*'.repeat(Math.max(nombre.length - 1, 3));
  const apellido = partes.length > 1 ? ` ${partes[1][0].toUpperCase()}.` : '';
  return oculto + apellido;
}

/** Retorna el nombre completo sin enmascarar */
function nombreCompleto(nombreCompletoRaw) {
  return String(nombreCompletoRaw || '').trim();
}

module.exports = { normalizarRut, validarRut, formatearRut, enmascararRut, enmascararNombre, nombreCompleto, digitoVerificador };
