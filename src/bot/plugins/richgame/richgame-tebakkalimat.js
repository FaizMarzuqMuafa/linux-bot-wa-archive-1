import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakkalimat',
    category: 'richgame',
    commands: ["tebakkalimat","maintebakkalimat","tbkkmt"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakkalimat');
    }
};
