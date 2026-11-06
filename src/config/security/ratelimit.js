//------------------------------------
// RATE LIMITER / FUERZA BRUTA
//------------------------------------
import { AuthorizationError } from '../config/errors.js';

const DEFAULTS = {
    windowMs: 60_000,
    maxAttempts: 5,
    lockMs: 300_000
};

export class RateLimiter
{
    constructor(env = {})
    {
        this.windowMs = Number(env.LOGIN_WINDOW_MS) || DEFAULTS.windowMs;
        this.maxAttempts = Number(env.LOGIN_MAX_ATTEMPTS) || DEFAULTS.maxAttempts;
        this.lockMs = Number(env.LOGIN_LOCK_MS) || DEFAULTS.lockMs;

        this.attempts = new Map();
        this.locked = new Map();
    }

    //------------------------------
    // Configurar valores desde env
    //------------------------------
    configure(env = {})
    {
        if (env.LOGIN_WINDOW_MS !== undefined) {
            this.windowMs = Number(env.LOGIN_WINDOW_MS) || DEFAULTS.windowMs;
        }
        if (env.LOGIN_MAX_ATTEMPTS !== undefined) {
            this.maxAttempts = Number(env.LOGIN_MAX_ATTEMPTS) || DEFAULTS.maxAttempts;
        }
        if (env.LOGIN_LOCK_MS !== undefined) {
            this.lockMs = Number(env.LOGIN_LOCK_MS) || DEFAULTS.lockMs;
        }
    }

    //------------------------------
    // Obtener IP del cliente
    //------------------------------
    getClientIp(request)
    {
        return request?.headers?.get('CF-Connecting-IP') || 'unknown';
    }

    //------------------------------
    // Clave unica por IP + email
    //------------------------------
    keyFor(request, email)
    {
        const normalized = String(email || '').toLowerCase().trim();
        return `${this.getClientIp(request)}:${normalized}`;
    }

    //------------------------------
    // Estado de bloqueo activo
    //------------------------------
    isLocked(key, now)
    {
        const until = this.locked.get(key);
        return until && until > now ? until : null;
    }

    //------------------------------
    // Validar que el intento es permitido
    //------------------------------
    isAllowed(request, email)
    {
        const now = Date.now();
        const key = this.keyFor(request, email);

        const lockUntil = this.isLocked(key, now);

        if (lockUntil) {
            throw new AuthorizationError('Demasiados intentos fallidos. Intente de nuevo más tarde.');
        }

        const windowStart = now - this.windowMs;
        const list = (this.attempts.get(key) || []).filter((t) => t > windowStart);
        this.attempts.set(key, list);

        if (list.length >= this.maxAttempts) {
            this.locked.set(key, now + this.lockMs);
            this.attempts.delete(key);
            throw new AuthorizationError('Demasiados intentos fallidos. Intente de nuevo más tarde.');
        }

        return true;
    }

    //------------------------------
    // Registrar credencial valida
    //------------------------------
    registerSuccess(request, email)
    {
        const key = this.keyFor(request, email);
        this.attempts.delete(key);
        this.locked.delete(key);
    }

    //------------------------------
    // Registrar credencial invalida
    //------------------------------
    registerFailure(request, email)
    {
        const key = this.keyFor(request, email);
        const list = this.attempts.get(key) || [];
        list.push(Date.now());
        this.attempts.set(key, list);
    }

    //------------------------------
    // Limpiar registros expirados
    //------------------------------
    cleanup()
    {
        const now = Date.now();

        for (const [key, until] of this.locked) {
            if (until <= now) {
                this.locked.delete(key);
            }
        }

        for (const [key, list] of this.attempts) {
            const kept = list.filter((t) => t > now - this.windowMs);

            if (kept.length === 0) {
                this.attempts.delete(key);
            } else {
                this.attempts.set(key, kept);
            }
        }
    }
}

export function createRateLimiter(env = {})
{
    return new RateLimiter(env);
}