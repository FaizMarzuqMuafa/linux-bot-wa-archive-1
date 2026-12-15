import { runRichQuiz } from './_helper.js';

export default {
    name: 'siapakahaku',
    category: 'richgame',
    commands: ["siapakahaku","mainsiapakahaku","spkhk"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'siapakahaku');
    }
};
