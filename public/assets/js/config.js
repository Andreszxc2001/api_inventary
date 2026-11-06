/**
 * ============================================================
 *  API INVENTARIO - Configuracion del front
 * ============================================================
 *  Este es el UNICO archivo que tienes que tocar para cambiar
 *  la conexion entre el front y el Worker.
 * ============================================================
 */
window.APP_CONFIG = {

    // ---------------------------------------------------------
    // URL base del Worker (la API).
    // Dejalo en '' cuando el front y la API se sirven en el MISMO
    // dominio, que es el caso normal: Wrangler sirve public/ y
    // /api/* desde la misma direccion, asi que no hay CORS.
    //
    // Pon una URL absoluta si el front vive en otro dominio:
    //   API_BASE: 'https://api-service.tu-usuario.workers.dev',
    // ---------------------------------------------------------
    API_BASE: '',

    // ---------------------------------------------------------
    // API Key. El Worker la exige en TODA peticion (incluso login)
    // via el header X-API-Key. Debe coincidir con API_KEYS de
    // .dev.vars (local) o del secreto de produccion.
    //
    // OJO: este valor viaja al navegador. Para produccion sirve
    // el front por un dominio propio y rota la key, o deja
    // API_KEYS vacia si no quieres exigirla.
    // ---------------------------------------------------------
    API_KEY: '20010926zxcandres',

    // ---------------------------------------------------------
    // Datos de la empresa (aparecen en el header, login y footer)
    // ---------------------------------------------------------
    EMPRESA: 'API Inventario',
    LOGO: 'assets/img/logo.png',
    FAVICON: 'assets/img/favicon',

    // ---------------------------------------------------------
    // Rutas del front (relativas a la raiz del sitio)
    // ---------------------------------------------------------
    RUTAS: {
        login: 'index.html',
        dashboard: 'dashboard.html',
        perfil: 'admin/users/profile.html',
        configuracion: 'admin/view_config.html'
    },

    // Claves de localStorage
    STORAGE: {
        token: 'inv.token',
        usuario: 'inv.usuario',
        credenciales: 'inv.credenciales',
        email: 'inv.email'
    }
};
