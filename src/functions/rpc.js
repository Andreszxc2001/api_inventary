//====================================================
// SISTEMA: API INVENTARIO
// MODULO: RPC (traduccion de errores de PostgreSQL)
//====================================================
import { ValidationError } from '../config/config/errors.js';

// Las funciones SQL de negocio lanzan RAISE EXCEPTION
// con prefijo INV_XXX. Aqui se convierten en errores
// legibles del API sin exponer mensajes internos.
//====================================================

const MENSAJES = {
	INV_DATO: 'Los datos enviados no son validos',
	INV_ACTOR: 'No se pudo identificar al usuario autenticado',
	INV_NO_EXISTE: 'El registro indicado no existe',
	INV_ESTADO_INVALIDO: 'La operacion no es permitida en el estado actual',
	INV_YA_APLICADO: 'La operacion ya fue aplicada anteriormente',
	INV_STOCK_INSUFICIENTE: 'Stock insuficiente para completar la operacion',
	INV_SIN_RECETA: 'El producto no tiene receta configurada',
	INV_SIN_LOTE: 'No hay lotes vigentes suficientes',
	INV_SIN_ARTICULO_EQUIVALENTE: 'El producto directo no tiene articulo equivalente',
	INV_TIPO_PRODUCTO: 'El tipo de producto no es soportado',
	INV_CANTIDAD: 'La cantidad solicitada no es valida',
	INV_NO_PENDIENTE: 'No hay cantidades pendientes por recibir',
	INV_OBS: 'La observacion es obligatoria cuando hay diferencia',
	INV_STOCK_CONSUMIDO: 'No se puede revertir la compra porque parte del stock ya se consumo',
	INV_LOTE_VENCIMIENTO: 'Los articulos con control de vencimiento requieren lote y fecha de vencimiento',
	INV_ESTADO_COMPRA: 'La operacion no es permitida en el estado actual de la compra'
};

//------------------------------------//
// Ejecutar RPC y traducir su error
//------------------------------------//
export async function llamarRpc(db, nombre, parametros = {})
{
	const { data, error } = await db.rpc(nombre, parametros);

	if (!error)
	{
		return data;
	}

	const texto = String(error.message || error.details || '');
	const codigo = texto.match(/INV_[A-Z_]+/)?.[0];

    if (codigo && MENSAJES[codigo])
    {
        const detalle = texto.split('|').slice(1).join('|').trim();
        const resultado = codigo === 'INV_STOCK_CONSUMIDO' && detalle
            ? new ValidationError(`${MENSAJES[codigo]}. ${detalle}`)
            : new ValidationError(MENSAJES[codigo]);

        resultado.codigoSql = error.code || codigo;
        throw resultado;
    }

    const generico = new ValidationError('No se pudo completar la operacion. Intentalo de nuevo');
    generico.codigoSql = error.code || null;
    throw generico;
}
