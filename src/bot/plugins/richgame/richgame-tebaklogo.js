import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebaklogo',
    category: 'richgame',
    commands: ["tebaklogo","maintebaklogo","tbklgiix"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebaklogo');
    }
};
