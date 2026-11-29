//====================================================
// SISTEMA: API INVENTARIO
// MODULO: CREDENCIALES (RBAC por CLAVE)
//====================================================
// Equivalente a la funcion `credenciales()` de
// casacloset (Modelcotrollcargo.php):
// construye { [clave_modulo]: { [clave_opcion]: { [clave_permiso]: true } } }
// a partir de los RPMO del rol, usando las CLAVES de
// la base de datos (no los nombres).
//====================================================

//------------------------------------//
//Cargar credenciales de un rol
//------------------------------------//
export async function cargarCredenciales(db, id_rol)
{
    const credenciales = {};

    try
    {
        //Paso 1: Obtener asignaciones del rol
        const { data: rpmos, error } = await db.consultar('rpmos', { id_rol, fecha_eliminacion: null });

        if (error || !rpmos || rpmos.length === 0)
        {
            return credenciales;
        }

        //Paso 2: Catalogo de claves (modulos, opciones, permisos)
        const catalogo = {};

        const clavesPrimarias = {
            modulos: 'id_modulo',
            opciones: 'id_opcion',
            permisos: 'id_permiso'
        };

        for (const tabla of ['modulos', 'opciones', 'permisos'])
        {
            const { data: filas } = await db.consultar(tabla, { fecha_eliminacion: null }, null, null, '*');
            catalogo[tabla] = new Map((filas || []).map(f => [f[clavesPrimarias[tabla]], f.clave]));
        }

        const claveModulo = catalogo.modulos;
        const claveOpcion = catalogo.opciones;
        const clavePermiso = catalogo.permisos;

        //Paso 3: construir estructura anidada por claves
        for (const fila of rpmos)
        {
            const modulo   = claveModulo.get(fila.id_modulo);
            const opcion   = claveOpcion.get(fila.id_opcion);
            const permiso  = clavePermiso.get(fila.id_permiso);

            //Si alguna clave no existe, se omite la asignacion
            if (!modulo || !opcion || !permiso) 
            {
                continue;
            }

            if (!credenciales[modulo]) 
            {
                credenciales[modulo] = {};
            }

            if (!credenciales[modulo][opcion]) 
            {
                credenciales[modulo][opcion] = {};
            }

            credenciales[modulo][opcion][permiso] = true;
        }
    }
    catch (err)
    {
        console.error('[Credenciales] Error al cargar credenciales:', err.message);
    }

    return credenciales;
}


//------------------------------------//
//Cargar usuario de BD por su auth_id
//------------------------------------//
export async function cargarUsuario(db, auth_id)
{
    try
    {
        const { data: usuarios, error } = await db.consultar('usuarios', { auth_id, fecha_eliminacion: null }, null, 1);

        if (error || !usuarios || usuarios.length === 0)
        {
            return null;
        }

        const perfil = usuarios[0];

        //Cargar el rol del usuario
        const { data: roles } = await db.consultar('roles', { id_rol: perfil.id_rol, fecha_eliminacion: null }, null, 1);

        if (roles && roles.length > 0)
        {
            perfil.rol = roles[0];
        }

        //No exponer campos sensibles en sesion
        const { contrasena, ...perfilSeguro } = perfil;

        return perfilSeguro;
    }
    catch (err)
    {
        console.error('[Credenciales] Error al cargar usuario:', err.message);
        return null;
    }
}


//------------------------------------//
//Verificar si un rol es administrador
//------------------------------------//
export function esAdministrador(perfil)
{
    const nombreRol = perfil?.rol?.nombre_rol || perfil?.nombre_rol || '';

    return ['admin', 'administrador'].includes(String(nombreRol).toLowerCase());
}