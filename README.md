# TriageCHILE — Módulo Sala de Espera

Módulo anexo al sistema TRIAGE nacional para servicios de urgencia de hospitales chilenos. Permite proyectar en una pantalla de la sala de espera el estado en tiempo real de los pacientes categorizados (C1–C5), y que cada paciente consulte su posición y tiempo estimado ingresando su RUT o número de ticket.

## Stack

- **Backend:** Node.js + Express + Socket.IO
- **Base de datos:** PostgreSQL 18
- **Frontend:** HTML5, CSS3 y JavaScript vanilla (sin build step)
- **Seguridad:** bcrypt (contraseñas del personal), AES-256-GCM + SHA-256 para datos personales (Ley 19.628), validación de RUT módulo-11

## Vistas

| URL | Descripción |
|---|---|
| `/pantalla.html` | Pantalla proyectada en la sala de espera (actualización en tiempo real + refresco cada 10 min) |
| `/consulta.html` | Consulta de estado del paciente por RUT o ticket (con modo oscuro) |
| `/admin.html` | Panel de gestión del personal (requiere usuario y contraseña personales) |

## Instalación (Windows)

Prerrequisitos: Node.js 18+ y PostgreSQL 18 (`C:\Program Files\PostgreSQL\18\bin\psql.exe`).

```powershell
cd C:\proyectos\triage-sala-espera
npm install

# 1) Crear la base de datos
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE triage_sala_espera;"

# 2) Aplicar esquema y datos iniciales (boxes)
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d triage_sala_espera -f db\schema.sql
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d triage_sala_espera -f db\seed.sql

# 3) Configurar variables de entorno
Copy-Item .env.example .env
# Editar .env: PGPASSWORD, SESSION_SECRET y ENCRYPTION_KEY_HEX
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # clave AES
# Nota: usar Copy-Item para reemplazos de archivos (Get-Content/Set-Content puede
# corromper la codificación UTF-8 de los caracteres en español).

# 4) Crear el primer usuario del personal
node scripts\crear-usuario.js admin MiClaveSegura123 "Administrador Urgencias" admin

# 5) Iniciar
npm run dev    # desarrollo (nodemon; si cambias el .env, reinicia manualmente)
npm start      # producción
```

Abrir `http://localhost:3000/pantalla.html` en el equipo conectado a la pantalla de la sala de espera (F11 para pantalla completa).

## API REST

### Pública

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/sala` | Estado completo de la sala: totales, tiempos por categoría, lista anonimizada |
| GET | `/api/consulta?rut=...` o `?ticket=...` | Estado individual del paciente (posición en su categoría, espera estimada, explicación de prioridad) |

### Panel de gestión (requiere sesión)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/admin/login` | Inicio de sesión (`{ username, password }`) |
| POST | `/api/admin/logout` | Cierre de sesión |
| GET | `/api/admin/sesion` | Sesión actual |
| GET | `/api/admin/cola` | Cola completa en tiempo real |
| POST | `/api/admin/pacientes` | Ingresar paciente (`{ rut, nombre, categoria }`) |
| POST | `/api/admin/llamar-siguiente` | Llama al paciente de mayor prioridad (`{ boxId? }`) |
| PATCH | `/api/admin/pacientes/:id/categoria` | Reclasificar (`{ categoria }`, queda auditado) |
| PATCH | `/api/admin/pacientes/:id/estado` | Finalizar atención o marcar retiro (`{ estado }`) |
| GET | `/api/admin/metricas` | Atendidos y espera promedio por categoría (hoy) |

### Tiempo real (Socket.IO)

Evento `sala:actualizada`: se emite a todos los clientes en cada cambio de la cola y, como respaldo, cada `DISPLAY_REFRESH_MINUTES` (10 min por defecto).

## Cumplimiento Ley 19.628

- Nombre y RUT se almacenan **cifrados** con AES-256-GCM; la búsqueda por RUT usa un hash SHA-256 no reversible.
- La pantalla pública y las API públicas solo exponen versiones **enmascaradas**: `J****** P.` y `12.***.***-K`.
- No se almacena información clínica en el frontend; solo la categoría TRIAGE (necesaria para la gestión de la espera).
- Las contraseñas del personal se almacenan con bcrypt (factor 12) y las sesiones expiran a las 8 horas (turno).
- Las reclasificaciones quedan auditadas con usuario y fecha.

## Lógica de tiempos

Ver [`docs/LOGICA_TIEMPOS.md`](docs/LOGICA_TIEMPOS.md). Resumen: cola de prioridad estricta C1→C5 con FIFO interno, servida por los boxes activos; `espera = floor(N/B) * T_prom + T_residual`, con recálculo global en cada evento. Los C1 pasan de inmediato y desplazan los tiempos del resto.
