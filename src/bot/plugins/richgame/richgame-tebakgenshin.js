import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakgenshin',
    category: 'richgame',
    commands: ["tebakgenshin","maintebakgenshin","tbkghn"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakgenshin');
    }
};
