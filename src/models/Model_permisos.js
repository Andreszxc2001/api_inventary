//---------------------------------
// MODEL PERMISOS
//---------------------------------
// Equivalente a ModelcontrollPermiss.php de casacloset
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Permiso
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Obtener permisos
    //------------------------------
    async obtener(filtros = {})
    {
        const { data, error } = await this.db.consultar('permisos', filtros, { columna: 'fecha_creacion', ascendente: true }, null, '*');

        if (error)
        {
            return [];
        }

        return (data || []).filter(permiso => !permiso.fecha_eliminacion);
    }

    //------------------------------
    // Funcion #2: Insertar permiso
    //------------------------------
    async insertar(data)
    {
        const { data: resultado, error } = await this.db.insertar('permisos', data);

        if (error)
        {
            return false;
        }

        if (!resultado || resultado.length === 0)
        {
            return false;
        }

        return resultado[0].id_permiso;
    }

    //------------------------------
    // Funcion #3: Actualizar permiso
    //------------------------------
    async actualizar(data)
    {
        const { data: resultado, error } = await this.db.actualizar('permisos', 'id_permiso', data.id_permiso, data);

        if (error)
        {
            return false;
        }

        return resultado && resultado.length > 0 ? resultado[0].id_permiso : false;
    }

    //------------------------------
    // Funcion #4: Verificar clave unica
    //------------------------------
    async verificar(clave, idExcluir = null)
    {
        const { data, error } = await this.db.consultar('permisos', { clave }, null, 1, 'id_permiso, clave');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && data[0].id_permiso === idExcluir)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Funcion #5: Eliminado logico
    //------------------------------
    async eliminar(id_permiso, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('permisos', 'id_permiso', id_permiso, eliminado_por);

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #6: Buscar permisos
    //------------------------------
    async buscar(termino)
    {
        return await this.db.buscarenVarias('permisos', ['nombre_permiso', 'descripcion_permiso', 'clave'], termino);
    }
}