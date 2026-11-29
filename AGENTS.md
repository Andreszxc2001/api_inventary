# AGENTS.md — API Inventario/POS (Colombia)

Una sola Cloudflare Worker sirve el front estático y la app móvil; Supabase (Postgres + Auth + RLS) es la BD.

## Comandos y estado real del toolchain
- Gestor es **pnpm** (`pnpm-lock.yaml`, `pnpm-workspace.yaml`), no npm. `pnpm install`; si pide builds, `pnpm approve-builds` / `pnpm rebuild` (el workspace bloquea builds de `esbuild`, `sharp`, `workerd`).
- Dev: `pnpm dev` o `pnpm start` (= `wrangler dev`, `http://127.0.0.1:8787`). Script suelto: `npx wrangler dev src/index.js`.
- Verificación antes de cerrar: `npx wrangler deploy --dry-run` (verificado, no despliega). Deploy: `npx wrangler deploy`; logs: `npx wrangler tail`; secretos: `npx wrangler secret put <NAME>`.
- No hay scripts de lint, typecheck ni format. `.prettierrc` existe (tabs, comillas simples, `printWidth: 140`) pero prettier no está instalado.
- Tests: `pnpm test` = `node node_modules/vitest/vitest.mjs run` (Vitest `~4.1.12` + `@cloudflare/vitest-pool-workers/cloudflareTest`), 23/23 casos verificado. `test/` está en `.gitignore` (experimentos); la suite versionada vive en `tests/`. `.npmrc` usa `verify-deps-before-run=false` por el lock de `miniflare` con `wrangler dev` activo.

## Cómo está cableado
- `src/index.js` → `src/config/core/handler.js` → `src/config/core/router.js`. Ahí viven `registerRoute(method, path, handler)`, la autenticación por ruta y `errorResponse`.
- Capas: `src/models/Model_*.js` → `src/controllers/Controller_*.js` → `src/Services/inventario.js` / `supabase.js`. Referencias: `Controller_ventas.js` + `Model_ventas.js` (flujo complejo) y `src/controllers/base.js` (`crearControlador`) para CRUD simple.
- Endpoint: `GET /api/<recurso>` lista; `POST /api/<recurso>` con `{ action: crear|editar|eliminar|buscar|obtener|<propia> }`. Cada `action` se traduce a permiso en `src/config/config/permissions.js` (`ACCIONES`, `RECURSOS`): registra ahí recurso y acción nuevos. `src/functions/rbac.js` (`exigirPermiso`) aplica RBAC; rol `Administrador` tiene bypass.
- Consultas con JWT del usuario: `new Modelo(env, metadata.access_token)`; `src/Services/supabase.js` lo adjunta para que RLS vea `auth.uid()`. No uses la service key en consultas de usuario.
- Seguridad transversal en `src/config/security/*`: CORS, dominio, `X-API-Key`, rate limit de login, payload, headers. Toda request exige `X-API-Key`; las privadas además `Authorization: Bearer <token>`. Ejemplos en `postman/guia-testing-api.md` (no copies su key al código).
- Front: `public/` se sirve por el binding `ASSETS`; con `not_found_handling: "none"`, lo que no existe en `public/` cae al Worker. El JS de página en `public/assets/js/pages/*.js` usa `API.get()` / `API.post()` de `public/assets/js/api.js`; `layout.js` arma el menú desde `data-pagina` / `data-menu` / `data-pagina-actual` del `<body>`. Gráficos: ApexCharts (`public/assets/vendor/apexcharts`).
- Esquema: `src/config/db.sql` + `src/config/migracion_restaurantes_comidas_rapidas.sql`. Hay RPCs de negocio en `src/config/migraciones/` (001 cimientos, 011 mesas/cocina, 012 POS, 013 conteo); ventas/compras/caja aún combinan RPC con secuencias (ver `ROADMAP.md` y `docs/PENDIENTES.md`).
- Worker con `nodejs_compat`: usa `fetch`/`crypto`, evita `fs` y módulos nativos de Node.

## Reglas al tocar código
1. Lee el módulo de referencia antes de escribir; copia su estilo (comentarios en español, bloques `//----//`), sin frameworks nuevos.
2. Alcance: tu módulo + `router.js` + `permissions.js` + migración si hace falta; lo ajeno va a `docs/PENDIENTES.md`. Trabajo por módulos en worktrees: orden y conflictos en `README_ORDEN.md` (los specs están en `agentes_opencode/agentes/`, no en `agentes/`).
3. SQL en archivo nuevo `src/config/migraciones/NNN_<nombre>.sql`, idempotente, con RLS y políticas; nunca borrar columnas.
4. Auditoría y soft delete: `creado_por`, `actualizado_por`, `eliminado_por`, `fecha_*`. Nunca `DELETE` físico: usa `Supabase.eliminarLogico`.
5. Stock/dinero: recalcula totales en servidor; hoy no hay atomicidad (sin RPC), así que no asumas transacción: documenta el riesgo o implementa la RPC.
6. Errores: usa las clases de `src/config/config/errors.js`; no filtres mensajes internos ni hagas `console.log` de bodies, tokens ni secretos.
7. Secretos: `.dev.vars` local o `wrangler secret put`; nunca en el repo ni en `public/` (la `X-API-Key` pública de `config.js` es intencional). No existe `.dev.vars.example`.
8. Cierre: dry-run + flujo Postman/curl contra Supabase, borra datos de prueba; actualiza `ROADMAP.md` y escribe `docs/<modulo>.md` (la carpeta `docs/` aún no existe). Ante ambigüedad, toma la decisión segura y anótala en `docs/PENDIENTES.md`.

## Entrega del agente
Resumen: implementado, archivos tocados, decisiones, cómo probarlo, pendientes.
