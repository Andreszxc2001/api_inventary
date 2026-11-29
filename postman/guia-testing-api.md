# API Inventario — Guía de Testing Detallada

Guía de referencia para probar cada endpoint de la API con la URL completa.
Reemplaza el JSON de Postman.

## Configuración previa

| Variable | Valor |
|---|---|
| `baseUrl` | `http://127.0.0.1:8787` (dev con Wrangler) |
| `apiKey` | API key del env `API_KEYS` (dev: `20010926zxcandres`) |
| `email` | Correo del usuario a loguear |
| `password` | Contraseña del usuario |
| `token` | JWT devuelto por el login → se usa en `Authorization` |

## ¿Qué headers se deben enviar en cada petición?

**SÍ.** Toda la API exige la API Key. Las rutas privadas exigen **además** el token del usuario logueado.

| Tipo de ruta | Headers obligatorios |
|---|---|
| **Login** (`POST /api/auth/login`) | `X-API-Key` + `Content-Type: application/json` |
| **Todas las demás** (CRUD, `/me`, `/logout`) | `X-API-Key` + `Authorization: Bearer <token>` (+ `Content-Type: application/json` si el body es JSON) |

Headers exactos:

```
X-API-Key: 20010926zxcandres
Authorization: Bearer eyJhbGciOiJIUzI1NiIs... (el token del login)
Content-Type: application/json   (solo cuando envias body)
```

### ¿Qué pasa si falta algo?

- Sin `X-API-Key` o con API key inválida → **401**
- Sin `Authorization: Bearer` o token vencido/inválido → **401**
- Ruta inexistente → **404**
- Body/parámetros mal → **400 / 401**

### Flujo de prueba recomendado

1. Buscar/crear un usuario y hacer **Login** → guarda el `token` de la respuesta.
2. En todos los demás tests pegar ese token en `Authorization: Bearer <token>`.
3. Recuerda: los IDs de ejemplo (1, 2...) deben reemplazarse con IDs reales de tu BD.

---

## 1. Autenticación

### 1.1 Login (obtiene el token)

```
POST http://127.0.0.1:8787/api/auth/login
```

Headers:
```
X-API-Key: 20010926zxcandres
Content-Type: application/json
```

Body:
```json
{
    "email": "tu@correo.com",
    "password": "tu_password"
}
```

Respuesta esperada: `{ "success": true, "user": {...}, "token": "<JWT>" }`.

**Guardar ese `token`** y usarlo en todas las demás peticiones como `Authorization: Bearer <token>`.

> Rate limit: 5 intentos fallidos en 60s bloquea el login 5 minutos (por IP + email).

### 1.2 Usuario autenticado (`/me`)

```
GET http://127.0.0.1:8787/api/auth/me
```

Headers:
```
X-API-Key: 20010926zxcandres
Authorization: Bearer <token>
```

Sin body. Devuelve: `{ success, user, usuario, credenciales }`.

### 1.3 Logout

```
POST http://127.0.0.1:8787/api/auth/logout
```

Headers:
```
X-API-Key: 20010926zxcandres
Authorization: Bearer <token>
```

Sin body. Invalida la sesión.

---

## 2. Usuarios

> Todas las peticiones de este módulo usan esta base y headers:
> - POST: `http://127.0.0.1:8787/api/usuarios`
> - GET: `http://127.0.0.1:8787/api/usuarios?...`
> - Headers: `X-API-Key: <apiKey>` + `Authorization: Bearer <token>` + (`Content-Type: application/json` en POST)

### 2.1 Crear usuario (login + perfil)

```
POST http://127.0.0.1:8787/api/usuarios
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre": "Juan",
    "apellido": "Perez",
    "id_rol": 1,
    "tipo_documento": "DNI",
    "n_documento": "12345678",
    "n_telefono": "999888777",
    "whatsapp": "999888777",
    "email": "juan@correo.com",
    "password": "Clave123!"
}
```

### 2.2 Editar usuario (cambia email/password si se envian)

