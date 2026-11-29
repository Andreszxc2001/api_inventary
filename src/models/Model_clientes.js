//---------------------------------
// MODEL CLIENTES
//---------------------------------
// CRUD de la tabla `clientes` + detalles
// dinamicos de la tabla `detalles_cliente`
// (preferencias, alergias, cumpleanos, etc.)
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

//Select con los detalles embebidos (FK id_cliente)
const SELECT_CLIENTE = "*, detalles_cliente(*)";

export class Cliente
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Insertar cliente
    //------------------------------
    async insertar(datos)
    {
        try
        {
            const { data, error } = await this.db.insertar('clientes', datos);

            if (error)
            {
                console.error('[Model Clientes] Error al insertar:', error.message);
                return false;
            }

            if (!data || data.length === 0)
            {
                return false;
            }

            return data[0].id_cliente;
        }
        catch (err)
        {
            console.error('[Model Clientes] Error al insertar:', err.message);
            return false;
        }
    }

    //------------------------------
    // Funcion #2: Listar clientes (activos)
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

        const orden = { columna: 'fecha_creacion', ascendente: true };

        let { data, error } = await this.db.consultar('clientes', limpios, orden, null, SELECT_CLIENTE);

        //Si el embed falla, se reintenta sin detalles
        if (error)
        {
            const reintento = await this.db.consultar('clientes', limpios, orden, null, '*');

            if (reintento.error)
            {
                console.error('[Model Clientes] Error al consultar:', reintento.error.message);
                return [];
            }

            data = (reintento.data || []).map((fila) => ({ ...fila, detalles_cliente: [] }));
        }

        return normalizarClientes(data);
    }

    //------------------------------
    // Funcion #3: Consultar cliente por id
    //------------------------------
    async obtenerPorId(id_cliente)
    {
        const { data, error } = await this.db.consultar('clientes', { id_cliente }, null, 1, SELECT_CLIENTE);

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (data[0].fecha_eliminacion)
        {
            return null;
        }

        return normalizarClientes(data)[0] ?? null;
    }

    //------------------------------
    // Funcion #4: Actualizar cliente
    //------------------------------
    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar('clientes', 'id_cliente', datos.id_cliente, datos);

        if (error)
        {
            console.error('[Model Clientes] Error al actualizar:', error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_cliente : false;
    }

    //------------------------------
    // Funcion #5: Eliminado logico (cliente + sus detalles)
    //------------------------------
    async eliminar(id_cliente, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('clientes', 'id_cliente', id_cliente, eliminado_por);

        if (error || !data || data.length === 0)
        {
            return false;
        }

        //Los detalles del cliente tambien quedan dados de baja
        await this.db.actualizar('detalles_cliente', 'id_cliente', id_cliente, {
            fecha_eliminacion: new Date().toISOString(),
            eliminado_por
        });

        return true;
    }

    //------------------------------
    // Funcion #6: Buscar clientes
    //------------------------------
    async buscar(termino)
    {
        const columnas = ['nombre_cliente', 'numero_documento', 'correo', 'telefono'];

        let { data, error } = await this.db.buscarenVarias('clientes', columnas, termino, 50, SELECT_CLIENTE);

        if (error)
        {
            const reintento = await this.db.buscarenVarias('clientes', columnas, termino, 50, '*');

            if (reintento.error)
            {
                return [];
            }

            data = (reintento.data || []).map((fila) => ({ ...fila, detalles_cliente: [] }));
        }

        return normalizarClientes(data);
    }

    //------------------------------
    // Funcion #7: Verificar numero de documento unico
    //------------------------------
    async verificar(numero_documento, idExcluir = null)
    {
        const { data, error } = await this.db.consultar(
            'clientes',
            { numero_documento, fecha_eliminacion: null },
            null,
            1,
            'id_cliente'
        );

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && String(data[0].id_cliente) === String(idExcluir))
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Historial: ventas, total acumulado y ultima visita
    //------------------------------
    async historial(id_cliente)
    {
        const { data, error } = await this.db.consultar(
            'ventas',
            { id_cliente },
            { columna: 'fecha_venta', ascendente: false },
            50,
            'id_venta,numero_pedido,fecha_venta,total,estado_pedido'
        );

        if (error)
        {
            throw new ValidationError('No se pudo consultar el historial del cliente');
        }

        const ventas = (data || [])
            .filter((fila) => !fila.fecha_eliminacion && fila.estado_pedido !== 'CANCELADO')
            .map((fila) => ({
                id_venta: fila.id_venta,
                numero_pedido: fila.numero_pedido,
                fecha_venta: fila.fecha_venta,
                total: Number(fila.total ?? 0),
                estado_pedido: fila.estado_pedido
            }));

        return {
            ventas,
            total_acumulado: Number(ventas.reduce((acc, fila) => acc + fila.total, 0).toFixed(2)),
            ultima_visita: ventas.length ? ventas[0].fecha_venta : null
        };
    }

    //------------------------------
    // Funcion #8: Listar detalles de un cliente
    //------------------------------
    async obtenerDetalles(id_cliente)
    {
        const { data, error } = await this.db.consultar(
            'detalles_cliente',
            { id_cliente },
            { columna: 'fecha_creacion', ascendente: true },
            null,
            '*'
        );

        if (error)
        {
            return [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    //------------------------------
    // Funcion #9: Consultar un detalle por id
    //------------------------------
    async obtenerDetalle(id_detalle_cliente)
    {
        const { data, error } = await this.db.consultar('detalles_cliente', { id_detalle_cliente }, null, 1, '*');

        if (error || !data || data.length === 0)
        {
            return null;
        }

        return data[0].fecha_eliminacion ? null : data[0];
    }

    //------------------------------
    // Funcion #10: Insertar detalle
    //------------------------------
    async insertarDetalle(datos)
    {
        try
        {
            const { data, error } = await this.db.insertar('detalles_cliente', datos);

            if (error)
            {
                console.error('[Model Clientes] Error al insertar detalle:', error.message);
                return false;
            }

            if (!data || data.length === 0)
            {
                return false;
            }

            return data[0].id_detalle_cliente;
        }
        catch (err)
        {
            console.error('[Model Clientes] Error al insertar detalle:', err.message);
            return false;
        }
    }

    //------------------------------
    // Funcion #11: Actualizar detalle
    //------------------------------
    async actualizarDetalle(datos)
    {
        const { data, error } = await this.db.actualizar(
            'detalles_cliente',
            'id_detalle_cliente',
            datos.id_detalle_cliente,
            datos
        );

        if (error)
        {
            console.error('[Model Clientes] Error al actualizar detalle:', error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_detalle_cliente : false;
    }

    //------------------------------
    // Funcion #12: Eliminado logico de un detalle
    //------------------------------
    async eliminarDetalle(id_detalle_cliente, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            'detalles_cliente',
            'id_detalle_cliente',
            id_detalle_cliente,
            eliminado_por
        );

        if (error || !data || data.length === 0)
        {
            return false;
        }

        return true;
    }
}

//------------------------------------//
//Normalizar filas: activos + detalles
//------------------------------------//
function normalizarClientes(filas)
{
    return (filas || [])
        .filter((fila) => !fila.fecha_eliminacion)
        .map((fila) => {
            const { detalles_cliente, ...cliente } = fila;

            return {
                ...cliente,
                detalles: (detalles_cliente || []).filter((detalle) => !detalle.fecha_eliminacion)
            };
        });
}
