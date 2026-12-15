const COMMAND_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
// `commands` in every feature file holds exactly three names per logical action:
//   1. the canonical command (the handler's own dispatch name),
//   2. the Indonesian / natural alias (concise, without redundant hyphens),
//   3. a short abbreviation (concise, without category-code prefixes like `in-`).
const NAMES_PER_ACTION = 3;

const EXACT_ID = {
  cuaca: 'cuaca', ringkas: 'ringkas', terjemah: 'terjemah', buka: 'buka', tutup: 'tutup',
  grup: 'grup', weton: 'weton', jodoh: 'jodoh', apulsator: 'pulsasi', blown: 'pecah',
  chorus: 'paduansuara', distortion: 'distorsi', earrape: 'audioekstrem', echo: 'gema',
  fast: 'cepat', fat: 'suaraberat', flanger: 'efekflanger', pitch: 'tinggikanpitch',
  slow: 'lambat', smooth: 'halus', tremolo: 'getaran', tupai: 'tupai', allmenu: 'semuamenu',
  weather: 'cuaca', news: 'berita', lyrics: 'lirik', summarize: 'ringkas', summary: 'ringkas',
  download: 'unduh', search: 'cari', find: 'cari', play: 'putar', music: 'musik', song: 'lagu',
  sticker: 'stiker', image: 'gambar', photo: 'foto', video: 'video', audio: 'audio',
  group: 'grup', channel: 'saluran', user: 'pengguna', owner: 'pemilik', help: 'bantuan',
  menu: 'menu', info: 'info', status: 'status', list: 'daftar', add: 'tambah',
  delete: 'hapus', del: 'hapus', remove: 'hapus', set: 'atur', get: 'ambil', check: 'cek',
  cek: 'cek', open: 'buka', close: 'tutup', start: 'mulai', stop: 'hentikan', reset: 'reset',
  clear: 'bersihkan', create: 'buat', make: 'buat', new: 'baru', join: 'gabung', leave: 'keluar',
  approve: 'setujui', reject: 'tolak', block: 'blokir', unblock: 'bukablokir', kick: 'keluarkan',
  promote: 'naikkan', demote: 'turunkan', rank: 'peringkat', level: 'level', upgrade: 'tingkatkan',
  rename: 'gantinama', description: 'deskripsi', rules: 'aturan', link: 'tautan',
  profile: 'profil', picture: 'foto', avatar: 'avatar', translate: 'terjemahkan',
  calculator: 'kalkulator', calc: 'hitung', convert: 'ubah', text: 'teks', binary: 'biner',
  file: 'berkas', upload: 'unggah', screenshot: 'tangkapanlayar', inspect: 'periksa',
  stalk: 'lacak', top: 'teratas', total: 'total', count: 'jumlah', online: 'online',
  offline: 'offline', restart: 'mulaiulang', reload: 'muatulang', backup: 'cadangkan',
  restore: 'pulihkan', sync: 'sinkronkan', save: 'simpan', edit: 'ubah', update: 'perbarui',
  toggle: 'alihkan', on: 'aktif', off: 'nonaktif', birthday: 'ulangtahun',
  reminder: 'pengingat', remind: 'ingatkan', report: 'laporkan', font: 'huruf',
  volume: 'volume', speed: 'kecepatan', truth: 'jujur', dare: 'tantangan',
  earthquake: 'gempa', quran: 'alquran', prayer: 'doa', primbon: 'primbon',
  horoscope: 'ramalanzodiak', chess: 'catur', game: 'permainan', qrcode: 'kodeqr',
  qr: 'kodeqr', base64: 'teksbase64', barcode: 'kodebatang', tiktok: 'unduhtiktok',
  spotify: 'putarspotify', youtube: 'unduhyt', twitter: 'unduhtwitter', whatsapp: 'infowa',
  telegram: 'infotelegram', github: 'infogithub', roblox: 'inforoblox', mlbb: 'infomlbb',
  ff: 'freefire', ping: 'cekping', speedtest: 'ujikecepatan', runtime: 'waktunyala',
  richcalc: 'kalkulatorrich', richpomo: 'pomodororich', richconv: 'konversirich',
  richnote: 'catatanrich', richprofile: 'profilrich'
};

