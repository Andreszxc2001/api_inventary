# ROADMAP DEL SISTEMA — API DE INVENTARIO

Lista de tareas para implementar el backend (`Cloudflare Worker + Supabase`) desde hoy en adelante.
Marca las casillas a medida que avances. Este archivo vive junto al código para no perder el hilo.

---

## ESTADO ACTUAL (verificado hasta 21/09/2026)

- [x] Login, `/me` y logout funcionando con Supabase Auth (JWT Bearer)
- [x] `/me` devuelve `usuario` (de la BD) y `credenciales` (RBAC por clave)
- [x] **AUTH HIBRIDO**: email+password en **Supabase Auth**; `usuarios` solo guarda perfil enlazado por `auth_id` (`Controller_usuarios` crea/actualiza en `auth/users` vía admin API con `SUPABASE_SERVICE_KEY`)
- [x] `src/config/db.sql` reescrito a **PostgreSQL/Supabase** (usuarios, roles, modulos, opciones, permisos, rpmos, tokens, clientes, proveedores) con RLS + seed + `is_admin()`
- [x] Capa de modelos completa (`Model_roles`, `Model_modulos`, `Model_opciones`, `Model_permisos`, `Model_rpmo`, `Model_tokens`, `Model_usuarios` corregido)
- [x] Controladores conectados a modelos (CRUD por `action`: crear/editar/eliminar/buscar/obtener) en `src/controllers/`
- [x] **RBAC por CLAVE de BD** (modelo casacloset): `src/functions/credenciales.js` + `src/functions/rbac.js`
- [x] Middleware de autorización por ruta: cualquier acción exige `settings.<recurso>.<create|read|update|delete>` en las credenciales; rol `Administrador` tiene bypass
- [x] Supabase service adjunta el **JWT del usuario** en cada consulta (RLS con `auth.uid()`)
- [x] Rutas GET + POST por entidad (`/api/usuarios`, `/api/roles`, `/api/permisos`, `/api/modulos`, `/api/opciones`, `/api/tokens`, `/api/rpmo`, `/api/clientes`, `/api/proveedores`)
- [x] **MÓDULO CLIENTES**: CRUD de `clientes` + detalles dinámicos de `detalles_cliente` (acciones `detalle_*` y campo `detalles` en línea) — `Model_clientes`, `Controller_clientes`, recurso RBAC `clientes.manage_clients`, esquema nuevo en `db.sql` (enum `tipo_documento_enum`, RLS, triggers de `fecha_actualizacion`)
- [x] **MÓDULO PROVEEDORES**: CRUD de `proveedores` + detalles dinámicos de `detalles_proveedor` (acciones `detalle_*` y campo `detalles` en línea) — `Model_proveedores`, `Controller_proveedores`, recurso RBAC `proveedores.manage_suppliers`, esquema nuevo en `db.sql` (enum `tipo_responsabilidad_tributaria` alineado a la BD real: `Persona Natural`/`Persona Jurídica`, RLS, triggers de `fecha_actualizacion`)
- [x] Protección contra fuerza bruta en login (`src/config/security/ratelimit.js`)
- [x] Middleware de seguridad activo: método, dominio, CORS, API Key (`src/config/core/handler.js`)
- [x] Headers de seguridad en todas las respuestas + preflight OPTIONS
- [x] Sin fuga de errores internos en las rutas (`errorResponse` en `router.js`)
- [x] Build verificado con `npx wrangler deploy --dry-run` (OK)
- [x] **MODULO INVENTARIO**: CRUD de `articulos`, `categorias`, `unidades_medida`; ajustes de stock (`AJUSTE_ENTRADA`, `AJUSTE_SALIDA`, `MERMA`) y consulta global de `movimientos_inventario` (`Model_articulos`, `Model_categorias`, `Model_unidades`, `Controller_articulos`, `Controller_categorias`, `Controller_unidades`, `Controller_movimientos`, `Services/inventario.js`)
- [x] **MODULO PRODUCTOS + RECETAS**: CRUD de `productos` (`PREPARADO`, `DIRECTO`, `ELABORADO`), recetas en `detalle_producto`, costo de preparacion y produccion a stock (`Model_productos`, `Controller_productos`)
- [x] **MODULO COMPRAS**: CRUD, recepcion con lotes/FEFO, costo promedio ponderado, movimientos y cancelacion (`Model_compras`, `Controller_compras`)
- [x] **MODULO VENTAS**: creacion con detalle/pagos, confirmacion con descuento de receta, cancelacion con reposicion y registro de pagos (`Model_ventas`, `Controller_ventas`)
- [x] **MODULO CAJA**: CRUD de cajas, apertura/cierre de turnos, movimientos y resumen (`Model_caja`, `Controller_caja`)
- [x] Rutas registradas en `src/config/core/router.js`: `/api/articulos`, `/api/inventario` (alias), `/api/categorias`, `/api/unidades`, `/api/productos`, `/api/compras`, `/api/ventas`, `/api/caja`, `/api/movimientos-inventario`
- [x] Prueba E2E contra Supabase: 27/27 pasos (categorias, unidades, articulos, recetas, compras/recepcion, ajustes, ventas/confirmacion/cancelacion, pagos, caja/turnos/movimientos), datos temporales eliminados
- [ ] RBAC: faltan en Supabase los modulos/opciones `compras`, `caja` y opciones de inventario (`manage_categories`, `manage_units`, `manage_products`, `manage_recipes`, `manage_movements`); hoy solo funciona el rol `Administrador` (bypass). Sembrar permisos para roles no admin
- [ ] Transacciones: Supabase/PostgREST no expone transacciones multi-tabla sin RPC; recepcion de compras y confirmacion de ventas son secuenciales (riesgo de aplicacion parcial si falla un paso intermedio)
- [ ] **Ejecutar `src/config/db.sql` en el SQL Editor de Supabase** (paso pendiente en el usuario)
- [ ] **`test/` no corre: `@cloudflare/vitest-pool-workers@0.22.0` exige `vitest ^4.1.0` (el proyecto tiene `~5.0.1`) y ya no exporta `./config`**

