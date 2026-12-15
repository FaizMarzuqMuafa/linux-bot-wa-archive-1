import { runRichQuiz } from './_helper.js';

export default {
    name: 'kataacak',
    category: 'richgame',
    commands: ["kataacak","mainkataacak","ktck"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'kataacak');
    }
};
