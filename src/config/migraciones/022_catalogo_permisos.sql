-- ============================================================
-- MIGRACION 022 -- CATALOGO UNICO DE PERMISOS (JSON -> Supabase)
-- Motor: PostgreSQL / Supabase
-- ============================================================
-- Traslada public/assets/js/catalogo_permisos.json a las tablas
-- modulos / opciones / permisos / rpmos sin insertar nada a mano.
-- Idempotente: se puede volver a ejecutar tras cambiar el JSON.
-- La matriz de un rol se reemplaza con la RPC
-- reemplazar_permisos_rol (transaccion + borrado logico).
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 0. is_admin(): la usan las migraciones 001/011/015/016/021.
-- Se crea solo si no existe para no sobrescribir una definicion
-- previa del proyecto.
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc p
         WHERE p.proname = 'is_admin'
           AND p.pronamespace = 'public'::regnamespace
           AND p.pronargs = 0
    ) THEN
        CREATE FUNCTION public.is_admin()
        RETURNS boolean
        LANGUAGE sql
        STABLE
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $fn$
            SELECT EXISTS (
                SELECT 1
                  FROM public.usuarios u
                  JOIN public.roles r ON r.id_rol = u.id_rol
                 WHERE u.auth_id = auth.uid()
                   AND u.fecha_eliminacion IS NULL
                   AND r.fecha_eliminacion IS NULL
                   AND LOWER(COALESCE(r.nombre_rol, '')) IN ('admin', 'administrador')
            );
        $fn$;
    END IF;
END $$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ------------------------------------------------------------
-- 1. Unicidad de opciones por modulo (la 001 ya usa ON CONFLICT
--    (id_modulo, clave); db.sql no declara el constraint).
-- ------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_opciones_modulo_clave
    ON public.opciones (id_modulo, clave);

CREATE INDEX IF NOT EXISTS idx_rpmos_rol_activos
    ON public.rpmos (id_rol) WHERE fecha_eliminacion IS NULL;

-- ------------------------------------------------------------
-- 2. Modulos del catalogo JSON
-- ------------------------------------------------------------
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave, estado)
VALUES
    ('Configuración', 'Usuarios, roles y permisos del sistema', 'settings', 'activo'),
    ('Clientes', 'Gestion de clientes', 'clientes', 'activo'),
    ('Proveedores', 'Gestion de proveedores', 'proveedores', 'activo'),
    ('Inventario', 'Articulos, productos y movimientos', 'inventario', 'activo'),
    ('Compras', 'Gestion de compras', 'compras', 'activo'),
    ('Caja', 'Cajas, turnos y arqueos', 'caja', 'activo'),
    ('Ventas', 'POS, ventas y pagos', 'ventas', 'activo'),
    ('Mesas', 'Mesas del restaurante', 'mesas', 'activo'),
    ('Cocina', 'Cola de preparacion', 'cocina', 'activo'),
    ('Reportes', 'Dashboard y reportes', 'reportes', 'activo')
ON CONFLICT (clave) DO UPDATE SET
    nombre_modulo = EXCLUDED.nombre_modulo,
    descripcion_modulo = EXCLUDED.descripcion_modulo,
    fecha_actualizacion = now();

