(function (global) {
    'use strict';

    const PAGINAS = {
        'index.html': {
            titulo: 'Inicio de sesión',
            modulo: 'Acceso',
            resumen: 'Es la puerta de entrada a Noventra. Valida correo y contraseña, guarda la sesión y lleva al panel de control.',
            pasos: [
                'Escribe el correo del usuario registrado y su contraseña.',
                'Marca «Recordar correo» si quieres que el navegador lo precargue la próxima vez.',
                'Pulsa «Iniciar sesión». El sistema valida los campos antes de enviar.',
                'Tras entrar, consulta el perfil con /api/auth/me y abre dashboard.html.',
                'Si la sesión expiró, al llegar aquí verás el aviso correspondiente.'
            ],
            campos: ['email', 'password', 'Ver contraseña', 'Recordar correo'],
            acciones: ['POST /api/auth/login', 'GET /api/auth/me'],
            errores: [
                'Credenciales inválidas: revisa correo y contraseña.',
                'Correo no válido: el navegador exige formato de email.',
                'Si el sistema está temporalmente bloqueado por intentos fallidos, espera antes de volver a intentar.',
                'Si /api/auth/me falla, se entra con el token pero el perfil puede quedar incompleto.'
            ],
            consejos: [
                'Esta pantalla no crea usuarios; eso se hace en Configuración > Usuarios.',
                'No hay recuperación de contraseña en esta versión: un administrador debe gestionar el usuario.'
            ],
            noHace: ['No registra usuarios', 'No recupera contraseñas', 'No elige el destino según el rol'],
            sugerencias: ['¿Cómo ingreso al sistema?', '¿Qué hago si olvidé mi contraseña?', '¿Qué es Noventra?']
        },
        'dashboard.html': {
            titulo: 'Panel de control',
            modulo: 'Dashboard',
            resumen: 'Resume el negocio con KPIs, gráficas y tablas de ventas, productos, inventario y caja para un periodo seleccionable.',
            pasos: [
                'Elige el periodo: Hoy, Ayer, 7 días, Mes o Personalizado.',
                'Si eliges Personalizado, escribe Desde y Hasta en formato de fecha.',
                'Elige la granularidad: por día o por hora, y qué estados de venta quieres incluir.',
                'Pulsa «Aplicar» para recalcular. Las etiquetas de fecha están en hora de Bogotá.',
                'Revisa ingresos, pedidos, ticket promedio, márgenes, cancelaciones, valor de inventario y efectivo esperado.',
                'Usa los enlaces para ir a reportes, productos o al listado de ventas.'
            ],
            campos: ['rango-tipo', 'rango-desde', 'rango-hasta', 'rango-granularidad', 'rango-estados', 'Botón Aplicar'],
            acciones: [
                'GET /api/dashboard?widget=kpis|serie|productos|ultimas_ventas|heatmap|inventario|caja',
                'GET /api/auth/me para decidir qué bloques se muestran'
            ],
            errores: [
                'Si un widget falla, aparece un botón «Reintentar» solo para ese bloque.',
                '«Sin datos para el periodo seleccionado» significa que no hay información en ese rango.',
                'Cambiar granularidad o estados requiere pulsar Aplicar para que se refleje.'
            ],
            consejos: [
                'El estado por defecto es ENTREGADO, así que las ventas confirmadas pueden no aparecer hasta cambiar el filtro.',
                'No edita nada: es una pantalla de solo lectura.'
            ],
            noHace: ['No crea ni anula ventas', 'No exporta CSV desde aquí', 'No actualiza automáticamente'],
            sugerencias: ['¿Qué muestra el panel?', '¿Cómo interpreto el margen?', '¿Por qué no veo mis ventas?']
        },
        'ventas/pos.html': {
            titulo: 'Punto de venta (POS)',
            modulo: 'Ventas',
            resumen: 'Venta rápida en mostrador: busca productos, arma el carrito, elige servicio y cliente, cobra con pagos mixtos e imprime el ticket.',
            pasos: [
                'Busca un producto con F2 por nombre o usa F4 para leer código de barras y Enter.',
                'Agrega productos desde la grilla o por búsqueda; el stock agotado aparece deshabilitado.',
                'Ajusta cantidades con + y −, quita líneas o limpia el carrito completo.',
                'Elige tipo de servicio: MOSTRADOR, DOMICILIO, MESA u otro soportado; si es domicilio escribe la dirección.',
                'Selecciona el cliente del datalist o crea uno rápido desde el botón correspondiente.',
                'Pulsa «Cobrar» (Ctrl+Enter), revisa el resumen y registra uno o varios pagos que sumen exactamente el total.',
                'Confirma: se crea la venta, se confirma, se paga y se abre el ticket para imprimir.',
                'Si solo quieres enviar a cocina sin cobrar, usa «Enviar a cocina sin cobrar»: confirma el inventario, deja la venta en CONFIRMADO y no registra pagos.'
            ],
            campos: ['Buscador y código de barras', 'Categorías', 'Carrito', 'tipo-servicio', 'id-mesa', 'cliente', 'direccion', 'observaciones', 'Subtotal, descuento, impuesto y total', 'Modal de pagos'],
            acciones: [
                'GET /api/productos',
                'GET /api/ventas?action=buscar_productos',
                'GET /api/clientes',
                'GET /api/mesas',
                'GET /api/ventas?action=turno_actual',
                'POST /api/clientes action=crear',
                'POST /api/caja action=turno_abrir',
                'POST /api/ventas action=crear|pagar',
                'GET /api/ventas?action=ticket'
            ],
            errores: [
                'Sin turno de caja abierto no se puede cobrar: se intenta abrir el primer turno con saldo inicial 0.',
                'La suma de los pagos debe ser igual al total; el cambio es solo informativo.',
                'El cliente debe elegirse de la lista, no basta con escribir texto libre.',
                'Mesa y domicilio exigen sus datos correspondientes.',
                'Si falla el pago después de crear la venta, la venta queda creada/confirmada y debe revisarse en el listado.'
            ],
            consejos: [
                'Los resultados de búsqueda remota se pintan, pero para agregarlos el producto debe estar en el catálogo cargado.',
                'El botón de imprimir llama al navegador; no imprime automáticamente.',
                'Si el servicio es Mesa, el cliente se resuelve como Consumidor Final desde la BD; no depende del id.',
                'No genera voucher PDF: para eso abre el detalle de la venta.'
            ],
            noHace: ['No genera voucher en PDF', 'No edita ventas', 'No guarda el cambio entregado', 'No abre turno con saldo distinto de 0'],
            sugerencias: ['¿Cómo cobro una venta?', '¿Qué hago si no hay turno de caja?', '¿Cómo envío un pedido a cocina?']
        },
        'ventas/crear_venta.html': {
            titulo: 'Nueva venta',
            modulo: 'Ventas',
            resumen: 'Alta manual de venta con cliente, caja, productos, un pago y comprobante opcional. Al guardar abre el detalle de la venta.',
            pasos: [
                'Escribe al menos 2 caracteres en Cliente, Caja o Producto y espera a que aparezcan sugerencias.',
                'Elige un resultado con clic o Enter; Escape cierra la lista. Los IDs quedan en campos ocultos.',
                'En Productos indica cantidad y descuento, pulsa «Agregar» y repite para cada línea.',
                'Revisa subtotal, descuento y total en el resumen; quita líneas con «Quitar» si hace falta.',
                'Selecciona forma de pago, referencia, tipo de servicio, dirección y observaciones.',
                'Adjunta un comprobante PDF o imagen de hasta 10 MB si lo tienes.',
                'Pulsa «Registrar venta». El servidor recalcula totales, descuenta stock y guarda el pago.',
                'Si el comprobante falla, se avisa pero la venta queda guardada y se abre su detalle.'
            ],
            campos: ['Buscador de cliente', 'Buscador de caja', 'Buscador de producto', 'Cantidad', 'Descuento', 'Forma de pago', 'Referencia', 'Archivo comprobante', 'tipo-servicio', 'direccion', 'observaciones'],
            acciones: [
                'GET /api/clientes?action=buscar',
                'GET /api/caja?action=buscar',
                'GET /api/ventas?action=buscar_productos',
                'POST /api/ventas action=crear',
                'POST /api/ventas con FormData action=subir_comprobante'
            ],
            errores: [
                'Debes elegir cliente y caja desde las sugerencias; el texto suelto no guarda el ID.',
                'Cantidad debe ser mayor que 0 y descuento no puede superar el valor bruto de la línea.',
                'El comprobante debe ser PDF, PNG, JPG, JPEG o WEBP y pesar máximo 10 MB.',
                'Si el servidor no devuelve id_venta, el alta se considera fallida.'
            ],
            consejos: [
                'Esta pantalla usa un solo pago igual al total; para pagos mixtos usa el POS.',
                'Aquí no se valida stock al agregar: el backend lo descuenta al registrar.',
                'No crea clientes ni cajas; solo los busca y enlaza a crear caja.'
            ],
            noHace: ['No calcula impuesto en pantalla', 'No permite pagos mixtos', 'No imprime ticket', 'No edita cantidades desde la tabla'],
            sugerencias: ['¿Cómo registro una venta?', '¿Qué archivos puedo subir?', '¿Qué pasa si falla el comprobante?']
        },
        'ventas/list_venta.html': {
            titulo: 'Listado de ventas',
            modulo: 'Ventas',
            resumen: 'Consulta y filtra ventas, ve métricas del día y del mes, y gestiona confirmación, pago, reapertura y anulación.',
            pasos: [
                'Revisa las tarjetas de Ventas hoy, Ingresos hoy, Ticket promedio y Ventas del mes.',
                'Filtra por texto, estado, caja, fecha Desde y fecha Hasta; «Limpiar» restablece los filtros.',
                'En la tabla verás fecha, cliente, productos, caja, total, estado y comprobante.',
                'Según el estado aparecen acciones: Confirmar en PENDIENTE, Marcar como pagada en CONFIRMADO, Reabrir en ENTREGADO y Anular cuando aplique.',
                'Para anular, abre el modal, escribe el motivo y confirma.',
                'Pulsa el número de venta o la acción de ver para abrir el detalle.'
            ],
            campos: ['f-buscar', 'f-estado', 'f-caja', 'f-desde', 'f-hasta', 'Tabla de ventas', 'Modal Anular venta'],
            acciones: ['GET /api/ventas', 'GET /api/caja', 'POST /api/ventas action=confirmar|marcar_pagada|reabrir|cancelar'],
            errores: [
                'Los filtros se aplican sobre los datos ya cargados: no hay paginación ni filtro en servidor en esta pantalla.',
                'Una venta CANCELADA no se reabre; crea una venta nueva.',
                'Anular exige motivo.',
                'Si falla el listado, la tabla muestra el error y las métricas quedan en cero.'
            ],
            consejos: [
                '«Pagada» es la etiqueta visible del estado ENTREGADO.',
                'Marcar pagada exige que los abonos confirmados sumen el total de la venta.',
                'Las acciones de cambio de estado dependen del permiso ventas.update.'
            ],
            noHace: ['No edita productos ni totales', 'No elimina físicamente ventas', 'No descarga facturas', 'No exporta a Excel'],
            sugerencias: ['¿Cómo anulo una venta?', '¿Qué significa Pagada?', '¿Cómo reabro una venta?']
        },
        'ventas/detalle_venta.html': {
            titulo: 'Detalle de venta',
            modulo: 'Ventas',
            resumen: 'Muestra toda la información de una venta, permite marcarla como pagada o reabrirla, subir comprobante y ver/descargar el voucher PDF.',
            pasos: [
                'La página lee el id desde ?id o ?id_venta y carga la venta con action=ticket.',
                'Revisa cabecera, cliente, documento, caja, forma de pago, tipo de servicio, vendedor, ítems, descuentos, IVA y total.',
                'En «Ver voucher» se genera un PDF en el navegador y se muestra sin descargar; también puedes abrirlo en pestaña o descargarlo.',
                'Si la venta está CONFIRMADO y tienes permiso, usa «Marcar como pagada».',
                'Si está ENTREGADO, usa «Reabrir venta» para devolverla a CONFIRMADO.',
                'En el bloque de comprobante puedes ver el archivo actual o subir uno nuevo PDF/imagen de hasta 10 MB.',
                '«Volver» regresa al listado y «Nueva venta» abre el alta manual.'
            ],
            campos: ['Badge de estado', 'Datos de cliente y caja', 'Tabla de productos', 'Resumen de totales', 'Lista de pagos', 'Comprobante', 'Botones de estado', 'Modal del visor PDF'],
            acciones: [
                'GET /api/ventas?action=ticket&id_venta',
                'GET /api/caja',
                'POST /api/ventas action=marcar_pagada|reabrir',
                'POST /api/ventas con FormData action=subir_comprobante'
            ],
            errores: [
                'Sin id en la URL aparece «No se indico la venta a consultar».',
                'Marcar pagada solo aplica a CONFIRMADO y exige que los abonos confirmados cubran el total.',
                'Reabrir solo aplica a ENTREGADO; una venta CANCELADO no se reabre.',
                'El visor PDF avisa si aún no se generó la vista previa al pulsar «Abrir en pestaña».'
            ],
            consejos: [
                'El voucher se dibuja en el navegador con jsPDF: no reemplaza una factura electrónica ni se guarda en el servidor.',
                'El IVA lo calcula el Worker con IVA_PORCENTAJE (por defecto 19 %) salvo que la venta sea exenta; el voucher solo muestra el resultado.',
                'Los abonos mostrados suman solo pagos en estado CONFIRMADO.',
                'No se pueden editar ítems ni totales desde este detalle.'
            ],
            noHace: ['No anula desde el detalle', 'No envía factura por correo', 'No guarda el voucher en servidor', 'No edita líneas de venta'],
            sugerencias: ['¿Cómo veo el voucher?', '¿Cómo se calcula el IVA?', '¿Cómo marco una venta como pagada?']
        },
        'productos/view_productos.html': {
            titulo: 'Formulario de productos',
            modulo: 'Productos',
            resumen: 'Alta y edición de productos en dos pasos: datos generales y receta con insumos, mermas, costo y margen.',
            pasos: [
                'En Paso 1 escribe el nombre, elige categoría, SKU, tipo de producto y precio de venta.',
                'Define stock mínimo, disponibilidad y si controla stock de producto terminado.',
                'Pulsa «Registrar» o «Guardar». Si es PREPARADO o ELABORADO, abre el Paso 2 para la receta.',
                'En Paso 2 elige insumo, cantidad, unidad y porcentaje de merma, y pulsa «Agregar».',
                'Revisa costo total, margen y margen porcentual; el aviso aparece si el margen baja de 30 %.',
                'Pulsa «Guardar receta» para persistir las líneas.',
                '«Recalcular costos» actualiza costos de todos los productos desde el backend.'
            ],
            campos: ['id_producto', 'nombre_producto', 'categoria', 'sku', 'tipo_producto', 'precio_venta', 'stock_minimo', 'disponible', 'controla_stock_terminado', 'Editor de receta'],
            acciones: [
                'GET /api/categorias',
                'GET /api/articulos',
                'GET /api/unidades',
                'POST /api/productos action=crear|editar',
                'POST /api/productos action=receta_obtener|receta_guardar|recalcular_costos'
            ],
            errores: [
                'Nombre y precio de venta son obligatorios.',
                'La cantidad de la receta debe ser mayor que 0 y la merma entre 0 y 99.',
                '«Guardar receta» requiere que el producto ya esté registrado.',
                'Si la receta falla al guardar el producto, el producto se crea igual y aparece un aviso.'
            ],
            consejos: [
                'PREPARADO y ELABORADO usan receta; DIRECTO no la necesita.',
                'El precio del Paso 1 se copia al Paso 2 para calcular el margen.',
                'El listado y la edición rápida están en «Gestionar lista de productos».'
            ],
            noHace: ['No muestra el listado', 'No crea categorías ni unidades', 'No ajusta stock directamente'],
            sugerencias: ['¿Cómo creo un producto?', '¿Cómo armo una receta?', '¿Qué significa margen bajo?']
        },
        'productos/lista_productos.html': {
            titulo: 'Lista de productos',
            modulo: 'Productos',
            resumen: 'Consulta, filtra, edita rápido, da de baja y edita recetas de productos desde modales.',
            pasos: [
                'Revisa las tarjetas de total, activos, con receta y stock bajo.',
                'Filtra por categoría, estado (activo, inactivo, stock bajo o agotado) o texto.',
                'Pulsa «Editar» para abrir el modal con nombre, categoría, SKU, tipo, precio y stock.',
                'Pulsa «Editar receta» para cargar, agregar, quitar y recalcular insumos.',
                'Pulsa «Eliminar» para dar de baja lógicamente el producto.',
                '«Nuevo producto» lleva al formulario completo.'
            ],
            campos: ['filtro-categoria-productos', 'filtro-estado-productos', 'Input buscar', 'Tabla de productos', 'Modal editar', 'Modal receta', 'Modal eliminar'],
            acciones: [
                'GET /api/productos',
                'GET /api/categorias',
                'GET /api/articulos',
                'GET /api/unidades',
                'POST /api/productos action=editar|eliminar|receta_obtener|receta_guardar'
            ],
            errores: [
                'Los filtros son locales: no hay paginación ni búsqueda en servidor aquí.',
                'La receta bloquea insumos repetidos y exige cantidad y merma válidas.',
                'La eliminación es lógica: el producto deja de aparecer pero no se borra de la base.'
            ],
            consejos: [
                'Los estados se calculan en pantalla según disponible, stock y stock mínimo.',
                'El modal de receta muestra costo estimado, no margen.',
                'Para recalcular costos globalmente usa el formulario de productos.'
            ],
            noHace: ['No crea productos', 'No ajusta stock', 'No exporta ni pagina'],
            sugerencias: ['¿Cómo edito un producto?', '¿Cómo veo stock bajo?', '¿Qué significa baja lógica?']
        },
        'inventario/view_inventario.html': {
            titulo: 'Inventario',
            modulo: 'Inventario',
            resumen: 'Panel completo de artículos, categorías, unidades, lotes, kardex, alertas y conteo físico.',
            pasos: [
                'Revisa las métricas de artículos, con stock OK, stock bajo y agotados.',
                'En «Artículos» busca, filtra por categoría, crea, edita, ajusta stock o da de baja.',
                'En «Categorías» crea, edita o elimina categorías de ARTICULO, PRODUCTO o AMBOS.',
                'En «Unidades» crea unidades, define factor a base y usa el conversor rápido.',
                'En «Lotes» filtra por artículo, estado o días para vencer; bloquea, desbloquea o marca vencidos.',
                'En «Kardex» consulta movimientos por artículo, fecha y tipo.',
                'En «Alertas» elige 3, 7, 15 o 30 días y revisa stock bajo, lotes por vencer y agotados.',
                'En «Conteo físico» escribe la observación, carga artículos, digita cantidades contadas y envía.'
            ],
            campos: ['7 pestañas', 'Buscadores y filtros', 'Modales de artículo, ajuste y movimiento', 'Importar Excel/CSV', 'Conteo físico'],
            acciones: [
                'GET /api/articulos',
                'GET /api/categorias',
                'GET /api/unidades',
                'GET /api/lotes',
                'GET /api/movimientos-inventario',
                'POST /api/articulos action=crear|editar|ajustar_stock|alertas|conteo|importar|eliminar',
                'POST /api/categorias action=crear|editar|eliminar',
                'POST /api/unidades action=crear|editar|convertir|eliminar',
                'POST /api/lotes action=bloquear|desbloquear|marcar_vencidos'
            ],
            errores: [
                'Ajustes y movimientos exigen cantidad mayor que 0 y motivo.',
                'La importación valida cabeceras y números; el botón Importar se habilita solo si no hay errores.',
                'El conteo exige observación y al menos una línea.',
                'Los lotes llegan desde recepciones de compras; aquí no se crean manualmente.'
            ],
            consejos: [
                'Stock bajo se determina comparando con el mínimo del artículo.',
                'El kardex es solo consulta: no se editan movimientos.',
                'Las bajas son lógicas y el kardex conserva el historial.'
            ],
            noHace: ['No crea lotes manualmente', 'No exporta kardex', 'No gestiona bodegas ni transferencias', 'No calcula costos en el cliente'],
            sugerencias: ['¿Cómo ajusto stock?', '¿Cómo importo artículos?', '¿Qué es el kardex?']
        },
        'compras/view_compras.html': {
            titulo: 'Listado de compras',
            modulo: 'Compras',
            resumen: 'Gestiona el ciclo de compras: búsqueda, detalle, edición, recepción por líneas con lotes, estados, sugerencias y alertas de precio.',
            pasos: [
                'Busca por factura, proveedor, estado u observaciones, o filtra por fecha, estado y proveedor.',
                'Pulsa «Ver detalle» para abrir el modal con líneas, totales y botones según el estado.',
                'En BORRADOR puedes editar artículos y precios o enviar a PENDIENTE.',
                'En PENDIENTE o RECIBIDA_PARCIAL registra la recección: cantidad, lote y vencimiento cuando aplique.',
                'Puedes volver a BORRADOR si aún no se recibió nada, o cancelar con motivo.',
                'Usa «Alertas de precio», «Generar compra sugerida» y «Ver historial» para apoyar la decisión.',
                '«Editar datos/PDF» permite corregir proveedor, factura, fecha, descuento, observaciones y subir el PDF.'
            ],
            campos: ['Buscador', 'Filtros de fecha/estado/proveedor', 'Tabla de compras', 'Modal detalle', 'Modal recepción', 'Modal cancelar', 'Modales de sugerir, alertas e historial'],
            acciones: [
                'GET /api/compras',
                'GET /api/compras?id_compra',
                'GET /api/proveedores',
                'GET /api/articulos',
                'POST /api/compras action=buscar|editar|pendiente|borrador|recibir|cancelar|eliminar',
                'POST /api/compras con FormData action=subir_factura',
                'POST /api/compras action=sugerir|alerta_precio|historial_precios'
            ],
            errores: [
                'Solo se pueden editar artículos y precios en BORRADOR.',
                'La recepción no puede superar la cantidad pendiente y exige lote/fecha si el artículo controla vencimiento.',
                'El PDF debe ser .pdf y pesar máximo 10 MB; si falla, la compra ya quedó guardada.',
                'Una compra RECIBIDA_PARCIAL no vuelve directamente a BORRADOR.'
            ],
            consejos: [
                'Recibir una compra impacta stock y kardex desde el backend.',
                'El PDF se enlaza, no se genera desde el sistema.',
                'La sugerencia puede crear la compra en BORRADOR o llevar el borrador al formulario.'
            ],
            noHace: ['No genera PDF', 'No permite recepciones con varios lotes por línea', 'No pagina ni exporta'],
            sugerencias: ['¿Cómo recibo una compra?', '¿Qué estados tiene una compra?', '¿Cómo subo la factura?']
        },
        'compras/crear_compra.html': {
            titulo: 'Nueva compra',
            modulo: 'Compras',
            resumen: 'Alta de compra con proveedor, artículos, cantidades, precios, descuentos, IVA, factura PDF y artículos nuevos pendientes de crear.',
            pasos: [
                'Busca y elige un proveedor de la lista; el texto suelto no cuenta.',
                'Escribe número de factura y fecha; adjunta un PDF si lo tienes.',
                'Busca artículos por nombre, SKU o código y pulsa «Agregar».',
                'Si el insumo no existe, usa «Nuevo»: lo agregas staged y el backend lo crea al guardar.',
                'Ajusta cantidad, precio unitario, descuento por línea y tasa de IVA.',
                'Revisa subtotal, descuentos, IVA y total en vivo.',
                'Pulsa «Guardar compra». Luego se intenta subir el PDF y se vuelve al listado.'
            ],
            campos: ['buscar-proveedor', 'numero_factura', 'fecha_compra', 'archivo_factura', 'descuento_global', 'observaciones', 'buscar-articulo', 'Tabla de líneas', 'Modal artículo nuevo'],
            acciones: [
                'GET /api/proveedores',
                'GET /api/articulos',
                'GET /api/categorias',
                'GET /api/unidades',
                'GET /api/compras?id_compra',
                'POST /api/compras action=crear|editar',
                'POST /api/compras con FormData action=subir_factura'
            ],
            errores: [
                'Proveedor debe seleccionarse desde las sugerencias.',
                'Cantidad mayor que 0; precio y descuento no negativos; descuento por línea menor que el bruto.',
                'No se pueden repetir artículos en el detalle.',
                'El descuento global no puede superar el subtotal menos los descuentos por línea.'
            ],
            consejos: [
                'Sirve también para editar compras en BORRADOR con ?editar=id.',
                'El IVA por defecto viene de APP_CONFIG; el sistema ofrece 0 %, 5 % y el configurado.',
                'Guardar una compra no recibe stock: falta enviarla a PENDIENTE y recibirla.'
            ],
            noHace: ['No registra lotes ni vencimientos', 'No impacta kardex al guardar', 'No permite pagos mixtos'],
            sugerencias: ['¿Cómo creo una compra?', '¿Qué es un artículo nuevo staged?', '¿Cuándo impacta el stock?']
        },
        'compras/articulos.html': {
            titulo: 'Artículos desde compras',
            modulo: 'Compras',
            resumen: 'Listado rápido de artículos para crear, editar, dar de baja y revisar stock antes de armar compras.',
            pasos: [
                'Busca por nombre, SKU o código y filtra por activo/inactivo.',
                'Pulsa «Nuevo artículo» para abrir el modal con nombre, unidad, SKU, código, categoría, precio y stock inicial.',
                'Edita un artículo existente desde la fila; si cambia la cantidad, se registra un ajuste de stock.',
                'Marca N/A en SKU o código si no aplica: se envía null.',
                'Pulsa «Eliminar» para dar de baja lógicamente el artículo.',
                'Usa «Volver a compras» para regresar al listado de compras.'
            ],
            campos: ['Input buscar', 'filtro-estado', 'Tabla de artículos', 'Modal artículo', 'Modal eliminar'],
            acciones: [
                'GET /api/articulos',
                'GET /api/categorias',
                'GET /api/unidades',
                'POST /api/articulos action=crear|editar|ajustar_stock|eliminar'
            ],
            errores: [
                'Nombre y unidad son obligatorios.',
                'Si no hay unidades activas, revisa la migración 018_unidades_medida_seed.sql.',
                'Si falla el ajuste de stock, el artículo queda guardado pero se avisa del problema.'
            ],
            consejos: [
                'Aquí solo se ven artículos (insumos), no productos terminados.',
                'El inventario completo con lotes, kardex y conteo está en Inventario.',
                'La lógica de esta página vive en un script inline del HTML.'
            ],
            noHace: ['No muestra kardex', 'No gestiona lotes ni alertas', 'No consulta historial de precios'],
            sugerencias: ['¿Cómo creo un artículo?', '¿Qué diferencia hay entre artículo y producto?', '¿Cómo doy de baja un artículo?']
        },
        'caja/view_caja.html': {
            titulo: 'Caja',
            modulo: 'Caja',
            resumen: 'Abre y cierra turnos, registra ingresos/egresos/retiros, hace arqueos parciales, consulta historial e imprime el cierre Z.',
            pasos: [
                'Si no hay turno, elige caja, saldo inicial y observaciones, y pulsa para abrir.',
                'Con turno abierto revisa efectivo esperado, ventas, egresos, retiros y resumen por forma de pago.',
                'Pulsa «Movimiento» para registrar ingreso, egreso o retiro con valor, concepto y medio.',
                'Pulsa «Arqueo parcial» para ver el estado del turno sin cerrarlo.',
                'Pulsa «Cerrar turno»: se genera el desglose por denominación COP y la diferencia se calcula en vivo.',
                'Si hay diferencia, la observación es obligatoria.',
                'En el historial filtra por fecha y caja; abre un cierre para ver e imprimir el cierre Z.'
            ],
            campos: ['Select de caja', 'Saldo inicial', 'Observaciones', 'Tipo/Valor/Concepto/Medio del movimiento', 'Desglose de denominaciones', 'Historial'],
            acciones: [
                'GET /api/caja',
                'GET /api/caja?action=resumen|movimiento_listar|arqueo|reporte',
                'POST /api/caja action=crear|turno_abrir|movimiento_crear|turno_cerrar'
            ],
            errores: [
                'Debe existir al menos una caja activa para abrir un turno.',
                'Valor del movimiento debe ser mayor que 0.',
                'Si hay diferencia en el cierre, es obligatorio explicarla.',
                'La pagina muestra el primer turno abierto devuelto por el API.'
            ],
            consejos: [
                'El POS intenta abrir turno automáticamente con saldo inicial 0 si no hay uno abierto.',
                'No hay actualización automática: usa «Actualizar».',
                'El cierre Z se imprime con el navegador.'
            ],
            noHace: ['No edita cajas', 'No elimina movimientos', 'No cancela turnos', 'No exporta historial a Excel'],
            sugerencias: ['¿Cómo abro un turno?', '¿Cómo cierro la caja?', '¿Qué hago si sobra dinero?']
        },
        'clientes/view_clientes.html': {
            titulo: 'Clientes',
            modulo: 'Clientes',
            resumen: 'Lista, busca localmente, ve detalles, edita y da de baja clientes, incluyendo detalles dinámicos campo/valor.',
            pasos: [
                'Busca por nombre, documento, teléfono o correo; el filtro es inmediato sobre la lista cargada.',
                'Pulsa «Crear cliente» para ir al formulario de alta.',
                'El botón de ver muestra contacto y la tabla de detalles del cliente.',
                'Pulsa «Editar» para cambiar nombre, tipo/número de documento, teléfono, correo y detalles.',
                'En el editor de detalles agrega filas con campo y valor; vaciar todo elimina los detalles.',
                'Pulsa «Eliminar» para marcar el cliente como eliminado.'
            ],
            campos: ['Buscador', 'Tabla de clientes', 'Modal ver', 'Modal editar', 'Editor de detalles', 'Modal eliminar'],
            acciones: ['GET /api/clientes', 'POST /api/clientes action=editar|eliminar'],
            errores: [
                'Nombre, tipo de documento y número de documento son obligatorios.',
                'Las filas de detalles incompletas se envían y el backend puede responder 400.',
                'La baja es lógica: el cliente no se borra físicamente.'
            ],
            consejos: [
                'Los detalles sugeridos son preferencia_mesa, alergias, cumpleanos, descuento_frecuente, preferencia_contacto y notas.',
                'El buscador de esta página no consulta action=buscar: filtra en memoria.',
                'Los clientes se pueden seleccionar después desde el POS o la venta manual.'
            ],
            noHace: ['No restaura eliminados', 'No valida duplicados de documento', 'No exporta la lista'],
            sugerencias: ['¿Cómo creo un cliente?', '¿Qué son los detalles del cliente?', '¿Cómo elimino un cliente?']
        },
        'clientes/crear.html': {
            titulo: 'Crear cliente',
            modulo: 'Clientes',
            resumen: 'Formulario de alta de clientes con datos base y detalles dinámicos opcionales.',
            pasos: [
                'Escribe nombre completo, tipo de documento y número de documento.',
                'Completa teléfono y correo si los tienes.',
                'Pulsa «Agregar detalle» para guardar preferencias, alergias, cumpleaños u notas.',
                'Pulsa «Registrar Cliente».',
                'Tras guardar, el formulario se limpia para ingresar otro cliente.'
            ],
            campos: ['nombre_cliente', 'tipo_documento', 'numero_documento', 'telefono', 'correo', 'detalles-crear'],
            acciones: ['POST /api/clientes action=crear'],
            errores: [
                'Nombre, tipo de documento y número son obligatorios.',
                'Correo debe tener formato válido.',
                'Las filas de detalles vacías se ignoran; las incompletas pueden generar error del servidor.'
            ],
            consejos: [
                'No redirige al listado tras guardar.',
                'Si no tienes permiso clientes.create, la tarjeta del formulario se oculta.'
            ],
            noHace: ['No valida duplicados', 'No redirige al listado', 'No adjunta archivos'],
            sugerencias: ['¿Qué datos pide un cliente?', '¿Para qué sirven los detalles?', '¿Cómo registro un cliente?']
        },
        'proveedores/view_proveedores.html': {
            titulo: 'Proveedores',
            modulo: 'Proveedores',
            resumen: 'Lista, busca, ve, edita y da de baja proveedores con responsabilidad tributaria y detalles dinámicos.',
            pasos: [
                'Busca por nombre, documento, responsabilidad o descripción.',
                'Pulsa «Crear proveedor» para ir al alta.',
                'El modal de ver muestra nombre, descripción y detalles campo/valor.',
                'Pulsa «Editar» para cambiar razón social, responsabilidad, documento y detalles.',
                'Pulsa «Eliminar» para dar de baja lógicamente el proveedor.'
            ],
            campos: ['Buscador', 'Tabla de proveedores', 'Modal ver', 'Modal editar', 'Editor de detalles', 'Modal eliminar'],
            acciones: ['GET /api/proveedores', 'POST /api/proveedores action=editar|eliminar'],
            errores: [
                'Nombre, responsabilidad, tipo de documento y número son obligatorios.',
                'No se valida formato de NIT ni coherencia entre responsabilidad y documento.',
                'La eliminación es lógica.'
            ],
            consejos: [
                'Los detalles sugeridos son dias_credito, contacto_secundario, banco, tipo_cuenta, numero_cuenta y notas.',
                'El proveedor se selecciona desde Compras al crear una orden.'
            ],
            noHace: ['No muestra compras asociadas', 'No valida NIT', 'No exporta'],
            sugerencias: ['¿Cómo creo un proveedor?', '¿Qué es la responsabilidad tributaria?', '¿Cómo edito un proveedor?']
        },
        'proveedores/crear.html': {
            titulo: 'Crear proveedor',
            modulo: 'Proveedores',
            resumen: 'Alta de proveedor con datos fiscales y detalles opcionales como días de crédito o datos bancarios.',
            pasos: [
                'Escribe nombre o razón social.',
                'Elige responsabilidad tributaria: Persona Natural o Persona Jurídica.',
                'Elige tipo de documento y escribe el número.',
                'Completa descripción y detalles si aplica.',
                'Pulsa «Registrar Proveedor»; el formulario se limpia tras guardar.'
            ],
            campos: ['nombre_proveedor', 'responsabilidad_tributaria', 'tipo_documento', 'numero_documento', 'descripcion', 'detalles-crear'],
            acciones: ['POST /api/proveedores action=crear'],
            errores: [
                'Nombre, responsabilidad, tipo y número de documento son obligatorios.',
                'Los datos bancarios se guardan como texto: no se valida el tipo de cuenta.'
            ],
            consejos: ['Después de crear el proveedor, puedes usarlo en Compras.', 'No hay validación de duplicados en el cliente.'],
            noHace: ['No valida NIT', 'No redirige al listado', 'No gestiona compras'],
            sugerencias: ['¿Cómo registro un proveedor?', '¿Qué datos fiscales se piden?', '¿Qué son los detalles?']
        },
        'mesas/view_mesas.html': {
            titulo: 'Mesas',
            modulo: 'Mesas',
            resumen: 'Mapa visual de mesas con métricas, búsqueda por nombre o pedido, filtro por estado, tarjetas de pedido, alta/edición/baja, traslado y enlace a cocina.',
            pasos: [
                'Revisa las métricas totales, disponibles, con pedido y facturado en pedidos activos.',
                'Filtra por texto o estado; la leyenda usa verde Disponible, rojo Ocupada, amarillo Reservada y gris Inactiva.',
                'Pulsa «Nueva mesa» para crearla con nombre, capacidad y estado.',
                'En una mesa disponible pulsa «Pedido», elige producto, cantidad y observaciones.',
                'La venta usa siempre el cliente «Consumidor final» buscado en la BD por documento 222222222222, nunca un id fijo.',
                'Deja marcado «Confirmar inventario y enviar a cocina» para que el pedido aparezca en el tablero; si lo desmarcas queda pendiente.',
                'Usa «Mover» para trasladar la venta a otra mesa disponible.',
                'Usa «Liberar» o «Reservar» para cambiar el estado de la mesa.',
                '«Ver voucher» abre el comprobante de la venta; «Ver en cocina» lleva al tablero y «Actualizar» recarga el mapa.'
            ],
            campos: ['Buscar mesa o pedido', 'Filtro de estado', 'Tarjetas de mesa', 'Modal mesa', 'Modal pedido', 'Modal mover', 'Modal eliminar'],
            acciones: [
                'GET /api/mesas?action=mapa',
                'GET /api/productos',
                'POST /api/mesas action=crear|editar|eliminar|liberar|reservar|cambiar_mesa',
                'POST /api/ventas action=crear con tipo_servicio=MESA'
            ],
            errores: [
                'Solo se abre pedido si la mesa está activa, disponible, sin venta abierta y tienes permiso ventas.create.',
                'Cantidad del pedido debe ser entera y mayor que 0.',
                'No se puede eliminar una mesa con venta abierta.',
                'Si no hay productos activos, el modal de pedido no abre.'
            ],
            consejos: [
                'El modal de pedido agrega un solo producto por envío.',
                '«Reservar» solo cambia el estado: no guarda nombre ni hora de reserva.',
                'Las tarjetas muestran minutos del pedido; en rojo cuando supera 15 minutos.',
                'Cobrar y cerrar la venta se hace desde Ventas, no desde el mapa.'
            ],
            noHace: ['No arrastra mesas', 'No actualiza automáticamente', 'No cobra ni cancela pedidos'],
            sugerencias: ['¿Cómo abro un pedido en una mesa?', '¿Qué significan los colores?', '¿Cómo muevo una venta?']
        },
        'cocina/view_cocina.html': {
            titulo: 'Cocina',
            modulo: 'Cocina',
            resumen: 'Tablero kanban de pedidos activos con tres columnas y avance controlado de estado cada 7 segundos.',
            pasos: [
                'Revisa las columnas: Por preparar (CONFIRMADO), En preparación (PREPARANDO) y Listos (LISTO).',
                'Cada tarjeta muestra número de pedido, origen, minutos de espera, ítems y observaciones.',
                'Pulsa «Preparar» para pasar de CONFIRMADO a PREPARANDO.',
                'Pulsa «Listo» para pasar de PREPARANDO a LISTO.',
                'Pulsa «Entregar» para pasar a ENTREGADO; la tarjeta desaparece del tablero.',
                'Deja activo «Auto-actualizar (7 s)» o usa «Actualizar» manualmente.'
            ],
            campos: ['Switch auto-actualizar', 'Botón Actualizar', 'Columnas kanban', 'Tarjetas de pedido', 'Botones Preparar/Listo/Entregar'],
            acciones: ['GET /api/cocina', 'POST /api/cocina action=cambiar_estado'],
            errores: [
                'Las tarjetas con más de 15 minutos se marcan en rojo.',
                'No hay botón para retroceder de estado.',
                'Si falla un cambio de estado, se muestra el error y se recarga el tablero.'
            ],
            consejos: [
                'Los pedidos llegan desde el POS o desde Mesas cuando se envían a cocina.',
                'El enlace a Mesas depende del permiso mesas.read.',
                'No imprime comandas automáticamente.'
            ],
            noHace: ['No retrocede estados', 'No cancela pedidos', 'No asigna cocinero', 'No busca ni filtra'],
            sugerencias: ['¿Cómo avanzo un pedido?', '¿De dónde llegan los pedidos?', '¿Qué significa una tarjeta roja?']
        },
        'reportes/view_reportes.html': {
            titulo: 'Reportes',
            modulo: 'Reportes',
            resumen: 'Consola de Noventra con resumen, ventas, compras por periodo, inventario y detalle venta por venta, con gráficos, exportación Excel con diseño y exportación CSV.',
            pasos: [
                'Elige periodo: Hoy, Ayer, 7 días, Mes o Personalizado.',
                'Si es Personalizado, escribe Desde y Hasta.',
                'Elige granularidad por día u hora y el filtro de estados.',
                'Pulsa «Aplicar» para recargar todas las secciones.',
                'Usa el menú superior para saltar a Resumen, Ventas, Compras, Inventario o Detalle.',
                '«Exportar Excel» descarga un libro con hojas Resumen, Ventas, Compras, Inventario, Detalle y Operacion, con colores y formatos.',
                'Cada tarjeta exporta su CSV; «Exportar CSV» descarga un consolidado por secciones.',
                'En Detalle puedes abrir un pedido para ver su voucher o comprobante.'
            ],
            campos: [
                'rango-tipo', 'rango-desde', 'rango-hasta', 'rango-granularidad', 'rango-estados',
                'Botón Aplicar', 'Botón Exportar Excel', 'Botón Exportar CSV', 'Tablas de ventas, compras, inventario y detalle'
            ],
            acciones: [
                'GET /api/dashboard?widget=<nombre>&rango=...',
                'GET /api/dashboard?widget=<nombre>&formato=csv',
                'GET /api/ventas?fecha_desde=...&fecha_hasta=...',
                'GET /api/auth/me'
            ],
            errores: [
                'Sin permisos de reportes, el backend limita qué datos puedes ver; no todos los widgets estarán disponibles.',
                'Cambiar granularidad o estados requiere pulsar Aplicar.',
                'El rango máximo admitido es 366 días y las fechas deben estar en formato YYYY-MM-DD.'
            ],
            consejos: [
                'El reporte detallado se limita a 200 ventas en pantalla para mantener la tabla ágil.',
                'El Excel se genera en el navegador como archivo compatible `.xls` con hojas y estilos; los CSV usan codificación UTF-8.',
                'Las fechas se muestran en hora de Bogotá.'
            ],
            noHace: ['No guarda los filtros', 'No modifica datos', 'No recalcula totales en el navegador'],
            sugerencias: ['¿Cómo exporto un reporte?', '¿Qué reportes hay?', '¿Por qué no veo todos los datos?']
        },
        'estadisticas/ver_estadisticas.html': {
            titulo: 'Estadísticas (alias)',
            modulo: 'Reportes',
            resumen: 'Página de redirección legacy hacia Reportes. No muestra contenido propio.',
            pasos: ['El navegador sustituye esta URL por reportes/view_reportes.html.', 'Allí se cargan los filtros y las secciones de resumen, ventas, compras, inventario y detalle.'],
            campos: ['Enlace a reportes'],
            acciones: ['Ninguna: solo redirección con meta refresh y window.location.replace'],
            errores: ['Si la redirección no ocurre, pulsa el enlace visible «Ver reportes».'],
            consejos: ['Esta página existe solo por compatibilidad con enlaces antiguos.'],
            noHace: ['No carga layout', 'No muestra estadísticas', 'No consulta la API'],
            sugerencias: ['¿Dónde están las estadísticas?', '¿Cómo van a reportes?']
        },
        'admin/view_config.html': {
            titulo: 'Configuración del sistema',
            modulo: 'Administración',
            resumen: 'Hub de navegación hacia usuarios, roles, permisos, módulos, opciones, asignación RPMO y perfil.',
            pasos: [
                'Pulsa la tarjeta del módulo que quieres administrar.',
                'Usuarios crea cuentas; Roles define perfiles; Permisos define acciones.',
                'Módulos y Opciones arman la estructura de permisos.',
                'RPMO asigna la tupla Rol + Módulo + Opción + Permiso.',
                'Mi Perfil muestra tus datos y permisos efectivos.'
            ],
            campos: ['7 tarjetas-enlace'],
            acciones: ['Ninguna directa; layout.js consulta /api/auth/me y el resumen de caja'],
            errores: ['Las tarjetas no se filtran por permiso en esta pantalla, pero cada módulo sí valida permisos al entrar.'],
            consejos: ['No es un formulario de ajustes:', 'Los cambios de permisos se reflejan al recargar la sesión.'],
            noHace: ['No guarda configuración', 'No muestra toggles', 'No enlaza directamente a usuarios/edit.html'],
            sugerencias: ['¿Cómo asigno permisos?', '¿Qué es RPMO?', '¿Dónde veo mi perfil?']
        },
        'admin/users/profile.html': {
            titulo: 'Mi perfil',
            modulo: 'Administración',
            resumen: 'Muestra identidad, datos personales y permisos efectivos del usuario en sesión.',
            pasos: [
                'Revisa nombre, correo y rol en la cabecera.',
                'Consulta el bloque de datos: documento, teléfono, WhatsApp, estado y fechas.',
                'En «Permisos» observa por módulo y opción las acciones create, read, update y delete.',
                'Los administradores ven el aviso de acceso total.',
                '«Editar mis datos» abre el formulario de crear usuario; «Gestionar usuarios» abre el listado.'
            ],
            campos: ['pf-nombre', 'pf-email', 'pf-rol', 'pf-datos', 'pf-permisos'],
            acciones: ['Ninguna nueva: lee los datos ya obtenidos por Layout desde /api/auth/me'],
            errores: ['Si no hay usuario en sesión aparece «Sin datos de perfil».', 'Si no hay módulos aparece «Sin permisos asignados».'],
            consejos: [
                'Solo muestra las cuatro acciones canónicas; no lista acciones propias como turno_abrir.',
                'No permite cambiar contraseña ni editar aquí.'
            ],
            noHace: ['No guarda cambios', 'No cambia contraseña', 'No gestiona tokens'],
            sugerencias: ['¿Dónde veo mis permisos?', '¿Cómo edito mis datos?', '¿Qué significa acceso total?']
        },
        'admin/users/edit.html': {
            titulo: 'Gestionar usuarios',
            modulo: 'Administración',
            resumen: 'Lista, busca, edita y da de baja usuarios existentes. No crea usuarios.',
            pasos: [
                'Busca por nombre, apellido o correo.',
                'Pulsa «Editar» para cambiar nombre, apellido, email, rol y datos de documento/contacto.',
                'Pulsa «Eliminar» para marcar el usuario como eliminado.',
                'Para crear usuarios nuevos usa users/create.html.'
            ],
            campos: ['Buscador', 'Tabla de usuarios', 'Modal editar', 'Modal eliminar'],
            acciones: ['GET /api/usuarios', 'GET /api/roles', 'POST /api/usuarios action=editar|eliminar'],
            errores: ['No permite cambiar contraseña desde el modal.', 'La búsqueda es local y no paginada.', 'Algunas etiquetas tienen artefactos de codificación visuales.'],
            consejos: ['El rol define los permisos; la asignación fina se hace en RPMO.', 'Backend reaplica RBAC aunque el front oculte botones.'],
            noHace: ['No crea usuarios', 'No cambia contraseñas', 'No activa/desactiva usuarios'],
            sugerencias: ['¿Cómo edito un usuario?', '¿Cómo doy de baja un usuario?', '¿Dónde creo usuarios?']
        },
        'admin/users/create.html': {
            titulo: 'Crear usuario',
            modulo: 'Administración',
            resumen: 'Alta de usuarios con cuenta en Supabase Auth y perfil en la base, además del listado/editión existente.',
            pasos: [
                'Escribe nombre, apellido y correo.',
                'Elige rol y completa documento y contacto si aplica.',
                'Escribe contraseña de al menos 6 caracteres y repítela en Confirmar contraseña.',
                'Pulsa «Registrar». El Worker crea la cuenta Auth y luego el perfil.',
                'La tabla inferior permite editar o dar de baja usuarios ya creados.'
            ],
            campos: ['nombre', 'apellido', 'email', 'id_rol', 'password', 'password2', 'tipo_documento', 'n_documento', 'n_telefono', 'whatsapp'],
            acciones: ['GET /api/roles', 'GET /api/usuarios', 'POST /api/usuarios action=crear|editar|eliminar'],
            errores: [
                'Contraseña obligatoria, mínimo 6 caracteres e igual a la confirmación.',
                'Correo duplicado se valida en el servidor.',
                'id_rol no es required en el formulario; conviene elegirlo siempre.'
            ],
            consejos: [
                'La contraseña no se guarda en public.usuarios: vive en Supabase Auth.',
                'Los permisos se asignan después en RPMO.'
            ],
            noHace: ['No envía correo de verificación', 'No sube avatar', 'No asigna permisos desde aquí'],
            sugerencias: ['¿Cómo creo un usuario?', '¿Dónde se guarda la contraseña?', '¿Cómo asigno su rol?']
        },
        'admin/rpmo/create.html': {
            titulo: 'Asignar permisos por rol',
            modulo: 'Administración',
            resumen: 'Asigna la combinación Rol + Módulo + Opción + Permiso que luego devuelve /api/auth/me.',
            pasos: [
                'Elige rol, módulo, opción y permiso en los cuatro selects.',
                'La lista de opciones se filtra al cambiar el módulo.',
                'Pulsa «Asignar».',
                'La tabla muestra las asignaciones y permite quitar una fila.',
                'Recarga la sesión para ver los permisos nuevos en el menú y en Layout.'
            ],
            campos: ['id_rol', 'id_modulo', 'id_opcion', 'id_permiso', 'Tabla de asignaciones', 'Buscador'],
            acciones: [
                'GET /api/roles',
                'GET /api/modulos',
                'GET /api/opciones',
                'GET /api/permisos',
                'GET /api/rpmo',
                'POST /api/rpmo action=crear|eliminar'
            ],
            errores: [
                'Los cuatro selects son obligatorios.',
                'Quitar una asignación pide confirmación.',
                'Hay una discrepancia conocida: el front envía IDs sueltos al crear, pero el controlador espera un array «asignaciones»; revisa docs/PENDIENTES.md.'
            ],
            consejos: [
                'RPMO es la llave compuesta que usa RBAC.',
                'El rol Administrador tiene bypass y no necesita estas asignaciones.',
                'Cambiar permisos requiere recargar para refrescar credenciales en memoria.'
            ],
            noHace: ['No edita una asignación', 'No selecciona varias filas a la vez', 'No refresca credenciales automáticamente'],
            sugerencias: ['¿Cómo asigno permisos?', '¿Qué es RPMO?', '¿Por qué no me aparece el menú?']
        },
        'admin/roles/create.html': {
            titulo: 'Roles',
            modulo: 'Administración',
            resumen: 'Alta, edición y baja lógica de roles, con contador de usuarios asignados.',
            pasos: [
                'Escribe nombre del rol y descripción.',
                'Pulsa «Registrar» para crearlo.',
                'Busca en la tabla por nombre o descripción.',
                'Pulsa «Editar» para cambiar nombre o descripción.',
                'Pulsa «Eliminar» para dar de baja lógicamente el rol.',
                'Para dar permisos al rol ve a RPMO.'
            ],
            campos: ['nombre_rol', 'descripcion', 'Tabla de roles', 'Modal editar', 'Modal eliminar'],
            acciones: ['GET /api/roles', 'GET /api/usuarios', 'POST /api/roles action=crear|editar|eliminar'],
            errores: ['Nombre es obligatorio.', 'El sistema no impide borrar un rol con usuarios asignados.', 'El conteo de usuarios falla en silencio si /api/usuarios no responde.'],
            consejos: ['Un rol sin permisos RPMO no da acceso a los módulos.', 'La baja es lógica.'],
            noHace: ['No asigna permisos', 'No valida nombres duplicados en cliente', 'No activa/desactiva roles'],
            sugerencias: ['¿Cómo creo un rol?', '¿Cómo doy permisos a un rol?', '¿Qué pasa si elimino un rol?']
        },
        'admin/permissions/create.html': {
            titulo: 'Permisos',
            modulo: 'Administración',
            resumen: 'CRUD de permisos cuyas claves deben coincidir con create, read, update y delete del RBAC del Worker.',
            pasos: [
                'Escribe nombre del permiso y clave, por ejemplo create o update.',
                'Agrega descripción y pulsa «Registrar».',
                'Busca en la tabla por nombre, clave o descripción.',
                'Pulsa «Editar» para ajustar nombre y descripción.',
                'Pulsa «Eliminar» para dar de baja lógicamente el permiso.'
            ],
            campos: ['nombre_permiso', 'clave', 'descripcion_permiso', 'Tabla de permisos', 'Modales'],
            acciones: ['GET /api/permisos', 'POST /api/permisos action=crear|editar|eliminar'],
            errores: [
                'Nombre y clave son obligatorios.',
                'El modal muestra la clave, pero la edición no la envía: cambiarla no tiene efecto.',
                'No se valida en cliente que la clave sea una de las del Worker.'
            ],
            consejos: ['Las claves RBAC reales están en src/config/config/permissions.js.', 'Un permiso solo hace falta que exista; la asignación se hace en RPMO.'],
            noHace: ['No valida claves contra el Worker', 'No muestra roles que usan el permiso', 'No activa/desactiva'],
            sugerencias: ['¿Qué clave debo usar?', '¿Cómo creo un permiso?', '¿Por qué no cambia la clave?']
        },
        'admin/options/create.html': {
            titulo: 'Opciones',
            modulo: 'Administración',
            resumen: 'CRUD de opciones vinculadas a un módulo; la clave debe coincidir con la usada en permissions.js.',
            pasos: [
                'Elige el módulo al que pertenece la opción.',
                'Escribe nombre y clave, por ejemplo manage_users.',
                'Agrega descripción y pulsa «Registrar».',
                'Busca en la tabla y edita desde el modal.',
                'Pulsa «Eliminar» para dar de baja lógicamente la opción.'
            ],
            campos: ['id_modulo', 'nombre_opcion', 'clave', 'descripcion_opcion', 'Tabla de opciones', 'Modales'],
            acciones: ['GET /api/modulos', 'GET /api/opciones', 'POST /api/opciones action=crear|editar|eliminar'],
            errores: [
                'Módulo, nombre y clave son obligatorios.',
                'El modal muestra la clave, pero el front no la envía al editar aunque el backend sí la acepta.'
            ],
            consejos: ['La opción se usa después en RPMO.', 'No se puede crear un módulo desde aquí.'],
            noHace: ['No crea módulos', 'No valida duplicados de clave', 'No exporta'],
            sugerencias: ['¿Cómo creo una opción?', '¿Qué es una clave de opción?', '¿Cómo la asigno a un rol?']
        },
        'admin/modules/create.html': {
            titulo: 'Módulos',
            modulo: 'Administración',
            resumen: 'CRUD de módulos del sistema; la clave única se usa como primer nivel del RBAC.',
            pasos: [
                'Escribe nombre del módulo y clave única, por ejemplo inventario.',
                'Agrega descripción y pulsa «Registrar».',
                'Busca en la tabla y edita nombre o descripción desde el modal.',
                'La clave no es editable después de crear el módulo.',
                'Pulsa «Eliminar» para dar de baja lógicamente el módulo.'
            ],
            campos: ['nombre_modulo', 'clave', 'descripcion_modulo', 'Tabla de módulos', 'Modales'],
            acciones: ['GET /api/modulos', 'POST /api/modulos action=crear|editar|eliminar'],
            errores: ['Nombre y clave son obligatorios.', 'La unicidad de clave se valida en backend/base de datos.', 'No se controla borrar un módulo con opciones dependientes.'],
            consejos: ['Los módulos alimentan el menú y RPMO.', 'La clave debe coincidir con los mapas RECURSOS del Worker.'],
            noHace: ['No edita la clave', 'No enlaza opciones', 'No guarda icono ni orden del menú'],
            sugerencias: ['¿Cómo creo un módulo?', '¿Por qué no puedo editar la clave?', '¿Qué módulos existen?']
        }
    };

    const SECCIONES = {
        login: { titulo: 'Acceso', modulo: 'Acceso', resumen: 'Inicio de sesión de Noventra.', pasos: ['Ingresa correo y contraseña.', 'Pulsa Iniciar sesión.'] },
        dashboard: { titulo: 'Panel de control', modulo: 'Dashboard', resumen: 'Métricas generales del negocio.', pasos: ['Elige periodo y filtros.', 'Pulsa Aplicar.'] },
        ventas: { titulo: 'Módulo de ventas', modulo: 'Ventas', resumen: 'Registrar, consultar y gestionar ventas.', pasos: ['Crea o abre una venta.', 'Gestiona su estado desde el listado o el detalle.'] },
        'ventas-crear': { titulo: 'Nueva venta', modulo: 'Ventas', resumen: 'Alta manual de venta.', pasos: ['Elige cliente, caja y productos.', 'Registra el pago y revisa el detalle.'] },
        inventario: { titulo: 'Inventario', modulo: 'Inventario', resumen: 'Stock, lotes, kardex y alertas.', pasos: ['Revisa alertas.', 'Ajusta stock o registra movimientos.'] },
        productos: { titulo: 'Productos', modulo: 'Productos', resumen: 'Catálogo, recetas y costos.', pasos: ['Crea o edita el producto.', 'Define su receta si aplica.'] },
        compras: { titulo: 'Compras', modulo: 'Compras', resumen: 'Órdenes de compra, recepciones y proveedores.', pasos: ['Crea la compra.', 'Envíala a pendiente y recíbela.'] },
        caja: { titulo: 'Caja', modulo: 'Caja', resumen: 'Turnos, movimientos y cierres.', pasos: ['Abre turno.', 'Cierra con arqueo.'] },
        clientes: { titulo: 'Clientes', modulo: 'Clientes', resumen: 'Alta y gestión de clientes.', pasos: ['Crea el cliente.', 'Edítalo o buscadlo desde ventas.'] },
        proveedores: { titulo: 'Proveedores', modulo: 'Proveedores', resumen: 'Alta y gestión de proveedores.', pasos: ['Crea el proveedor.', 'Úsalo al registrar compras.'] },
        mesas: { titulo: 'Mesas', modulo: 'Mesas', resumen: 'Mapa de salón y pedidos por mesa.', pasos: ['Abre pedido en una mesa disponible.', 'Envíalo a cocina.'] },
        cocina: { titulo: 'Cocina', modulo: 'Cocina', resumen: 'Tablero de preparación de pedidos.', pasos: ['Prepara el pedido.', 'Márcalo listo y entrégalo.'] },
        reportes: { titulo: 'Reportes', modulo: 'Reportes', resumen: 'Reportes agregados, exportación Excel con diseño y exportación CSV.', pasos: ['Elige filtros.', 'Pulsa Aplicar y exporta.'] },
        perfil: { titulo: 'Mi perfil', modulo: 'Administración', resumen: 'Datos y permisos del usuario.', pasos: ['Revisa tus datos.', 'Revisa tus permisos efectivos.'] },
        usuarios: { titulo: 'Usuarios', modulo: 'Administración', resumen: 'Gestión de cuentas de usuario.', pasos: ['Busca o crea usuarios.', 'Asigna rol y permisos.'] },
        roles: { titulo: 'Roles', modulo: 'Administración', resumen: 'Gestión de roles.', pasos: ['Crea el rol.', 'Asigna permisos en RPMO.'] },
        permisos: { titulo: 'Permisos', modulo: 'Administración', resumen: 'Gestión de permisos RBAC.', pasos: ['Crea el permiso.', 'Asígnalo en RPMO.'] },
        opciones: { titulo: 'Opciones', modulo: 'Administración', resumen: 'Opciones por módulo.', pasos: ['Elige módulo.', 'Crea la opción.'] },
        modulos: { titulo: 'Módulos', modulo: 'Administración', resumen: 'Módulos del sistema.', pasos: ['Crea el módulo.', 'Crea sus opciones.'] },
        rpmo: { titulo: 'RPMO', modulo: 'Administración', resumen: 'Asignación Rol-Módulo-Opción-Permiso.', pasos: ['Elige la combinación.', 'Asigna o quita el permiso.'] },
        view_config: { titulo: 'Configuración', modulo: 'Administración', resumen: 'Hub de administración.', pasos: ['Elige el módulo a configurar.', 'Gestiona usuarios, roles y permisos.'] },
        default: { titulo: 'Noventra', modulo: 'Sistema', resumen: 'Sistema de gestión de inventario y ventas.', pasos: ['Explica que es una pantalla de Noventra.', 'Ofrece ayuda sobre módulos conocidos.'] }
    };

    global.TOMY_CONTEXTOS = { paginas: PAGINAS, secciones: SECCIONES };

})(window);
