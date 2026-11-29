//---------------------------------
// MODEL PROVEEDORES
//---------------------------------
// CRUD de la tabla `proveedores` + detalles
// dinamicos de la tabla `detalles_proveedor`
// (dias_credito, contacto_secundario, banco, etc.)
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

//Select con los detalles embebidos (FK id_proveedor)
const SELECT_PROVEEDOR = "*, detalles_proveedor(*)";

export class Proveedor
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Funcion #1: Insertar proveedor
    //------------------------------
    async insertar(datos)
    {
        try
        {
            const { data, error } = await this.db.insertar('proveedores', datos);

            if (error)
            {
                console.error('[Model Proveedores] Error al insertar:', error.message);
                return false;
            }

            if (!data || data.length === 0)
            {
                return false;
            }

            return data[0].id_proveedor;
        }
        catch (err)
        {
            console.error('[Model Proveedores] Error al insertar:', err.message);
            return false;
        }
    }

    //------------------------------
    // Funcion #2: Listar proveedores (activos)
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

        let { data, error } = await this.db.consultar('proveedores', limpios, orden, null, SELECT_PROVEEDOR);

        //Si el embed falla, se reintenta sin detalles
        if (error)
        {
            const reintento = await this.db.consultar('proveedores', limpios, orden, null, '*');

            if (reintento.error)
            {
                console.error('[Model Proveedores] Error al consultar:', reintento.error.message);
                return [];
            }

            data = (reintento.data || []).map((fila) => ({ ...fila, detalles_proveedor: [] }));
        }

        return normalizarProveedores(data);
    }

    //------------------------------
    // Funcion #3: Consultar proveedor por id
    //------------------------------
    async obtenerPorId(id_proveedor)
    {
        const { data, error } = await this.db.consultar('proveedores', { id_proveedor }, null, 1, SELECT_PROVEEDOR);

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (data[0].fecha_eliminacion)
        {
            return null;
        }

        return normalizarProveedores(data)[0] ?? null;
    }

    //------------------------------
    // Funcion #4: Actualizar proveedor
    //------------------------------
    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar('proveedores', 'id_proveedor', datos.id_proveedor, datos);

        if (error)
        {
            console.error('[Model Proveedores] Error al actualizar:', error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_proveedor : false;
    }

    //------------------------------
    // Funcion #5: Eliminado logico (proveedor + sus detalles)
    //------------------------------
    async eliminar(id_proveedor, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico('proveedores', 'id_proveedor', id_proveedor, eliminado_por);

        if (error || !data || data.length === 0)
        {
            return false;
        }

        //Los detalles del proveedor tambien quedan dados de baja
        await this.db.actualizar('detalles_proveedor', 'id_proveedor', id_proveedor, {
            fecha_eliminacion: new Date().toISOString(),
            eliminado_por
        });

        return true;
    }

    //------------------------------
    // Funcion #6: Buscar proveedores
    //------------------------------
    async buscar(termino)
    {
        const columnas = ['nombre_proveedor', 'numero_documento', 'descripcion'];

        let { data, error } = await this.db.buscarenVarias('proveedores', columnas, termino, 50, SELECT_PROVEEDOR);

        if (error)
        {
            const reintento = await this.db.buscarenVarias('proveedores', columnas, termino, 50, '*');

            if (reintento.error)
            {
                return [];
            }

            data = (reintento.data || []).map((fila) => ({ ...fila, detalles_proveedor: [] }));
        }

        return normalizarProveedores(data);
    }

    //------------------------------
    // Funcion #7: Verificar numero de documento unico
    //------------------------------
    async verificar(numero_documento, idExcluir = null)
    {
        const { data, error } = await this.db.consultar(
            'proveedores',
            { numero_documento, fecha_eliminacion: null },
            null,
            1,
            'id_proveedor'
        );

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && String(data[0].id_proveedor) === String(idExcluir))
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Historial: compras, total acumulado y ultima compra
    //------------------------------
    async historial(id_proveedor)
    {
        const { data, error } = await this.db.consultar(
            'compras',
            { id_proveedor },
            { columna: 'fecha_compra', ascendente: false },
            50,
            'id_compra,numero_factura,fecha_compra,total,estado'
        );

        if (error)
        {
            throw new ValidationError('No se pudo consultar el historial del proveedor');
        }

        const compras = (data || [])
            .filter((fila) => !fila.fecha_eliminacion && fila.estado !== 'CANCELADA')
            .map((fila) => ({
                id_compra: fila.id_compra,
                numero_factura: fila.numero_factura,
                fecha_compra: fila.fecha_compra,
                total: Number(fila.total ?? 0),
                estado: fila.estado
            }));

        return {
            compras,
            total_acumulado: Number(compras.reduce((acc, fila) => acc + fila.total, 0).toFixed(2)),
            ultima_compra: compras.length ? compras[0].fecha_compra : null
        };
    }

    //------------------------------
    // Funcion #8: Listar detalles de un proveedor
    //------------------------------
    async obtenerDetalles(id_proveedor)
    {
        const { data, error } = await this.db.consultar(
            'detalles_proveedor',
            { id_proveedor },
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
    async obtenerDetalle(id_detalle_proveedor)
    {
        const { data, error } = await this.db.consultar('detalles_proveedor', { id_detalle_proveedor }, null, 1, '*');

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
            const { data, error } = await this.db.insertar('detalles_proveedor', datos);

            if (error)
            {
                console.error('[Model Proveedores] Error al insertar detalle:', error.message);
                return false;
            }

            if (!data || data.length === 0)
            {
                return false;
            }

            return data[0].id_detalle_proveedor;
        }
        catch (err)
        {
            console.error('[Model Proveedores] Error al insertar detalle:', err.message);
            return false;
        }
    }

    //------------------------------
    // Funcion #11: Actualizar detalle
    //------------------------------
    async actualizarDetalle(datos)
    {
        const { data, error } = await this.db.actualizar(
            'detalles_proveedor',
            'id_detalle_proveedor',
            datos.id_detalle_proveedor,
            datos
        );

        if (error)
        {
            console.error('[Model Proveedores] Error al actualizar detalle:', error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_detalle_proveedor : false;
    }

    //------------------------------
    // Funcion #12: Eliminado logico de un detalle
    //------------------------------
    async eliminarDetalle(id_detalle_proveedor, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            'detalles_proveedor',
            'id_detalle_proveedor',
            id_detalle_proveedor,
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
function normalizarProveedores(filas)
{
    return (filas || [])
        .filter((fila) => !fila.fecha_eliminacion)
        .map((fila) => {
            const { detalles_proveedor, ...proveedor } = fila;

            return {
                ...proveedor,
                detalles: (detalles_proveedor || []).filter((detalle) => !detalle.fecha_eliminacion)
            };
        });
}
