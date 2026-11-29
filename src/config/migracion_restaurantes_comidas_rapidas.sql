-- MIGRACION INCREMENTAL: RESTAURANTES Y NEGOCIOS DE COMIDA RAPIDA
-- Motor: PostgreSQL / Supabase
-- IMPORTANTE:
-- 1. Ejecutar sobre una copia/staging primero.
-- 2. Este archivo amplia tablas existentes; no elimina tablas ni columnas.
-- 3. Revisar nombres/tipos de columnas existentes antes de aplicar.
-- 4. El esquema compartido mezcla sintaxis MySQL y PostgreSQL. Esta migracion
--    corresponde unicamente a PostgreSQL/Supabase.

BEGIN;

-- =========================================================
-- 1. CATALOGOS
-- =========================================================

CREATE TABLE IF NOT EXISTS public.categorias (
    id_categoria BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ARTICULO','PRODUCTO','AMBOS')),
    descripcion TEXT,
    estado BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por INT,
    fecha_actualizacion TIMESTAMPTZ,
    eliminado_por INT,
    fecha_eliminacion TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categorias_nombre_tipo_activa
ON public.categorias (LOWER(nombre), tipo)
WHERE fecha_eliminacion IS NULL;

CREATE TABLE IF NOT EXISTS public.unidades_medida (
    id_unidad BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    abreviatura VARCHAR(15) NOT NULL UNIQUE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('PESO','VOLUMEN','UNIDAD','LONGITUD')),
    unidad_base_id BIGINT REFERENCES public.unidades_medida(id_unidad),
    factor_a_base NUMERIC(18,8) NOT NULL DEFAULT 1 CHECK (factor_a_base > 0),
    estado BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por INT,
    fecha_actualizacion TIMESTAMPTZ,
    eliminado_por INT,
    fecha_eliminacion TIMESTAMPTZ
);

-- Unidades base y comunes. INSERT idempotente.
INSERT INTO public.unidades_medida (nombre, abreviatura, tipo, factor_a_base)
VALUES
 ('Unidad','und','UNIDAD',1),
 ('Gramo','g','PESO',1),
 ('Kilogramo','kg','PESO',1000),
 ('Mililitro','ml','VOLUMEN',1),
 ('Litro','L','VOLUMEN',1000)
ON CONFLICT (abreviatura) DO NOTHING;

-- =========================================================
-- 2. AMPLIAR ARTICULOS E INSUMOS
-- =========================================================

ALTER TABLE public.articulos
    ADD COLUMN IF NOT EXISTS sku VARCHAR(60),
    ADD COLUMN IF NOT EXISTS codigo_barras VARCHAR(80),
    ADD COLUMN IF NOT EXISTS id_categoria BIGINT REFERENCES public.categorias(id_categoria),
    ADD COLUMN IF NOT EXISTS id_unidad BIGINT REFERENCES public.unidades_medida(id_unidad),
    ADD COLUMN IF NOT EXISTS stock_minimo NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS costo_promedio NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS controla_vencimiento BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS permite_stock_negativo BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_articulos_sku
ON public.articulos(sku) WHERE sku IS NOT NULL AND fecha_eliminacion IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_articulos_codigo_barras
ON public.articulos(codigo_barras)
WHERE codigo_barras IS NOT NULL AND fecha_eliminacion IS NULL;

-- =========================================================
-- 3. AMPLIAR PRODUCTOS DE VENTA
-- =========================================================

ALTER TABLE public.productos
    ADD COLUMN IF NOT EXISTS sku VARCHAR(60),
    ADD COLUMN IF NOT EXISTS codigo_barras VARCHAR(80),
    ADD COLUMN IF NOT EXISTS id_categoria BIGINT REFERENCES public.categorias(id_categoria),
    ADD COLUMN IF NOT EXISTS tipo_producto VARCHAR(25) NOT NULL DEFAULT 'PREPARADO',
    ADD COLUMN IF NOT EXISTS controla_stock_terminado BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS stock_actual NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS stock_minimo NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS costo_preparacion NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

-- PREPARADO: se fabrica al vender y descuenta receta.
-- DIRECTO: se vende como unidad/insumo inventariable.
-- ELABORADO: se prepara antes, se almacena y descuenta producto terminado.
ALTER TABLE public.productos
    DROP CONSTRAINT IF EXISTS ck_productos_tipo_producto;

