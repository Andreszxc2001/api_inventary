//----------------------------//
// CONTROLADOR MOVIMIENTOS DE INVENTARIO
//----------------------------//
// Kardex global con saldo acumulado, costo
// total y referencia de cada movimiento.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from '../functions/http.js';
import { exigirPermiso } from '../functions/rbac.js';
import { permisoRequerido } from '../config/config/permissions.js';
import { Articulo } from '../models/Model_articulos.js';

export const Controller_movimientos =
{
    async process(request, env, context, metadata)
    {
        try
        {
            const method = request.method.toUpperCase();
            const body = method === 'GET' ? {} : await leerBody(request);
            const query = leerQuery(request);
            const entrada = { ...body, ...query };
            const action = entrada.action || 'obtener';

            const requerido = permisoRequerido('movimientos', action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const filtros = {};

            for (const campo of ['id_articulo', 'id_producto', 'id_lote', 'referencia_tipo', 'referencia_id'])
            {
                if (entrada[campo] !== undefined && entrada[campo] !== '')
                {
                    filtros[campo] = entrada[campo];
                }
            }

            for (const campo of ['desde', 'hasta'])
            {
                if (entrada[campo] !== undefined && entrada[campo] !== '')
                {
                    filtros[campo] = entrada[campo];
                }
            }

            const tipo = entrada.tipo ?? entrada.tipo_movimiento;

            if (tipo !== undefined && tipo !== '')
            {
                filtros.tipo = tipo;
            }

            const modelo = new Articulo(env, metadata.access_token ?? null);
            const kardex = await modelo.obtenerKardex(filtros);

            //Se conserva `data` como lista para no romper clientes existentes;
            //el saldo inicial viaja ademas en el cuerpo de la respuesta.
            return ok(200, 'Consulta realizada', kardex.movimientos, {
                saldo_inicial: kardex.saldo_inicial,
                movimientos: kardex.movimientos,
                kardex
            });
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};