-- ------------------------------------------------------------
-- 3. Opciones del catalogo JSON (todas las del menu + accesos)
-- ------------------------------------------------------------
WITH catalogo(clave_modulo, clave_opcion, nombre_opcion, descripcion_opcion) AS (
    VALUES
        ('settings', 'manage_users', 'Usuarios', 'Altas y edicion de usuarios vinculados a Supabase Auth'),
        ('settings', 'manage_roles', 'Roles', 'Creacion y mantenimiento de roles'),
        ('settings', 'manage_permissions', 'Permisos', 'Catalogo de permisos create/read/update/delete'),
        ('settings', 'manage_modules', 'Modulos', 'Catalogo de modulos del sistema'),
        ('settings', 'manage_options', 'Opciones', 'Opciones disponibles dentro de cada modulo'),
        ('settings', 'manage_rpmo', 'Asignaciones', 'Asignacion rol-modulo-opcion-permiso'),
        ('settings', 'manage_tokens', 'Tokens', 'Tokens de acceso a la API'),
        ('settings', 'manage_access', 'Matriz de accesos', 'Crear roles y marcar que puede ver, crear, editar o borrar cada rol'),
        ('clientes', 'manage_clients', 'Gestionar clientes', 'Altas, edicion y consulta de clientes'),
        ('proveedores', 'manage_suppliers', 'Gestionar proveedores', 'Altas, edicion y consulta de proveedores'),
        ('inventario', 'manage_items', 'Articulos e inventario', 'Articulos, lotes y stock'),
        ('inventario', 'manage_categories', 'Categorias', 'Categorias de articulos y productos'),
        ('inventario', 'manage_units', 'Unidades de medida', 'Unidades base y conversiones'),
        ('inventario', 'manage_products', 'Productos', 'Productos de venta'),
        ('inventario', 'manage_recipes', 'Recetas', 'Recetas e insumos'),
        ('inventario', 'manage_movements', 'Movimientos', 'Movimientos y kardex de inventario'),
        ('compras', 'manage_purchases', 'Gestionar compras', 'Compras, recepciones y facturas'),
        ('caja', 'manage_cash', 'Gestionar caja', 'Turnos, movimientos y reportes de caja'),
        ('ventas', 'manage_sales', 'Gestionar ventas', 'Ventas, pagos y tickets'),
        ('mesas', 'manage_tables', 'Gestionar mesas', 'Mapa, ocupacion y traslados'),
        ('cocina', 'view_kitchen', 'Ver cocina', 'Cola de pedidos y cambios de estado'),
        ('reportes', 'view_reports', 'Ver reportes', 'Widgets, dashboard y exportaciones')
)
INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave, estado)
SELECT m.id_modulo, c.nombre_opcion, c.descripcion_opcion, c.clave_opcion, 'activo'
  FROM catalogo c
  JOIN public.modulos m ON m.clave = c.clave_modulo AND m.fecha_eliminacion IS NULL
ON CONFLICT (id_modulo, clave) DO UPDATE SET
    nombre_opcion = EXCLUDED.nombre_opcion,
    descripcion_opcion = EXCLUDED.descripcion_opcion,
    fecha_actualizacion = now();

-- ------------------------------------------------------------
-- 4. Permisos por accion (ver/crear/editar/borrar)
-- ------------------------------------------------------------
INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave, estado)
VALUES
    ('Crear', 'Permitido crear registros', 'create', 'activo'),
    ('Ver', 'Permitido consultar registros', 'read', 'activo'),
    ('Editar', 'Permitido actualizar registros', 'update', 'activo'),
    ('Eliminar', 'Permitido eliminar registros', 'delete', 'activo')
ON CONFLICT (clave) DO UPDATE SET
    nombre_permiso = EXCLUDED.nombre_permiso,
    descripcion_permiso = EXCLUDED.descripcion_permiso,
    fecha_actualizacion = now();

-- ------------------------------------------------------------
-- 5. Roles base. No se sobreescriben roles creados en la UI.
-- ------------------------------------------------------------
INSERT INTO public.roles (nombre_rol, descripcion)
VALUES
    ('Administrador', 'Acceso total al sistema'),
    ('Cajero', 'Ventas, caja, clientes y mesas'),
    ('Cocina', 'Preparacion de pedidos'),
    ('Inventarista', 'Inventario, compras y proveedores'),
    ('Gerente', 'Todo excepto configuracion del sistema')
ON CONFLICT (nombre_rol) DO NOTHING;