const SHORT_ABBR = {
  inspect: 'inspct', translate: 'trnslt', download: 'dl', search: 'src',
  sticker: 'stkr', weather: 'wthr', deepseek: 'dsk', chatgpt: 'gpt',
  bananaai: 'bnai', powerbrain: 'pwbrn', publicai: 'pubai', nsfwcheck: 'nsfwck',
  webpilot: 'wbplt', richcalc: 'rcalc', richpomo: 'rpomo', richconv: 'rconv',
  richnote: 'rnote', richprofile: 'rprof', calculator: 'clc', screenshot: 'ss',
  earthquake: 'gmp', reminder: 'rmd', horoscope: 'zdk', qrcode: 'qris'
};

const CATEGORY_VERB_COMPACT = {
  downloader: 'unduh', search: 'cari', stalk: 'lacak', maker: 'buat', owner: 'kelola',
  setup: 'atur', inspector: 'periksa', primbon: 'ramal', richgame: 'main', game: 'main',
  islami: 'baca', sticker: 'stiker', tools: 'alat', extras: 'info', audio: 'audio',
  group: 'grup', clan: 'klan', channel: 'saluran', menu: 'menu', broadcast: 'siar',
  am: 'am', ai: 'tanya'
};

function normalize(value) {
  const s = String(value || '').trim().toLowerCase();
  return COMMAND_RE.test(s) ? s : '';
}

function unionFind(values) {
  const parent = new Map(values.map(v => [v, v]));
  const find = v => {
    let r = v;
    while (parent.get(r) !== r) r = parent.get(r);
    let c = v;
    while (parent.get(c) !== c) {
      const n = parent.get(c);
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const join = (a, b) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const x = find(a), y = find(b);
    if (x !== y) parent.set(y, x);
  };
  return { find, join };
}

function blockAfter(source, index) {
  const open = source.indexOf('{', index);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  return source.slice(open + 1);
}

function extractDeclaredCommands(source) {
  const code = String(source || '');
  const literal = code.match(/\bcommands\s*:\s*\[([\s\S]*?)\]/);
  if (literal) return { kind: 'literal', commands: [...literal[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]) };
  const objectKeys = code.match(/\bcommands\s*:\s*Object\.keys\(\s*([A-Za-z_$][\w$]*)\s*\)/);
  if (objectKeys) {
    const name = objectKeys[1];
    const declaration = code.match(new RegExp('const\\s+' + name + '\\s*=\\s*\\{([\\s\\S]*?)\\n\\};'));
    if (declaration) {
      const keys = [...declaration[1].matchAll(/^ {4}([a-z0-9_-]+)\s*:/gm)].map(m => m[1]);
      return { kind: 'object-keys', objectName: name, objectSource: declaration[1], commands: keys };
    }
  }
  const variable = code.match(/\bcommands\s*:\s*([A-Za-z_$][\w$]*)\s*,/);
  if (variable) {
    const name = variable[1];
    const declaration = code.match(new RegExp('const\\s+' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\]'));
    if (declaration) return { kind: 'computed-list', commands: [...declaration[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]) };
  }
  return { kind: 'none', commands: [] };
}

const IDENT = '[A-Za-z_$][\\w$]*';

function stripLiterals(code) {
  let out = '', i = 0;
  const text = String(code || '');
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (ch === '/' && text[i + 1] === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i += 2; continue; }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch; i++;
      while (i < text.length && text[i] !== quote) { if (text[i] === '\\') i += 2; else i++; }
      i++; out += '""'; continue;
    }
    out += ch; i++;
  }
  return out;
}

