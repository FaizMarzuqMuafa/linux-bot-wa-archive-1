import {
    ensureCommunicationCenter,
    findCampaign,
    getActiveSubscribers,
    addAuditLog
} from './communication-center.js';

const MAX_SCHEDULES = 50;
const MAX_FUTURE_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_LEAD_MS = 60 * 1000;
const DEFAULT_TIME_ZONE = 'Asia/Jakarta';
const GLOBAL_STATE_KEY = '__astaPersistentCampaignSchedulerV1';

function getDateTimeParts(epochMs, timeZone) {
    const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
    });
    const values = Object.fromEntries(formatter.formatToParts(new Date(epochMs))
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, Number(part.value)]));
    return {
        year: values.year,
        month: values.month,
        day: values.day,
        hour: values.hour,
        minute: values.minute,
        second: values.second
    };
}

function sameLocalParts(a, b) {
    return a.year === b.year && a.month === b.month && a.day === b.day &&
        a.hour === b.hour && a.minute === b.minute && a.second === 0;
}

function parseLocalDateTime(value, timeZone, now = Date.now()) {
    const input = String(value || '').trim();
    const zone = String(timeZone || '').trim();
    const match = input.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
    if (!match) return { ok: false, reason: 'invalid-format' };

    const target = {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
        hour: Number(match[4]),
        minute: Number(match[5]),
        second: 0
    };
    const wallMs = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, 0);
    const check = new Date(wallMs);
    if (check.getUTCFullYear() !== target.year || check.getUTCMonth() + 1 !== target.month ||
        check.getUTCDate() !== target.day || target.hour > 23 || target.minute > 59) {
        return { ok: false, reason: 'invalid-date' };
    }

    try {
        // Validate the IANA timezone before calculating offsets.
        getDateTimeParts(wallMs, zone);
    } catch (_) {
        return { ok: false, reason: 'invalid-timezone' };
    }

    const offsets = new Set();
    for (const delta of [-36, -12, 0, 12, 36]) {
        const sample = wallMs + delta * 60 * 60 * 1000;
        const parts = getDateTimeParts(sample, zone);
        const representedAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
        offsets.add(representedAsUtc - sample);
    }

    const candidates = [...offsets]
        .map((offset) => wallMs - offset)
        .filter((candidate) => sameLocalParts(getDateTimeParts(candidate, zone), target))
        .sort((a, b) => a - b);

    if (!candidates.length) return { ok: false, reason: 'nonexistent-local-time' };
    const scheduledAt = candidates[0];
    if (scheduledAt <= now + MIN_LEAD_MS) return { ok: false, reason: 'too-soon' };
    if (scheduledAt > now + MAX_FUTURE_MS) return { ok: false, reason: 'too-far' };

    return {
        ok: true,
        scheduledAt,
        timeZone: zone,
        localDateTime: input.replace('T', ' '),
        ambiguous: candidates.length > 1,
        disambiguation: candidates.length > 1 ? 'earlier-occurrence' : 'exact'
    };
}

function createScheduledCampaign(center, campaignId, localDateTime, timeZone, now = Date.now(), randomPart = '') {
    const campaign = findCampaign(center, campaignId);
    if (!campaign || campaign.status !== 'draft') return { ok: false, reason: 'draft-not-found' };

    const time = parseLocalDateTime(localDateTime, timeZone, now);
    if (!time.ok) return time;

    const recipients = getActiveSubscribers(center);
    if (!recipients.length) return { ok: false, reason: 'no-recipients' };
    if (recipients.length > 100) return { ok: false, reason: 'recipient-limit', count: recipients.length };

    const schedules = center.schedules;
    if (schedules.length >= MAX_SCHEDULES) {
        const removable = schedules.findIndex((item) => item && ['completed', 'cancelled'].includes(item.status));
        if (removable < 0) return { ok: false, reason: 'schedule-limit' };
        schedules.splice(removable, 1);
    }

    const id = `s${now.toString(36)}${String(randomPart || Math.random().toString(36).slice(2, 6)).replace(/[^a-z0-9]/gi, '').slice(0, 5)}`.toLowerCase();
    const schedule = {
        id,
        campaignId: campaign.id,
        status: 'scheduled',
        scheduledAt: time.scheduledAt,
        timeZone: time.timeZone,
        localDateTime: time.localDateTime,
        disambiguation: time.disambiguation,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
        createdBy: ''
    };

    center.schedules.unshift(schedule);
    campaign.status = 'scheduled';
    campaign.recipients = recipients;
    campaign.previewRecipientCount = recipients.length;
    campaign.cursor = 0;
    campaign.sent = 0;
    campaign.failed = 0;
    campaign.uncertain = 0;
    campaign.results = [];
    campaign.scheduledAt = time.scheduledAt;
    campaign.scheduledLocalDateTime = time.localDateTime;
    campaign.timeZone = time.timeZone;
    campaign.scheduleId = id;
    campaign.updatedAt = now;

    return { ok: true, schedule, campaign, ambiguous: time.ambiguous };
}

