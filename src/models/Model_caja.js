//---------------------------------
// MODEL CAJA
//---------------------------------
// CRUD de `cajas`, apertura/cierre de `turnos_caja`
// y movimientos de `movimientos_caja`.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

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
        const caja = await this.obtenerPorId(datos.id_caja);

        if (!caja || caja.activa === false)
        {
            throw new ValidationError("La caja indicada no existe o esta inactiva");
        }

        const abierto = await this.db.consultar(
            "turnos_caja",
            { id_caja: datos.id_caja, estado: "ABIERTO" },
            null,
            1,
            "id_turno"
        );

        if (!abierto.error && abierto.data && abierto.data.length > 0)
        {
            throw new ValidationError("La caja ya tiene un turno abierto");
        }

        const saldo = Number(datos.saldo_inicial ?? 0);

        if (saldo < 0)
        {
            throw new ValidationError("El saldo inicial no puede ser negativo");
        }

        const { data, error } = await this.db.insertar("turnos_caja", {
            id_caja: datos.id_caja,
            id_usuario: datos.id_usuario ?? actorId,
            saldo_inicial: saldo,
            estado: "ABIERTO",
            observaciones: datos.observaciones ?? null
        });

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo abrir el turno de caja");
        }

        return data[0];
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

        return data || [];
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
        const turno = await this.obtenerTurno(datos.id_turno);

        if (!turno)
        {
            throw new ValidationError("El turno indicado no existe");
        }

        if (turno.estado !== "ABIERTO")
        {
            throw new ValidationError("El turno ya esta cerrado");
        }

        const movimientos = await this.obtenerMovimientos({ id_turno: datos.id_turno });

        let esperado = Number(turno.saldo_inicial) || 0;

        for (const movimiento of movimientos)
        {
            if (String(movimiento.forma_pago).toUpperCase() !== "EFECTIVO")
            {
                continue;
            }

            const valor = Number(movimiento.valor) || 0;

            if (movimiento.tipo === "INGRESO")
            {
                esperado += valor;
            }
            else if (movimiento.tipo === "EGRESO" || movimiento.tipo === "RETIRO")
            {
                esperado -= valor;
            }
        }

        const contado = Number(datos.saldo_contado);
        const saldoContado = Number.isFinite(contado) ? contado : esperado;
        const diferencia = Number((saldoContado - esperado).toFixed(2));

        const { data, error } = await this.db.actualizar("turnos_caja", "id_turno", datos.id_turno, {
            fecha_cierre: new Date().toISOString(),
            saldo_esperado: Number(esperado.toFixed(2)),
            saldo_contado: Number(saldoContado.toFixed(2)),
            diferencia,
            estado: "CERRADO",
            observaciones: datos.observaciones ?? turno.observaciones
        });

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo cerrar el turno de caja");
        }

        return data[0];
    }
}
