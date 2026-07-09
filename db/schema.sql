-- =====================================================================
-- TRIAGE Sala de Espera - Esquema PostgreSQL 18
-- Módulo anexo al sistema TRIAGE nacional (categorías C1–C5)
-- Cumplimiento Ley 19.628: datos personales cifrados (AES-256-GCM)
-- y RUT indexado por hash SHA-256 (nunca en texto plano).
-- =====================================================================

BEGIN;

-- Categorías del TRIAGE chileno
CREATE TABLE IF NOT EXISTS categorias (
    codigo        VARCHAR(2) PRIMARY KEY,          -- C1..C5
    nombre        VARCHAR(30) NOT NULL,
    color_hex     VARCHAR(7)  NOT NULL,
    max_espera_min INTEGER    NOT NULL,            -- tiempo máximo normativo
    prioridad     SMALLINT    NOT NULL UNIQUE      -- 1 = mayor prioridad
);

INSERT INTO categorias (codigo, nombre, color_hex, max_espera_min, prioridad) VALUES
    ('C1', 'Inmediato',     '#D42B2B',   0, 1),
    ('C2', 'Muy urgente',   '#E8720C',  15, 2),
    ('C3', 'Urgente',       '#E5B50A',  30, 3),
    ('C4', 'Menos urgente', '#1E9E4A',  60, 4),
    ('C5', 'No urgente',    '#6B7683', 120, 5)
ON CONFLICT (codigo) DO NOTHING;

-- Boxes de atención
CREATE TABLE IF NOT EXISTS boxes (
    id      SERIAL PRIMARY KEY,
    nombre  VARCHAR(20) NOT NULL UNIQUE,           -- 'Box 1', 'Box 2'...
    activo  BOOLEAN NOT NULL DEFAULT TRUE
);

-- Pacientes en el episodio de urgencia
CREATE TABLE IF NOT EXISTS pacientes (
    id               SERIAL PRIMARY KEY,
    ticket           VARCHAR(10) NOT NULL UNIQUE,  -- ej: 'A-014'
    -- Ley 19.628: identidad cifrada, hash para búsqueda
    rut_hash         CHAR(64)  NOT NULL,           -- SHA-256(rut normalizado)
    rut_cifrado      TEXT      NOT NULL,           -- AES-256-GCM
    nombre_cifrado   TEXT      NOT NULL,           -- AES-256-GCM (nombre completo)
    nombre_display   VARCHAR(40) NOT NULL,         -- versión enmascarada: 'J****** P.'
    rut_display      VARCHAR(15) NOT NULL,         -- versión enmascarada: '12.***.***-K'
    categoria        VARCHAR(2) NOT NULL REFERENCES categorias(codigo),
    estado           VARCHAR(15) NOT NULL DEFAULT 'espera'
                     CHECK (estado IN ('espera', 'atencion', 'atendido', 'retirado')),
    box_id           INTEGER REFERENCES boxes(id),
    categorizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
    llamado_en       TIMESTAMPTZ,
    finalizado_en    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pacientes_rut_hash ON pacientes (rut_hash);
CREATE INDEX IF NOT EXISTS idx_pacientes_cola
    ON pacientes (estado, categoria, categorizado_en);

-- Historial de reclasificaciones (auditoría)
CREATE TABLE IF NOT EXISTS reclasificaciones (
    id            SERIAL PRIMARY KEY,
    paciente_id   INTEGER NOT NULL REFERENCES pacientes(id),
    categoria_ant VARCHAR(2) NOT NULL REFERENCES categorias(codigo),
    categoria_new VARCHAR(2) NOT NULL REFERENCES categorias(codigo),
    usuario_id    INTEGER,
    creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Personal del hospital (panel de gestión)
CREATE TABLE IF NOT EXISTS usuarios (
    id            SERIAL PRIMARY KEY,
    username      VARCHAR(30) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,                   -- bcrypt
    nombre        VARCHAR(60) NOT NULL,
    rol           VARCHAR(15) NOT NULL DEFAULT 'enfermeria'
                  CHECK (rol IN ('admin', 'medico', 'enfermeria')),
    activo        BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
