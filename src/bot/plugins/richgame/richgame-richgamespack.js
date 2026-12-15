import { sendRichGame, RICH_GAMES } from '../../../services/rich-message.js';

const ALIAS_TO_GAME_KEY = {
    ludo: 'ludo', ludorich: 'ludo',
    uno: 'uno', unorich: 'uno',
    poker: 'poker', pokerrich: 'poker',
    gaple: 'gaple', gaplerich: 'gaple',
    dam: 'dam', damrich: 'dam',
    othello: 'othello', othellorich: 'othello',
    ceme: 'ceme', cemerich: 'ceme',
    bjrich: 'bjrich',
    mafia: 'mafia', mafiarich: 'mafia',
    undercover: 'undercover', undercoverrich: 'undercover',
    ulartanggarich: 'ulartanggarich',
    sudoku: 'sudoku', sudokurich: 'sudoku',
    pong: 'pong', pongrich: 'pong',
    geodash: 'geodash', geodashrich: 'geodash',
    typing: 'typing', typingrich: 'typing',
    whack: 'whack', whackrich: 'whack',
    catchstar: 'catchstar', catchrich: 'catchstar',
    colortest: 'colortest', colorrich: 'colortest',
    destroy: 'destroy', destroyrich: 'destroy',
    mathrich: 'mathrich'
};

export default {
    name: 'asta-richgames',
    category: 'richgame',
    commands: ['ludo', 'mainludo', 'ludoma', 'uno', 'mainuno', 'unoma', 'poker', 'mainpoker', 'pkr', 'gaple', 'maingaple', 'gpl', 'dam', 'maindam', 'damma', 'othello', 'mainothello', 'othll', 'ceme', 'mainceme', 'cemema', 'bjrich', 'mainbjrich', 'bjrch', 'mafia', 'mainmafia', 'mafi', 'undercover', 'mainundercover', 'undrvr', 'ulartanggarich', 'mainulartanggarich', 'ulrtch', 'sudoku', 'mainsudoku', 'sdk', 'pong', 'mainpong', 'pongma', 'geodash', 'maingeodash', 'gdsh', 'typing', 'maintyping', 'typng', 'whack', 'mainwhack', 'whck', 'catchstar', 'maincatchstar', 'ctchtr', 'colortest', 'maincolortest', 'clrtst', 'destroy', 'maindestroy', 'dstry', 'mathrich', 'mainmathrich', 'mthrch'],

    async execute(ctx) {
        const { sock, m, command, isCreator, Reply } = ctx;

        const cmd = String(command || '').toLowerCase();
        const key = ALIAS_TO_GAME_KEY[cmd];
        const game = RICH_GAMES[key];
        if (!game) return false;

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        try {
            await sendRichGame(sock, m, key);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return ctx.Reply(`❌ Gagal memuat Rich Game *${key}*: ${err?.message || err}`);
        }
        return true;
    }
};
