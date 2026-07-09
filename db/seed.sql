-- =====================================================================
-- Datos iniciales de prueba
-- IMPORTANTE: el usuario admin se crea con el script scripts/crear-usuario.js
-- (la contraseña debe hashearse con bcrypt, no se inserta aquí en texto plano).
-- Los pacientes de prueba se ingresan desde el panel de gestión, porque el
-- nombre y RUT deben cifrarse con la clave AES del servidor.
-- =====================================================================

BEGIN;

INSERT INTO boxes (nombre, activo) VALUES
  ('Box 1', TRUE),
  ('Box 2', TRUE),
  ('Box 3', TRUE)
ON CONFLICT (nombre) DO NOTHING;

COMMIT;
