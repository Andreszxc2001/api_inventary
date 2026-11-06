//***************************************//
// RESEND
//***************************************//

export class Resend
{
    //-----------------------------------//
    // Constructor
    //-----------------------------------//
    constructor(env)
    {
        this.url = env.RESEND_URL;
        this.apiKey = env.RESEND_KEY;
    }

    //-----------------------------------//
    // Función #1: Enviar Email
    //-----------------------------------//
    async enviar_email(data)
    {
        let response;

        try
        {
            response = await fetch(this.url,
            {
                method: "POST",
                headers:
                {
                    "Authorization": `Bearer ${this.apiKey}`,
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(data)
            });
        }
        catch(err)
        {
            console.log("ERROR DE RED:", err.message);
            throw new Error(`No se pudo conectar con Resend: ${err.message}`);
        }

        const text = await response.text();

        console.log("STATUS:", response.status);
        console.log("URL:", this.url);
        console.log("BODY:", text);

        let json;

        try
        {
            json = text ? JSON.parse(text) : {};
        }
        catch
        {
            throw new Error(`Resend devolvió una respuesta inválida (Status ${response.status})`);
        }

        if(!response.ok)
        {
            throw new Error(
                json.message ||
                json.error?.message ||
                `Error enviando email (Status ${response.status})`
            );
        }

        return json;
    }

    //-----------------------------------//
    // Función #2: Enviar Email con Adjuntos
    //-----------------------------------//
    async enviar_email_con_adjuntos(data)
    {
        let response;

        try
        {
            response = await fetch(this.url,
            {
                method: "POST",
                headers:
                {
                    "Authorization": `Bearer ${this.apiKey}`,
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(data)
            });
        }
        catch(err)
        {
            console.log("ERROR DE RED:", err.message);
            throw new Error(`No se pudo conectar con Resend: ${err.message}`);
        }

        const text = await response.text();

        console.log("STATUS:", response.status);
        console.log("URL:", this.url);
        console.log("BODY:", text);

        let json;

        try
        {
            json = text ? JSON.parse(text) : {};
        }
        catch
        {
            throw new Error(`Resend devolvió una respuesta inválida (Status ${response.status})`);
        }

        if(!response.ok)
        {
            throw new Error(
                json.message ||
                json.error?.message ||
                `Error enviando email con adjuntos (Status ${response.status})`
            );
        }

        return json;
    }
}