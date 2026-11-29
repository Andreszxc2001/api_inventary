//====================================================
// SISTEMA: API INVENTARIO
// MODULO: VALIDACION DE DOCUMENTOS COLOMBIANOS
//====================================================
// Normalizacion y digito de verificacion de NIT
// (modulo 11 con la serie de primos de la DIAN).
//====================================================

const PESOS_NIT = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

export const DOCUMENTO_CONSUMIDOR_FINAL = "222222222222";

//------------------------------------//
//Quitar puntos, espacios y guiones
//------------------------------------//
export function normalizarDocumento(valor)
{
    return String(valor ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

//------------------------------------//
//Calcular el digito de verificacion del NIT
//------------------------------------//
export function digitoVerificacionNit(base)
{
    const digitos = normalizarDocumento(base).split("").reverse();

    if (!digitos.length || digitos.length > PESOS_NIT.length || digitos.some((digito) => !/[0-9]/.test(digito)))
    {
        return null;
    }

    const suma = digitos.reduce((acc, digito, indice) => acc + Number(digito) * PESOS_NIT[indice], 0);
    const residuo = suma % 11;

    return residuo < 2 ? residuo : 11 - residuo;
}

//------------------------------------//
//Validar NIT completo (con o sin formato)
//------------------------------------//
export function esNitValido(valor)
{
    const documento = normalizarDocumento(valor);

    if (!/^[0-9]{2,16}$/.test(documento))
    {
        return false;
    }

    const esperado = digitoVerificacionNit(documento.slice(0, -1));

    return esperado !== null && esperado === Number(documento.slice(-1));
}

//------------------------------------//
//Validar documento segun su tipo
//------------------------------------//
export function validarDocumento(tipo_documento, numero_documento)
{
    const tipo = String(tipo_documento ?? "").trim().toUpperCase();
    const documento = String(numero_documento ?? "").trim();

    if (tipo === "NIT" && !esNitValido(documento))
    {
        return "El NIT no es valido: revisa el digito de verificacion";
    }

    return null;
}
