export function logRequest({ requestId, method, path, status, duration, error = null }) {
    const logEntry = {
        requestId,
        method,
        path,
        status,
        duration: `${duration}ms`,
        timestamp: new Date().toISOString()
    };

    if (error) {
        logEntry.error = error;
    }

    console.log(JSON.stringify(logEntry));
}

export function logInfo(message, metadata = {}) {
    console.log(JSON.stringify({
        level: 'info',
        message,
        ...metadata,
        timestamp: new Date().toISOString()
    }));
}

export function logError(message, error = null, metadata = {}) {
    console.error(JSON.stringify({
        level: 'error',
        message,
        error: error?.message || error,
        ...metadata,
        timestamp: new Date().toISOString()
    }));
}

export function logWarn(message, metadata = {}) {
    console.warn(JSON.stringify({
        level: 'warn',
        message,
        ...metadata,
        timestamp: new Date().toISOString()
    }));
}
