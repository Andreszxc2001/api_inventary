//---------------------------------
// MODEL CAJA
//---------------------------------
// CRUD de `cajas`, apertura/cierre de `turnos_caja`
// y movimientos de `movimientos_caja`.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";
import { llamarRpc } from "../functions/rpc.js";

const TIPOS_MOVIMIENTO = ["INGRESO", "EGRESO", "RETIRO"];

export class Caja
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Cajas: CRUD
    //------------------------------
    async insertar(datos)
    {
        const { data, error } = await this.db.insertar("cajas", datos);

        if (error)
        {
            console.error("[Model Caja] Error al insertar caja:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_caja : false;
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
            "cajas",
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

    async obtenerPorId(id_caja)
    {
        const { data, error } = await this.db.consultar("cajas", { id_caja }, null, 1, "*");

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return data[0];
    }

    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar("cajas", "id_caja", datos.id_caja, datos);

        if (error)
        {
            return false;
        }

        return data && data.length > 0 ? data[0].id_caja : false;
    }

    async eliminar(id_caja, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico("cajas", "id_caja", id_caja, eliminado_por);

        if (error || !data || data.length === 0)
        {
            return false;
        }

        return true;
    }

    async buscar(termino)
    {
        const { data, error } = await this.db.buscarenVarias(
            "cajas",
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

    //------------------------------
    // Abrir turno
    //------------------------------
    async abrirTurno(datos, actorId)
    {
        const idCaja = Number(datos?.id_caja);
        const saldo = Number(datos?.saldo_inicial ?? 0);

        if (!Number.isInteger(idCaja) || idCaja <= 0)
        {
            throw new ValidationError("El campo id_caja no es valido");
        }

        if (!Number.isFinite(saldo) || saldo < 0)
        {
            throw new ValidationError("El saldo inicial no puede ser negativo");
        }

        // La unicidad la garantiza el indice parcial de la BD: dos
        // peticiones paralelas no pueden abrir el mismo turno.
        const turno = await llamarRpc(this.db, "abrir_turno_caja", {
            p_id_caja: idCaja,
            p_saldo_inicial: saldo,
            p_observaciones: datos.observaciones ?? null,
            p_actor: actorId ?? null
        });

        return Array.isArray(turno) ? turno[0] ?? null : turno;
    }

    //------------------------------
    // Consultar turno
    //------------------------------
    async obtenerTurno(id_turno)
    {
        const { data, error } = await this.db.consultar("turnos_caja", { id_turno }, null, 1, "*");

        if (error || !data || data.length === 0)
        {
            return null;
        }

        return data[0];
    }

    async obtenerTurnoConMovimientos(id_turno)
    {
        const turno = await this.obtenerTurno(id_turno);

        if (!turno)
        {
            return null;
        }

        return {
            ...turno,
            movimientos: await this.obtenerMovimientos({ id_turno })
        };
    }

    async obtenerTurnos(filtros = {})
    {
        const limpios = {};

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            if (columna === "fecha_desde" || columna === "fecha_hasta")
            {
                continue;
            }

            if (valor !== undefined && valor !== null && String(valor).trim() !== "")
            {
                limpios[columna] = valor;
            }
        }

        const { data, error } = await this.db.consultar(
            "turnos_caja",
            limpios,
            { columna: "fecha_apertura", ascendente: false },
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        const desde = String(filtros.fecha_desde || "").slice(0, 10);
        const hasta = String(filtros.fecha_hasta || "").slice(0, 10);

        return (data || []).filter((turno) => {
            const dia = String(turno.fecha_apertura || "").slice(0, 10);
            return (!desde || dia >= desde) && (!hasta || dia <= hasta);
        });
    }

    //------------------------------
    // Movimiento de caja
    //------------------------------
    async movimiento(datos, actorId)
    {
        const turno = await this.obtenerTurno(datos.id_turno);

        if (!turno)
        {
            throw new ValidationError("El turno indicado no existe");
        }

        if (turno.estado !== "ABIERTO")
        {
            throw new ValidationError("El turno de caja esta cerrado");
        }

        const tipo = String(datos.tipo || "").toUpperCase();
        const valor = Number(datos.valor);
        const concepto = String(datos.concepto || "").trim();
        const formaPago = String(datos.forma_pago || "EFECTIVO").toUpperCase();

        if (!TIPOS_MOVIMIENTO.includes(tipo))
        {
            throw new ValidationError(`El tipo debe ser uno de: ${TIPOS_MOVIMIENTO.join(", ")}`);
        }

        if (!(valor > 0))
        {
            throw new ValidationError("El valor del movimiento debe ser mayor que cero");
        }

        if (!concepto)
        {
            throw new ValidationError("El concepto es obligatorio");
        }

        const { data, error } = await this.db.insertar("movimientos_caja", {
            id_turno: datos.id_turno,
            id_venta: datos.id_venta ?? null,
            tipo,
            concepto,
            valor,
            forma_pago: formaPago,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo registrar el movimiento de caja");
        }

        return data[0];
    }

    async obtenerMovimientos(filtros = {})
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
            "movimientos_caja",
            limpios,
            { columna: "fecha_movimiento", ascendente: false },
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return data || [];
    }

    //------------------------------
    // Cerrar turno
    //------------------------------
    async cerrarTurno(datos, actorId)
    {
        const id = Number(datos?.id_turno);

        if (!Number.isInteger(id) || id <= 0)
        {
            throw new ValidationError("El campo id_turno no es valido");
        }

        const desglose = datos.desglose && typeof datos.desglose === "object" && !Array.isArray(datos.desglose)
            ? datos.desglose
            : null;

        if (desglose)
        {
            // El servidor calcula el total del desglose; el cliente
            // solo envia cantidades por denominacion.
            await llamarRpc(this.db, "cerrar_turno_con_desglose", {
                p_id_turno: id,
                p_desglose: desglose,
                p_actor: actorId ?? null,
                p_observaciones: datos.observaciones ?? null
            });
        }
        else
        {
            await llamarRpc(this.db, "cerrar_turno", {
                p_id_turno: id,
                p_saldo_contado: datos.saldo_contado === undefined || datos.saldo_contado === ""
                    ? null
                    : Number(datos.saldo_contado),
                p_actor: actorId ?? null,
                p_observaciones: datos.observaciones ?? null
            });
        }

        const turno = await this.obtenerTurno(id);

        if (!turno)
        {
            throw new ValidationError("No se pudo consultar el turno cerrado");
        }

        return turno;
    }

    //------------------------------
    // Arqueo parcial / resumen
    //------------------------------
    async arqueo(id_turno)
    {
        const id = Number(id_turno);

        if (!Number.isInteger(id) || id <= 0)
        {
            throw new ValidationError("El campo id_turno no es valido");
        }

        const datos = await llamarRpc(this.db, "arqueo_turno", { p_id_turno: id });

        return Array.isArray(datos) ? datos[0] ?? null : datos ?? null;
    }

    //------------------------------
    // Reporte por rango de fechas
    //------------------------------
    async reporte(filtros = {})
    {
        const fecha = (valor) =>
        {
            if (valor === undefined || valor === null || valor === "") return null;
            const texto = String(valor).slice(0, 10);

            if (!/^\d{4}-\d{2}-\d{2}$/.test(texto))
            {
                throw new ValidationError("Las fechas deben tener formato YYYY-MM-DD");
            }

            return texto;
        };

        const entero = (valor) =>
        {
            if (valor === undefined || valor === null || valor === "") return null;
            const numero = Number(valor);

            if (!Number.isInteger(numero) || numero <= 0)
            {
                throw new ValidationError("El filtro indicado no es valido");
            }

            return numero;
        };

        const datos = await llamarRpc(this.db, "reporte_caja", {
            p_fecha_desde: fecha(filtros?.fecha_desde),
            p_fecha_hasta: fecha(filtros?.fecha_hasta),
            p_id_caja: entero(filtros?.id_caja),
            p_id_usuario: entero(filtros?.id_usuario)
        });

        const resultado = Array.isArray(datos) ? datos[0] : datos;

        return resultado || { turnos: [], por_cajero: [], total_diferencia: 0, total_cierres: 0 };
    }
}
