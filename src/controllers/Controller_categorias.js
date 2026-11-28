//----------------------------//
// CONTROLADOR CATEGORIAS
//----------------------------//
// CRUD de `categorias` con validacion de
// tipo y de nombre repetido por tipo.
//----------------------------//
import { leerBody, leerQuery, errorHandler } from "../functions/http.js";
import { ValidationError } from "../config/config/errors.js";
import { crearControlador } from "./base.js";
import { Categoria } from "../models/Model_categorias.js";
import { obtenerActor } from "../functions/entrada.js";

const TIPOS = ["ARTICULO", "PRODUCTO", "AMBOS"];

const controladorBase = crearControlador({
    entidad: "categorias",
    Modelo: Categoria,
    idCampo: "id_categoria",
    nombreSingular: "categoria",
    camposInsertar: ["nombre", "tipo", "descripcion", "estado"],
    camposActualizar: ["nombre", "tipo", "descripcion", "estado"],
    obligatorios: ["nombre", "tipo"],
    conClave: false,
    filtrosObtener: ["tipo", "estado"]
});

export const Controller_categorias =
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

            const esGestion = ["crear", "insertar", "editar", "actualizar"].includes(action);

            if (esGestion && entrada.tipo !== undefined)
            {
                const tipo = String(entrada.tipo).trim().toUpperCase();

                if (!TIPOS.includes(tipo))
                {
                    throw new ValidationError(`El tipo debe ser uno de: ${TIPOS.join(", ")}`);
                }

                entrada.tipo = tipo;
            }

            if (esGestion && entrada.nombre !== undefined && entrada.tipo !== undefined)
            {
                const actorId = obtenerActor(metadata);
                const modelo = new Categoria(env, metadata.access_token ?? null);
                const existente = await modelo.verificar(
                    String(entrada.nombre).trim(),
                    entrada.tipo,
                    action === "editar" || action === "actualizar" ? entrada.id_categoria : null
                );

                if (existente)
                {
                    throw new ValidationError("Ya existe una categoria con ese nombre y tipo");
                }

                if (!actorId)
                {
                    throw new ValidationError("No se pudo identificar al usuario autenticado");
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
