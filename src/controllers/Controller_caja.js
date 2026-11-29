//----------------------------//
// CONTROLADOR CAJA
//----------------------------//
// CRUD de cajas, apertura/cierre de turnos y
// movimientos de caja.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Caja } from "../models/Model_caja.js";
import { obtenerActor, limpiarCampos } from "../functions/entrada.js";

export const Controller_caja =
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
            const actorId = obtenerActor(metadata);

            const requerido = permisoRequerido("caja", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Caja(env, metadata.access_token ?? null);

            switch (action)
            {
                case "crear":
                case "insertar":
                    return await crearCaja(entrada, modelo, actorId);

                case "editar":
                case "actualizar":
                    return await editarCaja(entrada, modelo, actorId);

                case "eliminar":
                    return await eliminarCaja(entrada, modelo, actorId);

                case "buscar":
                    return await buscarCaja(entrada, modelo);

                case "turno_abrir":
                    return await abrirTurno(entrada, modelo, actorId);

                case "turno_cerrar":
                    return await cerrarTurno(entrada, modelo, actorId);

                case "turno_obtener":
                    return await obtenerTurno(entrada, modelo);

                case "turno_listar":
                    return await listarTurnos(entrada, modelo);

                case "movimiento_crear":
                case "movimiento_insertar":
                    return await crearMovimiento(entrada, modelo, actorId);

                case "movimiento_obtener":
                case "movimiento_listar":
                    return await listarMovimientos(entrada, modelo);

                case "resumen":
                    return await resumen(entrada, modelo);

                case "arqueo":
                    return await arqueo(entrada, modelo);

                case "reporte":
                    return await reporte(entrada, modelo);

                case "obtener":
                case "listar":
                default:
                    return await obtenerCaja(entrada, modelo);
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


function normalizarActiva(valor)
{
    if (typeof valor === "boolean") return valor;
    if (valor === undefined || valor === null || valor === "") return true;

    return valor === 1 || valor === "1" || String(valor).toLowerCase() === "true";
}


async function crearCaja(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const datos = limpiarCampos(entrada, ["nombre", "descripcion", "activa"]);

    if (!datos.nombre)
    {
        throw new ValidationError("El campo nombre es obligatorio");
    }

    datos.descripcion = datos.descripcion || null;
    datos.activa = normalizarActiva(datos.activa);
    datos.creado_por = actorId;

    const id = await modelo.insertar(datos);

    if (!id)
    {
        throw new ValidationError("Error al crear la caja");
    }

    return ok(201, "Caja creada correctamente", { id_caja: id });
}


async function editarCaja(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_caja)
    {
        throw new ValidationError("El campo id_caja es obligatorio");
    }

    const datos = limpiarCampos(entrada, ["id_caja", "nombre", "descripcion", "activa"]);

    if (Object.keys(datos).length <= 1)
    {
        throw new ValidationError("No hay campos para actualizar");
    }

    if (datos.descripcion !== undefined) datos.descripcion = datos.descripcion || null;
    if (datos.activa !== undefined) datos.activa = normalizarActiva(datos.activa);

    const id = await modelo.actualizar(datos);

    if (!id)
    {
        throw new ValidationError("Error al actualizar la caja");
    }

    return ok(200, "Caja actualizada correctamente", { id_caja: id });
}


async function eliminarCaja(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const id = entrada.id_caja || entrada.id;

    if (!id)
    {
        throw new ValidationError("El campo id_caja es obligatorio");
    }

    const eliminado = await modelo.eliminar(id, actorId);

    if (!eliminado)
    {
        throw new ValidationError("Error al eliminar la caja");
    }

    return ok(200, "Caja eliminada correctamente");
}


async function buscarCaja(entrada, modelo)
{
    const termino = entrada.termino || entrada.search || "";

    if (!termino)
    {
        throw new ValidationError("El campo termino es obligatorio");
    }

    const data = await modelo.buscar(termino);

    return ok(200, "Busqueda realizada", data);
}


async function obtenerCaja(entrada, modelo)
{
    if (entrada.id_caja)
    {
        const caja = await modelo.obtenerPorId(entrada.id_caja);

        if (!caja)
        {
            throw new ValidationError("La caja indicada no existe");
        }

        return ok(200, "Consulta realizada", caja);
    }

    const filtros = {};

    if (entrada.activa !== undefined && entrada.activa !== "")
    {
        filtros.activa = entrada.activa;
    }

    const data = await modelo.obtener(filtros);

    return ok(200, "Consulta realizada", data);
}


async function abrirTurno(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_caja)
    {
        throw new ValidationError("El campo id_caja es obligatorio");
    }

    const turno = await modelo.abrirTurno(entrada, actorId);

    return ok(201, "Turno abierto correctamente", turno);
}


async function cerrarTurno(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_turno)
    {
        throw new ValidationError("El campo id_turno es obligatorio");
    }

    const turno = await modelo.cerrarTurno(entrada, actorId);

    return ok(200, "Turno cerrado correctamente", turno);
}


async function obtenerTurno(entrada, modelo)
{
    if (!entrada.id_turno)
    {
        throw new ValidationError("El campo id_turno es obligatorio");
    }

    const turno = await modelo.obtenerTurnoConMovimientos(entrada.id_turno);

    if (!turno)
    {
        throw new ValidationError("El turno indicado no existe");
    }

    return ok(200, "Consulta realizada", turno);
}


async function listarTurnos(entrada, modelo)
{
    const filtros = {};

    for (const campo of ["id_caja", "estado", "id_usuario", "fecha_desde", "fecha_hasta"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtenerTurnos(filtros);

    return ok(200, "Consulta realizada", data);
}


async function crearMovimiento(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_turno)
    {
        throw new ValidationError("El campo id_turno es obligatorio");
    }

    const movimiento = await modelo.movimiento(entrada, actorId);

    return ok(201, "Movimiento de caja registrado correctamente", movimiento);
}


async function listarMovimientos(entrada, modelo)
{
    const filtros = {};

    for (const campo of ["id_turno", "id_venta", "tipo", "forma_pago"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtenerMovimientos(filtros);

    return ok(200, "Consulta realizada", data);
}


async function resumen(entrada, modelo)
{
    if (entrada.id_turno)
    {
        const turno = await modelo.obtenerTurnoConMovimientos(entrada.id_turno);

        if (!turno)
        {
            throw new ValidationError("El turno indicado no existe");
        }

        const calculos = await modelo.arqueo(entrada.id_turno);

        return ok(200, "Consulta realizada", {
            ...turno,
            ...(calculos || {}),
            movimientos: turno.movimientos
        });
    }

    const filtros = { estado: "ABIERTO" };

    if (entrada.id_caja)
    {
        filtros.id_caja = entrada.id_caja;
    }

    const turnos = await modelo.obtenerTurnos(filtros);

    return ok(200, "Consulta realizada", turnos);
}


async function arqueo(entrada, modelo)
{
    if (!entrada.id_turno)
    {
        throw new ValidationError("El campo id_turno es obligatorio");
    }

    const datos = await modelo.arqueo(entrada.id_turno);

    if (!datos)
    {
        throw new ValidationError("El turno indicado no existe");
    }

    return ok(200, "Arqueo realizado", datos);
}


async function reporte(entrada, modelo)
{
    const filtros = {};

    for (const campo of ["fecha_desde", "fecha_hasta", "id_caja", "id_usuario"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const datos = await modelo.reporte(filtros);

    return ok(200, "Reporte generado", datos);
}
