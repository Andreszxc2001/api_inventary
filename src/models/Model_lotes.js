//---------------------------------
// MODEL LOTES
//---------------------------------
// Consulta de lotes, bloqueo manual y
// marcado de vencimientos (siempre soft delete).
//---------------------------------
import { Supabase } from '../Services/supabase.js';
import { ValidationError } from '../config/config/errors.js';

const SELECT_LOTE = '*, articulos(nombre_articulo, unidad)';
const ESTADOS = ['DISPONIBLE', 'AGOTADO', 'VENCIDO', 'BLOQUEADO'];

//------------------------------------//
//Fecha corta para comparar vencimientos
//------------------------------------//
function fechaCorta(valor)
{
	return valor ? String(valor).slice(0, 10) : null;
}

function hoy()
{
	return new Date().toISOString().slice(0, 10);
}

function sumarDias(dias)
{
	return new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
}

export class Lote
{
	constructor(env, token = null)
	{
		this.db = new Supabase(env, token);
	}

	//------------------------------
	// Listar lotes activos
	//------------------------------
	async obtener(filtros = {})
	{
		const limpios = {};

		for (const campo of ['id_articulo', 'estado'])
		{
			if (filtros[campo] !== undefined && filtros[campo] !== null && String(filtros[campo]).trim() !== '')
			{
				limpios[campo] = filtros[campo];
			}
		}

		if (limpios.estado && !ESTADOS.includes(String(limpios.estado).toUpperCase()))
		{
			throw new ValidationError(`El estado debe ser uno de: ${ESTADOS.join(', ')}`);
		}

		if (limpios.estado)
		{
			limpios.estado = String(limpios.estado).toUpperCase();
		}

		const orden = { columna: 'fecha_vencimiento', ascendente: true, nullsFirst: false };
		let { data, error } = await this.db.consultar('lotes', limpios, orden, 1000, SELECT_LOTE);

		if (error)
		{
			const reintento = await this.db.consultar('lotes', limpios, orden, 1000, '*');

			if (reintento.error)
			{
				console.error('[Model Lotes] Error al consultar:', reintento.error.message);
				return [];
			}

			data = reintento.data || [];
		}

		const venceEnDias = Number(filtros.vence_en_dias);
		const filtrarVencimiento = Number.isFinite(venceEnDias) && venceEnDias >= 0;
		const desde = hoy();
		const hasta = filtrarVencimiento ? sumarDias(venceEnDias) : null;

		return (data || []).filter((lote) =>
		{
			if (lote.fecha_eliminacion) return false;

			if (!filtrarVencimiento) return true;

			const vencimiento = fechaCorta(lote.fecha_vencimiento);

			return Boolean(vencimiento) && vencimiento >= desde && vencimiento <= hasta;
		});
	}

	//------------------------------
	// Bloquear o desbloquear lote
	//------------------------------
	async cambiarEstado(id_lote, estado, actorId)
	{
		if (!id_lote)
		{
			throw new ValidationError('El campo id_lote es obligatorio');
		}

		if (!['BLOQUEADO', 'DISPONIBLE'].includes(estado))
		{
			throw new ValidationError('El estado indicado no es valido para esta accion');
		}

		const consulta = await this.db.consultarUno('lotes', { id_lote }, '*');

		if (consulta.error)
		{
			throw new ValidationError('No se pudo consultar el lote');
		}

		const lote = consulta.data;

		if (!lote || lote.fecha_eliminacion)
		{
			throw new ValidationError('El lote indicado no existe');
		}

		//Un lote vencido nunca vuelve a DISPONIBLE al desbloquearlo
		const vencimiento = fechaCorta(lote.fecha_vencimiento);
		const estadoFinal = estado === 'DISPONIBLE' && vencimiento && vencimiento < hoy()
			? 'VENCIDO'
			: estado;

		const actualizado = await this.db.actualizar('lotes', 'id_lote', id_lote, {
			estado: estadoFinal,
			actualizado_por: actorId,
			fecha_actualizacion: new Date().toISOString()
		});

		if (actualizado.error || !actualizado.data || actualizado.data.length === 0)
		{
			throw new ValidationError('No se pudo actualizar el estado del lote');
		}

		return actualizado.data[0];
	}

	//------------------------------
	// Marcar como VENCIDO los lotes pasados de fecha
	//------------------------------
	async marcarVencidos(actorId)
	{
		const { data, error } = await this.db.consultar('lotes', {}, null, 1000, '*');

		if (error)
		{
			throw new ValidationError('No se pudieron consultar los lotes');
		}

		const hoyLocal = hoy();
		const vencidos = (data || []).filter((lote) =>
		{
			const vencimiento = fechaCorta(lote.fecha_vencimiento);

			return !lote.fecha_eliminacion
				&& vencimiento
				&& vencimiento < hoyLocal
				&& ['DISPONIBLE', 'AGOTADO'].includes(lote.estado);
		});

		let actualizados = 0;

		for (const lote of vencidos)
		{
			const respuesta = await this.db.actualizar('lotes', 'id_lote', lote.id_lote, {
				estado: 'VENCIDO',
				actualizado_por: actorId,
				fecha_actualizacion: new Date().toISOString()
			});

			if (!respuesta.error && respuesta.data && respuesta.data.length > 0)
			{
				actualizados += 1;
			}
		}

		return { actualizados };
	}
}
