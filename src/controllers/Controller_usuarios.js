//-----------------------------//
//CONTROLADOR USUARIOS
//-----------------------------//
// Equivalente a controllerUser.php de casacloset
// MODELO HIBRIDO:
//  - email + password -> SUPABASE AUTH (auth.users)
//  - datos de perfil  -> tabla public.usuarios (via auth_id)
// La tabla usuarios NO guarda contrasena.
//-----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { createAuth } from "../auth/auth.js";
import { Usuario } from "../models/Model_usuarios.js";

export const Controller_usuarios =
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

            //Guard de permiso por clave
            const requerido = permisoRequerido("usuarios", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Usuario(env, metadata.access_token ?? null);
            const auth = createAuth(env);
            const actorId = metadata.usuario?.id_usuario ?? metadata.auth_user?.id ?? null;

            switch (action)
            {
                case "crear":
                case "insertar":
                {
                    const datos = limpiarUsuario(entrada);
                    validarObligatorios(datos, ["nombre", "email", "id_rol"]);

                    datos.id_rol = idValido(datos.id_rol);

                    if (!datos.id_rol)
                    {
                        throw new ValidationError("El campo id_rol debe ser un entero positivo");
                    }

                    if (!entrada.password)
                    {
                        throw new ValidationError("El campo password es obligatorio");
                    }

                    const existe = await modelo.consultarPorEmail(datos.email);

                    if (existe)
                    {
                        throw new ValidationError("Ya existe un usuario con ese email");
                    }

                    //Paso 1: crear el login en Supabase Auth (email + password)
                    const creadoAuth = await auth.crear_usuario_auth(datos.email, entrada.password);

                    if (!creadoAuth.success)
                    {
                        throw new ValidationError(creadoAuth.message || "Error al crear el usuario en Supabase Auth");
                    }

                    if (!creadoAuth.auth_id)
                    {
                        throw new ValidationError("Supabase Auth no devolvio el id del usuario");
                    }

                    //Paso 2: guardar solo los datos de perfil en la tabla
                    datos.auth_id = creadoAuth.auth_id;
                    datos.estado_verificacion = datos.estado_verificacion || "VERIFICADO";
                    datos.creado_por = actorId;

                    const id = await modelo.insertar(datos);

                    if (!id)
                    {
                        //Si falla la tabla, revertir el auth creado para no dejarlo huerfano
                        const revertido = await auth.eliminar_usuario_auth(creadoAuth.auth_id);

                        if (!revertido.success)
                        {
                            throw new ValidationError("Error al crear el perfil; el acceso en Auth quedo activo");
                        }

                        throw new ValidationError("Error al crear el perfil del usuario; se reverto el acceso en Auth");
                    }

                    return ok(201, "Usuario creado correctamente", {
                        id_usuario: id,
                        auth_id: creadoAuth.auth_id
                    });
                }

                case "editar":
                case "actualizar":
                {
                    const datos = limpiarUsuario(entrada);
                    validarObligatorios(datos, ["id_usuario"]);

                    if (datos.email)
                    {
                        const existente = await modelo.consultarPorEmail(datos.email);

                        if (existente && String(existente.id_usuario) !== String(datos.id_usuario))
                        {
                            throw new ValidationError("Ya existe un usuario con ese email");
                        }
                    }

                    //La edicion solo toca el perfil en public.usuarios.
                    //Auth NO se modifica aqui: email/password se gestionan aparte.
                    delete datos.password;

                    //Paso 2: actualizar datos de perfil
                    datos.actualizado_por = actorId;

                    //RBAC ya se valido arriba: el perfil editado puede ser de otro
                    //usuario, por lo que la escritura usa service key y no el JWT.
                    const modeloAdmin = new Usuario(env, null, true);
                    const id = await modeloAdmin.actualizar(datos);

                    if (!id)
                    {
                        throw new ValidationError("Error al actualizar el usuario");
                    }

                    return ok(200, "Usuario actualizado correctamente", { id_usuario: id });
                }

                case "eliminar":
                {
                    const id = entrada.id_usuario || entrada.id;

                    if (!id)
                    {
                        throw new ValidationError("El campo id_usuario es obligatorio");
                    }

                    //El borrado de la tabla es logico; Auth tambien debe dejar de aceptar login
                    const actual = await modelo.consultar(id);

                    if (actual?.auth_id)
                    {
                        const baneado = await auth.actualizar_usuario_auth(actual.auth_id, { estado: "Inactivo" });

                        if (!baneado.success)
                        {
                            throw new ValidationError(baneado.message || "No se pudo desactivar el acceso en Auth");
                        }
                    }

                    const resultado = await modelo.eliminar(id, actorId);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al eliminar el usuario");
                    }

                    return ok(200, "Usuario eliminado correctamente");
                }

                case "buscar":
                {
                    const termino = entrada.termino || entrada.search || "";

                    if (!termino)
                    {
                        throw new ValidationError("El campo termino es obligatorio");
                    }

                    const data = await modelo.buscar(termino);

                    return ok(200, "Busqueda realizada", data);
                }

                case "obtener":
                case "listar":
                default:
                {
                    const data = await modelo.obtener();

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


//------------------------------------//
//Campos permitidos del usuario (perfil)
//------------------------------------//
const CAMPOS_USUARIO = [
    "id_usuario",
    "id_rol",
    "nombre",
    "apellido",
    "tipo_documento",
    "n_documento",
    "n_telefono",
    "whatsapp",
    "email",
    "estado",
    "estado_verificacion"
];

function limpiarUsuario(body)
{
    const datos = {};

    for (const campo of CAMPOS_USUARIO)
    {
        if (body[campo] !== undefined)
        {
            datos[campo] = typeof body[campo] === "string" ? body[campo].trim() : body[campo];
        }
    }

    return datos;
}

function idValido(valor)
{
    if (valor === undefined || valor === null || valor === "")
    {
        return null;
    }

    const texto = String(valor).trim();

    if (!/^\d+$/.test(texto))
    {
        return null;
    }

    const numero = Number(texto);
    return numero > 0 ? numero : null;
}

function validarObligatorios(datos, campos)
{
    for (const campo of campos)
    {
        const valor = datos[campo];

        if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === ""))
        {
            throw new ValidationError(`El campo ${campo} es obligatorio`);
        }
    }
}