```
POST http://127.0.0.1:8787/api/usuarios
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_usuario": 1,
    "nombre": "Juan Carlos",
    "apellido": "Perez",
    "id_rol": 1,
    "n_telefono": "999888777",
    "email": "juan@correo.com",
    "password": "NuevaClave123!"
}
```

### 2.3 Eliminar usuario (baja logica)

```
POST http://127.0.0.1:8787/api/usuarios
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_usuario": 1
}
```

### 2.4 Buscar usuario

```
GET http://127.0.0.1:8787/api/usuarios?action=buscar&termino=juan
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 2.5 Listar usuarios

```
GET http://127.0.0.1:8787/api/usuarios?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 3. Roles

> Base: POST `http://127.0.0.1:8787/api/roles` · GET `http://127.0.0.1:8787/api/roles?...`

### 3.1 Crear rol

```
POST http://127.0.0.1:8787/api/roles
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre_rol": "Jefe de Inventario",
    "descripcion": "Rol para gestionar inventario"
}
```

### 3.2 Editar rol

```
POST http://127.0.0.1:8787/api/roles
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_rol": 1,
    "nombre_rol": "Jefe de Inventario",
    "descripcion": "Rol actualizado"
}
```

### 3.3 Eliminar rol (baja logica)

```
POST http://127.0.0.1:8787/api/roles
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_rol": 1
}
```

### 3.4 Buscar rol

```
GET http://127.0.0.1:8787/api/roles?action=buscar&termino=inventario
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 3.5 Listar roles

```
GET http://127.0.0.1:8787/api/roles?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 4. Permisos

> Base: POST `http://127.0.0.1:8787/api/permisos` · GET `http://127.0.0.1:8787/api/permisos?...`

### 4.1 Crear permiso

```
POST http://127.0.0.1:8787/api/permisos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre_permiso": "Eliminar existencias",
    "descripcion_permiso": "Permite eliminar articulos del inventario",
    "clave": "EXISTENCIAS_DELETE"
}
```

### 4.2 Editar permiso

```
POST http://127.0.0.1:8787/api/permisos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_permiso": 1,
    "nombre_permiso": "Eliminar existencias",
    "descripcion_permiso": "Permiso actualizado",
    "estado": "Activo"
}
```

### 4.3 Eliminar permiso (baja logica)

```
POST http://127.0.0.1:8787/api/permisos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_permiso": 1
}
```

### 4.4 Buscar permiso

```
GET http://127.0.0.1:8787/api/permisos?action=buscar&termino=eliminar
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 4.5 Listar permisos

```
GET http://127.0.0.1:8787/api/permisos?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 5. Módulos

> Base: POST `http://127.0.0.1:8787/api/modulos` · GET `http://127.0.0.1:8787/api/modulos?...`

### 5.1 Crear modulo

```
POST http://127.0.0.1:8787/api/modulos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre_modulo": "Existencias",
    "descripcion_modulo": "Gestion de existencias",
    "clave": "EXISTENCIAS"
}
```

### 5.2 Editar modulo

```
POST http://127.0.0.1:8787/api/modulos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_modulo": 1,
    "nombre_modulo": "Existencias",
    "descripcion_modulo": "Modulo actualizado",
    "estado": "Activo"
}
```

### 5.3 Eliminar modulo (baja logica)

```
POST http://127.0.0.1:8787/api/modulos
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_modulo": 1
}
```

### 5.4 Buscar modulo

```
GET http://127.0.0.1:8787/api/modulos?action=buscar&termino=existencias
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 5.5 Listar modulos

```
GET http://127.0.0.1:8787/api/modulos?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 6. Opciones

> Base: POST `http://127.0.0.1:8787/api/opciones` · GET `http://127.0.0.1:8787/api/opciones?...`

### 6.1 Crear opcion

```
POST http://127.0.0.1:8787/api/opciones
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "id_modulo": 1,
    "nombre_opcion": "Reporte de existencias",
    "descripcion_opcion": "Ver reporte de existencias",
    "clave": "EXISTENCIAS_REPORTE"
}
```

