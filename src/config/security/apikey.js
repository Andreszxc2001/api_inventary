import { HEADERS } from '../config/constants.js';
import { AuthenticationError } from '../config/errors.js';

function normalizeKeys(validApiKeys) {
    const list = Array.isArray(validApiKeys)
        ? validApiKeys
        : String(validApiKeys || '').split(',');

    return list.map((key) => String(key).trim()).filter(Boolean);
}

export function validateApiKey(request, validApiKeys)
{
    const apiKey = request.headers.get(HEADERS.API_KEY);

    if (!apiKey) {
        throw new AuthenticationError('API Key is required');
    }

    if (!normalizeKeys(validApiKeys).includes(apiKey)) {
        throw new AuthenticationError('Invalid API Key');
    }

    return apiKey;
}