-- Administrador: todas las opciones del catalogo, incluidas las nuevas.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso, creado_por)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso, NULL
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE LOWER(r.nombre_rol) IN ('admin', 'administrador')
   AND m.fecha_eliminacion IS NULL
   AND o.fecha_eliminacion IS NULL
   AND p.fecha_eliminacion IS NULL
   AND NOT EXISTS (
        SELECT 1 FROM public.rpmos rpm
         WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
           AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- Gerente: todo el catalogo menos configuracion del sistema.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso, creado_por)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso, NULL
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE r.nombre_rol = 'Gerente'
   AND m.clave <> 'settings'
   AND m.fecha_eliminacion IS NULL
   AND o.fecha_eliminacion IS NULL
   AND p.fecha_eliminacion IS NULL
   AND NOT EXISTS (
        SELECT 1 FROM public.rpmos rpm
         WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
           AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 6. RLS de los catalogos: lectura para cualquier perfil activo
--    (necesario para construir las credenciales del JWT) y
--    gestion solo para administradores.
-- ------------------------------------------------------------
DO $$
DECLARE
    v_tabla text;
BEGIN
    FOREACH v_tabla IN ARRAY ARRAY['roles', 'modulos', 'opciones', 'permisos', 'rpmos']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tabla);
        EXECUTE format('DROP POLICY IF EXISTS catalogo_lectura_autenticados ON public.%I', v_tabla);
        EXECUTE format(
            'CREATE POLICY catalogo_lectura_autenticados ON public.%I FOR SELECT TO authenticated USING (true)',
            v_tabla
        );
        EXECUTE format('DROP POLICY IF EXISTS catalogo_gestion_admin ON public.%I', v_tabla);
        EXECUTE format(
            'CREATE POLICY catalogo_gestion_admin ON public.%I FOR ALL TO authenticated '
            || 'USING (public.is_admin()) WITH CHECK (public.is_admin())',
            v_tabla
        );
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 7. Guard comun para las RPC de accesos: admin o
--    settings.manage_access.<permiso> / settings.manage_rpmo.<permiso>.
--    Defensa en profundidad ademas del exigirPermiso() del Worker.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._accesos_autorizado(p_permiso text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT public.is_admin()
        OR EXISTS (
            SELECT 1
              FROM public.usuarios u
              JOIN public.rpmos rpm ON rpm.id_rol = u.id_rol AND rpm.fecha_eliminacion IS NULL
              JOIN public.modulos m ON m.id_modulo = rpm.id_modulo AND m.clave = 'settings'
              JOIN public.opciones o ON o.id_opcion = rpm.id_opcion AND o.clave = 'manage_access'
              JOIN public.permisos p ON p.id_permiso = rpm.id_permiso AND p.clave = p_permiso
             WHERE u.auth_id = auth.uid()
               AND u.fecha_eliminacion IS NULL
               AND m.fecha_eliminacion IS NULL
               AND o.fecha_eliminacion IS NULL
               AND p.fecha_eliminacion IS NULL
        )
        OR EXISTS (
            SELECT 1
              FROM public.usuarios u2
              JOIN public.rpmos rpm2 ON rpm2.id_rol = u2.id_rol AND rpm2.fecha_eliminacion IS NULL
              JOIN public.modulos m2 ON m2.id_modulo = rpm2.id_modulo AND m2.clave = 'settings'
              JOIN public.opciones o2 ON o2.id_opcion = rpm2.id_opcion AND o2.clave = 'manage_rpmo'
              JOIN public.permisos p2 ON p2.id_permiso = rpm2.id_permiso AND p2.clave = p_permiso
             WHERE u2.auth_id = auth.uid()
               AND u2.fecha_eliminacion IS NULL
               AND m2.fecha_eliminacion IS NULL
               AND o2.fecha_eliminacion IS NULL
               AND p2.fecha_eliminacion IS NULL
        );
$$;

REVOKE ALL ON FUNCTION public._accesos_autorizado(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._accesos_autorizado(text) TO authenticated;

-- ------------------------------------------------------------
-- 8. RPC: volcar el JSON del Worker a las tablas de catalogo.
--    Aditiva: no toca las matrices personalizadas de otros roles.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sincronizar_catalogo_permisos(
    p_catalogo jsonb,
    p_actor integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor integer;
    v_modulos integer;
    v_opciones integer;
    v_permisos integer;
    v_asignaciones integer;
BEGIN
    IF NOT public._accesos_autorizado('update') THEN
        RAISE EXCEPTION 'INV_SIN_PERMISO';
    END IF;

    v_actor := public._cimientos_actor(p_actor);

    INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave, estado, actualizado_por)
    SELECT m.valor->>'nombre', m.valor->>'descripcion', m.valor->>'clave', 'activo', v_actor
      FROM jsonb_array_elements(p_catalogo->'modulos') AS m(valor)
    ON CONFLICT (clave) DO UPDATE SET
        nombre_modulo = EXCLUDED.nombre_modulo,
        descripcion_modulo = EXCLUDED.descripcion_modulo,
        actualizado_por = v_actor,
        fecha_actualizacion = now();
    GET DIAGNOSTICS v_modulos = ROW_COUNT;

    INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave, estado, actualizado_por)
    SELECT mod.id_modulo, o.valor->>'nombre', o.valor->>'descripcion', o.valor->>'clave', 'activo', v_actor
      FROM jsonb_array_elements(p_catalogo->'modulos') AS m(valor)
      JOIN public.modulos mod ON mod.clave = m.valor->>'clave' AND mod.fecha_eliminacion IS NULL
      CROSS JOIN LATERAL jsonb_array_elements(m.valor->'opciones') AS o(valor)
    ON CONFLICT (id_modulo, clave) DO UPDATE SET
        nombre_opcion = EXCLUDED.nombre_opcion,
        descripcion_opcion = EXCLUDED.descripcion_opcion,
        actualizado_por = v_actor,
        fecha_actualizacion = now();
    GET DIAGNOSTICS v_opciones = ROW_COUNT;

    INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave, estado, actualizado_por)
    SELECT p.valor->>'nombre', p.valor->>'descripcion', p.valor->>'clave', 'activo', v_actor
      FROM jsonb_array_elements(p_catalogo->'permisos') AS p(valor)
    ON CONFLICT (clave) DO UPDATE SET
        nombre_permiso = EXCLUDED.nombre_permiso,
        descripcion_permiso = EXCLUDED.descripcion_permiso,
        actualizado_por = v_actor,
        fecha_actualizacion = now();
    GET DIAGNOSTICS v_permisos = ROW_COUNT;

    INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso, fecha_eliminacion, eliminado_por, creado_por)
    SELECT r.id_rol, o.id_modulo, o.id_opcion, p.id_permiso, NULL, NULL, v_actor
      FROM public.roles r
      JOIN public.modulos mod ON mod.fecha_eliminacion IS NULL
      JOIN public.opciones o ON o.id_modulo = mod.id_modulo AND o.fecha_eliminacion IS NULL
      JOIN public.permisos p ON p.fecha_eliminacion IS NULL
     WHERE r.fecha_eliminacion IS NULL
       AND (
            LOWER(COALESCE(r.nombre_rol, '')) IN ('admin', 'administrador')
            OR (LOWER(COALESCE(r.nombre_rol, '')) = 'gerente' AND mod.clave <> 'settings')
       )
    ON CONFLICT (id_rol, id_modulo, id_opcion, id_permiso) DO UPDATE SET
        fecha_eliminacion = NULL,
        eliminado_por = NULL,
        actualizado_por = v_actor,
        fecha_actualizacion = now();
    GET DIAGNOSTICS v_asignaciones = ROW_COUNT;

    RETURN jsonb_build_object(
        'modulos', v_modulos,
        'opciones', v_opciones,
        'permisos', v_permisos,
        'asignaciones', v_asignaciones
    );
