//-----------------------------//
//CONTROLADOR MODULOS
//-----------------------------//
// Equivalente a controllerModule.php de casacloset
//-----------------------------//
import { crearControlador } from "./base.js";
import { Modulo } from "../models/Model_modulos.js";

export const Controller_modulos = crearControlador({
    entidad: "modulos",
    Modelo: Modulo,
    idCampo: "id_modulo",
    nombreSingular: "módulo",
    camposInsertar: [
        "nombre_modulo",
        "descripcion_modulo",
        "clave"
    ],
    camposActualizar: [
        "id_modulo",
        "nombre_modulo",
        "descripcion_modulo",
        "estado"
    ],
    obligatorios: ["nombre_modulo", "clave"],
    conClave: true,
    campoClave: "clave"
});