### 6.2 Editar opcion

```
POST http://127.0.0.1:8787/api/opciones
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_opcion": 1,
    "id_modulo": 1,
    "nombre_opcion": "Reporte de existencias",
    "descripcion_opcion": "Opcion actualizada",
    "clave": "EXISTENCIAS_REPORTE",
    "estado": "Activo"
}
```

### 6.3 Eliminar opcion (baja logica)

```
POST http://127.0.0.1:8787/api/opciones
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_opcion": 1
}
```

### 6.4 Buscar opcion

```
GET http://127.0.0.1:8787/api/opciones?action=buscar&termino=reporte
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 6.5 Listar opciones (opcional por id_modulo)

```
GET http://127.0.0.1:8787/api/opciones?action=obtener&id_modulo=1
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 7. Tokens

> Base: POST `http://127.0.0.1:8787/api/tokens` · GET `http://127.0.0.1:8787/api/tokens?...`

### 7.1 Crear token

```
POST http://127.0.0.1:8787/api/tokens
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "id_usuario": 1,
    "horas": 24,
    "longitud": 6
}
```

### 7.2 Verificar token

```
POST http://127.0.0.1:8787/api/tokens
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "verificar",
    "token": "CODG60",
    "id_usuario": 1
}
```

### 7.3 Marcar token como usado

```
POST http://127.0.0.1:8787/api/tokens
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "marcarUsado",
    "id_token": 1
}
```

### 7.4 Eliminar token

```
POST http://127.0.0.1:8787/api/tokens
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_token": 1
}
```

### 7.5 Listar tokens (opcional por id_usuario)

```
GET http://127.0.0.1:8787/api/tokens?action=obtener&id_usuario=1
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 8. RPMO (permisos por rol)

> Base: POST `http://127.0.0.1:8787/api/rpmo` · GET `http://127.0.0.1:8787/api/rpmo?...`

### 8.1 Asignar permisos a un rol (reemplaza todo)

```
POST http://127.0.0.1:8787/api/rpmo
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "asignar",
    "id_rol": 1,
    "asignaciones": [
        {
            "id_modulo": 1,
            "id_opcion": 1,
            "id_permiso": 1
        },
        {
            "id_modulo": 2,
            "id_opcion": 3,
            "id_permiso": 2
        }
    ]
}
```

### 8.2 Eliminar todos los permisos de un rol

```
POST http://127.0.0.1:8787/api/rpmo
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminarRol",
    "id_rol": 1
}
```

### 8.3 Eliminar una asignacion especifica

```
POST http://127.0.0.1:8787/api/rpmo
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminarUno",
    "id_rol": 1,
    "id_modulo": 1,
    "id_opcion": 1,
    "id_permiso": 1
}
```

### 8.4 Ver permisos de un rol

```
GET http://127.0.0.1:8787/api/rpmo?action=buscar&id_rol=1
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

### 8.5 Listar todas las asignaciones RPMO

```
GET http://127.0.0.1:8787/api/rpmo?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 9. Clientes

> Base: POST `http://127.0.0.1:8787/api/clientes` · GET `http://127.0.0.1:8787/api/clientes?...`
>
> Requiere el módulo `clientes` / opción `manage_clients` en las credenciales (el rol Administrador tiene acceso total).
> `detalles` es una lista opcional de detalles dinámicos (`campo` + `valor`): preferencias, alergias, cumpleaños, etc.
> Si envías `detalles` al **editar**, la lista reemplaza los detalles actuales del cliente.

### 9.1 Crear cliente (con detalles)

```
POST http://127.0.0.1:8787/api/clientes
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre_cliente": "Andres Perez",
    "tipo_documento": "CC",
    "numero_documento": "1020304050",
    "telefono": "3001112233",
    "correo": "andres@correo.com",
    "detalles": [
        { "campo": "preferencia_mesa", "valor": "Mesa exterior" },
        { "campo": "alergias", "valor": "Gluten" },
        { "campo": "cumpleanos", "valor": "1995-08-12" }
    ]
}
```

