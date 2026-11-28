//---------------------------------
// MODEL UNIDADES DE MEDIDA
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Unidad
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    async insertar(datos)
    {
        const { data, error } = await this.db.insertar("unidades_medida", datos);

        if (error)
        {
            console.error("[Model Unidades] Error al insertar:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_unidad : false;
    }

    async obtener(filtros = {})
    {
        const limpios = {};

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            if (valor !== undefined && valor !== null && String(valor).trim() !== "")
            {
                limpios[columna] = valor;
            }
        }

        const { data, error } = await this.db.consultar(
            "unidades_medida",
            limpios,
            { columna: "nombre", ascendente: true },
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    async obtenerPorId(id_unidad)
    {
        const { data, error } = await this.db.consultar("unidades_medida", { id_unidad }, null, 1, "*");

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return data[0];
    }

    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar(
            "unidades_medida",
            "id_unidad",
            datos.id_unidad,
            datos
        );

        if (error)
        {
            return false;
        }

        return data && data.length > 0 ? data[0].id_unidad : false;
    }

    async eliminar(id_unidad, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            "unidades_medida",
            "id_unidad",
            id_unidad,
            eliminado_por
        );

        if (error || !data || data.length === 0)
        {
            return false;
        }

        return true;
    }

    async buscar(termino)
    {
        const { data, error } = await this.db.buscarenVarias(
            "unidades_medida",
            ["nombre", "abreviatura"],
            termino,
            50,
            "*"
        );

        if (error)
        {
            return [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    async verificar(abreviatura, idExcluir = null)
    {
        const { data, error } = await this.db.consultar(
            "unidades_medida",
            { abreviatura },
            null,
            1,
            "id_unidad"
        );

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && String(data[0].id_unidad) === String(idExcluir))
        {
            return null;
        }

        return data[0];
    }
}