---

## PRIORIDAD 1 — BASE DE DATOS (Supabase/PostgreSQL) + RLS  🔴

- [x] 1.1 Reescribir el esquema a PostgreSQL/Supabase (`src/config/db.sql`):
  - [x] Tablas: `usuarios`, `roles`, `permisos`, `modulos`, `opciones`, `rpmos`, `tokens`, `clientes`, `proveedores`
  - [x] Columna `auth_id uuid` en `usuarios` → FK a `auth.users(id)`
  - [x] Columnas de auditoría: `creado_por`, `actualizado_por`, `eliminado_por`, `fecha_*`
  - [x] Ids como `INTEGER GENERATED ALWAYS AS IDENTITY`
- [x] 1.2 Habilitar RLS en TODAS las tablas
- [x] 1.3 Crear políticas RLS (admin total, usuarios normales solo lo suyo, catálogos de lectura)
- [x] 1.4 Crear la función auxiliar `public.is_admin()` 
- [x] 1.5 Seed: roles ADMIN/USUARIO, módulos (settings, inventario, ventas, reportes, clientes, proveedores), opciones (incluye `manage_clients`, `manage_suppliers`), permisos (create/read/update/delete) y RPMO total para Administrador
- [ ] 1.6 **PENDIENTE (en Supabase):** ejecutar `src/config/db.sql` y crear el primer `usuario` admin en `usuarios` con su `auth_id`

---

## PRIORIDAD 2 — CAPA DE MODELOS (`src/models/`)  🟠

- [x] 2.1 Corregir `Model_usuarios.js` (bug `id_usuarios` resuelto, columnas del nuevo esquema)
- [x] 2.2 Implementar todos los `Model_*.js` (`insertar`, `obtener`, `actualizar`, `eliminar` lógico, `buscar`, `verificar` de clave)
- [x] 2.3 `src/Services/supabase.js`: adjunta el **JWT del usuario** por request (setAuth/Authorization) para RLS con `auth.uid()`, métodos `buscar`, `buscarenVarias`, `eliminarLogico`, `contar`

---

## PRIORIDAD 3 — CONTROLADORES (`src/controllers/`)  🟠

- [x] 3.1 Validar campos por acción (obligatorios, claves únicas, emails repetidos)
- [x] 3.2 Controladores conectados a sus `Model_*` (crear/editar/eliminar/buscar/obtener)
- [x] 3.3 El token/`auth_user` se pasa a los modelos (RLS y auditoría) via `metadata`
- [x] 3.4 Respuestas JSON estructuradas (`success`, `message`, `data`)
- [x] 3.5 Sin `console.log(body)` en producción (solo errores sin datos sensibles)

## PRIORIDAD 4 — AUTORIZACIÓN RBAC (quién puede hacer qué)  🟠