> `tipo_documento` permitido: `CC`, `NIT`, `PT`, `TI`, `OTROS`.
> `numero_documento` es único; repetirlo devuelve `400`.

### 9.2 Editar cliente (actualiza detalles en línea)

```
POST http://127.0.0.1:8787/api/clientes
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_cliente": 1,
    "nombre_cliente": "Andres Perez",
    "telefono": "3009998877",
    "detalles": [
        { "campo": "preferencia_mesa", "valor": "Mesa interior" },
        { "campo": "descuento_frecuente", "valor": "10%" }
    ]
}
```

### 9.3 Eliminar cliente (baja lógica)

```
POST http://127.0.0.1:8787/api/clientes
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_cliente": 1
}
```

> También da de baja los detalles del cliente.

### 9.4 Buscar clientes

```
GET http://127.0.0.1:8787/api/clientes?action=buscar&termino=andres
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

Busca por `nombre_cliente`, `numero_documento`, `correo` y `telefono`. Devuelve cada cliente con su lista `detalles`.

### 9.5 Listar clientes

```
GET http://127.0.0.1:8787/api/clientes?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

Filtros opcionales: `?id_cliente=1`, `?tipo_documento=CC`, `?numero_documento=1020304050`.

### 9.6 Detalles dinámicos (acciones `detalle_*`)

```
POST http://127.0.0.1:8787/api/clientes
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

Crear un detalle:

```json
{
    "action": "detalle_crear",
    "id_cliente": 1,
    "campo": "alergias",
    "valor": "Gluten"
}
```

Actualizar un detalle:

```json
{
    "action": "detalle_actualizar",
    "id_detalle_cliente": 1,
    "valor": "Frutos secos"
}
```

Eliminar un detalle (baja lógica):

```json
{
    "action": "detalle_eliminar",
    "id_detalle_cliente": 1
}
```

Listar los detalles de un cliente:

```
GET http://127.0.0.1:8787/api/clientes?action=detalle_obtener&id_cliente=1
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 10. Proveedores

> Base: POST `http://127.0.0.1:8787/api/proveedores` · GET `http://127.0.0.1:8787/api/proveedores?...`
>
> Requiere el módulo `proveedores` / opción `manage_suppliers` en las credenciales (el rol Administrador tiene acceso total).
> `detalles` es una lista opcional de detalles dinámicos (`campo` + `valor`): días de crédito, contacto secundario, banco, etc.
> Si envías `detalles` al **editar**, la lista reemplaza los detalles actuales del proveedor.

### 10.1 Crear proveedor (con detalles)

```
POST http://127.0.0.1:8787/api/proveedores
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "crear",
    "nombre_proveedor": "Distribuciones Andina S.A.S.",
    "responsabilidad_tributaria": "Persona Natural",
    "tipo_documento": "NIT",
    "numero_documento": "900123456-7",
    "descripcion": "Proveedor de insumos, atencion en Bogota",
    "detalles": [
        { "campo": "dias_credito", "valor": "30 dias" },
        { "campo": "banco", "valor": "Bancolombia" },
        { "campo": "tipo_cuenta", "valor": "Ahorros" },
        { "campo": "numero_cuenta", "valor": "123-456789-00" }
    ]
}
```

> `responsabilidad_tributaria` permitida: `Persona Natural`, `Persona Jurídica`.
> `tipo_documento` permitido: `CC`, `NIT`, `PT`, `TI`, `OTROS`.
> `numero_documento` es único; repetirlo devuelve `400`.

### 10.2 Editar proveedor (actualiza detalles en línea)

```
POST http://127.0.0.1:8787/api/proveedores
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "editar",
    "id_proveedor": 1,
    "nombre_proveedor": "Distribuciones Andina S.A.S.",
    "responsabilidad_tributaria": "Persona Jurídica",
    "detalles": [
        { "campo": "dias_credito", "valor": "45 dias" },
        { "campo": "contacto_secundario", "valor": "Juan Perez - 3001234567" }
    ]
}
```

