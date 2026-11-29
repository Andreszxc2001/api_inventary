//----------------------------//
// CONTROLADOR LOTES
//----------------------------//
// Listado por articulo/estado/vencimiento y
// acciones de bloqueo y vencimientos.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from '../functions/http.js';
import { exigirPermiso } from '../functions/rbac.js';
import { permisoRequerido } from '../config/config/permissions.js';
import { ValidationError } from '../config/config/errors.js';
import { obtenerActor } from '../functions/entrada.js';
import { Lote } from '../models/Model_lotes.js';

const ESTADOS = ['DISPONIBLE', 'AGOTADO', 'VENCIDO', 'BLOQUEADO'];

export const Controller_lotes =
{
	async process(request, env, context, metadata)
	{
		try
		{
			const method = request.method.toUpperCase();
			const body = method === 'GET' ? {} : await leerBody(request);
			const query = leerQuery(request);
			const entrada = { ...body, ...query };
			const action = entrada.action || 'obtener';
			const actorId = obtenerActor(metadata);

			const requerido = permisoRequerido('lotes', action);
			exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

			const modelo = new Lote(env, metadata.access_token ?? null);

			if (action === 'bloquear' || action === 'desbloquear')
			{
				if (!entrada.id_lote)
				{
					throw new ValidationError('El campo id_lote es obligatorio');
				}

				const lote = await modelo.cambiarEstado(entrada.id_lote, action === 'bloquear' ? 'BLOQUEADO' : 'DISPONIBLE', actorId);

				return ok(200, action === 'bloquear' ? 'Lote bloqueado correctamente' : 'Lote desbloqueado correctamente', {
					id_lote: lote.id_lote,
					estado: lote.estado,
					lote
				});
			}

			if (action === 'marcar_vencidos')
			{
				const resultado = await modelo.marcarVencidos(actorId);

				return ok(200, 'Vencimientos actualizados correctamente', resultado);
			}

			const filtros = {};

			if (entrada.id_articulo !== undefined && String(entrada.id_articulo).trim() !== '')
			{
				filtros.id_articulo = entrada.id_articulo;
			}

			if (entrada.estado !== undefined && String(entrada.estado).trim() !== '')
			{
				const estado = String(entrada.estado).trim().toUpperCase();

				if (!ESTADOS.includes(estado))
				{
					throw new ValidationError(`El estado debe ser uno de: ${ESTADOS.join(', ')}`);
				}

				filtros.estado = estado;
			}

			if (entrada.vence_en_dias !== undefined && String(entrada.vence_en_dias).trim() !== '')
			{
				const dias = Number(entrada.vence_en_dias);

				if (!Number.isFinite(dias) || dias < 0)
				{
					throw new ValidationError('El campo vence_en_dias debe ser un numero mayor o igual a cero');
				}

				filtros.vence_en_dias = dias;
			}

			const data = await modelo.obtener(filtros);

			return ok(200, 'Consulta realizada', data);
		}
		catch (error)
		{
			return errorHandler(error, 400);
		}
	}
};
