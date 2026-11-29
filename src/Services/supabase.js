//**************************************** */
//SUPABASE
//**************************************** */
import { createClient } from "@supabase/supabase-js";

export class Supabase 
{

    //-----------------------------------//
    //Constructor
    //----------------------------------//
    // usarServicio: true => usa SUPABASE_SERVICE_KEY (salta RLS). Solo para Storage,
    // y siempre despues de validar permisos en el controlador.
    constructor(env, token = null, usarServicio = false) 
    {
        const options = {};
        const claveServicio = usarServicio ? (env.SUPABASE_SERVICE_KEY || "").trim() : "";
        const clave = claveServicio || env.SUPABASE_KEY;

        //Normalizar URL base (evita "/rest/v1" duplicado)
        const urlBase = (env.SUPABASE_URL || "").trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');

        //Adjuntar el JWT del usuario para que RLS use auth.uid()
        if (token && !claveServicio) 
        {
            options.global = {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            };
        }

        this.db = createClient(
            urlBase,
            clave,
            options
        );
    }

    //-----------------------------------//
    //Funcion #1: Insertar
    //----------------------------------//
    async insertar(tabla, datos) 
    {
        return await this.db
            .from(tabla)
            .insert(datos)
            .select();
    }


    //-----------------------------------//
    // Función #2: Actualizar
    //-----------------------------------//
    async actualizar(tabla, columna, id, datos) 
    {

      return await this.db
          .from(tabla)
          .update(datos)
          .eq(columna, id)
          .select();
   }


    //-----------------------------------//
    // Función #3: Consultar
    //-----------------------------------//
    async consultar(tabla, filtros = {}, orden = null, limite = null, columnas = "*", rangos = null) 
    {
        //Estructura
        let query = this.db
            .from(tabla)
            .select(columnas);

        // Filtros (null usa IS NULL para no romper fecha_eliminacion)
        for (const [columna, valor] of Object.entries(filtros)) 
        {
            query = valor === null ? query.is(columna, null) : query.eq(columna, valor);
        }

        // Rangos opcionales: [{ columna: 'fecha_compra', operador: 'gte', valor: '...' }]
        for (const rango of rangos || [])
        {
            if (rango && rango.columna && rango.valor !== undefined && rango.valor !== null)
            {
                query = query[rango.operador](rango.columna, rango.valor);
            }
        }

        // Orden
        if (orden) 
        {
            query = query.order(orden.columna, {
                ascending: orden.ascendente ?? true,
                nullsFirst: orden.nullsFirst ?? false
            });
        }

        // Límite
        if (limite) 
        {
            query = query.limit(limite);
        }

        return await query;
    }


    //-----------------------------------//
    // Función #4: Buscar (ilike)
    //-----------------------------------//
    async buscar(tabla, columna, termino, limite = 50)
    {
        return await this.db
            .from(tabla)
            .select("*")
            .ilike(columna, `%${termino}%`)
            .order("fecha_creacion", { ascending: false })
            .limit(limite);
    }

    //-----------------------------------//
    // Función #5: Buscar en varias columnas
    // columnasSelect: lista de columnas a devolver
    // (permite embeddings como "*, detalles_cliente(*)")
    //-----------------------------------//
    async buscarenVarias(tabla, columnas, termino, limite = 50, columnasSelect = "*")
    {
        const texto = String(termino ?? "").trim();

        if (!texto)
        {
            return { data: [], error: null };
        }

        //Escapar caracteres reservados de PostgREST y comodines del like
        const patron = texto
            .replace(/\\/g, '\\\\')
            .replace(/%/g, '\\%')
            .replace(/,/g, '\\,')
            .replace(/\(/g, '\\(')
            .replace(/\)/g, '\\)');

        const expresion = columnas
            .map((columna) => `${columna}.ilike.%${patron}%`)
            .join(',');

        return await this.db
            .from(tabla)
            .select(columnasSelect)
            .or(expresion)
            .order("fecha_creacion", { ascending: false })
            .limit(limite);
    }


    //-----------------------------------//
    // Función #6: Eliminado logico
    //-----------------------------------//
    async eliminarLogico(tabla, columnaId, id, eliminado_por)
    {
        return await this.db
            .from(tabla)
            .update({
                fecha_eliminacion: new Date().toISOString(),
                eliminado_por: eliminado_por
            })
            .eq(columnaId, id)
            .select();
    }


    //-----------------------------------//
    // Función #7: Contar
    //-----------------------------------//
    async contar(tabla, filtros = {})
    {
        let query = this.db.from(tabla).select("*", { count: 'exact', head: true });

        for (const [columna, valor] of Object.entries(filtros)) 
        {
            query = query.eq(columna, valor);
        }

        return await query;
    }

    //-----------------------------------//
    // Función #8: Insertar varios registros
    //-----------------------------------//
    async insertarVarios(tabla, datos)
    {
        return await this.db
            .from(tabla)
            .insert(datos)
            .select();
    }

    //-----------------------------------//
    // Función #9: Consultar un solo registro
    //-----------------------------------//
    async consultarUno(tabla, filtros = {}, columnas = "*")
    {
        const { data, error } = await this.consultar(tabla, filtros, null, 1, columnas);

        if (error || !data || data.length === 0)
        {
            return { data: null, error };
        }

        return { data: data[0], error: null };
    }

    //-----------------------------------//
    // Función #10: Actualizar por filtros
    //-----------------------------------//
    async actualizarVarios(tabla, filtros, datos)
    {
        let query = this.db.from(tabla).update(datos);

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            query = query.eq(columna, valor);
        }

        return await query.select();
    }

    //-----------------------------------//
    // Función #11: Eliminado lógico por filtros
    //-----------------------------------//
    async eliminarLogicoVarios(tabla, filtros, eliminado_por)
    {
        return await this.actualizarVarios(tabla, filtros, {
            fecha_eliminacion: new Date().toISOString(),
            eliminado_por: eliminado_por
        });
    }

    //-----------------------------------//
    // Función #12: Llamar función RPC
    //-----------------------------------//
    async rpc(nombre, parametros = {})
    {
        return await this.db.rpc(nombre, parametros);
    }

    //-----------------------------------//
    // Función #13: Subir archivo a Storage
    //-----------------------------------//
    async subirArchivo(bucket, ruta, archivo, opciones = {})
    {
        const { data, error } = await this.db.storage
            .from(bucket)
            .upload(ruta, archivo, {
                upsert: true,
                ...opciones
            });

        return { data, error };
    }

    //-----------------------------------//
    // Función #14: Obtener URL pública
    //-----------------------------------//
    obtenerUrlPublica(bucket, ruta)
    {
        const { data } = this.db.storage
            .from(bucket)
            .getPublicUrl(ruta);

        return data?.publicUrl || null;
    }

    //-----------------------------------//
    // Función #15: Eliminar archivo de Storage
    //-----------------------------------//
    async eliminarArchivo(bucket, rutas)
    {
        const { data, error } = await this.db.storage
            .from(bucket)
            .remove(Array.isArray(rutas) ? rutas : [rutas]);

        return { data, error };
    }
}