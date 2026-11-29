//---------------------------------
// MODEL MODULOS
//---------------------------------
// Equivalente a ModelcontrollModule.php de casacloset
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Modulo
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Obtener modulos
    //------------------------------
    async obtener(filtros = {})
    {
        const { data, error } = await this.db.consultar('modulos', filtros, { columna: 'fecha_creacion', ascendente: true }, null, '*');

        if (error)
        {
            return [];
        }

        return (data || []).filter(modulo => !modulo.fecha_eliminacion);
    }

    //------------------------------
    // Funcion #2: Insertar modulo
    //------------------------------
    async insertar(data)
    {
        const { data: resultado, error } = await this.db.insertar('modulos', data);

        if (error)
        {
            return false;
        }

        if (!resultado || resultado.length === 0)
        {
            return false;
        }

        return resultado[0].id_modulo;
    }

    //------------------------------
    // Funcion #3: Actualizar modulo
    //------------------------------
    async actualizar(data)
    {
        const { data: resultado, error } = await this.db.actualizar('modulos', 'id_modulo', data.id_modulo, data);

        if (error)
        {
            return false;
        }

        return resultado && resultado.length > 0 ? resultado[0].id_modulo : false;
    }

    //------------------------------
    // Funcion #4: Verificar clave unica
    //------------------------------
    async verificar(clave, idExcluir = null)
    {
        const filtros = { clave };

        if (idExcluir)
        {
            filtros.id_modulo = idExcluir;
        }

        const filtroId = {};
        for (const [col, val] of Object.entries(filtros))
        {
            filtroId[col] = val;
        }

        const { data, error } = await this.db.consultar('modulos', filtroId, null, 1, 'id_modulo, clave');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        //Si hay id a excluir, solo hay repeticion si existe otro con la misma clave
        if (idExcluir && data[0].id_modulo === idExcluir)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Funcion #5: Eliminado logico
    //------------------------------
    async eliminar(id_modulo, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('modulos', 'id_modulo', id_modulo, eliminado_por);

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #6: Buscar modulos
    //------------------------------
    async buscar(termino)
    {
        return await this.db.buscarenVarias('modulos', ['nombre_modulo', 'descripcion_modulo', 'clave'], termino);
    }
}