//---------------------------------
// MODEL ROLES
//---------------------------------
// Equivalente a Modelcotrollcargo.php de casacloset
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Rol
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Obtener roles
    //------------------------------
    async obtener(filtros = {})
    {
        const { data, error } = await this.db.consultar('roles', filtros, { columna: 'fecha_creacion', ascendente: true }, null, '*');

        if (error)
        {
            return [];
        }

        return (data || []).filter(rol => !rol.fecha_eliminacion);
    }

    //------------------------------
    // Funcion #2: Obtener por id
    //------------------------------
    async obtenerPorId(id_rol)
    {
        const { data, error } = await this.db.consultar('roles', { id_rol }, null, 1, '*');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Funcion #3: Insertar rol
    //------------------------------
    async insertar(data)
    {
        const { data: resultado, error } = await this.db.insertar('roles', data);

        if (error)
        {
            return false;
        }

        if (!resultado || resultado.length === 0)
        {
            return false;
        }

        return resultado[0].id_rol;
    }

    //------------------------------
    // Funcion #4: Actualizar rol
    //------------------------------
    async actualizar(data)
    {
        const { data: resultado, error } = await this.db.actualizar('roles', 'id_rol', data.id_rol, data);

        if (error)
        {
            return false;
        }

        return resultado && resultado.length > 0 ? resultado[0].id_rol : false;
    }

    //------------------------------
    // Funcion #5: Eliminado logico
    //------------------------------
    async eliminar(id_rol, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('roles', 'id_rol', id_rol, eliminado_por);

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #6: Buscar roles
    //------------------------------
    async buscar(termino)
    {
        return await this.db.buscarenVarias('roles', ['nombre_rol', 'descripcion'], termino);
    }
}