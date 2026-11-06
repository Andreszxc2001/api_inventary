import { ValidationError } from '../config/errors.js';

export function validateQuery(url, schema) {
    const params = new URLSearchParams(url.search);
    const errors = [];

    for (const [field, rules] of Object.entries(schema)) {
        const value = params.get(field);

        if (rules.required && !value) {
            errors.push(`${field} is required`);
            continue;
        }

        if (value) {
            if (rules.type === 'number' && isNaN(Number(value))) {
                errors.push(`${field} must be a number`);
            }

            if (rules.type === 'boolean' && !['true', 'false'].includes(value)) {
                errors.push(`${field} must be true or false`);
            }

            if (rules.enum && !rules.enum.includes(value)) {
                errors.push(`${field} must be one of: ${rules.enum.join(', ')}`);
            }
        }
    }

    if (errors.length > 0) {
        throw new ValidationError(errors.join(', '));
    }

    const result = {};

    for (const [field, rules] of Object.entries(schema)) {
        const value = params.get(field);

        if (value !== null) {
            if (rules.type === 'number') {
                result[field] = Number(value);
            } else if (rules.type === 'boolean') {
                result[field] = value === 'true';
            } else {
                result[field] = value;
            }
        }
    }

    return result;
}
