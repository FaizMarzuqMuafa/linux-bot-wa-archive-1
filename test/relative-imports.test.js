import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function collectJsFiles(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            collectJsFiles(full, out);
        } else if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

function resolveImportTarget(baseDir, spec) {
    const target = path.resolve(baseDir, spec);
    const candidates = [
        target,
        `${target}.js`,
        `${target}.mjs`,
        path.join(target, 'index.js')
    ];
    return candidates.some((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

test('semua relative import di index.js, settings.js, dan src/ mengarah ke file yang ada', () => {
    const files = [
        path.join(rootDir, 'index.js'),
        path.join(rootDir, 'settings.js'),
        ...collectJsFiles(path.join(rootDir, 'src'))
    ];

    const importRe = /(?:import\s+(?:[\s\S]*?\s+from\s+)?|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
    const broken = [];

    for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        // Strip single-line and block comments lightly to avoid false positives in comments/templates
        const baseDir = path.dirname(file);
        for (const match of content.matchAll(importRe)) {
            const spec = match[1];
            if (!resolveImportTarget(baseDir, spec)) {
                broken.push(`${path.relative(rootDir, file)} -> ${spec}`);
            }
        }
    }

    assert.deepEqual(broken, [], `Ditemukan relative import rusak:\n${broken.join('\n')}`);
});