END;
$$;

REVOKE ALL ON FUNCTION public.sincronizar_catalogo_permisos(jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sincronizar_catalogo_permisos(jsonb, integer) TO authenticated;

-- ------------------------------------------------------------
-- 9. RPC: reemplazar la matriz de un rol en una sola transaccion.
--    El borrado previo es LOGICO; las filas se reactivan si vuelven
--    a marcarse.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reemplazar_permisos_rol(
    p_id_rol integer,
    p_asignaciones jsonb,
    p_actor integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor integer;
    v_total integer;
BEGIN
    v_actor := public._cimientos_actor(p_actor);

    IF NOT public._accesos_autorizado('update') THEN
        RAISE EXCEPTION 'INV_SIN_PERMISO';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.roles
         WHERE id_rol = p_id_rol AND fecha_eliminacion IS NULL
    ) THEN
        RAISE EXCEPTION 'INV_ROL_NO_EXISTE';
    END IF;

    UPDATE public.rpmos
       SET fecha_eliminacion = now(), eliminado_por = v_actor
     WHERE id_rol = p_id_rol AND fecha_eliminacion IS NULL;

    IF p_asignaciones IS NULL OR jsonb_array_length(p_asignaciones) = 0 THEN
        RETURN 0;
    END IF;

    INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso, creado_por)
    SELECT p_id_rol,
           (a.valor->>'id_modulo')::integer,
           (a.valor->>'id_opcion')::integer,
           (a.valor->>'id_permiso')::integer,
           v_actor
      FROM jsonb_array_elements(p_asignaciones) AS a(valor)
    ON CONFLICT (id_rol, id_modulo, id_opcion, id_permiso) DO UPDATE SET
        fecha_eliminacion = NULL,
        eliminado_por = NULL,
        actualizado_por = v_actor,
        fecha_actualizacion = now();

    GET DIAGNOSTICS v_total = ROW_COUNT;
    RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.reemplazar_permisos_rol(integer, jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reemplazar_permisos_rol(integer, jsonb, integer) TO authenticated;

COMMIT;

-- PostgREST debe ver las RPC nuevas sin reiniciar el proyecto.
NOTIFY pgrst, 'reload schema';

-- NOTAS:
-- 1. Para anadir un modulo/opcion/accion nuevo, editar SOLO el JSON y
--    volver a ejecutar esta migracion (o POST /api/accesos action=sincronizar).
-- 2. La RPC usa `auth.uid()`; se invoca con el JWT del usuario desde el Worker.
-- 3. No se borra ninguna fila ni columna: los permisos se desactivan con
--    fecha_eliminacion y se reactivan al volver a marcarlos.
