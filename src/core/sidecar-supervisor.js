import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';

class SidecarProcess {
    constructor(options = {}) {
        this.name = String(options.name || 'sidecar');
        this.command = options.command;
        this.args = Array.isArray(options.args) ? options.args : [];
        this.cwd = options.cwd || process.cwd();
        this.env = { ...process.env, ...(options.env || {}) };
        this.socketPath = options.socketPath || null;
        this.httpUrl = options.httpUrl || null;
        this.healthPath = options.healthPath || '/health';
        this.idleTimeoutMs = Number(options.idleTimeoutMs || 0);
        this.autoRestart = options.autoRestart !== false;
        this.maxRestarts = Number(options.maxRestarts ?? 5);
        this.startupTimeoutMs = Number(options.startupTimeoutMs || 15000);

        this.child = null;
        this.status = 'stopped';
        this.restartCount = 0;
        this.lastActivityAt = 0;
        this._idleTimer = null;
        this._startingPromise = null;
        this._stopping = false;
    }

    isReady() {
        return this.status === 'ready' && Boolean(this.child) && !this.child.killed;
    }

    touch() {
        this.lastActivityAt = Date.now();
        this._resetIdleTimer();
    }

    _resetIdleTimer() {
        if (this._idleTimer) {
            clearTimeout(this._idleTimer);
            this._idleTimer = null;
        }
        if (this.idleTimeoutMs > 0 && this.status === 'ready') {
            this._idleTimer = setTimeout(() => {
                this.stop('idle-sleep').catch(() => {});
            }, this.idleTimeoutMs);
            if (typeof this._idleTimer.unref === 'function') this._idleTimer.unref();
        }
    }

    async checkHealth() {
        if (this.socketPath) {
            return new Promise((resolve) => {
                const req = http.request({ socketPath: this.socketPath, path: this.healthPath, method: 'GET', timeout: 1500 }, (res) => {
                    res.resume();
                    resolve(res.statusCode >= 200 && res.statusCode < 300);
                });
                req.on('error', () => resolve(false));
                req.on('timeout', () => { req.destroy(); resolve(false); });
                req.end();
            });
        }
        if (this.httpUrl) {
            return new Promise((resolve) => {
                const url = new URL(this.healthPath, this.httpUrl);
                const req = http.get(url, { timeout: 1500 }, (res) => {
                    res.resume();
                    resolve(res.statusCode >= 200 && res.statusCode < 300);
                });
                req.on('error', () => resolve(false));
                req.on('timeout', () => { req.destroy(); resolve(false); });
            });
        }
        return Boolean(this.child && !this.child.killed);
    }

    async start() {
        if (this.isReady()) {
            this.touch();
            return true;
        }
        if (this._startingPromise) return this._startingPromise;
        if (!this.command) {
            this.status = 'unavailable';
            return false;
        }
        if (this.command.includes('/') && !fs.existsSync(this.command)) {
            this.status = 'unavailable';
            return false;
        }

        this._stopping = false;
        this.status = 'starting';
        this._startingPromise = (async () => {
            try {
                if (this.socketPath && fs.existsSync(this.socketPath)) {
                    try { fs.unlinkSync(this.socketPath); } catch (_) {}
                }

                this.child = spawn(this.command, this.args, {
                    cwd: this.cwd,
                    env: this.env,
                    stdio: ['ignore', 'pipe', 'pipe']
                });

                this.child.stdout?.on('data', (chunk) => {
                    const msg = String(chunk || '').trim();
                    if (msg) console.log(`[Sidecar:${this.name}] ${msg}`);
                });
                this.child.stderr?.on('data', (chunk) => {
                    const msg = String(chunk || '').trim();
                    if (msg) console.warn(`[Sidecar:${this.name}:err] ${msg}`);
                });

                this.child.on('exit', (code, signal) => {
                    this.child = null;
                    if (this._idleTimer) {
                        clearTimeout(this._idleTimer);
                        this._idleTimer = null;
                    }
                    if (this._stopping) {
                        this.status = 'stopped';
                        return;
                    }
                    this.status = 'degraded';
                    if (this.autoRestart && this.restartCount < this.maxRestarts) {
                        this.restartCount += 1;
                        const backoffMs = Math.min(1000 * (2 ** (this.restartCount - 1)), 15000);
                        const t = setTimeout(() => {
                            this.start().catch(() => {});
                        }, backoffMs);
                        if (typeof t.unref === 'function') t.unref();
                    } else {
                        console.warn(`[Sidecar:${this.name}] exited (code=${code}, signal=${signal}); fallback mode active.`);
                    }
                });

                const deadline = Date.now() + this.startupTimeoutMs;
                while (Date.now() < deadline) {
                    if (!this.child) {
                        this.status = 'degraded';
                        return false;
                    }
                    const ok = await this.checkHealth();
                    if (ok) {
                        this.status = 'ready';
                        this.restartCount = 0;
                        this.touch();
                        return true;
                    }
                    await new Promise((r) => setTimeout(r, 200));
                }

                this.status = 'degraded';
                return false;
            } catch (_) {
                this.status = 'degraded';
                return false;
            } finally {
                this._startingPromise = null;
            }
        })();

        return this._startingPromise;
    }

