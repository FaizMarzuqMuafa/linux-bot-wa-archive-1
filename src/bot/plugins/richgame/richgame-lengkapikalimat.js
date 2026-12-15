import { runRichQuiz } from './_helper.js';

export default {
    name: 'lengkapikalimat',
    category: 'richgame',
    commands: ["lengkapikalimat","mainlengkapikalimat","lngkmt"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'lengkapikalimat');
    }
};
