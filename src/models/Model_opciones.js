//---------------------------------
// MODEL OPCIONES
//---------------------------------
// Equivalente a ModelcontrollOption.php de casacloset
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Opcion
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Obtener opciones
    //------------------------------
    async obtener(filtros = {})
    {
        const { data, error } = await this.db.consultar('opciones', filtros, { columna: 'fecha_creacion', ascendente: true }, null, '*');

        if (error)
        {
            return [];
        }

        return (data || []).filter(opcion => !opcion.fecha_eliminacion);
    }

    //------------------------------
    // Funcion #2: Insertar opcion
    //------------------------------
    async insertar(data)
    {
        const { data: resultado, error } = await this.db.insertar('opciones', data);

        if (error)
        {
            return false;
        }

        if (!resultado || resultado.length === 0)
        {
            return false;
        }

        return resultado[0].id_opcion;
    }

    //------------------------------
    // Funcion #3: Actualizar opcion
    //------------------------------
    async actualizar(data)
    {
        const { data: resultado, error } = await this.db.actualizar('opciones', 'id_opcion', data.id_opcion, data);

        if (error)
        {
            return false;
        }

        return resultado && resultado.length > 0 ? resultado[0].id_opcion : false;
    }

    //------------------------------
    // Funcion #4: Verificar clave unica
    //------------------------------
    async verificar(clave, idExcluir = null)
    {
        const filtros = { clave };

        const { data, error } = await this.db.consultar('opciones', filtros, null, 1, 'id_opcion, clave, id_modulo');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && data[0].id_opcion === idExcluir)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Funcion #5: Eliminado logico
    //------------------------------
    async eliminar(id_opcion, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('opciones', 'id_opcion', id_opcion, eliminado_por);

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #6: Buscar opciones
    //------------------------------
    async buscar(termino)
    {
        return await this.db.buscarenVarias('opciones', ['nombre_opcion', 'descripcion_opcion', 'clave'], termino);
    }
}