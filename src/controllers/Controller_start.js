//-----------------------------//
//CONTROLADOR START (referencia/uso interno)
//-----------------------------//
// Este controlador centraliza el despacho de acciones
// para integraciones que no pasan por el router.
// No se usa en las rutas del API.
//-----------------------------//
export const Controller_start =
{
    //-----------------------------//
    //PROCESAR INFORMACION
    //-----------------------------//
    async process(data, action, env)
    {
        try
        {
            console.log('[Controller_start] Accion:', action ?? 'sin accion');
            return {
                status: 200,
                body: {
                    success: true,
                    message: 'Procesado'
                }
            };
        }
        catch (error)
        {
            console.error('[Controller_start] Error:', error.message);
            return {
                status: 500,
                body: {
                    success: false,
                    error: error.message || 'Error al procesar la solicitud'
                }
            };
        }
    }
};