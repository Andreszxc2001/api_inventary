-- ====================================================
-- SISTEMA: API INVENTARIO (Cloudflare Worker + Supabase)
-- ESQUEMA: PostgreSQL / Supabase
-- PATRON:  MVC (basado en el modelo casacloset)
-- ====================================================
-- MODELO HIBRIDO DE AUTENTICACION:
--   email + password  -> SUPABASE AUTH (auth.users)
--   datos del perfil  -> tabla public.usuarios (via auth_id)
-- La tabla usuarios NO guarda contrasena ni usuario de login.
-- ====================================================
-- MODULOS / OPCIONES / PERMISOS / ROLES / RPMOS
-- el acceso a modulos se valida por CLAVE en la BD
-- ====================================================

BEGIN;

-- -------------------------------------------------------
-- Tabla de Roles (equivale a CARGO en casacloset)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
    id_rol               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_rol           VARCHAR(250) NOT NULL UNIQUE,
    descripcion          VARCHAR(250),
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ
);

-- -------------------------------------------------------
-- Tabla de Usuarios (datos adicionales del perfil)
-- Login (email/password) vive en SUPABASE AUTH.
-- auth_id = id de auth.users (el login de Supabase Auth)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usuarios (
    id_usuario           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auth_id              UUID UNIQUE,
    id_rol               INTEGER,
    nombre               VARCHAR(250),
    apellido             VARCHAR(250),
    tipo_documento       VARCHAR(20) DEFAULT 'CC',
    n_documento          VARCHAR(30),
    n_telefono           VARCHAR(20),
    whatsapp             VARCHAR(20),
    email                VARCHAR(250) NOT NULL,
    estado               VARCHAR(20) DEFAULT 'Activo',
    estado_verificacion  VARCHAR(20) DEFAULT 'NO VERIFICADO',
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ,
    FOREIGN KEY (id_rol) REFERENCES public.roles(id_rol),
    FOREIGN KEY (auth_id) REFERENCES auth.users(id) ON DELETE SET NULL
);

-- -------------------------------------------------------
-- Tabla de Modulos (equivalente a MODULOS en casacloset)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.modulos (
    id_modulo            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_modulo        VARCHAR(250) NOT NULL,
    descripcion_modulo   VARCHAR(250),
    clave                VARCHAR(250) NOT NULL UNIQUE,
    estado               VARCHAR(20) DEFAULT 'activo',
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ
);

-- -------------------------------------------------------
-- Tabla de Opciones (equivale a OPCIONES en casacloset)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.opciones (
    id_opcion            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_modulo            INTEGER NOT NULL,
    nombre_opcion        VARCHAR(250) NOT NULL,
    descripcion_opcion   VARCHAR(250),
    clave                VARCHAR(250) NOT NULL,
    estado               VARCHAR(20) DEFAULT 'activo',
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ,
    FOREIGN KEY (id_modulo) REFERENCES public.modulos(id_modulo),
    UNIQUE (id_modulo, clave)
);

-- -------------------------------------------------------
-- Tabla de Permisos (equivale a PERMISOS en casacloset)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permisos (
    id_permiso           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_permiso       VARCHAR(250) NOT NULL,
    descripcion_permiso  VARCHAR(250),
    clave                VARCHAR(250) NOT NULL UNIQUE,
    estado               VARCHAR(20) DEFAULT 'activo',
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ
);

-- -------------------------------------------------------
-- Tabla RPMO (Rol - Modulo - Opcion - Permiso)
-- equivale a CARGO_MODULO_OPCION_PERMISO en casacloset
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rpmos (
    id_rol               INTEGER NOT NULL,
    id_modulo            INTEGER NOT NULL,
    id_opcion            INTEGER NOT NULL,
    id_permiso           INTEGER NOT NULL,
    creado_por           INTEGER,
    fecha_creacion       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por      INTEGER,
    fecha_actualizacion  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por        INTEGER,
    fecha_eliminacion    TIMESTAMPTZ,
    PRIMARY KEY (id_rol, id_modulo, id_opcion, id_permiso),
    FOREIGN KEY (id_rol)     REFERENCES public.roles(id_rol),
    FOREIGN KEY (id_modulo)  REFERENCES public.modulos(id_modulo),
    FOREIGN KEY (id_opcion)  REFERENCES public.opciones(id_opcion),
    FOREIGN KEY (id_permiso) REFERENCES public.permisos(id_permiso)
);

