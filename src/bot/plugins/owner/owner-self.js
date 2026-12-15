export default {
    name: 'self',
    category: 'owner',
    commands: ['self', 'kelolaself', 'selfke'],
    permissions: { owner: true },

    async execute(ctx) {
        const { sock, isCreator, Reply } = ctx;

        if (!isCreator) return Reply(global.mess.owner);
        sock.public = false;
        global.db.settings.isPublic = false;
        Reply(`\`⌜ Mode Settings ⌟\`\n> ◦ Status : *Self*\n> ◦ Info : *Hanya owner yang dapat menggunakan bot*`);
        return true;
    }
};
