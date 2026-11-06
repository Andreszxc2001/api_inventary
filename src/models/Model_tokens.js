//---------------------------------
// MODEL TOKENS
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Token
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Generar codigo unico
    //------------------------------
    generarCodigo(longitud = 6)
    {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789';
        const bytes = new Uint8Array(longitud);
        crypto.getRandomValues(bytes);
        let codigo = '';

        for (let i = 0; i < longitud; i++)
        {
            codigo += chars[bytes[i] % chars.length];
        }

        return codigo;
    }

    //------------------------------
    // Funcion #2: Insertar token
    //------------------------------
    async insertar(data)
    {
        const { data: resultado, error } = await this.db.insertar('tokens', data);

        if (error)
        {
            return false;
        }

        if (!resultado || resultado.length === 0)
        {
            return false;
        }

        return resultado[0].id_token;
    }

    //------------------------------
    // Funcion #3: Consultar token
    //------------------------------
    async consultar(token, id_usuario = null)
    {
        const filtros = { token };

        if (id_usuario)
        {
            filtros.id_usuario = id_usuario;
        }

        const { data, error } = await this.db.consultar('tokens', filtros, null, 1, '*');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Funcion #4: Marcar como usado
    //------------------------------
    async marcarUsado(id_token)
    {
        const { data, error } = await this.db.actualizar('tokens', 'id_token', id_token, { usado: true });

        if (error)
        {
            return false;
        }

        return data && data.length > 0;
    }

    //------------------------------
    // Funcion #5: Obtener tokens de un usuario
    //------------------------------
    async obtener(filtros = {})
    {
        return await this.db.consultar('tokens', filtros, { columna: 'creado_en', ascendente: false }, null, '*');
    }

    //------------------------------
    // Funcion #6: Eliminar token
    //------------------------------
    async eliminar(id_token)
    {
        const { error } = await this.db.db
            .from('tokens')
            .delete()
            .eq('id_token', id_token);

        return !error;
    }
}