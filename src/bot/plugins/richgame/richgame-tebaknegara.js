import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebaknegara',
    category: 'richgame',
    commands: ["tebaknegara","maintebaknegara","tbkngr"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebaknegara');
    }
};
