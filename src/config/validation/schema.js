export function createSchema(definition) {
    return definition;
}

export function mergeSchemas(...schemas) {
    return Object.assign({}, ...schemas);
}

export const commonSchemas = {
    id: {
        type: 'string',
        required: true,
        minLength: 1
    },

    email: {
        type: 'string',
        required: true,
        pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },

    pagination: {
        page: {
            type: 'number',
            required: false,
            min: 1,
            default: 1
        },
        limit: {
            type: 'number',
            required: false,
            min: 1,
            max: 100,
            default: 10
        }
    }
};
