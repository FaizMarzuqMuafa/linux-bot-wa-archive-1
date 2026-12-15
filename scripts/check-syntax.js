#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const ignored = new Set(['node_modules', '.git', 'session', 'jadibot-session']);
const files = [];

function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') && entry.name !== '.github') continue;
        if (ignored.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) files.push(full);
    }
}

walk(root);
let failed = 0;
for (const file of files) {
    const relative = path.relative(root, file);
    const result = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
    if (result.error || result.status !== 0) {
        failed += 1;
        process.stderr.write(`\n[SYNTAX ERROR] ${relative}\n${result.stderr || result.stdout || result.error?.message || 'node --check failed'}`);
    }
}
if (failed) {
    process.stderr.write(`\nSYNTAX CHECK: FAILED (${failed}/${files.length} files).\n`);
    process.exit(1);
}
process.stdout.write(`SYNTAX CHECK: PASS (${files.length} JavaScript files; Node respects ESM and CommonJS package scopes).\n`);
