import { AuthorizationError } from '../config/errors.js';

export function validateCors(request, allowedOrigins) {
    const origin = request.headers.get('Origin');

    if (!origin) {
        return;
    }

    if (allowedOrigins.includes('*')) {
        return;
    }

    if (!allowedOrigins.includes(origin)) {
        throw new AuthorizationError('Origin not allowed');
    }
}

export function buildCorsHeaders(allowedOrigins) {
    const origin = allowedOrigins.includes('*') ? '*' : (allowedOrigins[0] || '*');

    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
        'Access-Control-Max-Age': '86400'
    };
}