import { AuthenticationError } from "../config/config/errors.js";
import { Supabase } from "../Services/supabase.js";
import { cargarCredenciales, cargarUsuario } from "../functions/credenciales.js";

export class Auth
{
	//------------------------------------
	// Constructor
	//------------------------------------
	constructor(env = {})
	{
		this.env = env;
	}

	//------------------------------------
	// Normalizar la URL base de Supabase
	// (quita "/rest/v1" y slash final si se pego la URL de REST)
	//------------------------------------
	normalizarUrlBase(url)
	{
		if (!url) return url;

		return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
	}

	//------------------------------------
	// Validar configuración de Supabase
	//------------------------------------
	getSupabaseConfig()
	{
		const url = this.normalizarUrlBase(this.env.SUPABASE_URL);
		const key = this.env.SUPABASE_KEY;

		if (!url || !key) {
			throw new Error("Faltan variables SUPABASE_URL o SUPABASE_KEY");
		}

		return { url, key };
	}

	//------------------------------------
	// Configuración con clave de servicio
	// (SOLO para operaciones admin de Auth:
	//  crear/actualizar usuarios de auth.users)
	//------------------------------------
	getServiceConfig()
	{
		const url = this.normalizarUrlBase(this.env.SUPABASE_URL);
		const key = this.env.SUPABASE_SERVICE_KEY;

		if (!url || !key) {
			throw new Error("Falta la variable SUPABASE_SERVICE_KEY (service_role)");
		}

		return { url, key };
	}

	//========================================================
	// FUNCION: CREAR USUARIO EN SUPABASE AUTH
	// Descripcion: registra email + password en auth.users
	// (la tabla usuarios NUNCA guarda la contrasena)
	// Retorna: { success, auth_id, email } o { success:false, message }
	//========================================================
	async crear_usuario_auth(email, password)
	{
		const config = this.getServiceConfig();

		const response = await fetch(`${config.url}/auth/v1/admin/users`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"apikey": config.key,
				"Authorization": `Bearer ${config.key}`
			},
			body: JSON.stringify({
				email,
				password,
				email_confirm: true
			})
		});

		const text = await response.text();
		const result = this.parseJsonSafe(text);

		if (!response.ok) {
			const msg =
				result.msg ??
				result.message ??
				(this.$ && this.$.message) ??
				"Error al crear el usuario en Supabase Auth";

			return { success: false, message: msg };
		}

		if (!result.id) {
			return { success: false, message: "Supabase Auth no devolvio el id del usuario" };
		}

		return {
			success: true,
			auth_id: result.id,
			email: result.email ?? email
		};
	}

	//========================================================
	// FUNCION: REVERTIR USUARIO CREADO EN AUTH (rollback)
	//========================================================
	async eliminar_usuario_auth(auth_id)
	{
		if (!auth_id) {
			return { success: false, message: "No hay auth_id para revertir" };
		}

		const config = this.getServiceConfig();

		const response = await fetch(`${config.url}/auth/v1/admin/users/${auth_id}`, {
			method: "DELETE",
			headers: {
				"apikey": config.key,
				"Authorization": `Bearer ${config.key}`
			}
		});

		if (!response.ok) {
			const result = this.parseJsonSafe(await response.text());
			return {
				success: false,
				message: result.msg ?? result.message ?? "No se pudo revertir el usuario en Supabase Auth"
			};
		}

		return { success: true };
	}

	//========================================================
	// FUNCION: ACTUALIZAR EMAIL/PASSWORD EN SUPABASE AUTH
	//========================================================
	async actualizar_usuario_auth(auth_id, cambios = {})
	{
		if (!auth_id) {
			return { success: false, message: "El usuario no tiene auth_id vinculado" };
		}

		const config = this.getServiceConfig();
		const payload = {};

		if (cambios.email) payload.email = cambios.email;
		if (cambios.password) payload.password = cambios.password;
		if (cambios.estado) payload.ban_duration = cambios.estado === 'Inactivo' ? 'indefinite' : null;

		if (Object.keys(payload).length === 0) {
			return { success: true };
		}

		const response = await fetch(`${config.url}/auth/v1/admin/users/${auth_id}`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
				"apikey": config.key,
				"Authorization": `Bearer ${config.key}`
			},
			body: JSON.stringify(payload)
		});

		const text = await response.text();
		const result = this.parseJsonSafe(text);

		if (!response.ok) {
			const msg =
				result.msg ??
				result.message ??
				"Error al actualizar el usuario en Supabase Auth";

			return { success: false, message: msg };
		}

		return { success: true, auth_id, email: result.email ?? cambios.email };
	}

	//------------------------------------
	// Parse seguro de JSON
	//------------------------------------
	parseJsonSafe(text)
	{
		try {
			return text ? JSON.parse(text) : {};
		} catch {
			return {};
		}
	}

	//------------------------------------
	// Extraer Bearer token desde request
	//------------------------------------
	obtener_token_desde_request(request)
	{
		const authHeader = request?.headers?.get("Authorization") || "";

		if (!authHeader.startsWith("Bearer ")) {
			throw new AuthenticationError("Token no proporcionado o formato invalido");
		}

		const token = authHeader.slice(7).trim();

		if (!token) {
			throw new AuthenticationError("Token vacio");
		}

		return token;
	}

	//========================================================
	// FUNCION: LOGIN USUARIO
	// Descripcion: autenticar usuario en supabase
	// Parametros: email, password, session
	//========================================================
	async login(email, password, session = {})
	{
		const config = this.getSupabaseConfig();
		const url = `${config.url}/auth/v1/token?grant_type=password`;

		const response = await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"apikey": config.key
			},
			body: JSON.stringify({ email, password })
		});

		const text = await response.text();
		const result = this.parseJsonSafe(text);

		if (response.ok && result.access_token) {
			session.user_id = result.user?.id ?? null;
			session.user_email = result.user?.email ?? null;
			session.access_token = result.access_token;
			session.user_data = result.user ?? null;
			session.logged_in = true;

			return {
				success: true,
				user: result.user?.email ?? null,
				token: result.access_token
			};
		}

		//Mostrar el error real de Supabase para poder depurar
		const message =
			result.error_description ??
			result.msg ??
			result.message ??
			(result.error
				? `Error de autenticacion (${result.error})`
				: `Supabase respondio con estado ${response.status}`) ??
			"Credenciales invalidas, intente nuevamente";

		console.error('[Auth] Login fallo:', response.status, message);

		return {
			success: false,
			message,
			error: result.error ?? "auth_error",
			status: response.status
		};
	}

	//========================================================
	// FUNCION: DATOS USUARIO LOGEADO
	// Descripcion: consultar datos del usuario logeado
	// Parametros: token de acceso
	//========================================================
	async usuario_logeado(token)
	{
		if (!token) {
			return null;
		}

		const config = this.getSupabaseConfig();
		const url = `${config.url}/auth/v1/user`;

		const response = await fetch(url, {
			method: "GET",
			headers: {
				"Content-Type": "application/json",
				"apikey": config.key,
				"Authorization": `Bearer ${token}`
			}
		});

		if (!response.ok) {
			return null;
		}

		return await response.json();
	}

	//------------------------------------
	// Validar token actual desde request
	//------------------------------------
	async validar_token_actual(request)
	{
		const token = this.obtener_token_desde_request(request);
		const user = await this.usuario_logeado(token);

		if (!user) {
			throw new AuthenticationError("Token invalido o expirado");
		}

		return {
			token,
			user
		};
	}

	//========================================================
	// FUNCION: CARGAR SESION COMPLETA
	// Descripcion: valida el token, carga el usuario de la BD
	// y sus credenciales (RBAC por claves) desde los RPMO.
	// Retorna: { token, auth_user, usuario, credenciales }
	//========================================================
	async cargar_sesion(request)
	{
		const { token, user } = await this.validar_token_actual(request);

		//Cliente con el JWT del usuario (RLS con auth.uid())
		const db = new Supabase(this.env, token);

		//Usuario en la tabla usuarios (via auth_id)
		const usuario = await cargarUsuario(db, user.id);

		//Credenciales anidadas [modulo][opcion][permiso] = true
		let credenciales = {};

		if (usuario && usuario.id_rol)
		{
			credenciales = await cargarCredenciales(db, usuario.id_rol);
		}

		return {
			token,
			auth_user: user,
			usuario,
			credenciales
		};
	}

	//========================================================
	// FUNCION: CERRAR SESION USUARIO
	// Descripcion: cerrar sesion del usuario en supabase
	// Parametros: session
	//========================================================
	async cerrar_sesion(session = {})
	{
		const token = session.access_token ?? null;

		if (token) {
			const config = this.getSupabaseConfig();
			const url = `${config.url}/auth/v1/logout`;

			await fetch(url, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"apikey": config.key,
					"Authorization": `Bearer ${token}`
				}
			});
		}

