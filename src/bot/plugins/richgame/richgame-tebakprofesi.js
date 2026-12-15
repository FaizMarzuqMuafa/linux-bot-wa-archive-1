import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakprofesi',
    category: 'richgame',
    commands: ["tebakprofesi","maintebakprofesi","tbkpfs"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakprofesi');
    }
};
