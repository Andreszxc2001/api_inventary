//----------------------------//
// CONTROLADOR MOVIMIENTOS DE INVENTARIO
//----------------------------//
// Consulta global del historial de movimientos.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { Articulo } from "../models/Model_articulos.js";

export const Controller_movimientos =
{
    async process(request, env, context, metadata)
    {
        try
        {
            const method = request.method.toUpperCase();
            const body = method === "GET" ? {} : await leerBody(request);
            const query = leerQuery(request);
            const entrada = { ...body, ...query };
            const action = entrada.action || "obtener";

            const requerido = permisoRequerido("movimientos", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const filtros = {};

            for (const campo of [
                "id_articulo",
                "id_producto",
                "id_lote",
                "tipo_movimiento",
                "referencia_tipo",
                "referencia_id"
            ])
            {
                if (entrada[campo] !== undefined && entrada[campo] !== "")
                {
                    filtros[campo] = entrada[campo];
                }
            }

            const modelo = new Articulo(env, metadata.access_token ?? null);
            const data = await modelo.obtenerMovimientos(filtros);

            return ok(200, "Consulta realizada", data);
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};
