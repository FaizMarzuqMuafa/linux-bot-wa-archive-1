import { runRichQuiz } from './_helper.js';

export default {
    name: 'tebakgambar',
    category: 'richgame',
    commands: ["tebakgambar","maintebakgambar","tbkgbr"],

    async execute(ctx) {
        return runRichQuiz(ctx, 'tebakgambar');
    }
};
