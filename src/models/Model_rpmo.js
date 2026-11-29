//---------------------------------
// MODEL RPMO (Rol - Modulo - Opcion - Permiso)
//---------------------------------
// Equivalente a CARGO_MODULO_OPCION_PERMISO en casacloset
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

function interpretarErrorRpc(error, accion)
{
    const mensaje = String(error?.message || "");

    if (mensaje.includes("INV_SIN_PERMISO"))
    {
        throw new ValidationError("Tu rol no tiene permiso para " + accion);
    }

    if (mensaje.includes("INV_ROL_NO_EXISTE"))
    {
        throw new ValidationError("El rol indicado no existe");
    }

    throw new Error("No se pudo " + accion + " en la matriz de permisos");
}

export class Rpmo
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Consultar todos (con nombres)
    //------------------------------
    async consultar(filtros = {})
    {
        const { data, error } = await this.db.consultar(
            'rpmos', { ...filtros, fecha_eliminacion: null }, null, null, '*'
        );

        if (error || !data || data.length === 0)
        {
            return [];
        }

        const [roles, modulos, opciones, permisos] = await Promise.all([
            this.db.consultar('roles', {}, null, null, '*'),
            this.db.consultar('modulos', {}, null, null, '*'),
            this.db.consultar('opciones', {}, null, null, '*'),
            this.db.consultar('permisos', {}, null, null, '*')
        ]);

        const mapRoles    = new Map((roles.data || []).map(r => [r.id_rol, r]));
        const mapModulos  = new Map((modulos.data || []).map(m => [m.id_modulo, m]));
        const mapOpciones = new Map((opciones.data || []).map(o => [o.id_opcion, o]));
        const mapPermisos = new Map((permisos.data || []).map(p => [p.id_permiso, p]));

        return data.map(fila => ({
            ...fila,
            nombre_rol:      mapRoles.get(fila.id_rol)?.nombre_rol ?? null,
            nombre_modulo:   mapModulos.get(fila.id_modulo)?.nombre_modulo ?? null,
            clave_modulo:    mapModulos.get(fila.id_modulo)?.clave ?? null,
            nombre_opcion:   mapOpciones.get(fila.id_opcion)?.nombre_opcion ?? null,
            clave_opcion:    mapOpciones.get(fila.id_opcion)?.clave ?? null,
            nombre_permiso:  mapPermisos.get(fila.id_permiso)?.nombre_permiso ?? null,
            clave_permiso:   mapPermisos.get(fila.id_permiso)?.clave ?? null
        }));
    }

    //------------------------------
    // Funcion #2: Obtener asignaciones por rol
    //------------------------------
    async obtenerPorRol(id_rol)
    {
        return await this.consultar({ id_rol });
    }

    //------------------------------
    // Funcion #3: Asignar permisos a un rol (reemplaza)
    //------------------------------
    async asignarArol(id_rol, asignaciones, creado_por)
    {
        //Misma RPC que la matriz: transaccion + borrado logico
        const { error } = await this.db.rpc('reemplazar_permisos_rol', {
            p_id_rol: id_rol,
            p_asignaciones: asignaciones || [],
            p_actor: creado_por ?? null
        });

        if (error)
        {
            interpretarErrorRpc(error, "guardar la matriz");
        }

        return true;
    }

    //------------------------------
    // Funcion #4: Eliminar permisos de un rol
    //------------------------------
    async eliminarPermisosRol(id_rol, eliminado_por)
    {
        //Matriz vacia: la RPC desactiva todas las filas del rol.
        const { error } = await this.db.rpc('reemplazar_permisos_rol', {
            p_id_rol: id_rol,
            p_asignaciones: [],
            p_actor: eliminado_por ?? null
        });

        if (error)
        {
            interpretarErrorRpc(error, "revocar los permisos");
        }

        return true;
    }

    //------------------------------
    // Funcion #5: Eliminar una asignacion especifica
    //------------------------------
    async eliminarUno(fila, eliminado_por)
    {
        const { error } = await this.db.eliminarLogicoVarios('rpmos', {
            id_rol: fila.id_rol,
            id_modulo: fila.id_modulo,
            id_opcion: fila.id_opcion,
            id_permiso: fila.id_permiso
        }, eliminado_por);

        return !error;
    }
}