-- -------------------------------------------------------
-- Tabla de Tokens (verificacion por codigo)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tokens (
    id_token             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_usuario           INTEGER NOT NULL,
    token                VARCHAR(10) NOT NULL,
    expira               TIMESTAMPTZ NOT NULL,
    usado                BOOLEAN DEFAULT FALSE,
    creado_en            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE
);

-- -------------------------------------------------------
-- Enum: tipo de documento de clientes
-- -------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_documento_enum') THEN
        CREATE TYPE public.tipo_documento_enum AS ENUM (
            'CC', 'NIT', 'PT', 'TI', 'OTROS'
        );
    END IF;
END $$;

-- -------------------------------------------------------
-- Enum: responsabilidad tributaria de proveedores
-- -------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_responsabilidad_tributaria') THEN
        CREATE TYPE public.tipo_responsabilidad_tributaria AS ENUM (
            'Persona Natural', 'Persona Jurídica'
        );
    END IF;
END $$;

-- -------------------------------------------------------
-- Tabla de Clientes
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clientes (
    id_cliente           BIGSERIAL PRIMARY KEY,
    nombre_cliente       VARCHAR(255) NOT NULL,
    tipo_documento       public.tipo_documento_enum NOT NULL,
    numero_documento     VARCHAR(255) NOT NULL UNIQUE,
    telefono             VARCHAR(50),
    correo               VARCHAR(255),
    creado_por           INT NOT NULL,
    fecha_creacion       TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    actualizado_por      INT,
    fecha_actualizacion  TIMESTAMP WITH TIME ZONE,
    eliminado_por        INT,
    fecha_eliminacion    TIMESTAMP WITH TIME ZONE
);

-- -------------------------------------------------------
-- Tabla de detalles dinamicos/variables de clientes
-- (ej: preferencia_mesa, alergias, cumpleanos, descuento_frecuente)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.detalles_cliente (
    id_detalle_cliente   BIGSERIAL PRIMARY KEY,
    id_cliente           BIGINT NOT NULL REFERENCES public.clientes(id_cliente) ON DELETE CASCADE,
    campo                VARCHAR(100) NOT NULL,
    valor                TEXT NOT NULL,
    creado_por           INT NOT NULL,
    fecha_creacion       TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    actualizado_por      INT,
    fecha_actualizacion  TIMESTAMP WITH TIME ZONE,
    eliminado_por        INT,
    fecha_eliminacion    TIMESTAMP WITH TIME ZONE
);

-- -------------------------------------------------------
-- Trigger: fecha_actualizacion en cada UPDATE
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.marcar_fecha_actualizacion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.fecha_actualizacion = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clientes_fecha_actualizacion ON public.clientes;
CREATE TRIGGER trg_clientes_fecha_actualizacion
    BEFORE UPDATE ON public.clientes
    FOR EACH ROW EXECUTE FUNCTION public.marcar_fecha_actualizacion();

DROP TRIGGER IF EXISTS trg_detalles_cliente_fecha_actualizacion ON public.detalles_cliente;
CREATE TRIGGER trg_detalles_cliente_fecha_actualizacion
    BEFORE UPDATE ON public.detalles_cliente
    FOR EACH ROW EXECUTE FUNCTION public.marcar_fecha_actualizacion();

-- -------------------------------------------------------
-- Tabla de Proveedores
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proveedores (
    id_proveedor              BIGSERIAL PRIMARY KEY,
    nombre_proveedor          VARCHAR(255) NOT NULL,
    responsabilidad_tributaria public.tipo_responsabilidad_tributaria NOT NULL,
    tipo_documento            public.tipo_documento_enum NOT NULL,
    numero_documento          VARCHAR(255) NOT NULL UNIQUE,
    descripcion               TEXT,
    creado_por                INT NOT NULL,
    fecha_creacion            TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    actualizado_por           INT,
    fecha_actualizacion       TIMESTAMP WITH TIME ZONE,
    eliminado_por             INT,
    fecha_eliminacion         TIMESTAMP WITH TIME ZONE
);

