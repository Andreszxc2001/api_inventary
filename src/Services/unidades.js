//====================================================
// SERVICIO DE CONVERSION DE UNIDADES
//====================================================
// Convierte cantidades usando factor_a_base. Solo
// permite unidades del mismo tipo (PESO, VOLUMEN, ...).
//====================================================
import { Supabase } from './supabase.js';
import { ValidationError } from '../config/config/errors.js';

export class Unidades
{
	constructor(env, token = null)
	{
		this.db = new Supabase(env, token);
	}

	//--------------------------------------------------
	// Convertir de una unidad a otra del mismo tipo
	//--------------------------------------------------
	async convertir(cantidad, id_origen, id_destino)
	{
		const valor = Number(cantidad);

		if (!Number.isFinite(valor))
		{
			throw new ValidationError('La cantidad debe ser numerica');
		}

		if (!id_origen || !id_destino)
		{
			throw new ValidationError('Las unidades de origen y destino son obligatorias');
		}

		const consultaOrigen = await this.db.consultarUno('unidades_medida', { id_unidad: id_origen }, '*');
		const consultaDestino = await this.db.consultarUno('unidades_medida', { id_unidad: id_destino }, '*');

		if (consultaOrigen.error || consultaDestino.error)
		{
			throw new ValidationError('No se pudieron consultar las unidades de medida');
		}

		const origen = consultaOrigen.data;
		const destino = consultaDestino.data;

		if (!origen || origen.fecha_eliminacion)
		{
			throw new ValidationError('La unidad de origen no existe');
		}

		if (!destino || destino.fecha_eliminacion)
		{
			throw new ValidationError('La unidad de destino no existe');
		}

		if (origen.tipo !== destino.tipo)
		{
			throw new ValidationError(
				`No se puede convertir ${origen.abreviatura || origen.tipo} (${origen.tipo}) a ${destino.abreviatura || destino.tipo} (${destino.tipo})`
			);
		}

		const factorOrigen = Number(origen.factor_a_base);
		const factorDestino = Number(destino.factor_a_base);

		if (!(factorOrigen > 0) || !(factorDestino > 0))
		{
			throw new ValidationError('El factor_a_base de las unidades debe ser mayor que cero');
		}

		const base = valor * factorOrigen;
		const cantidadConvertida = base / factorDestino;
		const factor = factorOrigen / factorDestino;

		return {
			cantidad: valor,
			cantidad_convertida: Number(cantidadConvertida.toFixed(8)),
			factor: Number(factor.toFixed(8))
		};
	}
}
