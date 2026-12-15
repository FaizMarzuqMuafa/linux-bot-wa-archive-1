import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakmakanan',
    category: 'richgame',
    commands: ["tebakmakanan","maintebakmakanan","tbkmnn"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakmakanan');
    }
};
