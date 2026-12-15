export function withTimeout(promise, ms, label = 'WhatsApp') {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${label} tidak merespons (timed out)`)), ms);
        })
    ]).finally(() => clearTimeout(timer));
}
