import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ensureCommunicationCenter,
    subscribe,
    upsertTemplate,
    createCampaignDraft,
    findCampaign
} from '../src/utils/communication-center.js';
import {
    parseLocalDateTime,
    createScheduledCampaign,
    markScheduleStatus,
    reconcileOrphanedSchedules,
    processDueSchedules
} from '../src/utils/persistent-scheduler.js';

function makeDb() {
    return { database: {} };
}

function makeScheduledCampaign(db, now = Date.parse('2026-12-01T03:00:00Z')) {
    const center = ensureCommunicationCenter(db);
    subscribe(center, '628123456789@s.whatsapp.net', now - 1000);
    upsertTemplate(center, 'notice', 'Pesan terjadwal', now - 1000);
    const draft = createCampaignDraft(center, 'notice', now - 500, 'draft');
    const scheduled = createScheduledCampaign(center, draft.campaign.id, '2026-12-01 12:00', 'Asia/Jakarta', now, 'test');
    assert.equal(scheduled.ok, true);
    return { center, campaign: scheduled.campaign, schedule: scheduled.schedule };
}

test('timezone parser validates calendar values, IANA zones and minimum lead time', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');
    const valid = parseLocalDateTime('2026-12-02 12:30', 'Asia/Jakarta', now);
    assert.equal(valid.ok, true);
    assert.equal(valid.timeZone, 'Asia/Jakarta');
    assert.equal(new Date(valid.scheduledAt).toISOString(), '2026-12-02T05:30:00.000Z');
    assert.equal(parseLocalDateTime('2026-02-30 12:00', 'Asia/Jakarta', now).reason, 'invalid-date');
    assert.equal(parseLocalDateTime('2026-12-02 12:30', 'Not/A_Timezone', now).reason, 'invalid-timezone');
    assert.equal(parseLocalDateTime('2026-12-01 00:00', 'UTC', now).reason, 'too-soon');
    assert.equal(parseLocalDateTime('2027-02-01 00:00', 'UTC', now).reason, 'too-far');
});

test('timezone parser rejects DST gaps and resolves ambiguous local time consistently', () => {
    const beforeGap = Date.parse('2027-03-27T00:00:00Z');
    const gap = parseLocalDateTime('2027-03-28 02:30', 'Europe/Berlin', beforeGap);
    assert.equal(gap.ok, false);
    assert.equal(gap.reason, 'nonexistent-local-time');

    const beforeFold = Date.parse('2027-10-30T00:00:00Z');
    const fold = parseLocalDateTime('2027-10-31 02:30', 'Europe/Berlin', beforeFold);
    assert.equal(fold.ok, true);
    assert.equal(fold.ambiguous, true);
    assert.equal(fold.disambiguation, 'earlier-occurrence');
    assert.equal(new Date(fold.scheduledAt).toISOString(), '2027-10-31T00:30:00.000Z');
});

test('creating a scheduled campaign snapshots current opt-in recipients and does not send', () => {
    const db = makeDb();
    const now = Date.parse('2026-12-01T03:00:00Z');
    const center = ensureCommunicationCenter(db);
    subscribe(center, '628123456789@s.whatsapp.net', now - 1000);
    upsertTemplate(center, 'notice', 'Pesan terjadwal', now - 1000);
    const draft = createCampaignDraft(center, 'notice', now - 500, 'draft');
    const result = createScheduledCampaign(center, draft.campaign.id, '2026-12-01 12:00', 'Asia/Jakarta', now, 'sched');
    assert.equal(result.ok, true);
    assert.equal(result.campaign.status, 'scheduled');
    assert.deepEqual(result.campaign.recipients, ['628123456789@s.whatsapp.net']);
    assert.equal(result.schedule.status, 'scheduled');
    assert.equal(center.schedules.length, 1);

    center.subscribers['628123456789@s.whatsapp.net'].active = false;
    assert.equal(result.campaign.recipients.length, 1, 'snapshot remains immutable; sender checks opt-out again before delivery');
});

test('scheduler defers due jobs while the main socket is not connected', async () => {
    const db = makeDb();
    const { center, campaign, schedule } = makeScheduledCampaign(db);
    let writes = 0;
    let starts = 0;
    const result = await processDueSchedules({
        db,
        socket: { sendMessage: async () => undefined },
        activeCampaignIds: new Set(),
        now: schedule.scheduledAt + 1,
        persist: async () => { writes += 1; },
        onDue: async () => { starts += 1; }
    });
    assert.equal(result.deferred, true);
    assert.equal(starts, 0);
    assert.equal(writes, 0);
    assert.equal(campaign.status, 'scheduled');
    assert.equal(schedule.status, 'scheduled');
    assert.equal(center.schedules.length, 1);
});

test('due schedule is persisted as running before its worker is started', async () => {
    const db = makeDb();
    const { center, campaign, schedule } = makeScheduledCampaign(db);
    const active = new Set();
    let writes = 0;
    let startedId = '';
    let release;
    const workerGate = new Promise((resolve) => { release = resolve; });
    const result = await processDueSchedules({
        db,
        socket: { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async () => undefined },
        activeCampaignIds: active,
        now: schedule.scheduledAt + 1,
        persist: async () => { writes += 1; },
        onDue: async (id) => { startedId = id; await workerGate; }
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(result.started, [campaign.id]);
    assert.equal(startedId, campaign.id);
    assert.equal(campaign.status, 'running');
    assert.equal(schedule.status, 'running');
    assert.equal(writes, 1);
    assert.equal(active.has(campaign.id), true);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(active.has(campaign.id), false);
    assert.equal(findCampaign(center, campaign.id).status, 'running');
});

test('restart recovery marks running campaigns interrupted and pending attempts uncertain', () => {
    const db = makeDb();
    const { center, campaign, schedule } = makeScheduledCampaign(db);
    campaign.status = 'running';
    campaign.cursor = 1;
    campaign.results = [{ jid: campaign.recipients[0], status: 'pending', attemptedAt: 10 }];
    schedule.status = 'running';
    const changed = reconcileOrphanedSchedules(center, new Set(), 5000);
    assert.equal(changed, true);
    assert.equal(campaign.status, 'interrupted');
    assert.equal(schedule.status, 'interrupted');
    assert.equal(campaign.results[0].status, 'uncertain');
    assert.equal(campaign.uncertain, 1);
    assert.equal(reconcileOrphanedSchedules(center, new Set(), 6000), false, 'recovery is idempotent');
});

test('a due job with a running campaign worker is not launched concurrently', async () => {
    const db = makeDb();
    const { center, campaign, schedule } = makeScheduledCampaign(db);
    const other = { id: 'other-running', status: 'running' };
    center.campaigns.push(other);
    let started = 0;
    const result = await processDueSchedules({
        db,
        socket: { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async () => undefined },
        activeCampaignIds: new Set(['other-running']),
        now: schedule.scheduledAt + 1,
        persist: async () => undefined,
        onDue: async () => { started += 1; }
    });
    assert.equal(result.deferred, true);
    assert.equal(started, 0);
    assert.equal(campaign.status, 'scheduled');
});