function commandGroups(source, commands) {
  const dynamicObject = String(source || '').match(/\bcommands\s*:\s*Object\.keys\(\s*([A-Za-z_$][\w$]*)\s*\)/);
  if (dynamicObject) {
    const declaration = String(source || '').match(new RegExp('const\\s+' + dynamicObject[1] + '\\s*=\\s*\\{([\\s\\S]*?)\\n\\};'));
    const pairs = declaration ? [...declaration[1].matchAll(/^ {4}([a-z0-9_-]+)\s*:\s*['"]([a-z0-9_-]+)['"]\s*,?/gm)] : [];
    if (pairs.length) {
      const byTarget = new Map();
      for (const pair of pairs) { if (!byTarget.has(pair[2])) byTarget.set(pair[2], []); byTarget.get(pair[2]).push(pair[1]); }
      const groups = [...byTarget.values()].map(g => g.filter(v => commands.includes(v))).filter(g => g.length);
      const covered = new Set(groups.flat());
      for (const value of commands) if (!covered.has(value)) groups.push([value]);
      return groups;
    }
    return commands.map(value => [value]);
  }
  const values = [...new Set(commands.map(normalize).filter(Boolean))];
  if (values.length < 2) return values.length ? [[values[0]]] : [];
  const declared = new Set(values), uf = unionFind(values);
  const code = String(source || ''), handled = new Set();

  const orPattern = new RegExp('(' + IDENT + ')\\s*={2,3}\\s*([\'"])([a-z0-9_-]+)\\2(?:\\s*\\|\\|\\s*' + IDENT + '\\s*={2,3}\\s*([\'"])([a-z0-9_-]+)\\4)+', 'g');
  for (const match of code.matchAll(orPattern)) {
    const tokens = [...match[0].matchAll(/['"]([a-z0-9_-]+)['"]/g)].map(m => m[1]).filter(v => declared.has(v));
    for (const token of tokens) handled.add(token);
    const body = blockAfter(code, match.index + match[0].length);
    const differentiates = token => {
      const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('[=!]==?\\s*[\'"]' + esc + '[\'"]|(?:^|[\\s{,(])' + esc + '\\s*:|\\[\\s*[\'"]?' + esc + '[\'"]?\\s*\\]').test(body);
    };
    const branchSpecific = tokens.some(differentiates);
    if (tokens.length > 1 && !branchSpecific) for (let i = 1; i < tokens.length; i++) uf.join(tokens[0], tokens[i]);
  }
  const singlePattern = new RegExp(IDENT + '\\s*={2,3}\\s*([\'"])([a-z0-9_-]+)\\1', 'g');
  for (const match of code.matchAll(singlePattern)) if (declared.has(match[2])) handled.add(match[2]);
  const casePattern = /(?:case\s+(['"])([a-z0-9_-]+)\1\s*:\s*){2,}/g;
  const singleCasePattern = /case\s+(['"])([a-z0-9_-]+)\1\s*:/g;
  for (const match of code.matchAll(singleCasePattern)) if (declared.has(match[2])) handled.add(match[2]);
  for (const match of code.matchAll(casePattern)) {
    const tokens = [...match[0].matchAll(/['"]([a-z0-9_-]+)['"]/g)].map(m => m[1]).filter(v => declared.has(v));
    for (const token of tokens) handled.add(token);
    if (tokens.length > 1) for (let i = 1; i < tokens.length; i++) uf.join(tokens[0], tokens[i]);
  }
  const includesPattern = /\[((?:\s*['"][a-z0-9_-]+['"]\s*,?)+)\]\s*\.includes\s*\(\s*[A-Za-z_$][\w$]*\s*\)/g;
  for (const match of code.matchAll(includesPattern)) {
    const tokens = [...match[1].matchAll(/['"]([a-z0-9_-]+)['"]/g)].map(m => m[1]).filter(v => declared.has(v));
    for (const token of tokens) handled.add(token);
    if (tokens.length > 1) for (let i = 1; i < tokens.length; i++) uf.join(tokens[0], tokens[i]);
  }
  const bare = stripLiterals(code);
  let forwarded = false;
  for (const match of bare.matchAll(/[A-Za-z_$][\w$]*\(([^(){}\[\]]*)\)/g)) {
    if (/(^|[\s,(])command(\s*[,)\]])/.test(match[1]) && !/command\s*(\|\||\?|\+|:)/.test(match[1])) { forwarded = true; break; }
  }
  const derivedIdents = [...bare.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[^;\n]*\bcommand\b/g)].map(m => m[1]);
  const derivedLookup = derivedIdents.some(ident => new RegExp('\\[\\s*' + ident.replace(/[$]/g, '\\$') + '\\s*\\]').test(bare));
  const derivedInline = /\bcommand\s*\.\s*(toLowerCase|toUpperCase|trim|slice|split|replace|match|startsWith|endsWith|charAt)\b/.test(bare);
  const separate = forwarded || derivedLookup || derivedInline;
  const hasDispatch = handled.size > 0 || separate;
  const order = new Map(values.map((v, i) => [v, i]));
  if (!hasDispatch) return [values];
  const byRoot = new Map();
  for (const value of values) if (handled.has(value)) {
    const root = uf.find(value);
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(value);
  }
  const result = [...byRoot.values()].map(g => g.sort((a, b) => order.get(a) - order.get(b)));
  const unhandled = values.filter(v => !handled.has(v));
  if (unhandled.length) {
    if (separate) for (const value of unhandled) result.push([value]);
    else result.push(unhandled);
  }
  return result.sort((a, b) => order.get(a[0]) - order.get(b[0]));
}

function translatedPrimary(command, category) {
  const cat = String(category || '').toLowerCase();
  const direct = EXACT_ID[command];
  if (direct && direct !== command) return direct;

  // Sub-command pattern like bj-join -> bjgabung (no redundant hyphen)
  if (command.includes('-')) {
    const parts = command.split('-').filter(Boolean);
    const mapped = parts.map(p => EXACT_ID[p] || p);
    const joined = mapped.join('').replace(/[^a-z0-9]/g, '');
    if (joined && joined !== command) return joined.slice(0, 64);
  }

  // Clean English-to-Indonesian prefix replacements without hyphens
  const prefixMap = [
    ['delete', 'hapus'], ['remove', 'hapus'], ['del', 'hapus'],
    ['create', 'buat'], ['make', 'buat'], ['add', 'tambah'],
    ['list', 'daftar'], ['check', 'cek'], ['get', 'ambil'],
    ['set', 'atur'], ['open', 'buka'], ['close', 'tutup'],
    ['unban', 'bukablokir'], ['ban', 'blokir'], ['search', 'cari'],
    ['find', 'cari'], ['play', 'putar'], ['top', 'teratas']
  ];
  for (const [en, id] of prefixMap) {
    if (command.startsWith(en) && command.length > en.length) {
      const rest = command.slice(en.length).replace(/^[-_]/, '');
      const restId = EXACT_ID[rest] || rest;
      const candidate = (id + restId).replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (candidate && candidate !== command) return candidate;
    }
  }

  // Clean suffix replacements without hyphens
  const suffixMap = [
    ['download', 'unduh'], ['dl', 'unduh'], ['search', 'cari'],
    ['stalk', 'lacak'], ['check', 'cek'], ['list', 'daftar'],
    ['maker', 'buat'], ['calc', 'hitung']
  ];
  for (const [en, id] of suffixMap) {
    if (command.endsWith(en) && command.length > en.length) {
      const stem = command.slice(0, command.length - en.length).replace(/[-_]$/, '');
      const candidate = (id + stem).replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (candidate && candidate !== command) return candidate;
    }
  }

  if (/^(cek|set|add|del|hapus|tambah|atur|buat|cari|daftar|menu|unduh|lacak|baca|ringkas|ingatkan|cuaca|berita|lirik|weton|jodoh|buka|tutup|grup|surat|surah|doa|zodiak|pesanrahasia|balas|tarik|tolak|blokir|lapor|samaran)/.test(command)) {
    return command;
  }

  const verb = CATEGORY_VERB_COMPACT[cat] || 'info';
  const cleanCmd = command.replace(/[^a-z0-9]/g, '');
  if (cleanCmd.startsWith(verb)) return cleanCmd;
  return (verb + cleanCmd).slice(0, 64);
}

function synonymFor(command, primary, category, originals) {
  if (primary !== command) return primary;
  const existing = (originals || []).find(v => v !== command && !v.includes('-'));
  if (existing) return existing;
  if (command.startsWith('cek') && command.length > 3) return command.slice(3) + 'cek';
  if (command.startsWith('set') && command.length > 3) return 'atur' + command.slice(3);
  if (command.startsWith('add') && command.length > 3) return 'tambah' + command.slice(3);
  if (command.startsWith('del') && command.length > 3) return 'hapus' + command.slice(3);
  if (command.startsWith('list') && command.length > 4) return 'daftar' + command.slice(4);
  if (command.startsWith('menu') && command.length > 4) return command.slice(4) + 'menu';
  const alternatives = {
    cuaca: 'infocuaca', berita: 'infoberita', lirik: 'carilirik', ringkas: 'rangkuman',
    unduh: 'download', cari: 'search', putar: 'play', stiker: 'sticker', grup: 'group',
    saluran: 'channel', bantuan: 'help', hitung: 'calc', daftar: 'list', tambah: 'add',
    hapus: 'delete', atur: 'configure', ambil: 'get', buka: 'open', tutup: 'close',
    mulai: 'start', pengingat: 'reminder', ingatkan: 'remind', lacak: 'stalk',
    periksa: 'inspect', kelola: 'manage', buat: 'create', unggah: 'upload',
    menu: 'daftarmenu', cek: 'periksa', weton: 'cekWeton'.toLowerCase(), jodoh: 'cekjodoh'
  };
  if (alternatives[command]) return alternatives[command];
  const verb = CATEGORY_VERB_COMPACT[String(category || '').toLowerCase()] || 'info';
  const clean = command.replace(/[^a-z0-9]/g, '');
  return clean.startsWith(verb) ? clean + 'id' : (verb + clean).slice(0, 64);
}

function primaryAlias(command, category, originals) {
  const translated = translatedPrimary(command, category);
  if (translated && translated !== command) return translated;
  return synonymFor(command, translated, category, originals) || translated || command;
}

function shortHash(value) {
  let hash = 2166136261;
  for (const ch of String(value)) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(7, '0').slice(-4);
}

function abbreviationFor(command, category) {
  if (SHORT_ABBR[command]) return SHORT_ABBR[command];

  const stem = String(command || '').replace(/[-_]/g, '').replace(/[^a-z0-9]/g, '');
  if (!stem) return 'cmd';

  // For ultra-short commands (<= 4 chars), append compact category/action hint without hyphen
  if (stem.length <= 4) {
    const cat = String(category || '').toLowerCase();
    const hint = (CATEGORY_VERB_COMPACT[cat] || 'x').slice(0, 2);
    return (stem + hint).slice(0, 6);
  }

  // Consonant-preserving smart contraction (e.g., inspect -> inspct, translate -> trnslt)
  const consonants = stem[0] + stem.slice(1).replace(/[aeiou]/g, '');
  if (consonants.length >= 3 && consonants.length <= 6 && consonants !== stem) {
    return consonants;
  }
  if (consonants.length > 6) {
    return (consonants.slice(0, 4) + consonants.slice(-2)).slice(0, 6);
  }

  // Fallback compact slice without hyphens
  if (stem.length <= 6) return stem.slice(0, 4);
  return (stem.slice(0, 3) + stem.slice(-2)).slice(0, 6);
}

function uniqueTriple(canonical, primary, abbreviation, fileName, options) {
  const values = [normalize(canonical), normalize(primary), normalize(abbreviation)];
  const result = [];
  const rejected = value => {
    if (!value) return true;
    if (result.includes(value)) return true;
    if (options && options.taken && options.taken.has(value)) return true;
    if (options && options.reserved && options.reserved.has(value)) return true;
    return false;
  };
  result.push(values[0]);
  for (let i = 1; i < NAMES_PER_ACTION; i++) {
    let value = values[i];
    if (rejected(value)) {
      const base = (values[i] || values[0] || 'cmd').replace(/-/g, '').slice(0, 8);
      const suffix = shortHash(String(fileName || '') + '#' + values[0] + '#' + i).slice(0, 3);
      value = normalize(base + suffix);
    }
    let n = 2;
    const base = (value || values[0] || 'cmd').replace(/-/g, '').slice(0, 12);
    while (rejected(value)) value = normalize(base + n++);
    result.push(value);
  }
  return result;
}

function buildPluginAliasActions(fileName, category, source, commands, options) {
  const sharedTaken = options && options.taken instanceof Set ? options.taken : null;
  const taken = new Set(sharedTaken || []);
  const cat = String(category || '').toLowerCase();
  return commandGroups(source, commands).map(originals => {
    const canonical = originals[0];
    const primary = primaryAlias(canonical, cat, originals);
    const abbreviation = abbreviationFor(canonical, cat);
    const actionOptions = { ...(options || {}), taken };
    const names = uniqueTriple(canonical, primary, abbreviation, fileName, actionOptions);
    for (const name of names) {
      taken.add(name);
      if (sharedTaken) sharedTaken.add(name);
    }
    return { file: String(fileName || ''), category: cat, canonical, originals, aliases: names.slice(1), names };
  });
}

function buildAliasPlan(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const groupsByFile = new Map();
  for (const entry of list) groupsByFile.set(entry.fileName, commandGroups(entry.source, entry.commands));
  const reserved = new Set();
  for (const groups of groupsByFile.values()) {
    for (const group of groups) {
      const canonical = normalize(group[0]);
      if (canonical) reserved.add(canonical);
    }
  }
  const taken = new Set();
  const plan = new Map();
  const ordered = [...list].sort((a, b) => String(a.fileName).localeCompare(String(b.fileName)));
  for (const entry of ordered) {
    const actions = buildPluginAliasActions(entry.fileName, entry.category, entry.source, entry.commands, { reserved, taken });
    for (const action of actions) for (const name of action.names) taken.add(name);
    plan.set(entry.fileName, actions);
  }
  return plan;
}

function expandNames(actions) {
  return [...new Set((Array.isArray(actions) ? actions : []).flatMap(action => action.names || []))];
}

function chunkCommands(commands) {
  const list = (Array.isArray(commands) ? commands : []).map(normalize).filter(Boolean);
  const actions = [];
  for (let i = 0; i < list.length; i += NAMES_PER_ACTION) {
    const names = list.slice(i, i + NAMES_PER_ACTION);
    actions.push({ canonical: names[0], aliases: names.slice(1), names });
  }
  return actions;
}

export {
  NAMES_PER_ACTION,
  normalize,
  extractDeclaredCommands,
  commandGroups,
  translatedPrimary,
  abbreviationFor,
  shortHash,
  buildPluginAliasActions,
  buildAliasPlan,
  expandNames,
  chunkCommands
};

export default {
  NAMES_PER_ACTION,
  normalize,
  extractDeclaredCommands,
  commandGroups,
  translatedPrimary,
  abbreviationFor,
  shortHash,
  buildPluginAliasActions,
  buildAliasPlan,
  expandNames,
  chunkCommands
};