function getScheduleForCampaign(center, campaignId) {
    return center.schedules.find((item) => item && item.campaignId === campaignId) || null;
}

function cancelScheduledCampaign(center, campaignId, now = Date.now()) {
    const campaign = findCampaign(center, campaignId);
    if (!campaign || !['scheduled', 'draft', 'paused', 'running', 'interrupted'].includes(campaign.status)) {
        return { ok: false, reason: 'not-cancellable' };
    }
    campaign.status = 'cancelled';
    campaign.updatedAt = now;
    const schedule = getScheduleForCampaign(center, campaignId);
    if (schedule && !['completed', 'cancelled'].includes(schedule.status)) {
        schedule.status = 'cancelled';
        schedule.updatedAt = now;
    }
    return { ok: true, campaign, schedule };
}

function markScheduleStatus(center, campaignId, status, now = Date.now(), error = '') {
    const schedule = getScheduleForCampaign(center, campaignId);
    if (!schedule) return false;
    schedule.status = status;
    schedule.updatedAt = now;
    if (status === 'running' && !schedule.startedAt) schedule.startedAt = now;
    if (status === 'completed') schedule.completedAt = now;
    if (error) schedule.lastError = String(error).slice(0, 160);
    return true;
}

function reconcileOrphanedSchedules(center, activeCampaignIds, now = Date.now()) {
    let changed = false;
    for (const campaign of center.campaigns) {
        if (!campaign || campaign.status !== 'running' || activeCampaignIds.has(campaign.id)) continue;
        campaign.status = 'interrupted';
        campaign.updatedAt = now;
        for (const result of campaign.results || []) {
            if (result && result.status === 'pending') {
                result.status = 'uncertain';
                result.resolvedAt = now;
                campaign.uncertain = (campaign.uncertain || 0) + 1;
            }
        }
        const schedule = getScheduleForCampaign(center, campaign.id);
        if (schedule && schedule.status === 'running') {
            schedule.status = 'interrupted';
            schedule.updatedAt = now;
            schedule.lastError = 'Worker tidak aktif setelah proses dimulai ulang.';
        }
        addAuditLog(center, 'campaign-interrupted-after-restart', '', { campaignId: campaign.id, scheduleId: schedule?.id || null });
        changed = true;
    }

    // A running schedule whose campaign record is missing or no longer running is stale too.
    for (const schedule of center.schedules) {
        if (!schedule || schedule.status !== 'running' || activeCampaignIds.has(schedule.campaignId)) continue;
        schedule.status = 'interrupted';
        schedule.updatedAt = now;
        schedule.lastError = 'Worker tidak aktif setelah proses dimulai ulang.';
        addAuditLog(center, 'scheduled-campaign-interrupted', '', { scheduleId: schedule.id, campaignId: schedule.campaignId });
        changed = true;
    }
    return changed;
}

function createGlobalState() {
    if (!global[GLOBAL_STATE_KEY]) {
        global[GLOBAL_STATE_KEY] = {
            timer: null,
            activeCampaignIds: new Set(),
            tickPromise: null,
            config: null
        };
    }
    return global[GLOBAL_STATE_KEY];
}

function markCampaignWorkerActive(campaignId) {
    createGlobalState().activeCampaignIds.add(String(campaignId));
}

function markCampaignWorkerFinished(campaignId) {
    createGlobalState().activeCampaignIds.delete(String(campaignId));
}

function isCampaignWorkerActive(campaignId) {
    return createGlobalState().activeCampaignIds.has(String(campaignId));
}

