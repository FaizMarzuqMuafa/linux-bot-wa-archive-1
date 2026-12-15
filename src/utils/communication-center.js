const MAX_TEMPLATE_LENGTH = 3500;
const MAX_CAMPAIGNS = 30;
const MAX_AUDIT_LOGS = 300;

function ensureCommunicationCenter(db) {
    if (!db || typeof db !== 'object') throw new TypeError('Database tidak tersedia.');
    if (!db.database || typeof db.database !== 'object' || Array.isArray(db.database)) db.database = {};
    const current = db.database.communicationCenter;
    const center = current && typeof current === 'object' && !Array.isArray(current) ? current : {};

    // Version 2 adds persistent scheduled campaigns; this is an additive migration.
    center.version = Math.max(Number(center.version) || 0, 2);
    if (!center.templates || typeof center.templates !== 'object' || Array.isArray(center.templates)) center.templates = {};
    if (!center.subscribers || typeof center.subscribers !== 'object' || Array.isArray(center.subscribers)) center.subscribers = {};
    if (!Array.isArray(center.campaigns)) center.campaigns = [];
    if (!Array.isArray(center.auditLogs)) center.auditLogs = [];
    if (!Array.isArray(center.schedules)) center.schedules = [];
    db.database.communicationCenter = center;
    return center;
}

function normalizeJid(value) {
    const raw = String(value || '').trim().replace(/:\d+@/, '@');
    const match = raw.match(/^([0-9]{5,20})@(s\.whatsapp\.net|lid)$/i);
    return match ? `${match[1]}@${match[2].toLowerCase()}` : '';
}

function getActiveSubscribers(center) {
    return Object.entries(center.subscribers)
        .filter(([jid, item]) => normalizeJid(jid) && item && item.active === true)
        .map(([jid]) => normalizeJid(jid))
        .filter((jid, index, list) => list.indexOf(jid) === index)
        .sort();
}

function subscribe(center, jid, now = Date.now()) {
    const normalized = normalizeJid(jid);
    if (!normalized) return { ok: false, reason: 'invalid-jid' };
    const previous = center.subscribers[normalized];
    if (previous && previous.active === true) return { ok: true, changed: false, jid: normalized };
    center.subscribers[normalized] = {
        active: true,
        optedInAt: now,
        optedOutAt: previous && previous.optedOutAt ? previous.optedOutAt : null,
        source: 'user-command'
    };
    return { ok: true, changed: true, jid: normalized };
}

function unsubscribe(center, jid, now = Date.now()) {
    const normalized = normalizeJid(jid);
    if (!normalized) return { ok: false, reason: 'invalid-jid' };
    const previous = center.subscribers[normalized];
    if (!previous || previous.active !== true) return { ok: true, changed: false, jid: normalized };
    center.subscribers[normalized] = { ...previous, active: false, optedOutAt: now };
    return { ok: true, changed: true, jid: normalized };
}

function validateTemplateKey(key) {
    return /^[a-z0-9][a-z0-9_-]{1,23}$/i.test(String(key || '').trim());
}

function upsertTemplate(center, key, body, now = Date.now()) {
    const normalizedKey = String(key || '').trim().toLowerCase();
    const message = String(body || '').trim();
    if (!validateTemplateKey(normalizedKey)) return { ok: false, reason: 'invalid-key' };
    if (!message) return { ok: false, reason: 'empty-body' };
    if (message.length > MAX_TEMPLATE_LENGTH) return { ok: false, reason: 'too-long' };
    const previous = center.templates[normalizedKey];
    center.templates[normalizedKey] = {
        body: message,
        createdAt: previous && previous.createdAt ? previous.createdAt : now,
        updatedAt: now
    };
    return { ok: true, key: normalizedKey, updated: Boolean(previous) };
}

function deleteTemplate(center, key) {
    const normalizedKey = String(key || '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(center.templates, normalizedKey)) return false;
    delete center.templates[normalizedKey];
    return true;
}

function createCampaignDraft(center, key, now = Date.now(), randomPart = '') {
    const templateKey = String(key || '').trim().toLowerCase();
    const template = center.templates[templateKey];
    if (!template) return { ok: false, reason: 'template-not-found' };
    if (center.campaigns.length >= MAX_CAMPAIGNS) {
        const removableIndex = center.campaigns.findIndex((item) => item && ['completed', 'cancelled'].includes(item.status));
        if (removableIndex < 0) return { ok: false, reason: 'campaign-limit' };
        center.campaigns.splice(removableIndex, 1);
    }
    const id = `${now.toString(36)}${String(randomPart || Math.random().toString(36).slice(2, 5)).replace(/[^a-z0-9]/gi, '').slice(0, 4)}`.toLowerCase();
    const campaign = {
        id,
        templateKey,
        message: template.body,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
        confirmedAt: null,
        recipients: [],
        cursor: 0,
        sent: 0,
        failed: 0,
        uncertain: 0,
        results: []
    };
    center.campaigns.unshift(campaign);
    return { ok: true, campaign };
}

function findCampaign(center, id) {
    const target = String(id || '').trim().toLowerCase();
    return center.campaigns.find((item) => String(item.id).toLowerCase() === target) || null;
}

function addAuditLog(center, action, actor, details = {}, now = Date.now()) {
    center.auditLogs.unshift({ at: now, action: String(action), actor: normalizeJid(actor) || 'system', details });
    if (center.auditLogs.length > MAX_AUDIT_LOGS) center.auditLogs.length = MAX_AUDIT_LOGS;
}

export {
    MAX_TEMPLATE_LENGTH,
    ensureCommunicationCenter,
    normalizeJid,
    getActiveSubscribers,
    subscribe,
    unsubscribe,
    validateTemplateKey,
    upsertTemplate,
    deleteTemplate,
    createCampaignDraft,
    findCampaign,
    addAuditLog
};

export default {
    MAX_TEMPLATE_LENGTH,
    ensureCommunicationCenter,
    normalizeJid,
    getActiveSubscribers,
    subscribe,
    unsubscribe,
    validateTemplateKey,
    upsertTemplate,
    deleteTemplate,
    createCampaignDraft,
    findCampaign,
    addAuditLog
};