    async stop(reason = 'shutdown') {
        this._stopping = true;
        if (this._idleTimer) {
            clearTimeout(this._idleTimer);
            this._idleTimer = null;
        }
        if (!this.child) {
            this.status = reason === 'idle-sleep' ? 'sleeping' : 'stopped';
            return;
        }
        const proc = this.child;
        await new Promise((resolve) => {
            const killTimer = setTimeout(() => {
                try { proc.kill('SIGKILL'); } catch (_) {}
                resolve();
            }, 3000);
            if (typeof killTimer.unref === 'function') killTimer.unref();
            proc.once('exit', () => {
                clearTimeout(killTimer);
                resolve();
            });
            try { proc.kill('SIGTERM'); } catch (_) { resolve(); }
        });
        this.child = null;
        this.status = reason === 'idle-sleep' ? 'sleeping' : 'stopped';
        if (this.socketPath && fs.existsSync(this.socketPath)) {
            try { fs.unlinkSync(this.socketPath); } catch (_) {}
        }
    }

    getInfo() {
        return {
            name: this.name,
            status: this.status,
            pid: this.child?.pid || null,
            restartCount: this.restartCount,
            idleTimeoutMs: this.idleTimeoutMs,
            lastActivityAt: this.lastActivityAt || null
        };
    }
}

class SidecarSupervisor {
    constructor() {
        this.services = new Map();
        this._hooksRegistered = false;
    }

    register(name, options) {
        const svc = new SidecarProcess({ ...options, name });
        this.services.set(name, svc);
        return svc;
    }

    get(name) {
        return this.services.get(name) || null;
    }

    async ensureStarted(name) {
        const svc = this.services.get(name);
        if (!svc) return false;
        return svc.start();
    }

    async stopAll(reason = 'shutdown') {
        const stops = [];
        for (const svc of this.services.values()) {
            stops.push(svc.stop(reason));
        }
        await Promise.allSettled(stops);
    }

    getSnapshot() {
        const out = {};
        for (const [name, svc] of this.services.entries()) {
            out[name] = svc.getInfo();
        }
        return out;
    }

    registerShutdownHooks() {
        if (this._hooksRegistered) return;
        this._hooksRegistered = true;
        const onSignal = () => {
            this.stopAll('shutdown').catch(() => {});
        };
        process.once('SIGINT', onSignal);
        process.once('SIGTERM', onSignal);
        process.once('beforeExit', onSignal);
    }
}

function requestJsonOverTransport({ socketPath, httpUrl, path: reqPath, method = 'POST', body = null, timeoutMs = 30000 }) {
    return new Promise((resolve, reject) => {
        const payload = body !== null && body !== undefined
            ? (Buffer.isBuffer(body) ? body : JSON.stringify(body))
            : null;
        const headers = payload && !Buffer.isBuffer(payload)
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : (payload ? { 'Content-Type': 'application/octet-stream', 'Content-Length': payload.length } : {});

        const reqOpts = socketPath
            ? { socketPath, path: reqPath, method, headers, timeout: timeoutMs }
            : (() => {
                const u = new URL(reqPath, httpUrl);
                return { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, timeout: timeoutMs };
            })();

        const req = http.request(reqOpts, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks);
                const ctype = String(res.headers['content-type'] || '');
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    return reject(new Error(`Sidecar HTTP ${res.statusCode}: ${raw.toString('utf8').slice(0, 200)}`));
                }
                if (ctype.includes('application/json')) {
                    try {
                        return resolve(JSON.parse(raw.toString('utf8')));
                    } catch (e) {
                        return reject(e);
                    }
                }
                return resolve(raw);
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy(new Error(`Sidecar request timeout after ${timeoutMs}ms`));
        });
        if (payload) req.write(payload);
        req.end();
    });
}

const globalSupervisor = new SidecarSupervisor();

export {
    SidecarProcess,
    SidecarSupervisor,
    globalSupervisor,
    requestJsonOverTransport
};

export default globalSupervisor;
