//----------------------------//
// CONTROLADOR UNIDADES DE MEDIDA
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from '../functions/http.js';
import { exigirPermiso } from '../functions/rbac.js';
import { permisoRequerido } from '../config/config/permissions.js';
import { ValidationError } from '../config/config/errors.js';
import { crearControlador } from './base.js';
import { Unidad } from '../models/Model_unidades.js';
import { Unidades } from '../Services/unidades.js';

const TIPOS = ["PESO", "VOLUMEN", "UNIDAD", "LONGITUD"];

const controladorBase = crearControlador({
    entidad: "unidades",
    Modelo: Unidad,
    idCampo: "id_unidad",
    nombreSingular: "unidad",
    camposInsertar: ["nombre", "abreviatura", "tipo", "unidad_base_id", "factor_a_base", "estado"],
    camposActualizar: ["nombre", "abreviatura", "tipo", "unidad_base_id", "factor_a_base", "estado"],
    obligatorios: ["nombre", "abreviatura", "tipo"],
    conClave: true,
    campoClave: "abreviatura",
    filtrosObtener: ["tipo", "estado"]
});

export const Controller_unidades =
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

            if (action === 'convertir')
            {
                const requerido = permisoRequerido('unidades', 'convertir');
                exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

                const servicio = new Unidades(env, metadata.access_token ?? null);
                const resultado = await servicio.convertir(
                    entrada.cantidad,
                    entrada.id_origen ?? entrada.id_unidad_origen,
                    entrada.id_destino ?? entrada.id_unidad_destino
                );

                return ok(200, 'Conversión realizada', { ...resultado });
            }

            if (["crear", "insertar", "editar", "actualizar"].includes(action))
            {
                if (entrada.tipo !== undefined)
                {
                    const tipo = String(entrada.tipo).trim().toUpperCase();

                    if (!TIPOS.includes(tipo))
                    {
                        throw new ValidationError(`El tipo debe ser uno de: ${TIPOS.join(", ")}`);
                    }

                    entrada.tipo = tipo;
                }

                if (entrada.factor_a_base !== undefined && !(Number(entrada.factor_a_base) > 0))
                {
                    throw new ValidationError("El factor_a_base debe ser mayor que cero");
                }

                if (entrada.abreviatura !== undefined)
                {
                    entrada.abreviatura = String(entrada.abreviatura).trim();
                }
            }

            return await controladorBase.process(requestConEntrada(request, entrada), env, context, metadata);
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};

function requestConEntrada(request, entrada)
{
    return {
        method: request.method,
        url: request.url,
        headers: request.headers,
        json: async () => entrada
    };
}
