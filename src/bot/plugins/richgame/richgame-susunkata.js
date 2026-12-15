import { runRichQuiz } from './_helper.js';

export default {
    name: 'susunkata',
    category: 'richgame',
    commands: ["susunkata","mainsusunkata","ssnkt"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'susunkata');
    }
};
