//---------------------------------
// MODEL DASHBOARD
//---------------------------------
// Todas las agregaciones se hacen en PostgreSQL mediante la RPC
// dashboard_widget de 016_dashboard.sql. El Worker solo envia filtros.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { AppError } from "../config/config/errors.js";

export class Dashboard
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Obtener un widget agregado
    //------------------------------
    async widget(nombre, filtros)
    {
        const { data, error } = await this.db.rpc("dashboard_widget", {
            p_widget: nombre,
            p_desde: filtros.desde,
            p_hasta: filtros.hasta,
            p_granularidad: filtros.granularidad,
            p_usuario: filtros.usuario ?? null,
            p_estados: filtros.estados
        });

        if (error)
        {
            // No exponer el mensaje interno de Postgres al cliente
            console.error("[Model Dashboard] Error al consultar el widget:", error.message);
            throw new AppError("No se pudo consultar la información del panel", 502);
        }

        return data ?? null;
    }
}
