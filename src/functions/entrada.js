//====================================================
// MODULO: HELPERS DE ENTRADA PARA CONTROLADORES
//====================================================
import { ValidationError } from "../config/config/errors.js";

//------------------------------------//
// Limpiar datos: solo campos permitidos
//------------------------------------//
export function limpiarCampos(body, campos)
{
    const datos = {};

    for (const campo of campos)
    {
        if (body[campo] !== undefined)
        {
            datos[campo] = typeof body[campo] === "string" ? body[campo].trim() : body[campo];
        }
    }

    return datos;
}

//------------------------------------//
// Validar campos obligatorios
//------------------------------------//
export function validarObligatorios(datos, campos)
{
    for (const campo of campos)
    {
        const valor = datos[campo];

        if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === ""))
        {
            throw new ValidationError(`El campo ${campo} es obligatorio`);
        }
    }
}

//------------------------------------//
// Id del usuario autenticado
//------------------------------------//
export function obtenerActor(metadata)
{
    return metadata.usuario?.id_usuario ?? metadata.auth_user?.id ?? null;
}

//------------------------------------//
// Reenviar la request con la entrada ya leida
//------------------------------------//
export function clonarRequest(request, entrada)
{
    return {
        method: request.method,
        url: request.url,
        headers: request.headers,
        json: async () => entrada
    };
}

//------------------------------------//
// Convertir a numero (lanza si no es valido)
//------------------------------------//
export function numero(valor, campo)
{
    const numero = Number(valor);

    if (!Number.isFinite(numero))
    {
        throw new ValidationError(`El campo ${campo} debe ser numerico`);
    }

    return numero;
}

//------------------------------------//
// Convertir a booleano tolerante
//------------------------------------//
export function booleano(valor)
{
    if (typeof valor === "boolean") return valor;
    if (valor === "true" || valor === "1" || valor === 1) return true;
    if (valor === "false" || valor === "0" || valor === 0) return false;
    return valor;
}
