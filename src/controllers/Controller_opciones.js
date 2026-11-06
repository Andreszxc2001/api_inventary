//-----------------------------//
//CONTROLADOR OPCIONES
//-----------------------------//
// Equivalente a controllerOption.php de casacloset
//-----------------------------//
import { crearControlador } from "./base.js";
import { Opcion } from "../models/Model_opciones.js";

export const Controller_opciones = crearControlador({
    entidad: "opciones",
    Modelo: Opcion,
    idCampo: "id_opcion",
    nombreSingular: "opción",
    camposInsertar: [
        "id_modulo",
        "nombre_opcion",
        "descripcion_opcion",
        "clave"
    ],
    camposActualizar: [
        "id_opcion",
        "id_modulo",
        "nombre_opcion",
        "descripcion_opcion",
        "clave",
        "estado"
    ],
    obligatorios: ["id_modulo", "nombre_opcion", "clave"],
    conClave: true,
    campoClave: "clave",
    filtrosObtener: ["id_modulo"]
});