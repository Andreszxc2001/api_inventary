import { CONTENT_TYPE } from '../config/constants.js';
import { ValidationError } from '../config/errors.js';

export async function validatePayload(request, maxSize = 1024 * 1024) {
    const contentLength = request.headers.get('Content-Length');

    if (contentLength && parseInt(contentLength) > maxSize) {
        throw new ValidationError('Payload too large');
    }

    const contentType = request.headers.get('Content-Type');

    if (!contentType) {
        throw new ValidationError('Content-Type header is required');
    }

    if (!contentType.includes(CONTENT_TYPE.JSON)) {
        throw new ValidationError('Content-Type must be application/json');
    }

    try {
        const body = await request.json();
        return body;
    } catch (error) {
        throw new ValidationError('Invalid JSON payload');
    }
}
