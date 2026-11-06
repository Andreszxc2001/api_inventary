export function startTimer() {
    return performance.now();
}

export function endTimer(startTime) {
    const endTime = performance.now();
    return Math.round(endTime - startTime);
}