ALTER TABLE public.productos
    ADD CONSTRAINT ck_productos_tipo_producto
    CHECK (tipo_producto IN ('PREPARADO','DIRECTO','ELABORADO'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_productos_sku
ON public.productos(sku) WHERE sku IS NOT NULL AND fecha_eliminacion IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_productos_codigo_barras
ON public.productos(codigo_barras)
WHERE codigo_barras IS NOT NULL AND fecha_eliminacion IS NULL;

-- =========================================================
-- 4. RECETAS
-- =========================================================

ALTER TABLE public.detalle_producto
    ADD COLUMN IF NOT EXISTS id_unidad BIGINT REFERENCES public.unidades_medida(id_unidad),
    ADD COLUMN IF NOT EXISTS porcentaje_merma NUMERIC(7,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observacion TEXT;

ALTER TABLE public.detalle_producto
    DROP CONSTRAINT IF EXISTS ck_detalle_producto_cantidad;

ALTER TABLE public.detalle_producto
    ADD CONSTRAINT ck_detalle_producto_cantidad
    CHECK (cantidad_requerida > 0);

ALTER TABLE public.detalle_producto
    DROP CONSTRAINT IF EXISTS ck_detalle_producto_merma;

ALTER TABLE public.detalle_producto
    ADD CONSTRAINT ck_detalle_producto_merma
    CHECK (porcentaje_merma >= 0 AND porcentaje_merma < 100);

CREATE UNIQUE INDEX IF NOT EXISTS uq_detalle_producto_activo
ON public.detalle_producto(id_producto, id_articulo)
WHERE fecha_eliminacion IS NULL;

-- =========================================================
-- 5. COMPRAS Y RECEPCION
-- =========================================================

ALTER TABLE public.compras
    ADD COLUMN IF NOT EXISTS numero_factura VARCHAR(100),
    ADD COLUMN IF NOT EXISTS fecha_compra TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS fecha_recepcion TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS estado VARCHAR(20) NOT NULL DEFAULT 'BORRADOR',
    ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descuento NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS impuesto NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observaciones TEXT;

ALTER TABLE public.compras
    DROP CONSTRAINT IF EXISTS ck_compras_estado;

ALTER TABLE public.compras
    ADD CONSTRAINT ck_compras_estado
    CHECK (estado IN ('BORRADOR','PENDIENTE','RECIBIDA_PARCIAL','RECIBIDA','CANCELADA'));

ALTER TABLE public.detalle_compra
    ADD COLUMN IF NOT EXISTS cantidad_recibida NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descuento NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS impuesto NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observaciones TEXT;

ALTER TABLE public.detalle_compra
    DROP CONSTRAINT IF EXISTS ck_detalle_compra_cantidades;

ALTER TABLE public.detalle_compra
    ADD CONSTRAINT ck_detalle_compra_cantidades
    CHECK (cantidad > 0 AND cantidad_recibida >= 0 AND cantidad_recibida <= cantidad);

-- =========================================================
-- 6. LOTES Y VENCIMIENTOS
-- =========================================================

CREATE TABLE IF NOT EXISTS public.lotes (
    id_lote BIGSERIAL PRIMARY KEY,
    id_articulo BIGINT NOT NULL REFERENCES public.articulos(id_articulo),
    id_compra BIGINT REFERENCES public.compras(id_compra),
    numero_lote VARCHAR(100),
    fecha_ingreso TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_vencimiento DATE,
    cantidad_inicial NUMERIC(14,4) NOT NULL CHECK (cantidad_inicial > 0),
    cantidad_disponible NUMERIC(14,4) NOT NULL CHECK (cantidad_disponible >= 0),
    costo_unitario NUMERIC(14,4) NOT NULL DEFAULT 0,
    estado VARCHAR(20) NOT NULL DEFAULT 'DISPONIBLE'
        CHECK (estado IN ('DISPONIBLE','AGOTADO','VENCIDO','BLOQUEADO')),
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por INT,
    fecha_actualizacion TIMESTAMPTZ,
    eliminado_por INT,
    fecha_eliminacion TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_lotes_articulo_vencimiento
ON public.lotes(id_articulo, fecha_vencimiento)
WHERE fecha_eliminacion IS NULL;

ALTER TABLE public.detalle_compra
    ADD COLUMN IF NOT EXISTS id_lote BIGINT REFERENCES public.lotes(id_lote);

-- =========================================================
-- 7. VENTAS, PEDIDOS Y SERVICIO
-- =========================================================

ALTER TABLE public.ventas
    ADD COLUMN IF NOT EXISTS numero_pedido VARCHAR(40),
    ADD COLUMN IF NOT EXISTS tipo_servicio VARCHAR(20) NOT NULL DEFAULT 'MOSTRADOR',
    ADD COLUMN IF NOT EXISTS estado_pedido VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descuento NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS impuesto NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observaciones TEXT,
    ADD COLUMN IF NOT EXISTS direccion_entrega TEXT,
    ADD COLUMN IF NOT EXISTS fecha_entrega TIMESTAMPTZ;

ALTER TABLE public.ventas
    DROP CONSTRAINT IF EXISTS ck_ventas_tipo_servicio;

ALTER TABLE public.ventas
    ADD CONSTRAINT ck_ventas_tipo_servicio
    CHECK (tipo_servicio IN ('MESA','MOSTRADOR','PARA_LLEVAR','DOMICILIO'));

ALTER TABLE public.ventas
    DROP CONSTRAINT IF EXISTS ck_ventas_estado_pedido;

ALTER TABLE public.ventas
    ADD CONSTRAINT ck_ventas_estado_pedido
    CHECK (estado_pedido IN ('PENDIENTE','CONFIRMADO','PREPARANDO','LISTO','ENTREGADO','CANCELADO'));

ALTER TABLE public.detalle_venta
    ALTER COLUMN cantidad TYPE NUMERIC(14,4) USING cantidad::NUMERIC(14,4),
    ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(14,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descuento NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS observaciones TEXT;

ALTER TABLE public.detalle_venta
    DROP CONSTRAINT IF EXISTS ck_detalle_venta_cantidad;

ALTER TABLE public.detalle_venta
    ADD CONSTRAINT ck_detalle_venta_cantidad CHECK (cantidad > 0);

-- =========================================================
-- 8. PAGOS: permite varios medios de pago por venta
-- =========================================================

CREATE TABLE IF NOT EXISTS public.pagos_venta (
    id_pago BIGSERIAL PRIMARY KEY,
    id_venta BIGINT NOT NULL REFERENCES public.ventas(id_venta),
    forma_pago VARCHAR(30) NOT NULL
        CHECK (forma_pago::text IN ('EFECTIVO','TARJETA_DEBITO','TARJETA_CREDITO','TRANSFERENCIA','NEQUI','DAVIPLATA','BRE_B','OTROS')),
    valor NUMERIC(14,2) NOT NULL CHECK (valor > 0),
    referencia VARCHAR(120),
    estado VARCHAR(15) NOT NULL DEFAULT 'CONFIRMADO'
        CHECK (estado IN ('PENDIENTE','CONFIRMADO','ANULADO')),
    fecha_pago TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pagos_venta_id_venta
ON public.pagos_venta(id_venta);

-- =========================================================
-- 9. MESAS (OPCIONAL SEGUN CONFIGURACION DEL NEGOCIO)
-- =========================================================

CREATE TABLE IF NOT EXISTS public.mesas (
    id_mesa BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    capacidad SMALLINT NOT NULL DEFAULT 4 CHECK (capacidad > 0),
    estado VARCHAR(20) NOT NULL DEFAULT 'DISPONIBLE'
        CHECK (estado IN ('DISPONIBLE','OCUPADA','RESERVADA','INACTIVA')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_por INT,
    fecha_actualizacion TIMESTAMPTZ,
    eliminado_por INT,
    fecha_eliminacion TIMESTAMPTZ
);

ALTER TABLE public.ventas
    ADD COLUMN IF NOT EXISTS id_mesa BIGINT REFERENCES public.mesas(id_mesa);

-- =========================================================
-- 10. CAJAS, TURNOS Y MOVIMIENTOS
-- =========================================================

CREATE TABLE IF NOT EXISTS public.cajas (
    id_caja BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por INT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    eliminado_por INT,
    fecha_eliminacion TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.turnos_caja (
    id_turno BIGSERIAL PRIMARY KEY,
    id_caja BIGINT NOT NULL REFERENCES public.cajas(id_caja),
    id_usuario INT NOT NULL,
    fecha_apertura TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    saldo_inicial NUMERIC(14,2) NOT NULL DEFAULT 0,
    fecha_cierre TIMESTAMPTZ,
    saldo_esperado NUMERIC(14,2),
    saldo_contado NUMERIC(14,2),
    diferencia NUMERIC(14,2),
    estado VARCHAR(15) NOT NULL DEFAULT 'ABIERTO'
        CHECK (estado IN ('ABIERTO','CERRADO')),
    observaciones TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_turno_caja_abierto
ON public.turnos_caja(id_caja)
WHERE estado = 'ABIERTO';

CREATE TABLE IF NOT EXISTS public.movimientos_caja (
    id_movimiento_caja BIGSERIAL PRIMARY KEY,
    id_turno BIGINT NOT NULL REFERENCES public.turnos_caja(id_turno),
    id_venta BIGINT REFERENCES public.ventas(id_venta),
    tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('INGRESO','EGRESO','RETIRO')),
    concepto VARCHAR(150) NOT NULL,
    valor NUMERIC(14,2) NOT NULL CHECK (valor > 0),
    forma_pago VARCHAR(30) NOT NULL,
    fecha_movimiento TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creado_por INT NOT NULL,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pagos_venta
    ADD COLUMN IF NOT EXISTS id_turno BIGINT REFERENCES public.turnos_caja(id_turno);

-- =========================================================
-- 11. HISTORIAL CENTRAL DE INVENTARIO
-- Cada fila afecta un artículo o un producto terminado, nunca ambos.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.movimientos_inventario (
    id_movimiento BIGSERIAL PRIMARY KEY,
    id_articulo BIGINT REFERENCES public.articulos(id_articulo),
    id_producto BIGINT REFERENCES public.productos(id_producto),
    id_lote BIGINT REFERENCES public.lotes(id_lote),
    tipo_movimiento VARCHAR(25) NOT NULL
        CHECK (tipo_movimiento IN ('COMPRA','VENTA','PRODUCCION','AJUSTE_ENTRADA','AJUSTE_SALIDA','MERMA','DEVOLUCION','CANCELACION','TRASLADO_ENTRADA','TRASLADO_SALIDA')),
    cantidad NUMERIC(14,4) NOT NULL CHECK (cantidad > 0),
    costo_unitario NUMERIC(14,4) NOT NULL DEFAULT 0,
    referencia_tipo VARCHAR(30),
    referencia_id BIGINT,
    observacion TEXT,
    fecha_movimiento TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creado_por INT NOT NULL,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_movimiento_un_solo_objeto CHECK (
        (id_articulo IS NOT NULL AND id_producto IS NULL)
        OR
        (id_articulo IS NULL AND id_producto IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_mov_inv_articulo_fecha
ON public.movimientos_inventario(id_articulo, fecha_movimiento DESC);

CREATE INDEX IF NOT EXISTS idx_mov_inv_producto_fecha
ON public.movimientos_inventario(id_producto, fecha_movimiento DESC);

CREATE INDEX IF NOT EXISTS idx_mov_inv_referencia
ON public.movimientos_inventario(referencia_tipo, referencia_id);

-- =========================================================
-- 12. INDICES DE RELACIONES FRECUENTES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_detalle_producto_producto
ON public.detalle_producto(id_producto);

CREATE INDEX IF NOT EXISTS idx_detalle_producto_articulo
ON public.detalle_producto(id_articulo);

CREATE INDEX IF NOT EXISTS idx_detalle_compra_compra
ON public.detalle_compra(id_compra);

CREATE INDEX IF NOT EXISTS idx_detalle_venta_venta
ON public.detalle_venta(id_venta);

CREATE INDEX IF NOT EXISTS idx_ventas_fecha
ON public.ventas(fecha_venta DESC);

CREATE INDEX IF NOT EXISTS idx_compras_fecha
ON public.compras(fecha_compra DESC);

COMMIT;

-- NOTAS DE IMPLEMENTACION:
-- A. No actualizar stock_actual desde el frontend. Debe hacerse desde funciones
--    transaccionales del backend/SQL junto con movimientos_inventario.
-- B. La recepcion de compras crea lotes y movimientos de entrada.
-- C. La venta de productos PREPARADO descuenta ingredientes de la receta.
-- D. La venta de productos DIRECTO descuenta el inventario directo definido
--    por la logica del negocio; no debe descontar receta.
-- E. La venta de productos ELABORADO descuenta stock de producto terminado.
-- F. La asignacion FEFO de lotes debe hacerse en una funcion transaccional.
-- G. Configurar RLS y politicas de acceso para cada tabla nueva antes de produccion.
-- H. La columna ventas.forma_pago existente se conserva por compatibilidad,
--    pero pagos_venta pasa a ser la fuente para pagos multiples.
