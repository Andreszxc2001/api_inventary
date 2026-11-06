//-----------------------------//
//CONTROLADOR PERMISOS
//-----------------------------//
// Equivalente a controllerPermiss.php de casacloset
//-----------------------------//
import { crearControlador } from "./base.js";
import { Permiso } from "../models/Model_permisos.js";

export const Controller_permisos = crearControlador({
    entidad: "permisos",
    Modelo: Permiso,
    idCampo: "id_permiso",
    nombreSingular: "permiso",
    camposInsertar: [
        "nombre_permiso",
        "descripcion_permiso",
        "clave"
    ],
    camposActualizar: [
        "id_permiso",
        "nombre_permiso",
        "descripcion_permiso",
        "estado"
    ],
    obligatorios: ["nombre_permiso", "clave"],
    conClave: true,
    campoClave: "clave"
});