-- -------------------------------------------------------
-- Tabla de detalles dinamicos/variables de proveedores
-- (ej: dias_credito, contacto_secundario, banco, tipo_cuenta, numero_cuenta)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.detalles_proveedor (
    id_detalle_proveedor BIGSERIAL PRIMARY KEY,
    id_proveedor         BIGINT NOT NULL REFERENCES public.proveedores(id_proveedor) ON DELETE CASCADE,
    campo                VARCHAR(100) NOT NULL,
    valor                TEXT NOT NULL,
    creado_por           INT NOT NULL,
    fecha_creacion       TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    actualizado_por      INT,
    fecha_actualizacion  TIMESTAMP WITH TIME ZONE,
    eliminado_por        INT,
    fecha_eliminacion    TIMESTAMP WITH TIME ZONE
);

DROP TRIGGER IF EXISTS trg_proveedores_fecha_actualizacion ON public.proveedores;
CREATE TRIGGER trg_proveedores_fecha_actualizacion
    BEFORE UPDATE ON public.proveedores
    FOR EACH ROW EXECUTE FUNCTION public.marcar_fecha_actualizacion();

DROP TRIGGER IF EXISTS trg_detalles_proveedor_fecha_actualizacion ON public.detalles_proveedor;
CREATE TRIGGER trg_detalles_proveedor_fecha_actualizacion
    BEFORE UPDATE ON public.detalles_proveedor
    FOR EACH ROW EXECUTE FUNCTION public.marcar_fecha_actualizacion();

-- -------------------------------------------------------
-- Funcion auxiliar: el usuario autenticado es admin
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.usuarios u
        INNER JOIN public.roles r ON r.id_rol = u.id_rol
        WHERE u.auth_id = auth.uid()
          AND LOWER(r.nombre_rol) IN ('admin', 'administrador')
          AND u.estado = 'Activo'
          AND u.fecha_eliminacion IS NULL
    );
$$;

-- -------------------------------------------------------
-- Indices
-- -------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_usuarios_auth_id      ON public.usuarios(auth_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_id_rol       ON public.usuarios(id_rol);
CREATE INDEX IF NOT EXISTS idx_opciones_id_modulo    ON public.opciones(id_modulo);
CREATE INDEX IF NOT EXISTS idx_rpmos_id_rol          ON public.rpmos(id_rol);
CREATE INDEX IF NOT EXISTS idx_tokens_id_usuario     ON public.tokens(id_usuario);
CREATE INDEX IF NOT EXISTS idx_clientes_tipo_documento  ON public.clientes(tipo_documento);
CREATE INDEX IF NOT EXISTS idx_detalles_cliente_id_cliente ON public.detalles_cliente(id_cliente);
CREATE INDEX IF NOT EXISTS idx_proveedores_tipo_documento ON public.proveedores(tipo_documento);
CREATE INDEX IF NOT EXISTS idx_detalles_proveedor_id_proveedor ON public.detalles_proveedor(id_proveedor);

-- -------------------------------------------------------
-- Datos base (seed)
-- -------------------------------------------------------

-- Roles base
INSERT INTO public.roles (nombre_rol, descripcion)
VALUES ('Administrador', 'Acceso total al sistema')
ON CONFLICT (nombre_rol) DO NOTHING;

INSERT INTO public.roles (nombre_rol, descripcion)
VALUES ('Usuario', 'Acceso segun permisos asignados')
ON CONFLICT (nombre_rol) DO NOTHING;

-- Modulo: settings (configuracion del sistema)
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Settings', 'Configuracion del sistema', 'settings')
ON CONFLICT (clave) DO NOTHING;

-- Modulo: inventario (modulo principal del negocio)
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Inventario', 'Gestion del inventario', 'inventario')
ON CONFLICT (clave) DO NOTHING;

-- Modulo: ventas
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Ventas', 'Gestion de ventas', 'ventas')
ON CONFLICT (clave) DO NOTHING;

-- Modulo: reportes
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Reportes', 'Reportes y estadisticas', 'reportes')
ON CONFLICT (clave) DO NOTHING;

-- Modulo: clientes
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Clientes', 'Gestion de clientes', 'clientes')
ON CONFLICT (clave) DO NOTHING;

-- Modulo: proveedores
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Proveedores', 'Gestion de proveedores', 'proveedores')
ON CONFLICT (clave) DO NOTHING;

-- Opciones del modulo settings
INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Modulos', 'Administrar modulos', 'manage_modules' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Opciones', 'Administrar opciones', 'manage_options' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Permisos', 'Administrar permisos', 'manage_permissions' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Roles', 'Administrar roles', 'manage_roles' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Usuarios', 'Administrar usuarios', 'manage_users' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de RPMO', 'Asignar permisos por rol', 'manage_rpmo' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Tokens', 'Administrar tokens', 'manage_tokens' FROM public.modulos m WHERE m.clave = 'settings'
ON CONFLICT (id_modulo, clave) DO NOTHING;

-- Opcion del modulo clientes
INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Clientes', 'Administrar clientes', 'manage_clients' FROM public.modulos m WHERE m.clave = 'clientes'
ON CONFLICT (id_modulo, clave) DO NOTHING;

-- Opcion del modulo proveedores
INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Proveedores', 'Administrar proveedores', 'manage_suppliers' FROM public.modulos m WHERE m.clave = 'proveedores'
ON CONFLICT (id_modulo, clave) DO NOTHING;

-- Permisos base (claves = lo que valida la API)
INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave)
VALUES ('Crear', 'Permitido crear registros', 'create')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave)
VALUES ('Leer', 'Permitido leer registros', 'read')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave)
VALUES ('Actualizar', 'Permitido editar registros', 'update')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave)
VALUES ('Eliminar', 'Permitido eliminar registros', 'delete')
ON CONFLICT (clave) DO NOTHING;

