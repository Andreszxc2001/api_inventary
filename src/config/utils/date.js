export function formatDate(date, format = 'ISO') {
    const d = new Date(date);

    if (isNaN(d.getTime())) {
        return null;
    }

    switch (format) {
        case 'ISO':
            return d.toISOString();
        case 'DATE':
            return d.toISOString().split('T')[0];
        case 'TIME':
            return d.toISOString().split('T')[1].split('.')[0];
        case 'TIMESTAMP':
            return Math.floor(d.getTime() / 1000);
        default:
            return d.toISOString();
    }
}

export function addDays(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

export function addHours(date, hours) {
    const result = new Date(date);
    result.setHours(result.getHours() + hours);
    return result;
}

export function addMinutes(date, minutes) {
    const result = new Date(date);
    result.setMinutes(result.getMinutes() + minutes);
    return result;
}

export function diffDays(date1, date2) {
    const d1 = new Date(date1);
    const d2 = new Date(date2);
    const diffTime = Math.abs(d2 - d1);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

export function isExpired(date, ttl) {
    const now = new Date();
    const expiry = new Date(date);
    expiry.setSeconds(expiry.getSeconds() + ttl);
    return now > expiry;
}

export function isValidDate(date) {
    const d = new Date(date);
    return !isNaN(d.getTime());
}