for (const key of Object.keys(session)) {
			delete session[key];
		}

return true;
	}

	//------------------------------------
	// Cerrar sesion usando token Bearer
	//------------------------------------
	async cerrar_sesion_por_token(token)
	{
		if (!token) {
			return true;
		}

		const config = this.getSupabaseConfig();
		const url = `${config.url}/auth/v1/logout`;

		await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"apikey": config.key,
				"Authorization": `Bearer ${token}`
			}
		});

		return true;
	}

	//========================================================
	// FUNCION: MIDDLEWARE VERIFICAR SESION
	// Descripcion: validar si hay sesion iniciada
	// Parametros: session
	//========================================================
	verificar_sesion(session = {})
	{
		if (!session.logged_in) {
			throw new AuthenticationError("Sesion no iniciada");
		}

		return true;
	}

	//========================================================
	// FUNCION: OBTENER DATOS USUARIO ACTUAL
	// Descripcion: obtener datos del usuario logeado
	// Parametros: session
	//========================================================
	obtener_usuario_actual(session = {})
	{
		return session.user_data ?? null;
	}

	//========================================================
	// FUNCION: ESTA AUTENTICADO
	// Descripcion: verificar si el usuario esta autenticado
	// Parametros: session
	//========================================================
	esta_autenticado(session = {})
	{
		return session.logged_in === true;
	}

	//========================================================
	// FUNCION: OBTENER TOKEN DE ACCESO
	// Descripcion: obtener token de acceso del usuario logeado
	// Parametros: session
	//========================================================
	obtener_token(session = {})
	{
		return session.access_token ?? null;
	}

	//========================================================
	// FUNCION: REDIRIGIR A LOGIN
	// Descripcion: redirigir al usuario a la pagina de login
	// Parametros: loginPath
	//========================================================
	redirigir_a_login(loginPath = "/")
	{
		return Response.redirect(loginPath, 302);
	}
}

export function createAuth(env)
{
	return new Auth(env);
}
