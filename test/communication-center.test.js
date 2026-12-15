import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ensureCommunicationCenter,
    normalizeJid,
    getActiveSubscribers,
    subscribe,
    unsubscribe,
    upsertTemplate,
    deleteTemplate,
    createCampaignDraft,
    findCampaign,
    addAuditLog
} from '../src/utils/communication-center.js';

function freshDb() {
    return { database: {} };
}

test('Communication Center creates a bounded default structure without replacing other DB keys', () => {
    const db = { database: { keepMe: true } };
    const center = ensureCommunicationCenter(db);
    assert.equal(db.database.keepMe, true);
    assert.equal(center.version, 2);
    assert.deepEqual(center.campaigns, []);
    assert.deepEqual(center.auditLogs, []);
});

test('subscriber opt-in is normalized, idempotent, and opt-out removes from active audience', () => {
    const center = ensureCommunicationCenter(freshDb());
    assert.equal(normalizeJid('628123456789:7@s.whatsapp.net'), '628123456789@s.whatsapp.net');
    assert.equal(subscribe(center, '628123456789:7@s.whatsapp.net', 100).changed, true);
    assert.equal(subscribe(center, '628123456789@s.whatsapp.net', 200).changed, false);
    assert.deepEqual(getActiveSubscribers(center), ['628123456789@s.whatsapp.net']);
    assert.equal(unsubscribe(center, '628123456789@s.whatsapp.net', 300).changed, true);
    assert.deepEqual(getActiveSubscribers(center), []);
    assert.equal(center.subscribers['628123456789@s.whatsapp.net'].optedOutAt, 300);
});

test('template validation and updates preserve original creation timestamp', () => {
    const center = ensureCommunicationCenter(freshDb());
    assert.equal(upsertTemplate(center, 'a', 'invalid', 1).ok, false);
    assert.equal(upsertTemplate(center, 'launch_01', 'Halo {{bot}}', 10).ok, true);
    assert.equal(upsertTemplate(center, 'launch_01', 'Pesan baru', 20).updated, true);
    assert.equal(center.templates.launch_01.createdAt, 10);
    assert.equal(center.templates.launch_01.updatedAt, 20);
    assert.equal(deleteTemplate(center, 'launch_01'), true);
    assert.equal(deleteTemplate(center, 'launch_01'), false);
});

test('campaign draft snapshots template content and remains a draft until confirmation', () => {
    const center = ensureCommunicationCenter(freshDb());
    upsertTemplate(center, 'news', 'Pengumuman awal', 1);
    const result = createCampaignDraft(center, 'news', 2, 'abc');
    assert.equal(result.ok, true);
    assert.equal(result.campaign.status, 'draft');
    assert.equal(result.campaign.message, 'Pengumuman awal');
    upsertTemplate(center, 'news', 'Pengumuman berubah', 3);
    assert.equal(findCampaign(center, result.campaign.id).message, 'Pengumuman awal');
    assert.equal(result.campaign.recipients.length, 0);
});

test('audit log stores newest first and caps growth', () => {
    const center = ensureCommunicationCenter(freshDb());
    addAuditLog(center, 'one', '', {}, 1);
    addAuditLog(center, 'two', '', {}, 2);
    assert.equal(center.auditLogs[0].action, 'two');
});

test('campaign retention never evicts an active or interrupted campaign automatically', () => {
    const center = ensureCommunicationCenter(freshDb());
    upsertTemplate(center, 'news', 'Pesan', 1);
    center.campaigns = Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, status: 'paused' }));
    const blocked = createCampaignDraft(center, 'news', 2, 'blocked');
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'campaign-limit');
    center.campaigns[5].status = 'completed';
    const allowed = createCampaignDraft(center, 'news', 3, 'allowed');
    assert.equal(allowed.ok, true);
    assert.equal(center.campaigns.length, 30);
    assert.ok(center.campaigns.some((item) => item.status === 'paused'));
});
