//---------------------------------
// MODEL CATEGORIAS
//---------------------------------
import { Supabase } from "../Services/supabase.js";

export class Categoria
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    async insertar(datos)
    {
        const { data, error } = await this.db.insertar("categorias", datos);

        if (error)
        {
            console.error("[Model Categorias] Error al insertar:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_categoria : false;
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
            "categorias",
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

    async obtenerPorId(id_categoria)
    {
        const { data, error } = await this.db.consultar("categorias", { id_categoria }, null, 1, "*");

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return data[0];
    }

    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar(
            "categorias",
            "id_categoria",
            datos.id_categoria,
            datos
        );

        if (error)
        {
            return false;
        }

        return data && data.length > 0 ? data[0].id_categoria : false;
    }

    async eliminar(id_categoria, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            "categorias",
            "id_categoria",
            id_categoria,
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
            "categorias",
            ["nombre", "descripcion"],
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

    async verificar(nombre, tipo, idExcluir = null)
    {
        const { data, error } = await this.db.consultar(
            "categorias",
            { nombre, tipo },
            null,
            null,
            "id_categoria, nombre, tipo"
        );

        if (error || !data || data.length === 0)
        {
            return null;
        }

        const repetida = data.find((fila) => String(fila.id_categoria) !== String(idExcluir));

        return repetida || null;
    }
}
