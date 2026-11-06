//-----------------------------//
//CONTROLADOR TOKENS
//-----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Token } from "../models/Model_tokens.js";

export const Controller_tokens =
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

            const requerido = permisoRequerido("tokens", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Token(env, metadata.access_token ?? null);
            const usuarioId = metadata.usuario?.id_usuario ?? null;

            switch (action)
            {
                case "crear":
                case "insertar":
                {
                    const idUsuario = entrada.id_usuario || usuarioId;
                    const horas = Number(entrada.horas || 24);

                    if (!idUsuario)
                    {
                        throw new ValidationError("El campo id_usuario es obligatorio");
                    }

                    const codigo = typeof entrada.token === "string" && entrada.token
                        ? entrada.token
                        : modelo.generarCodigo(Number(entrada.longitud || 6));

                    const id = await modelo.insertar({
                        id_usuario: idUsuario,
                        token: codigo,
                        expira: new Date(Date.now() + horas * 3600 * 1000).toISOString()
                    });

                    if (!id)
                    {
                        throw new ValidationError("Error al crear el token");
                    }

                    return ok(201, "Token creado correctamente", {
                        id_token: id,
                        token: codigo,
                        expira: new Date(Date.now() + horas * 3600 * 1000).toISOString()
                    });
                }

                case "consultar":
                case "verificar":
                {
                    if (!entrada.token)
                    {
                        throw new ValidationError("El campo token es obligatorio");
                    }

                    const token = await modelo.consultar(entrada.token, entrada.id_usuario || null);

                    if (!token)
                    {
                        throw new ValidationError("Token no encontrado");
                    }

                    const vigente = new Date(token.expira).getTime() > Date.now() && !token.usado;

                    return ok(200, vigente ? "Token vigente" : "Token invalido o expirado", {
                        ...token,
                        vigente
                    });
                }

                case "marcarUsado":
                {
                    const id = entrada.id_token || entrada.id;

                    if (!id)
                    {
                        throw new ValidationError("El campo id_token es obligatorio");
                    }

                    const resultado = await modelo.marcarUsado(id);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al marcar el token como usado");
                    }

                    return ok(200, "Token marcado como usado");
                }

                case "eliminar":
                {
                    const id = entrada.id_token || entrada.id;

                    if (!id)
                    {
                        throw new ValidationError("El campo id_token es obligatorio");
                    }

                    const resultado = await modelo.eliminar(id);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al eliminar el token");
                    }

                    return ok(200, "Token eliminado correctamente");
                }

                case "obtener":
                default:
                {
                    const filtros = {};

                    if (entrada.id_usuario)
                    {
                        filtros.id_usuario = entrada.id_usuario;
                    }

                    const data = await modelo.obtener(filtros);

                    return ok(200, "Consulta realizada", data);
                }
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};