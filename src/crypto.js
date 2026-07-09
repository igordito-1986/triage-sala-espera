// Cumplimiento Ley 19.628: los datos personales (nombre, RUT) se almacenan
// cifrados con AES-256-GCM. La búsqueda por RUT usa hash SHA-256 determinista.
require('dotenv').config();
const crypto = require('crypto');

const KEY = Buffer.from(process.env.ENCRYPTION_KEY_HEX || '', 'hex');
if (KEY.length !== 32) {
  console.warn('[crypto] ENCRYPTION_KEY_HEX ausente o inválida (se requieren 64 hex). ' +
    'Generar con: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
}

/** Cifra texto plano -> 'iv:tag:ciphertext' en base64 */
function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
}

/** Descifra el formato producido por cifrar() */
function descifrar(payload) {
  const [ivB64, tagB64, dataB64] = String(payload).split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
}

/** SHA-256 hex de un RUT normalizado (índice de búsqueda no reversible) */
function hashRut(rutNormalizado) {
  return crypto.createHash('sha256').update(rutNormalizado).digest('hex');
}

module.exports = { cifrar, descifrar, hashRut };
