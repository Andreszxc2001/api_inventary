export const formats = {
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    url: /^https?:\/\/.+/,
    phone: /^\+?[\d\s-]{10,}$/,
    alphanumeric: /^[a-zA-Z0-9]+$/,
    slug: /^[a-z0-9-]+$/,
    hex: /^[0-9a-f]+$/i
};

export function validateFormat(value, formatName) {
    const pattern = formats[formatName];

    if (!pattern) {
        throw new Error(`Unknown format: ${formatName}`);
    }

    return pattern.test(value);
}

export function isValidEmail(value) {
    return formats.email.test(value);
}

export function isValidUuid(value) {
    return formats.uuid.test(value);
}

export function isValidUrl(value) {
    return formats.url.test(value);
}
