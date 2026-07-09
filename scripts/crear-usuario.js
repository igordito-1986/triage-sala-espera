// Crea un usuario del personal con contraseña hasheada (bcrypt).
// Uso:
//   node scripts/crear-usuario.js <username> <password> "<Nombre Completo>" [rol]
//   rol: admin | medico | enfermeria (por defecto: enfermeria)
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../db/pool');

(async () => {
  const [username, password, nombre, rol = 'enfermeria'] = process.argv.slice(2);
  if (!username || !password || !nombre) {
    console.log('Uso: node scripts/crear-usuario.js <username> <password> "<Nombre Completo>" [rol]');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('La contraseña debe tener al menos 8 caracteres.');
    process.exit(1);
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `INSERT INTO usuarios (username, password_hash, nombre, rol)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, nombre = EXCLUDED.nombre, rol = EXCLUDED.rol`,
      [username.toLowerCase(), hash, nombre, rol]
    );
    console.log(`Usuario '${username}' creado/actualizado con rol '${rol}'.`);
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await pool.end();
  }
})();
