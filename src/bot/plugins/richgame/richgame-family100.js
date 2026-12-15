import { runRichQuiz } from './_helper.js';

export default {
    name: 'family100',
    category: 'richgame',
    commands: ["family100","mainfamily100","fmly00"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'family100');
    }
};
