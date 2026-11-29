-- ============================================================
-- 021 RLS DE CLIENTES Y DETALLES
-- ============================================================
-- La migracion 016 habilito RLS en public.clientes y solo creo
-- una politica de SELECT (dashboard_lectura_autenticados), por
-- lo que el INSERT del controlador falla con "new row violates
-- row-level security policy". Esta migracion agrega una politica
-- FOR ALL con el mismo criterio de la 001: cualquier perfil
-- autenticado dado de alta en public.usuarios (o admin) puede
-- operar; el RBAC fino sigue en el Worker.
-- Idempotente: DROP + CREATE. No borra columnas ni datos.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Clientes
-- ------------------------------------------------------------
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clientes_acceso_autenticados ON public.clientes;
CREATE POLICY clientes_acceso_autenticados ON public.clientes
    FOR ALL TO authenticated
    USING (public.is_admin() OR EXISTS (
        SELECT 1 FROM public.usuarios u
         WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
    ))
    WITH CHECK (public.is_admin() OR EXISTS (
        SELECT 1 FROM public.usuarios u
         WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
    ));

-- ------------------------------------------------------------
-- 2. Detalles dinamicos del cliente
-- ------------------------------------------------------------
ALTER TABLE public.detalles_cliente ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS detalles_cliente_acceso_autenticados ON public.detalles_cliente;
CREATE POLICY detalles_cliente_acceso_autenticados ON public.detalles_cliente
    FOR ALL TO authenticated
    USING (public.is_admin() OR EXISTS (
        SELECT 1 FROM public.usuarios u
         WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
    ))
    WITH CHECK (public.is_admin() OR EXISTS (
        SELECT 1 FROM public.usuarios u
         WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
    ));
