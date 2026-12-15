export default {
    name: 'public',
    category: 'owner',
    commands: ['public', 'kelolapublic', 'pblc'],
    permissions: { owner: true },

    async execute(ctx) {
        const { sock, isCreator, Reply } = ctx;

        if (!isCreator) return Reply(global.mess.owner);
        sock.public = true;
        global.db.settings.isPublic = true;
        Reply(`\`⌜ Mode Settings ⌟\`\n> ◦ Status : *Public*\n> ◦ Info : *Semua orang dapat menggunakan bot*`);
        return true;
    }
};
