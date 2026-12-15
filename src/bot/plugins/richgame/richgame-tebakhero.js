import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakhero',
    category: 'richgame',
    commands: ["tebakhero","maintebakhero","tbkhr"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakhero');
    }
};
