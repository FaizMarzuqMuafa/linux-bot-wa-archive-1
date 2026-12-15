import { runRichQuiz } from './_helper.js';

export default {
    name: 'riddle',
    category: 'richgame',
    commands: ["riddle","mainriddle","rddl"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'riddle');
    }
};
