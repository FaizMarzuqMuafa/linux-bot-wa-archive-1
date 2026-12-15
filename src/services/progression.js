// Compatibility initializer used by the frozen message bootstrap.
// It now initializes only the existing RPG economy/inventory data. Automatic
// EXP, level, role progression and level-up rewards have been removed.

function isNumber(x) {
    return typeof x === 'number' && !isNaN(x);
}

function initRpgUser(user) {
    if (!user || typeof user !== 'object') return {};

    // Remove obsolete automatic progression fields while retaining RPG inventory/economy data.
    for (const key of ['exp', 'level', 'role', 'catexp', 'dogexp', 'foxexp', 'horseexp']) delete user[key];

    if (!user.skill) user.skill = '';
    if (!isNumber(user.health)) user.health = 100;
    if (!isNumber(user.money)) user.money = 1000;
    if (!isNumber(user.bank)) user.bank = 0;
    if (!isNumber(user.atm)) user.atm = 0;

    if (!isNumber(user.potion)) user.potion = 10;
    if (!isNumber(user.trash)) user.trash = 0;
    if (!isNumber(user.wood)) user.wood = 0;
    if (!isNumber(user.rock)) user.rock = 0;
    if (!isNumber(user.string)) user.string = 0;
    if (!isNumber(user.iron)) user.iron = 0;
    if (!isNumber(user.gold)) user.gold = 0;
    if (!isNumber(user.diamond)) user.diamond = 0;
    if (!isNumber(user.emerald)) user.emerald = 0;
    if (!isNumber(user.upgrader)) user.upgrader = 0;

    if (!isNumber(user.common)) user.common = 0;
    if (!isNumber(user.uncommon)) user.uncommon = 0;
    if (!isNumber(user.mythic)) user.mythic = 0;
    if (!isNumber(user.legendary)) user.legendary = 0;
    if (!isNumber(user.pet)) user.pet = 0;

    if (!isNumber(user.sword)) user.sword = 0;
    if (!isNumber(user.sworddurability)) user.sworddurability = 0;
    if (!isNumber(user.armor)) user.armor = 0;
    if (!isNumber(user.armordurability)) user.armordurability = 0;
    if (!isNumber(user.pickaxe)) user.pickaxe = 0;
    if (!isNumber(user.pickaxedurability)) user.pickaxedurability = 0;
    if (!isNumber(user.fishingrod)) user.fishingrod = 0;
    if (!isNumber(user.fishingroddurability)) user.fishingroddurability = 0;

    if (!isNumber(user.petFood)) user.petFood = 0;
    if (!isNumber(user.cat)) user.cat = 0;
    if (!isNumber(user.dog)) user.dog = 0;
    if (!isNumber(user.fox)) user.fox = 0;
    if (!isNumber(user.horse)) user.horse = 0;

    if (!isNumber(user.ikan)) user.ikan = 0;
    if (!isNumber(user.lele)) user.lele = 0;
    if (!isNumber(user.nila)) user.nila = 0;
    if (!isNumber(user.bawal)) user.bawal = 0;
    if (!isNumber(user.udang)) user.udang = 0;
    if (!isNumber(user.paus)) user.paus = 0;
    if (!isNumber(user.kepiting)) user.kepiting = 0;
    if (!isNumber(user.gurita)) user.gurita = 0;
    if (!isNumber(user.cumi)) user.cumi = 0;
    if (!isNumber(user.buntal)) user.buntal = 0;
    if (!isNumber(user.dory)) user.dory = 0;
    if (!isNumber(user.lumba)) user.lumba = 0;
    if (!isNumber(user.lobster)) user.lobster = 0;
    if (!isNumber(user.hiu)) user.hiu = 0;

    if (!isNumber(user.banteng)) user.banteng = 0;
    if (!isNumber(user.harimau)) user.harimau = 0;
    if (!isNumber(user.gajah)) user.gajah = 0;
    if (!isNumber(user.kambing)) user.kambing = 0;
    if (!isNumber(user.panda)) user.panda = 0;
    if (!isNumber(user.buaya)) user.buaya = 0;
    if (!isNumber(user.kerbau)) user.kerbau = 0;
    if (!isNumber(user.sapi)) user.sapi = 0;
    if (!isNumber(user.monyet)) user.monyet = 0;
    if (!isNumber(user.babihutan)) user.babihutan = 0;
    if (!isNumber(user.babi)) user.babi = 0;
    if (!isNumber(user.ayam)) user.ayam = 0;

    if (!isNumber(user.botol)) user.botol = 0;
    if (!isNumber(user.kaleng)) user.kaleng = 0;
    if (!isNumber(user.kardus)) user.kardus = 0;
    if (!isNumber(user.gelas)) user.gelas = 0;
    if (!isNumber(user.plastik)) user.plastik = 0;

    if (!isNumber(user.lastclaim)) user.lastclaim = 0;
    if (!isNumber(user.lastweekly)) user.lastweekly = 0;
    if (!isNumber(user.lastmonthly)) user.lastmonthly = 0;
    if (!isNumber(user.lastadventure)) user.lastadventure = 0;
    if (!isNumber(user.lastfishing)) user.lastfishing = 0;
    if (!isNumber(user.lastmining)) user.lastmining = 0;
    if (!isNumber(user.lastparming)) user.lastparming = 0;
    if (!isNumber(user.lastberburu)) user.lastberburu = 0;
    if (!isNumber(user.lastmulung)) user.lastmulung = 0;
    if (!isNumber(user.lastnguli)) user.lastnguli = 0;
    if (!isNumber(user.lastngojek)) user.lastngojek = 0;
    if (!isNumber(user.lastkerja)) user.lastkerja = 0;
    if (!isNumber(user.lastrob)) user.lastrob = 0;
    if (!isNumber(user.lastmaling)) user.lastmaling = 0;
    if (!isNumber(user.lastduel)) user.lastduel = 0;
    if (!isNumber(user.lastdungeon)) user.lastdungeon = 0;

    return user;
}


function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function grantRandomGameReward(jid, multiplier = 1) {
    const money = Math.round(randInt(1500, 6000) * multiplier);
    const exp = Math.round(randInt(120, 420) * multiplier);
    let bonusLabel = "";

    try {
        if (global.db && global.db.users) {
            if (!global.db.users[jid]) global.db.users[jid] = {};
            const u = global.db.users[jid];
            initRpgUser(u);
            u.money = (u.money || 0) + money;

            const roll = Math.random();
            if (roll < 0.12) {
                u.common = (u.common || 0) + 1;
                bonusLabel = "+1 Common Crate 📦";
            } else if (roll < 0.24) {
                const g = randInt(1, 3);
                u.gold = (u.gold || 0) + g;
                bonusLabel = `+${g} Gold 🪙`;
            } else if (roll < 0.34) {
                u.potion = (u.potion || 0) + 1;
                bonusLabel = "+1 Potion 🧪";
            }
        }
    } catch (_) {}

    const parts = [
        `+Rp ${money.toLocaleString("id-ID")} Money 💰`,
        `+${exp.toLocaleString("id-ID")} EXP ✨`
    ];
    if (bonusLabel) parts.push(bonusLabel);

    return { money, exp, bonusLabel, summary: parts.join("\n> ◦ ") };
}

export { initRpgUser, grantRandomGameReward };

export default {
    initRpgUser,
    grantRandomGameReward
};
