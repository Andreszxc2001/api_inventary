export function capitalize(str) {
    if (!str || typeof str !== 'string') {
        return '';
    }

    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

export function camelCase(str) {
    return str
        .replace(/[-_\s]+(.)?/g, (_, char) => (char ? char.toUpperCase() : ''))
        .replace(/^(.)/, char => char.toLowerCase());
}

export function snakeCase(str) {
    return str
        .replace(/([A-Z])/g, '_$1')
        .replace(/[-\s]+/g, '_')
        .replace(/^_/, '')
        .toLowerCase();
}

export function kebabCase(str) {
    return str
        .replace(/([A-Z])/g, '-$1')
        .replace(/[_\s]+/g, '-')
        .replace(/^-/, '')
        .toLowerCase();
}

export function truncate(str, length = 50) {
    if (!str || str.length <= length) {
        return str;
    }

    return str.slice(0, length) + '...';
}

export function slugify(str) {
    return str
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function isEmptyString(str) {
    return !str || str.trim().length === 0;
}

export function stripHtml(html) {
    return html.replace(/<[^>]*>/g, '');
}
