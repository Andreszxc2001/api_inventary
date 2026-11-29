//---------------------------------
// MODEL USUARIOS
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

export class Usuario
{
    constructor(env, token = null, usarServicio = false)
    {
        this.db = new Supabase(env, token, usarServicio);
    }

    //------------------------------
    // Funcion #1: Insertar
    //------------------------------
    async insertar(array)
    {
        try
        {
            const { data: insertar, error } = await this.db.insertar('usuarios', array);

            if (error)
            {
                return false;
            }

            if (!insertar || insertar.length === 0)
            {
                return false;
            }

            if (!insertar[0].id_usuario)
            {
                return false;
            }

            return insertar[0].id_usuario;
        }
        catch (err)
        {
            console.error('[Model Usuarios] Error al insertar:', err.message);
            return false;
        }
    }

    //------------------------------
    // Funcion #2: Obtener todos
    //------------------------------
    async obtener()
    {
        const { data, error } = await this.db.consultar('usuarios', {}, { columna: 'fecha_creacion', ascendente: true }, null, '*');

        if (error)
        {
            return [];
        }

        return (data || []).map(this.quitarContrasena);
    }

    //------------------------------
    // Funcion #3: Consultar por id
    //------------------------------
    async consultar(id_usuario)
    {
        const { data: resultado, error } = await this.db.consultar('usuarios', { id_usuario }, null, 1, '*');

        if (error || !resultado || resultado.length === 0)
        {
            return null;
        }

        return this.quitarContrasena(resultado[0]);
    }

    //------------------------------
    // Funcion #4: Consultar por auth_id (supabase)
    //------------------------------
    async consultarPorAuthId(auth_id)
    {
        const { data: resultado, error } = await this.db.consultar('usuarios', { auth_id }, null, 1, '*');

        if (error || !resultado || resultado.length === 0)
        {
            return null;
        }

        return this.quitarContrasena(resultado[0]);
    }

    //------------------------------
    // Funcion #5: Consultar por email
    //------------------------------
    async consultarPorEmail(email)
    {
        const { data: resultado, error } = await this.db.consultar(
            'usuarios', { email, fecha_eliminacion: null }, null, 1, '*'
        );

        if (error || !resultado || resultado.length === 0)
        {
            return null;
        }

        return resultado[0];
    }

    //------------------------------
    // Funcion #6: Actualizar
    //------------------------------
    async actualizar(array)
    {
        //id_usuario es GENERATED ALWAYS: va en el WHERE, nunca en el SET
        const { id_usuario, ...cuerpo } = array;
        const { error } = await this.db.actualizar('usuarios', 'id_usuario', id_usuario, cuerpo);

        if (error)
        {
            throw new ValidationError("Supabase rechazo la actualizacion: " + error.message);
        }

        //Con RLS, PostgREST puede devolver 0 filas en el .select() posterior
        //aunque el UPDATE si se aplico. Sin error, el id enviado es suficiente.
        return id_usuario;
    }

    //------------------------------
    // Funcion #7: Eliminado logico
    //------------------------------
    async eliminar(id_usuario, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('usuarios', 'id_usuario', id_usuario, eliminado_por);

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #8: Buscar usuarios
    //------------------------------
    async buscar(termino)
    {
        const { data, error } = await this.db.buscarenVarias(
            'usuarios',
            ['nombre', 'apellido', 'email', 'n_documento'],
            termino
        );

        if (error)
        {
            return [];
        }

        return (data || []).map(this.quitarContrasena);
    }

    //------------------------------
    // Helper: quitar contrasena del resultado
    //------------------------------
    quitarContrasena(fila)
    {
        if (!fila) 
        {
            return null;
        }

        const { contrasena, ...resto } = fila;
        return resto;
    }
}