- [x] 4.1 Cada acción exige `settings.<recurso>.<permiso>` (`src/config/config/permissions.js`)
- [x] 4.2 Middleware de autorización: `auth_user` → `usuario` → `credenciales` → permitir/denegar (403) (`src/functions/rbac.js`)
- [x] 4.3 Un endpoint por acción: `action` en el body (`crear/editar/eliminar/buscar/obtener`) + rutas GET para listar

---

## PRIORIDAD 5 — SEGURIDAD EN PRODUCCIÓN  🟠

- [ ] 5.1 Activar **Rate Limiting de Cloudflare** (el actual es por nodo Worker, no global)
- [ ] 5.2 Rotar y guardar `API_KEYS` como **secret** de producción (no en código)
- [ ] 5.3 Configurar `ALLOWED_DOMAINS` y `ALLOWED_ORIGINS` con tu dominio real
- [ ] 5.4 Turnstile/CAPTCHA en el login si vas a exponerlo públicamente
- [ ] 5.5 Asegurar RLS bien probado: intentar SELECT de otro usuario → debe devolver vacío
- [ ] 5.6 Revisar que `API_KEYS`/secretos NO estén en `wrangler.jsonc` ni en GitHub

---

## PRIORIDAD 6 — PRUEBAS  🟡

- [ ] 6.1 Arreglar el runner: reinstalar `@cloudflare/vitest-pool-workers` (error del export `./config`)
- [ ] 6.2 Tests de auth: login OK, login fallido xN → bloqueado, token expirado
- [ ] 6.3 Tests de RLS: usuario A no ve data de usuario B
- [ ] 6.4 Tests de seguridad: método no permitido, origin no permitido, payload grande, sin API Key

---

## PRIORIDAD 7 — DESPLIEGUE  🟡

- [ ] 7.1 Definir variables de producción con `wrangler secret put ...`:
  - [ ] `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_KEY` (necesaria para crear/actualizar usuarios en Auth), `RESEND_URL`, `RESEND_KEY`, `API_KEYS`
  - [ ] `ALLOWED_DOMAINS`, `ALLOWED_ORIGINS`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_WINDOW_MS`, `LOGIN_LOCK_MS`
- [ ] 7.2 `wrangler deploy` y verificar HTTPS
- [ ] 7.3 Observability: revisar logs de Cloudflare (sin datos sensibles)

---

## COSAS CLAVE A TENER EN CUENTA ⚠️

1. **Supabase es PostgreSQL**: el esquema ya está en PG (`src/config/db.sql`). Ejecútalo en el SQL Editor de Supabase.
2. **Pendiente en Supabase**: ejecutar `db.sql`, crear el primer usuario admin en `usuarios` con su `auth_id`, y probar RLS.
3. **RLS se apoya en `auth.uid()`**: la API ya adjunta el JWT del usuario en cada consulta (paso 2.3). Sin eso, RLS no sabe quién es.
4. **API Key obligatoria**: mientras `API_KEYS` esté definida, TODA request (incluido login) debe enviar `X-API-Key`. La app móvil y el web deben enviarlo.
5. **`.dev.vars` contiene secretos reales** → no lo subas a GitHub (ya está en `.gitignore`). En producción usa secrets, no vars.
6. **El rate limiter es por Worker**: sirve como primera barrera; el definitivo es el Rate Limiting/WAF de Cloudflare.
7. **No loguear bodies**: los controladores ya no hacen `console.log(body)`. Mantener eso.
8. **RBAC por claves**: el permiso se valida con las CLAVES de `modulos`/`opciones`/`permisos` en BD. El rol nombrado `Administrador` tiene bypass total (como casacloset).
9. **`test/` está en `.gitignore`** (carpeta local de experimentos). Los tests reales deberían vivir en otra carpeta versionada. Además `@cloudflare/vitest-pool-workers@0.22.0` exige `vitest ^4.1.0`; alinearlo para que el runner funcione.
10. **Mistral/Resend quedan disponibles** (`@mistralai/mistralai`, `src/Services/resend.js`), por si los usas para IA/emails.
11. **AUTH HIBRIDO**: la tabla `usuarios` NO guarda `contrasena` ni `usuario`. El login (email+password) vive en Supabase Auth. Para crear un usuario, la API usa `crear_usuario_auth()` (admin API) que requiere `SUPABASE_SERVICE_KEY` (service_role) en `.dev.vars`/secrets. Sin esa clave, la creación de usuarios fallará (el login no la necesita).