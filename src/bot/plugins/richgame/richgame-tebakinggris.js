import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakinggris',
    category: 'richgame',
    commands: ["tebakinggris","maintebakinggris","tbknrs"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakinggris');
    }
};
