import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakbendera',
    category: 'richgame',
    commands: ["tebakbendera","maintebakbendera","tbkbdr"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakbendera');
    }
};
