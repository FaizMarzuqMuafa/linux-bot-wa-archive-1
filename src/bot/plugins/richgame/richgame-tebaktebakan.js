import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebaktebakan',
    category: 'richgame',
    commands: ["tebaktebakan","maintebaktebakan","tbktkn"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebaktebakan');
    }
};
