import { ValidationError } from '../config/errors.js';

export function validateParams(path, pattern) {
    const match = path.match(pattern);

    if (!match) {
        throw new ValidationError('Invalid path parameters');
    }

    return match.groups || {};
}

export function extractPathParams(path, paramNames) {
    const segments = path.split('/').filter(Boolean);
    const params = {};

    for (let i = 0; i < paramNames.length; i++) {
        if (segments[i]) {
            params[paramNames[i]] = segments[i];
        }
    }

    return params;
}