### 10.3 Eliminar proveedor (baja lógica)

```
POST http://127.0.0.1:8787/api/proveedores
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

```json
{
    "action": "eliminar",
    "id_proveedor": 1
}
```

> También da de baja los detalles del proveedor.

### 10.4 Buscar proveedores

```
GET http://127.0.0.1:8787/api/proveedores?action=buscar&termino=andina
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

Busca por `nombre_proveedor`, `numero_documento` y `descripcion`. Devuelve cada proveedor con su lista `detalles`.

### 10.5 Listar proveedores

```
GET http://127.0.0.1:8787/api/proveedores?action=obtener
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

Filtros opcionales: `?id_proveedor=1`, `?tipo_documento=NIT`, `?numero_documento=900123456-7`, `?responsabilidad_tributaria=Persona%20Natural`.

### 10.6 Detalles dinámicos (acciones `detalle_*`)

```
POST http://127.0.0.1:8787/api/proveedores
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`, `Content-Type: application/json`

Crear un detalle:

```json
{
    "action": "detalle_crear",
    "id_proveedor": 1,
    "campo": "dias_credito",
    "valor": "30 dias"
}
```

Actualizar un detalle:

```json
{
    "action": "detalle_actualizar",
    "id_detalle_proveedor": 1,
    "valor": "60 dias"
}
```

Eliminar un detalle (baja lógica):

```json
{
    "action": "detalle_eliminar",
    "id_detalle_proveedor": 1
}
```

Listar los detalles de un proveedor:

```
GET http://127.0.0.1:8787/api/proveedores?action=detalle_obtener&id_proveedor=1
```

Headers: `X-API-Key`, `Authorization: Bearer <token>`

---

## 9. Mesas y Cocina

Ejecuta primero `src/config/migraciones/011_mesas_cocina.sql` en Supabase. Necesitas permisos `mesas.manage_tables` y `cocina.view_kitchen` (o rol `Administrador`).

### 9.1 Crear mesa

```
POST http://127.0.0.1:8787/api/mesas
```

```json
{
    "action": "crear",
    "nombre": "Mesa 1",
    "capacidad": 4,
    "estado": "DISPONIBLE",
    "activo": true
}
```

### 9.2 Mapa de mesas

```
GET http://127.0.0.1:8787/api/mesas?action=mapa
```

Devuelve `id_venta`, `total`, `estado_venta` y `minutos_abiertos` por mesa.

### 9.3 Acciones de mesa

```json
{ "action": "reservar", "id_mesa": 1 }
{ "action": "liberar", "id_mesa": 1 }
{ "action": "ocupar", "id_mesa": 1 }
{ "action": "cambiar_mesa", "id_venta": 10, "id_mesa": 2 }
```

### 9.4 Abrir pedido en mesa

```
POST http://127.0.0.1:8787/api/ventas
```

```json
{
    "action": "crear",
    "tipo_servicio": "MESA",
    "id_mesa": 1,
    "confirmar": true,
    "detalles": [{ "id_producto": 1, "cantidad": 2 }]
}
```

La mesa pasa a `OCUPADA` por trigger. No se puede abrir una segunda venta sobre la misma mesa.

### 9.5 Cocina

```
GET http://127.0.0.1:8787/api/cocina
GET http://127.0.0.1:8787/api/cocina?desde=2026-11-28T12:00:00.000Z
```

Cambiar estado:

```json
{ "action": "cambiar_estado", "id_venta": 10, "estado": "PREPARANDO" }
```

Transiciones: `CONFIRMADO → PREPARANDO → LISTO → ENTREGADO`. La mesa se libera al entregar con pago `CONFIRMADO` que cubra el total.

---

## Resumen de errores

| Código | Significado |
|---|---|
| `401` | Falta `X-API-Key`/token, API key o token inválido/vencido, o credenciales de login incorrectas |
| `400` | Validación fallida o `action` incorrecto en el body |
| `404` | Ruta inexistente (`Route not found`) |