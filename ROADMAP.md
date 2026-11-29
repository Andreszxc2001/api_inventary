# ROADMAP DEL SISTEMA — NOVENTRA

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
- [x] **MODULO CAJA**: CRUD de cajas, apertura/cierre de turnos, movimientos y resumen (`Model_caja`, `Controller_caja`); ampliado por el agente 05 con arqueo, desglose COP, reporte y pantalla web
- [x] Rutas registradas en `src/config/core/router.js`: `/api/articulos`, `/api/inventario` (alias), `/api/categorias`, `/api/unidades`, `/api/productos`, `/api/compras`, `/api/ventas`, `/api/caja`, `/api/movimientos-inventario`
- [x] Prueba E2E contra Supabase: 27/27 pasos (categorias, unidades, articulos, recetas, compras/recepcion, ajustes, ventas/confirmacion/cancelacion, pagos, caja/turnos/movimientos), datos temporales eliminados
- [x] **MODULO MESAS + COCINA** (agente 01): mapa de mesas, ABM, apertura de pedido `tipo_servicio=MESA`, traslado, RPCs de estado y tablero kanban con alerta >15 min (`Model_mesas`, `Controller_mesas`, `Model_cocina`, `Controller_cocina`, `011_mesas_cocina.sql`, vistas `public/mesas` y `public/cocina`)
- [x] **MODULO POS / VENTAS** (agente 02): pantalla `public/ventas/pos.html`, pagos mixtos con turno abierto, ticket, buscador ligero, filtros en el listado y RPCs de cobro/numeracion/confirmacion (`012_pos_ventas.sql`, `docs/ventas.md`)
- [x] RBAC: modulos/opciones `compras`, `caja`, `mesas`, `cocina` y opciones de inventario sembrados en `001_funciones_negocio.sql`; roles `Cajero`, `Cocina`, `Inventarista`, `Gerente` con `rpmos`. Pendiente ejecutar la migracion en Supabase
- [x] **MODULO INVENTARIO/PRODUCTOS COMPLETO** (agente 03): `/api/lotes`, kardex con saldo, conversion de unidades, recalculo de costos, alertas, conteo transaccional por RPC, importacion CSV y pantallas de inventario/productos (`013_inventario_productos.sql`, `docs/inventario.md`)
- [ ] Aplicar `013_inventario_productos.sql` en Supabase y probar con Postman/curl el flujo de conteo, costos y vencimientos (datos de prueba temporales)
- [x] **MODULO CAJA COMPLETO** (agente 05): turno único por caja/cajero con índices parciales, RPC de apertura/cierre con desglose, arqueo parcial, resumen por forma de pago, reporte por rango, historial/cierre Z e indicador de turno en el header (`015_caja_turnos.sql`, `public/caja/view_caja.html`, `docs/caja.md`)
- [ ] Aplicar `015_caja_turnos.sql` en Supabase y probar concurrencia de apertura, cierre con/sin desglose, observación obligatoria con diferencia y reporte (datos de prueba temporales)
- [x] **MODULO DASHBOARD/REPORTES** (agente 06): `GET /api/dashboard?widget=...` con 14 widgets agregados en la RPC `016_dashboard.sql`, caché por rol/usuario/filtros, exportación CSV, panel con datos reales y estado del sistema, `public/reportes/view_reportes.html` rediseñado con resumen, ventas, compras por periodo, inventario, detalle venta por venta, consolidado CSV y exportación Excel con diseño de 6 hojas; indicador local en tablas/gráficos sin overlay automático en formularios (`docs/reportes.md`)
- [ ] Aplicar `016_dashboard.sql` en Supabase, cargar 100k ventas de prueba, verificar 3 comprobaciones SQL y `EXPLAIN`, y borrar los datos temporales
- [ ] Transacciones: RPCs creados en `001_funciones_negocio.sql`; `Model_compras` y `Model_caja` ya delegan en ellos. Falta integrar confirmacion/cancelacion de `Model_ventas` con el flujo concurrente de `012_pos_ventas.sql` (ver `docs/PENDIENTES.md`)
- [ ] **Ejecutar `src/config/db.sql` en el SQL Editor de Supabase** (paso pendiente en el usuario)
- [x] **Tests versionados en `tests/`: `vitest ~4.1.12` + plugin `cloudflareTest`; suite 49/49 al cierre del agente 06 (incluye `tests/dashboard.test.js`)**
- [x] **VENTAS 3 PANTALLAS + COMPROBANTE + PDF**: alta, listado y detalle separados; comprobante PDF/imagen, caja existente, descarga de factura PDF con logo y descuento de inventario corregido (`019_ventas_caja_comprobante.sql`, `docs/ventas.md`)
- [ ] Aplicar `019_ventas_caja_comprobante.sql` en Supabase y probar alta con descuento de stock, comprobante y PDF (datos de prueba temporales)
- [x] **FIX CLIENTES RLS**: `src/config/migraciones/021_rls_clientes.sql` agrega la política `FOR ALL` que faltaba para `clientes` y `detalles_cliente` (la 016 solo dejó `SELECT`); documentado en `docs/clientes.md`. Falta ejecutarla en Supabase y probar alta/edición/detalles con un documento nuevo.
- [x] **VISOR DE COMPROBANTE EN DETALLE DE VENTA**: miniatura y modal con imagen (PNG/JPG/WEBP) o iframe para PDF en `detalle_venta.html`, `ventas_detalle.js` y `app.css`; documentado en `docs/ventas.md`. Falta QA manual con una imagen subida.
- [x] **VENTAS REDISEÑADAS + VISTA PDF + ESTADOS**: marca Noventra, loader centrado, toast único, iconos/tarjetas unificados, factura con vista previa sin descarga, acciones `marcar_pagada` y `reabrir` (`020_ventas_estados.sql`, `docs/ventas.md`)
- [x] Aplicar `020_ventas_estados.sql` en Supabase (hecho por el usuario 2026-11-29). Falta QA manual de marcar pagada/reabrir con datos de prueba temporales.
- [x] **TOMY CON CONTEXTO POR PÁGINA**: `tomy-contextos.js` describe las 30 pantallas, `tomy.js` selecciona el contexto según la ruta y `router.js` construye el system prompt con reglas inmutables; explica flujos de forma conversacional sin inventar datos. Falta QA en navegador y la spec 08 completa (datos reales/RBAC/herramientas) sigue pendiente.
- [x] **TOMY CON WORKERS AI (GRATIS, SIN MISTRAL NI GROQ)**: `/api/tomy` usa `@cf/ibm-granite/granite-4.0-h-micro` via REST de Workers AI, el modelo liviano que sí responde en plan Free; `tests/tomy.test.js` verifica contexto, limpieza Markdown, ambos formatos de respuesta, error de token y variable faltante (4/4 OK). La llamada real devolvió 200 con texto; `@cf/zai-org/glm-5.3` da 403 porque exige Workers Paid. Falta QA en navegador.
- [x] **AJUSTES COCINA/MESAS**: envío a cocina confirma inventario sin cobrar, items con `id_producto`, nombres reales de mesa en el alta de Mesas, polling incremental con `?desde=` y tests versionados (`tests/mesas_cocina.test.js`); documentado en `docs/mesas_cocina.md`. Siguen pendientes RLS de `011`, cobro que salta `LISTO` y QA en Supabase.
- [x] **CATÁLOGO ÚNICO DE PERMISOS + MATRIZ DE ACCESOS**: `public/assets/js/catalogo_permisos.json` alimenta el Worker, el menú y Supabase; migración `022_catalogo_permisos.sql` con seed idempotente, RLS y RPC atómicas (borrado lógico); nueva opción `settings.manage_access`, endpoints `GET/POST /api/accesos` y pantalla `admin/accesos/matriz.html` para crear roles y marcar ver/crear/editar/borrar por módulo (`docs/accesos.md`, `tests/catalogo_permisos.test.js`). Falta ejecutar la 022 en Supabase y hacer QA con un rol de prueba.
- [x] **ALTA DE USUARIOS CONSISTENTE**: confirmado que crea login en Supabase Auth con service key y guarda `auth_id` en `public.usuarios`; corregido el select de roles vacío (modelos de catálogo devolvían `{data,error}` en vez de array), `id_rol` obligatorio y validado antes de Auth, rollback de Auth si falla el perfil y baja que banea al usuario en Auth (`tests/usuarios_roles.test.js`). Falta QA real en Supabase.
- [x] **PEDIDO DE MESA MULTI-PRODUCTO**: el modal usa buscador AJAX de productos, carrito con cantidades/notas por línea y envía `detalles[]` completo; `Model_ventas` ya soportaba N líneas y notas por detalle. Tests y dry-run OK.
- [x] **EDITAR SOLO PERFIL**: la edición ya no toca Supabase Auth (solo `public.usuarios`) y el `UPDATE` excluye `id_usuario` de la columna generada; tests y dry-run OK.
- [x] **EDITAR USUARIO CON RLS**: el `UPDATE` del perfil usa service key tras RBAC (RLS con el JWT podía bloquear editar a otro usuario) y el error real de Supabase ya se muestra; tests y dry-run OK.
- [x] **EDITAR USUARIO SIN FALSO «ERROR AL ACTUALIZAR»**: `Model_usuarios.actualizar()` ya no exige que PostgREST devuelva la fila tras el UPDATE (RLS puede ocultarla); test de regresión incluido.
- [x] **EDITAR USUARIO SIN FALSO DUPLICADO**: corregida la comparación de `id_usuario` (número vs string) en `Controller_usuarios.js` y `consultarPorEmail` ignora soft-deleted; test de regresión en `tests/usuarios_roles.test.js`.
- [x] **RPMO POR ROL**: corregido el 400 «asignaciones debe ser un array no vacio» (payload legacy normalizado y `[]` permitido para revocar) y rehecha `admin/rpmo/create.html` + `pages/rpmo.js`: tabla de roles con botones Editar/Revocar y modal con la matriz Módulo→Opción→Permiso; auditoría con `actorId` y errores de RPC traducidos. El guard de `022` también acepta `manage_rpmo.*`. Falta QA en Supabase.
- [x] **UI POS RETIRADA (solo front)**: eliminados `public/ventas/pos.html` y `public/assets/js/pages/pos.js`; quitados el menú de Ventas, el contexto de Tomy y los botones «Abrir POS» en `list_venta.html` y `view_mesas.html`. Se conservan `/api/ventas`, `buscar_productos`, `turno_actual`, `ticket` y las RPCs porque los usan Mesas, Cocina y el alta manual; documentado en `docs/ventas.md` y `docs/PENDIENTES.md`. Falta QA de links rotos en navegador.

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

- [x] 6.1 Arreglar el runner: `vitest ~4.1.12` + `defineConfig`/`cloudflareTest`
- [ ] 6.2 Tests de auth: login OK, login fallido xN → bloqueado, token expirado (parcial: rate limiter cubierto)
- [ ] 6.3 Tests de RLS contra Supabase: usuario A no ve data de usuario B
- [x] 6.4 Tests de seguridad: API Key, origin/dominio, preflight y headers (payload grande pendiente)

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
9. **`test/` está en `.gitignore`** (experimentos). Los tests reales viven en `tests/` y corren con `pnpm test` (Vitest 4.1.12 + plugin de Cloudflare).
10. **Mistral/Resend quedan disponibles** (`@mistralai/mistralai`, `src/Services/resend.js`), por si los usas para IA/emails.
11. **AUTH HIBRIDO**: la tabla `usuarios` NO guarda `contrasena` ni `usuario`. El login (email+password) vive en Supabase Auth. Para crear un usuario, la API usa `crear_usuario_auth()` (admin API) que requiere `SUPABASE_SERVICE_KEY` (service_role) en `.dev.vars`/secrets. Sin esa clave, la creación de usuarios fallará (el login no la necesita).