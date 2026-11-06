export function parseJson(jsonString) {
    try {
        return JSON.parse(jsonString);
    } catch (error) {
        return null;
    }
}

export function stringifyJson(data, space = 0) {
    try {
        return JSON.stringify(data, null, space);
    } catch (error) {
        return null;
    }
}

export function cloneJson(data) {
    return parseJson(stringifyJson(data));
}

export function mergeJson(target, source) {
    return { ...target, ...source };
}
