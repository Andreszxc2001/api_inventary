//---------------------------------
// MODEL ACCESOS (matriz de permisos)
//---------------------------------
// Catalogo unico + matriz rol/modulo/opcion/permiso.
// Las escrituras van por RPC: transaccion, borrado logico y
// validacion RBAC dentro de Supabase. Consultas con JWT (RLS).
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

export class Accesos
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Catalogo + asignaciones activas
    //------------------------------
    async catalogo()
    {
        const activos = { fecha_eliminacion: null };

        const [roles, modulos, opciones, permisos, rpmos] = await Promise.all([
            this.db.consultar('roles', activos, { columna: 'nombre_rol', ascendente: true }),
            this.db.consultar('modulos', activos, { columna: 'nombre_modulo', ascendente: true }),
            this.db.consultar('opciones', activos, { columna: 'nombre_opcion', ascendente: true }),
            this.db.consultar('permisos', activos, { columna: 'id_permiso', ascendente: true }),
            this.db.consultar('rpmos', activos)
        ]);

        for (const respuesta of [roles, modulos, opciones, permisos, rpmos])
        {
            if (respuesta.error)
            {
                throw new Error('No se pudo cargar el catalogo de accesos');
            }
        }

        return {
            roles: roles.data || [],
            modulos: modulos.data || [],
            opciones: opciones.data || [],
            permisos: permisos.data || [],
            rpmos: rpmos.data || []
        };
    }

    //------------------------------
    // Funcion #2: Reemplazar matriz de un rol (RPC atomica)
    //------------------------------
    async guardarMatriz(id_rol, asignaciones, actorId)
    {
        const { data, error } = await this.db.rpc('reemplazar_permisos_rol', {
            p_id_rol: id_rol,
            p_asignaciones: asignaciones,
            p_actor: actorId ?? null
        });

        if (error)
        {
            throw new Error('No se pudo guardar la matriz de permisos');
        }

        return data;
    }

    //------------------------------
    // Funcion #3: Volcar el JSON al catalogo de Supabase
    //------------------------------
    async sincronizar(catalogo, actorId)
    {
        const { data, error } = await this.db.rpc('sincronizar_catalogo_permisos', {
            p_catalogo: catalogo,
            p_actor: actorId ?? null
        });

        if (error)
        {
            const mensaje = String(error.message || '');
            const codigo = String(error.code || '');

            if (mensaje.includes('INV_SIN_PERMISO'))
            {
                throw new ValidationError('Tu rol no tiene permiso para sincronizar el catalogo');
            }

            if (codigo === 'PGRST202' || mensaje.includes('sincronizar_catalogo_permisos'))
            {
                throw new ValidationError('La RPC de sincronizacion no existe en Supabase: ejecuta la migracion 022');
            }

            throw new Error('No se pudo sincronizar el catalogo de permisos');
        }

        return data;
    }
}
