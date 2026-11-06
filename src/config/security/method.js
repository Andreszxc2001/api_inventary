import { HTTP_STATUS } from '../config/constants.js';
import { ValidationError } from '../config/errors.js';

export function validateMethod(request, allowedMethods) {
    const method = request.method;

    if (!allowedMethods.includes(method)) {
        throw new ValidationError(`Method ${method} not allowed`);
    }

    return method;
}
