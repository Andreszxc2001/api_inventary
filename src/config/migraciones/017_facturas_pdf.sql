-- Migración: Agregar URL de factura PDF en compras
-- Autor: Cascade
-- Fecha: 2026-11-28
-- Descripción: Agrega columna para almacenar la URL del PDF de la factura en Supabase Storage

-- Agregar columna url_factura_pdf a la tabla compras
ALTER TABLE public.compras 
ADD COLUMN IF NOT EXISTS url_factura_pdf character varying;

-- Comentario sobre la columna
COMMENT ON COLUMN public.compras.url_factura_pdf IS 'URL del PDF de la factura almacenado en Supabase Storage (bucket: facturas)';

-- Crear índice para búsquedas por facturas con PDF
CREATE INDEX IF NOT EXISTS idx_compras_url_factura_pdf 
ON public.compras(url_factura_pdf) 
WHERE url_factura_pdf IS NOT NULL;
