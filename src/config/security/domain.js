import { AuthorizationError } from '../config/errors.js';

export function validateDomain(request, allowedDomains) {
    const host = request.headers.get('Host');

    if (!host) {
        throw new AuthorizationError('Host header is required');
    }

    const domain = host.split(':')[0];

    if (!allowedDomains.includes(domain)) {
        throw new AuthorizationError('Domain not allowed');
    }

    return domain;
}
