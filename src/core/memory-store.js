function createInMemoryStore() {
    const store = {
        chats: Object.create(null),
        contacts: Object.create(null),
        messages: Object.create(null)
    };

    const bucketFor = (jid) => {
        if (!store.messages[jid]) store.messages[jid] = { array: [], dict: Object.create(null) };
        return store.messages[jid];
    };

    const saveMessage = (message) => {
        const jid = message?.key?.remoteJid;
        const id = message?.key?.id;
        if (!jid || !id) return;
        const bucket = bucketFor(jid);
        if (bucket.dict[id]) Object.assign(bucket.dict[id], message);
        else {
            bucket.dict[id] = message;
            bucket.array.push(message);
        }
    };

    const upsertContacts = (contacts = []) => {
        for (const contact of contacts) {
            const id = contact?.id || contact?.jid || contact?.lid || contact?.phoneNumber;
            if (id) store.contacts[id] = { ...(store.contacts[id] || {}), ...contact };
        }
    };

    const upsertChats = (chats = []) => {
        for (const chat of chats) {
            if (chat?.id) store.chats[chat.id] = { ...(store.chats[chat.id] || {}), ...chat };
        }
    };

    store.loadMessage = async (jid, id) => store.messages[jid]?.dict?.[id] || undefined;

    store.bind = (ev) => {
        ev.on('messages.upsert', ({ messages = [] } = {}) => messages.forEach(saveMessage));
        ev.on('messages.update', (updates = []) => {
            for (const { key, update } of updates) {
                const message = store.messages[key?.remoteJid]?.dict?.[key?.id];
                if (message && update) Object.assign(message, update);
            }
        });
        ev.on('messages.delete', (event) => {
            const keys = Array.isArray(event) ? event : (event?.keys || []);
            for (const key of keys) {
                const bucket = store.messages[key?.remoteJid];
                const id = key?.id;
                if (!bucket || !id) continue;
                delete bucket.dict[id];
                bucket.array = bucket.array.filter((message) => message?.key?.id !== id);
                if (bucket.array.length === 0) delete store.messages[key.remoteJid];
            }
            if (event?.jid && event?.all) delete store.messages[event.jid];
        });

        ev.on('contacts.upsert', upsertContacts);
        ev.on('contacts.update', upsertContacts);
        ev.on('chats.set', ({ chats = [] } = {}) => {
            store.chats = Object.create(null);
            upsertChats(chats);
        });
        ev.on('chats.upsert', upsertChats);
        ev.on('chats.update', upsertChats);
        ev.on('chats.delete', (jids = []) => jids.forEach((jid) => delete store.chats[jid]));
        ev.on('messaging-history.set', ({ chats = [], contacts = [], messages = [] } = {}) => {
            upsertChats(chats);
            upsertContacts(contacts);
            messages.forEach(saveMessage);
        });
        return store;
    };

    return store;
}

export { createInMemoryStore };
export default { createInMemoryStore };