-- Asignar TODOS los modulos/opciones/permisos al rol Administrador
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, mo.id_modulo, op.id_opcion, pe.id_permiso
FROM public.roles r
    CROSS JOIN public.modulos mo
    CROSS JOIN public.opciones op
    CROSS JOIN public.permisos pe
WHERE LOWER(r.nombre_rol) = 'administrador'
ON CONFLICT (id_rol, id_modulo, id_opcion, id_permiso) DO NOTHING;

-- -------------------------------------------------------
-- RLS (Row Level Security)
-- Habilitar y crear politicas
-- -------------------------------------------------------
ALTER TABLE public.roles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modulos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opciones   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permisos   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rpmos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tokens     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalles_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalles_proveedor ENABLE ROW LEVEL SECURITY;

-- Roles: solo admin gestiona, autenticados leen activos
CREATE POLICY roles_lectura_autenticados ON public.roles
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY roles_gestion_admin ON public.roles
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Usuarios: admin gestiona todo, usuarios normales solo su propio registro
CREATE POLICY usuarios_administrador ON public.usuarios
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY usuarios_propios ON public.usuarios
    FOR SELECT TO authenticated USING (auth_id = auth.uid());

-- Catalogos (modulos/opciones/permisos): lectura para autenticados, gestion solo admin
CREATE POLICY modulos_lectura ON public.modulos
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY modulos_gestion_admin ON public.modulos
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY opciones_lectura ON public.opciones
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY opciones_gestion_admin ON public.opciones
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY permisos_lectura ON public.permisos
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY permisos_gestion_admin ON public.permisos
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY rpmos_lectura ON public.rpmos
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY rpmos_gestion_admin ON public.rpmos
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY tokens_gestion_admin ON public.tokens
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY tokens_propios ON public.tokens
    FOR SELECT TO authenticated USING (
        id_usuario IN (SELECT id_usuario FROM public.usuarios WHERE auth_id = auth.uid())
    );

CREATE POLICY clientes_lectura ON public.clientes
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY clientes_gestion_admin ON public.clientes
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY detalles_cliente_lectura ON public.detalles_cliente
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY detalles_cliente_gestion_admin ON public.detalles_cliente
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY proveedores_lectura ON public.proveedores
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY proveedores_gestion_admin ON public.proveedores
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY detalles_proveedor_lectura ON public.detalles_proveedor
    FOR SELECT TO authenticated USING (fecha_eliminacion IS NULL);
CREATE POLICY detalles_proveedor_gestion_admin ON public.detalles_proveedor
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

COMMIT;