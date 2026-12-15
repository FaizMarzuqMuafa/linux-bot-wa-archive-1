import { runRichQuiz } from './_helper.js';

export default {
    name: 'asahotak',
    category: 'richgame',
    commands: ["asahotak","mainasahotak","ashtk"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'asahotak');
    }
};
