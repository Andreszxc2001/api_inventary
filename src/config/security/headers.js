import { ValidationError } from '../config/errors.js';

export function validateRequiredHeaders(request, requiredHeaders) {
    const missingHeaders = [];

    for (const header of requiredHeaders) {
        if (!request.headers.get(header)) {
            missingHeaders.push(header);
        }
    }

    if (missingHeaders.length > 0) {
        throw new ValidationError(`Missing required headers: ${missingHeaders.join(', ')}`);
    }
}

export function getHeaderValue(request, headerName) {
    return request.headers.get(headerName);
}
