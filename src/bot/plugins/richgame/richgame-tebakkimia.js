import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakkimia',
    category: 'richgame',
    commands: ["tebakkimia","maintebakkimia","tbkkm"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakkimia');
    }
};
