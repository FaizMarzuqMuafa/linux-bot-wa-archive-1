import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMessage } from '../src/utils/message-catalog.js';

test('message catalog renders Indonesian success and error templates', () => {
    assert.match(renderMessage('success', { title: 'Selesai', detail: 'Data disimpan.' }), /ASTA \/ SELESAI/);
    assert.match(renderMessage('error', { cause: 'Timeout', hint: 'Coba lagi.' }), /Penyebab: Timeout/);
});

test('message catalog rejects unknown template types', () => {
    assert.throws(() => renderMessage('unknown'), /Tipe pesan tidak dikenal/);
});
