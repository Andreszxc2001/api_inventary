--====================================================
-- UNIDADES DE MEDIDA BASE
--====================================================
-- Semilla idempotente para que los formularios de
-- articulos y compras puedan seleccionar unidades reales
-- (kg, g, und, ml, L) vinculadas por id_unidad.
--====================================================

INSERT INTO public.unidades_medida (nombre, abreviatura, tipo, factor_a_base)
VALUES
    ('Unidad',     'und', 'UNIDAD',  1),
    ('Gramo',      'g',   'PESO',    1),
    ('Kilogramo',  'kg',  'PESO',    1000),
    ('Mililitro',  'ml',  'VOLUMEN', 1),
    ('Litro',      'L',   'VOLUMEN', 1000)
ON CONFLICT (abreviatura) DO NOTHING;