async function processDueSchedules(options = {}) {
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    const db = options.db;
    const socket = options.socket;
    const persist = options.persist;
    const onDue = options.onDue;
    const activeCampaignIds = options.activeCampaignIds || new Set();
    const center = ensureCommunicationCenter(db);
    let changed = reconcileOrphanedSchedules(center, activeCampaignIds, now);

    if (changed) await persist();
    const socketReady = Boolean(
        socket && socket.user && typeof socket.sendMessage === 'function' &&
        (!socket.ws || socket.ws.readyState === 1)
    );
    if (!socketReady) return { started: [], deferred: true, changed };
    if (activeCampaignIds.size > 0 || center.campaigns.some((item) => item && item.status === 'running')) {
        return { started: [], deferred: true, changed };
    }

    const due = center.schedules
        .filter((item) => item && item.status === 'scheduled' && Number(item.scheduledAt) <= now)
        .sort((a, b) => Number(a.scheduledAt) - Number(b.scheduledAt));
    if (!due.length) return { started: [], deferred: false, changed };

    const schedule = due[0];
    const campaign = findCampaign(center, schedule.campaignId);
    if (!campaign || campaign.status !== 'scheduled') {
        schedule.status = 'interrupted';
        schedule.updatedAt = now;
        schedule.lastError = 'Campaign tidak ditemukan atau status tidak cocok.';
        addAuditLog(center, 'scheduled-campaign-invalid', '', { scheduleId: schedule.id, campaignId: schedule.campaignId });
        await persist();
        return { started: [], deferred: false, changed: true };
    }

    schedule.status = 'running';
    schedule.startedAt = now;
    schedule.updatedAt = now;
    campaign.status = 'running';
    campaign.confirmedAt = now;
    campaign.updatedAt = now;
    addAuditLog(center, 'scheduled-campaign-started', '', { scheduleId: schedule.id, campaignId: campaign.id });
    await persist();

    activeCampaignIds.add(campaign.id);
    const worker = Promise.resolve().then(() => onDue(campaign.id, socket));
    worker.catch(async (error) => {
        try {
            const latest = ensureCommunicationCenter(db);
            const latestCampaign = findCampaign(latest, campaign.id);
            if (latestCampaign && latestCampaign.status === 'running') {
                latestCampaign.status = 'interrupted';
                latestCampaign.lastError = String(error && error.message || 'scheduler-worker-error').slice(0, 160);
                latestCampaign.updatedAt = Date.now();
            }
            markScheduleStatus(latest, campaign.id, 'interrupted', Date.now(), error && error.message);
            addAuditLog(latest, 'scheduled-campaign-worker-error', '', { scheduleId: schedule.id, campaignId: campaign.id });
            await persist();
        } catch (persistError) {
            console.error('[Persistent Scheduler] Gagal menyimpan error worker:', persistError.message);
        }
    }).finally(() => activeCampaignIds.delete(campaign.id));

    return { started: [campaign.id], deferred: false, changed: true };
}

function installPersistentScheduler(options = {}) {
    const state = createGlobalState();
    state.config = options;
    const intervalMs = Math.max(5000, Number(options.intervalMs) || 15000);

    const tick = async () => {
        if (state.tickPromise) return state.tickPromise;
        state.tickPromise = (async () => {
            const db = typeof state.config.getDb === 'function' ? state.config.getDb() : global.db;
            if (!db) return { started: [], deferred: true };
            const database = typeof state.config.getDatabase === 'function'
                ? state.config.getDatabase()
                : state.config.database;
            if (!database || typeof database.write !== 'function') return { started: [], deferred: true };
            return processDueSchedules({
                db,
                socket: typeof state.config.getSocket === 'function' ? state.config.getSocket() : global.socket,
                activeCampaignIds: state.activeCampaignIds,
                persist: () => database.write(db, true),
                onDue: (campaignId, socket) => state.config.onDue(campaignId, socket, database)
            });
        })();
        try {
            return await state.tickPromise;
        } catch (error) {
            console.error('[Persistent Scheduler] Tick gagal:', error && error.message || error);
            return { started: [], deferred: true, error: String(error && error.message || error) };
        } finally {
            state.tickPromise = null;
        }
    };

    state.tick = tick;
    if (!state.timer) {
        state.timer = setInterval(() => {
            const current = global[GLOBAL_STATE_KEY];
            if (current && typeof current.tick === 'function') current.tick();
        }, intervalMs);
        if (typeof state.timer.unref === 'function') state.timer.unref();
        state.intervalMs = intervalMs;
        // A short first tick allows the main bot socket/database to finish initialization.
        state.firstTick = setTimeout(() => {
            const current = global[GLOBAL_STATE_KEY];
            if (current && typeof current.tick === 'function') current.tick();
        }, Math.min(intervalMs, 5000));
        if (typeof state.firstTick.unref === 'function') state.firstTick.unref();
    }

    return {
        tick,
        activeCampaignIds: state.activeCampaignIds,
        intervalMs: state.intervalMs || intervalMs
    };
}

export {
    MAX_SCHEDULES,
    MAX_FUTURE_MS,
    MIN_LEAD_MS,
    DEFAULT_TIME_ZONE,
    parseLocalDateTime,
    createScheduledCampaign,
    getScheduleForCampaign,
    cancelScheduledCampaign,
    markScheduleStatus,
    reconcileOrphanedSchedules,
    markCampaignWorkerActive,
    markCampaignWorkerFinished,
    isCampaignWorkerActive,
    processDueSchedules,
    installPersistentScheduler
};

export default {
    MAX_SCHEDULES,
    MAX_FUTURE_MS,
    MIN_LEAD_MS,
    DEFAULT_TIME_ZONE,
    parseLocalDateTime,
    createScheduledCampaign,
    getScheduleForCampaign,
    cancelScheduledCampaign,
    markScheduleStatus,
    reconcileOrphanedSchedules,
    markCampaignWorkerActive,
    markCampaignWorkerFinished,
    isCampaignWorkerActive,
    processDueSchedules,
    installPersistentScheduler
};
