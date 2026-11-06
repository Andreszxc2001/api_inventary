/**
 * ============================================================
 *  Login
 * ============================================================
 *  POST /api/auth/login  { email, password }
 *  Responde { success, user, token }
 *  Guarda el token y el usuario, luego entra al dashboard.
 * ============================================================
 */
(function () {
    'use strict';

    const CFG = window.APP_CONFIG;
    const form = document.getElementById('form-login');
    const btn = document.getElementById('btn-login');
    const inputEmail = document.getElementById('email');
    const inputPassword = document.getElementById('password');
    const checkRemember = document.getElementById('rememberMe');
    const btnVer = document.getElementById('ver-password');

    //---------------------------------------------------------//
    // Si ya hay sesion activa, no mostrar el login
    //---------------------------------------------------------//
    if (API.Sesion.activa()) {
        window.location.replace(CFG.RUTAS.dashboard);
        return;
    }

    //---------------------------------------------------------//
    // Mensaje de sesion expirada (llega desde api.js)
    //---------------------------------------------------------//
    const params = new URLSearchParams(window.location.search);
    if (params.get('expired') === '1') {
        UI.alerta('warning', 'Tu sesión expiró o no has iniciado sesión. Vuelve a entrar.');
    }

    //---------------------------------------------------------//
    // Recordar correo
    //---------------------------------------------------------//
    const guardado = localStorage.getItem(CFG.STORAGE.email);
    if (guardado) {
        inputEmail.value = guardado;
        checkRemember.checked = true;
    }

    //---------------------------------------------------------//
    // Mostrar / ocultar contraseña
    //---------------------------------------------------------//
    btnVer.addEventListener('click', function () {
        const visible = inputPassword.type === 'text';
        inputPassword.type = visible ? 'password' : 'text';
        btnVer.innerHTML = visible
            ? '<i class="fa-regular fa-eye"></i>'
            : '<i class="fa-regular fa-eye-slash"></i>';
    });

    //---------------------------------------------------------//
    // Envio del formulario
    //---------------------------------------------------------//
    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        event.stopPropagation();

        UI.limpiarAlertas();

        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const email = inputEmail.value.trim();
        const password = inputPassword.value;

        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Verificando...';

        try {
            const r = await API.login(email, password);

            // El token es lo unico imprescindible para las llamadas
            API.Sesion.guardar({ token: r.token });

            if (checkRemember.checked) {
                localStorage.setItem(CFG.STORAGE.email, email);
            } else {
                localStorage.removeItem(CFG.STORAGE.email);
            }

            // /api/auth/me completa usuario y credenciales (rol, permisos)
            try {
                const me = await API.me();
                API.Sesion.guardar({
                    token: r.token,
                    usuario: me.usuario,
                    credenciales: me.credenciales
                });
            } catch (e) {
                console.warn('[login] /me no respondio, se entra igual:', e.message);
            }

            window.location.replace(CFG.RUTAS.dashboard);

        } catch (error) {
            // 401 por credenciales o por bloqueo del rate limiter
            UI.alerta('danger', error.message);

            inputPassword.value = '';
            inputPassword.focus();

        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-right-from-bracket me-1"></i> Iniciar sesión';
        }
    });

    //---------------------------------------------------------//
    // Año del footer
    //---------------------------------------------------------//
    const anio = document.getElementById('currentYear');
    if (anio) anio.textContent = new Date().getFullYear();

})();
