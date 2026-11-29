//---------------------------------
// MODEL MESAS
//---------------------------------
// CRUDBasico + mapa de mesas con su venta abierta.
// Los cambios de estado y el traslado de venta se hacen
// por RPC para que la BD garantice una sola venta abierta.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

const ESTADOS = ["DISPONIBLE", "OCUPADA", "RESERVADA", "INACTIVA"];
const CODIGOS_RPC = ["23514", "23505", "P0002", "42501"];

export class Mesa
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Verificar nombre unico (baja logica excluida)
    //------------------------------
    async verificar(nombre, id_mesa = null)
    {
        let consulta = this.db.db
            .from("mesas")
            .select("id_mesa")
            .ilike("nombre", String(nombre).trim())
            .is("fecha_eliminacion", null)
            .limit(1);

        if (id_mesa)
        {
            consulta = consulta.neq("id_mesa", id_mesa);
        }

        const { data, error } = await consulta;

        if (error)
        {
            throw new ValidationError("No se pudo verificar el nombre de la mesa");
        }

        return Boolean(data && data.length);
    }

    //------------------------------
    // Listar mesas
    //------------------------------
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

        let consulta = this.db.db
            .from("mesas")
            .select("*")
            .is("fecha_eliminacion", null);

        for (const [columna, valor] of Object.entries(limpios))
        {
            consulta = consulta.eq(columna, valor);
        }

        const { data, error } = await consulta.order("nombre", { ascending: true });

        if (error)
        {
            throw new ValidationError("No se pudieron listar las mesas");
        }

        return data || [];
    }

    //------------------------------
    // Mesa por id
    //------------------------------
    async obtenerPorId(id_mesa)
    {
        const { data, error } = await this.db.db
            .from("mesas")
            .select("*")
            .eq("id_mesa", id_mesa)
            .is("fecha_eliminacion", null)
            .limit(1);

        if (error)
        {
            throw new ValidationError("No se pudo consultar la mesa");
        }

        return data && data.length ? data[0] : null;
    }

    //------------------------------
    // Crear mesa
    //------------------------------
    async insertar(datos)
    {
        const valores = this.normalizar(datos, true);

        const { data, error } = await this.db.insertar("mesas", {
            ...valores,
            creado_por: datos.creado_por ?? null
        });

        if (error || !data || data.length === 0)
        {
            if (error?.code === "23505")
            {
                throw new ValidationError("Ya existe una mesa con ese nombre");
            }

            throw new ValidationError("No se pudo crear la mesa");
        }

        return data[0].id_mesa;
    }

    //------------------------------
    // Editar mesa
    //------------------------------
    async actualizar(datos)
    {
        const id_mesa = Number(datos.id_mesa);

        if (!Number.isInteger(id_mesa) || id_mesa <= 0)
        {
            throw new ValidationError("El campo id_mesa es obligatorio");
        }

        const cambios = this.normalizar(datos, false);
        cambios.actualizado_por = datos.actualizado_por ?? null;

        const { data, error } = await this.db.actualizar("mesas", "id_mesa", id_mesa, cambios);

        if (error)
        {
            if (error.code === "23505")
            {
                throw new ValidationError("Ya existe una mesa con ese nombre");
            }

            throw new ValidationError("No se pudo actualizar la mesa");
        }

        if (!data || data.length === 0)
        {
            throw new ValidationError("La mesa indicada no existe");
        }

        return id_mesa;
    }

    //------------------------------
    // Baja logica (sin venta abierta)
    //------------------------------
    async eliminar(id_mesa, actorId)
    {
        const mesa = await this.obtenerPorId(id_mesa);

        if (!mesa)
        {
            return false;
        }

        if (await this.tieneVentaAbierta(id_mesa))
        {
            throw new ValidationError("No se puede eliminar una mesa con una venta abierta");
        }

        const { data, error } = await this.db.eliminarLogico("mesas", "id_mesa", id_mesa, actorId);

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo eliminar la mesa");
        }

        return true;
    }

    //------------------------------
    // Mapa: mesas + venta abierta
    //------------------------------
    async mapa()
    {
        const mesas = await this.obtener();

        const { data: ventas, error } = await this.db.db
            .from("ventas")
            .select("id_venta, id_mesa, total, estado_pedido, fecha_venta")
            .in("estado_pedido", ["PENDIENTE", "CONFIRMADO", "PREPARANDO", "LISTO"])
            .is("fecha_eliminacion", null)
            .limit(200);

        if (error)
        {
            throw new ValidationError("No se pudo consultar el mapa de mesas");
        }

        const abiertas = new Map();

        for (const venta of ventas || [])
        {
            if (!venta.id_mesa || abiertas.has(venta.id_mesa)) continue;
            abiertas.set(venta.id_mesa, venta);
        }

        return mesas.map((mesa) => {
            const venta = abiertas.get(mesa.id_mesa) || null;

            return {
                ...mesa,
                id_venta: venta?.id_venta ?? null,
                total: venta?.total ?? null,
                estado_venta: venta?.estado_pedido ?? null,
                minutos_abiertos: venta ? this.minutosDesde(venta.fecha_venta) : null
            };
        });
    }

    //------------------------------
    // Cambiar estado por RPC
    //------------------------------
    async cambiarEstado(id_mesa, estado, actorId)
    {
        const { data, error } = await this.db.rpc("cambiar_estado_mesa", {
            p_id_mesa: Number(id_mesa),
            p_estado: estado,
            p_actor: actorId ?? null
        });

        verificarRpc(error);
        return data;
    }

    //------------------------------
    // Mover venta de mesa por RPC
    //------------------------------
    async moverVenta(id_venta, id_mesa, actorId)
    {
        const { data, error } = await this.db.rpc("mover_venta_mesa", {
            p_id_venta: Number(id_venta),
            p_id_mesa: Number(id_mesa),
            p_actor: actorId ?? null
        });

        verificarRpc(error);
        return {
            id_venta: data?.id_venta ?? Number(id_venta),
            id_mesa: data?.id_mesa ?? Number(id_mesa)
        };
    }

    //------------------------------
    // Helpers
    //------------------------------
    async tieneVentaAbierta(id_mesa)
    {
        const { data, error } = await this.db.db
            .from("ventas")
            .select("id_venta")
            .eq("id_mesa", id_mesa)
            .is("fecha_eliminacion", null)
            .not("estado_pedido", "in", "(ENTREGADO,CANCELADO)")
            .limit(1);

        if (error)
        {
            throw new ValidationError("No se pudo verificar la venta de la mesa");
        }

        return Boolean(data && data.length);
    }

    normalizar(datos, esInsercion)
    {
        const valores = {};

        if (datos.nombre !== undefined)
        {
            const nombre = String(datos.nombre).trim();

            if (!nombre)
            {
                throw new ValidationError("El campo nombre es obligatorio");
            }

            valores.nombre = nombre;
        }
        else if (esInsercion)
        {
            throw new ValidationError("El campo nombre es obligatorio");
        }

        if (datos.capacidad !== undefined)
        {
            const capacidad = Number(datos.capacidad);

            if (!Number.isInteger(capacidad) || capacidad <= 0)
            {
                throw new ValidationError("La capacidad debe ser un numero entero mayor que cero");
            }

            valores.capacidad = capacidad;
        }

        if (datos.estado !== undefined)
        {
            const estado = String(datos.estado).toUpperCase();

            if (!ESTADOS.includes(estado))
            {
                throw new ValidationError(`El estado debe ser una de: ${ESTADOS.join(", ")}`);
            }

            valores.estado = estado;
        }

        if (datos.activo !== undefined)
        {
            valores.activo = datos.activo === true || datos.activo === "true" || datos.activo === 1 || datos.activo === "1";
        }

        return valores;
    }

    minutosDesde(fecha)
    {
        const inicio = Date.parse(fecha);

        if (!Number.isFinite(inicio))
        {
            return 0;
        }

        return Math.max(0, Math.floor((Date.now() - inicio) / 60000));
    }
}

//------------------------------------//
// Traducir errores de PostgreSQL
//------------------------------------//
function verificarRpc(error)
{
    if (!error) return;

    if (CODIGOS_RPC.includes(error.code) && error.message)
    {
        throw new ValidationError(error.message);
    }

    throw new ValidationError("No se pudo completar la operacion sobre la mesa");
}
