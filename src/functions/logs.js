//*************************************** */
//UTILS - LOGS CON CONSOLE
//*************************************** */

export class Logs
{
    //------------------------------//
    //Constructor
    //------------------------------//
    constructor(env)
    {
        this.env = env;
    }

    //------------------------------//
    //Funcion #1: Guardar log
    //------------------------------//
    Log(mensaje, tipo = 'info')
    {
        const contenido = typeof mensaje === 'object'
            ? JSON.stringify(mensaje, null, 2)
            : String(mensaje);

        const prefijo = `[${tipo.toUpperCase()}]`;

        console.log(`${prefijo} ${contenido}`);
    }

    //------------------------------//
    //Funcion #2: Inicio de ejecución
    //------------------------------//
    Ejecucion()
    {
        const separador = '='.repeat(60);
        console.log(`\n${separador}`);
        console.log(`  [EJECUCION]: ${new Date().toISOString()}`);
        console.log(`${separador}\n`);
    }

    //------------------------------//
    //Funcion #3: Inicio de tarea
    //------------------------------//
    inicioTask(titulo)
    {
        const separador = '-'.repeat(50);
        console.log(`\n${separador}`);
        console.log(`  ${titulo}: ${new Date().toISOString()}`);
        console.log(`${separador}\n`);
    }

    //------------------------------//
    //Funcion #4: Error
    //------------------------------//
    Error(error)
    {
        const mensaje = error instanceof Error ? error.message : String(error);
        console.error(`[ERROR] ${mensaje}`);
        if (error instanceof Error && error.stack)
        {
            console.error(error.stack);
        }
    }

    //------------------------------//
    //Funcion #5: Advertencia
    //------------------------------//
    Advertencia(mensaje)
    {
        console.warn(`[WARNING] ${mensaje}`);
    }

    //------------------------------//
    //Funcion #6: Info
    //------------------------------//
    guardarInfo(mensaje)
    {
        console.info(`[INFO] ${mensaje}`);
    }

}