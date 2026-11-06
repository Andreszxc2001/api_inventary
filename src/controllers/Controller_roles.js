//-----------------------------//
//CONTROLADOR ROLES
//-----------------------------//
// Equivalente a controllercargo.php de casacloset
//-----------------------------//
import { crearControlador } from "./base.js";
import { Rol } from "../models/Model_roles.js";

export const Controller_roles = crearControlador({
    entidad: "roles",
    Modelo: Rol,
    idCampo: "id_rol",
    nombreSingular: "rol",
    camposInsertar: [
        "nombre_rol",
        "descripcion"
    ],
    camposActualizar: [
        "id_rol",
        "nombre_rol",
        "descripcion"
    ],
    obligatorios: ["nombre_rol"]
});