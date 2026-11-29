ALTER TABLE public.ventas
    ADD COLUMN IF NOT EXISTS id_caja bigint,
    ADD COLUMN IF NOT EXISTS comprobante_url character varying;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'ventas_id_caja_fkey'
           AND conrelid = 'public.ventas'::regclass
    ) THEN
        ALTER TABLE public.ventas
            ADD CONSTRAINT ventas_id_caja_fkey
            FOREIGN KEY (id_caja) REFERENCES public.cajas(id_caja);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ventas_id_caja
    ON public.ventas(id_caja)
    WHERE id_caja IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ventas_comprobante_url
    ON public.ventas(comprobante_url)
    WHERE comprobante_url IS NOT NULL;
