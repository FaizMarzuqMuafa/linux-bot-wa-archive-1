import os from 'os';
import axios from 'axios';
import { formatCard } from '../../../utils/formatter.js';
import { QUIZ_BANK } from '../../../services/quiz-bank.js';
import {
    RICH_GAMES,
    sendRichGame,
    sendRichPingDashboard,
    sendRichHtml,
    sendRichTable,
    sendRichCode,
    sendRichCard
} from '../../../services/rich-message.js';

const RICH_QUIZ_META = {
    asahotak: { title: 'Asah Otak', emoji: '🧠', type: 'text', offline: true },
    caklontong: { title: 'Cak Lontong', emoji: '🤣', type: 'text', offline: true },
    kataacak: { title: 'Kata Acak', emoji: '🔀', type: 'text', offline: true },
    riddle: { title: 'Riddle Misteri', emoji: '🕵️', type: 'text', offline: true },
    siapakahaku: { title: 'Siapakah Aku', emoji: '🎭', type: 'text', offline: true },
    susunkata: { title: 'Susun Kata', emoji: '🔠', type: 'text', offline: true },
    tebakkata: { title: 'Tebak Kata', emoji: '💬', type: 'text', offline: true },
    tebakkalimat: { title: 'Tebak Kalimat', emoji: '📝', type: 'text', offline: true },
    tebakkimia: { title: 'Tebak Unsur Kimia', emoji: '⚗️', type: 'text', offline: true },
    tebaknegara: { title: 'Tebak Negara', emoji: '🌍', type: 'text', offline: true },
    tebakprofesi: { title: 'Tebak Profesi', emoji: '👨‍⚕️', type: 'text', offline: true },
    tebaktebakan: { title: 'Tebak Tebakan', emoji: '❓', type: 'text', offline: true },
    tekateki: { title: 'Teka Teki', emoji: '🧩', type: 'text', offline: true },
    family100: { title: 'Family 100', emoji: '👨‍👩‍👧‍👦', type: 'family100', offline: false },
    lengkapikalimat: { title: 'Lengkapi Kalimat', emoji: '✍️', type: 'text', offline: false },
    tebakinggris: { title: 'Tebak Bahasa Inggris', emoji: '🇬🇧', type: 'text', offline: false },
    tebakjorok: { title: 'Tebak Tebakan Jorok', emoji: '😜', type: 'text', offline: false },
    tebaklirik: { title: 'Tebak Lirik', emoji: '🎵', type: 'text', offline: false },
    tebakhewan: { title: 'Tebak Hewan', emoji: '🐾', type: 'text', offline: false }
};

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatUptime(sec) {
    const s = Math.floor(Number(sec) || 0);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const parts = [];
    if (d) parts.push(`${d}h`);
    if (h) parts.push(`${h}j`);
    if (m) parts.push(`${m}m`);
    parts.push(`${rem}d`);
    return parts.join(' ');
}

function shufflePick(arr, limit = 15) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, limit);
}

function normalizeQuizItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const soal = String(raw.soal || raw.pertanyaan || '').trim();
    const jawaban = Array.isArray(raw.jawaban)
        ? raw.jawaban.map((v) => String(v || '').trim()).filter(Boolean)
        : String(raw.jawaban || raw.name || raw.judul || '').trim();
    if ((!soal && !raw.img && !raw.image && !raw.fullimg) || !jawaban || (Array.isArray(jawaban) && jawaban.length === 0)) {
        return null;
    }
    return {
        soal: soal || 'Tebak gambar di atas!',
        jawaban,
        deskripsi: String(raw.deskripsi || raw.desk || '').trim(),
        tipe: String(raw.tipe || '').trim(),
        img: String(raw.img || raw.image || raw.fullimg || '').trim(),
        clue: String(raw.clue || '').trim()
    };
}

function buildRichQuizHtml(quizKey, meta, items) {
    const safeTitle = String(meta.title || quizKey).replace(/[<>&"]/g, '');
    const safeEmoji = String(meta.emoji || '🧠');
    const jsonItems = JSON.stringify(items).replace(/</g, '\\u003c');
    const isFamily = meta.type === 'family100';

    return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>${safeTitle} — ASTA</title>
<style>
:root{
  --bg:#091a1d;--card:#10292e;--card2:#173940;--ink:#f0fdfa;--soft:#99f6e4;
  --line:#204f58;--acc:#14b8a6;--warn:#fbbf24;--red:#ef4444;
  --sys:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
html,body{background:transparent;color:var(--ink);font-family:var(--sys);min-height:100vh;}
.app{
  width:100%;border-radius:14px;overflow:hidden;padding:12px;
  background:radial-gradient(circle at 85% 0%,rgba(20,184,166,.18) 0%,transparent 48%),linear-gradient(180deg,#0e262b 0%,#091a1d 100%);
  border:1px solid var(--line);box-shadow:0 16px 36px rgba(0,0,0,.6);
}
.top{display:flex;align-items:center;gap:9px;margin-bottom:10px;}
.logo{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,#14b8a6,#0d9488);color:#042f2e;display:flex;align-items:center;justify-content:center;font-size:16px;}
.title{font-size:14.5px;font-weight:800;}
.sub{font-size:10.5px;color:var(--soft);margin-top:2px;}
.hud{display:flex;gap:6px;margin-bottom:10px;}
.stat{flex:1;background:var(--card);border:1px solid var(--line);border-radius:11px;padding:7px 8px;text-align:center;}
.stat b{display:block;font-size:15px;color:#fff;}
.stat span{font-size:10px;color:var(--soft);}
.qbox{background:var(--card);border:1px solid var(--line);border-radius:13px;padding:14px 12px;margin-bottom:10px;}
.qimg{width:100%;max-height:210px;object-fit:contain;border-radius:10px;margin-bottom:8px;background:#071316;display:none;}
.qtype{display:inline-block;background:var(--card2);border:1px solid var(--line);border-radius:12px;padding:2px 8px;font-size:11px;color:var(--soft);margin-bottom:6px;}
.qtext{font-size:15px;font-weight:700;line-height:1.45;}
.clue{margin-top:8px;font-size:12px;color:var(--warn);font-family:monospace;display:none;}
.slots{display:flex;flex-direction:column;gap:5px;margin-top:10px;}
.slot{background:var(--card2);border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:12.5px;display:flex;justify-content:space-between;}
.slot.hit{border-color:var(--acc);background:rgba(20,184,166,.2);}
.inp{width:100%;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;color:var(--ink);font-size:14px;outline:none;margin-bottom:8px;}
.inp:focus{border-color:var(--acc);}
.row{display:flex;gap:6px;margin-bottom:8px;}
.btn{flex:1;border:0;border-radius:10px;padding:9px 8px;font-size:12.5px;font-weight:800;cursor:pointer;background:linear-gradient(135deg,#14b8a6,#0d9488);color:#042f2e;}
.btn.alt{background:var(--card2);color:var(--ink);border:1px solid var(--line);}
.msg{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 10px;font-size:12.5px;line-height:1.4;min-height:36px;display:none;}
</style>
</head>
<body>
<div class="app">
  <div class="top">
    <div class="logo">${safeEmoji}</div>
    <div><div class="title">${safeTitle}</div><div class="sub">Kuis interaktif Rich HTML</div></div>
  </div>
  <div class="hud">
    <div class="stat"><b id="sc">0</b><span>Skor</span></div>
    <div class="stat"><b id="st">0</b><span>Streak</span></div>
    <div class="stat"><b id="rd">1/${items.length}</b><span>Soal</span></div>
  </div>
  <div class="qbox">
    <img id="qimg" class="qimg" alt="Gambar Soal" onerror="this.style.display='none'"/>
    <div id="qtype" class="qtype" style="display:none"></div>
    <div id="qtext" class="qtext">Memuat soal...</div>
    <div id="clue" class="clue"></div>
    <div id="slots" class="slots" style="display:none"></div>
  </div>
  <input id="inp" class="inp" placeholder="Ketik jawabanmu..." onkeydown="if(event.key==='Enter')checkAns()"/>
  <div class="row">
    <button class="btn" onclick="checkAns()">✅ Jawab</button>
    <button class="btn alt" onclick="showClue()">💡 Clue</button>
    <button class="btn alt" onclick="giveUp()">🏳️ Jawabannya</button>
    <button class="btn alt" id="nextBtn" onclick="nextQ()" style="display:${items.length > 1 ? 'block' : 'none'}">⏭️ Next</button>
  </div>
  <div id="msg" class="msg"></div>
</div>
<script>
const ITEMS=${jsonItems};
const IS_FAM=${isFamily ? 'true' : 'false'};
let idx=0,sc=0,st=0,done=false,foundSet=new Set();
function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9]/g,'');}
function sim(a,b){
  a=norm(a);b=norm(b);if(a===b)return 1;if(!a||!b)return 0;
  const dp=Array.from({length:b.length+1},(_,j)=>Array.from({length:a.length+1},(_,i)=>j===0?i:(i===0?j:0)));
  for(let j=1;j<=b.length;j++)for(let i=1;i<=a.length;i++)
    dp[j][i]=Math.min(dp[j][i-1]+1,dp[j-1][i]+1,dp[j-1][i-1]+(a[i-1]===b[j-1]?0:1));
  return 1-dp[b.length][a.length]/Math.max(a.length,b.length);
}
function mkClue(ans){return String(ans||'').replace(/[a-zA-Z0-9]/g,(c,i)=>i%2===0?c:'_').split('').join(' ');}
function renderSlots(q){
  const box=document.getElementById('slots');
  if(!IS_FAM||!Array.isArray(q.jawaban)){box.style.display='none';return;}
  box.style.display='flex';
  box.innerHTML=q.jawaban.map((ans,i)=>{
    const ok=foundSet.has(i)||done;
    return '<div class="slot '+(ok?'hit':'')+'"><span>'+(i+1)+'. '+(ok?ans:'???')+'</span><span>'+(ok?'✅':'🔒')+'</span></div>';
  }).join('');
}
function renderQ(){
  const q=ITEMS[idx%ITEMS.length];
  done=false;foundSet.clear();
  document.getElementById('rd').textContent=((idx%ITEMS.length)+1)+'/'+ITEMS.length;
  const imgEl=document.getElementById('qimg');
  if(q.img){imgEl.src=q.img;imgEl.style.display='block';}else{imgEl.style.display='none';}
  const tpEl=document.getElementById('qtype');
  if(q.tipe){tpEl.textContent='Tipe: '+q.tipe;tpEl.style.display='inline-block';}else{tpEl.style.display='none';}
  document.getElementById('qtext').textContent=q.soal;
  document.getElementById('clue').style.display='none';
  document.getElementById('inp').value='';
  const msg=document.getElementById('msg');msg.style.display='none';msg.textContent='';
  renderSlots(q);
}
function showMsg(t){const m=document.getElementById('msg');m.textContent=t;m.style.display='block';}
function showClue(){
  const q=ITEMS[idx%ITEMS.length];
  const cEl=document.getElementById('clue');
  if(IS_FAM&&Array.isArray(q.jawaban)){
    const rem=q.jawaban.filter((_,i)=>!foundSet.has(i));
    cEl.textContent='Clue: '+(rem.length?mkClue(rem[0]):'Semua terbuka!');
  }else{
    cEl.textContent='Clue: '+(q.clue||mkClue(q.jawaban));
  }
  cEl.style.display='block';
}
function checkAns(){
  if(done)return ITEMS.length>1?nextQ():null;
  const q=ITEMS[idx%ITEMS.length];
  const val=document.getElementById('inp').value.trim();
  if(!val)return;
  if(IS_FAM&&Array.isArray(q.jawaban)){
    let hit=-1;
    for(let i=0;i<q.jawaban.length;i++){
      if(!foundSet.has(i)&&sim(val,q.jawaban[i])>=0.85){hit=i;break;}
    }
    document.getElementById('inp').value='';
    if(hit!==-1){
      foundSet.add(hit);sc+=10;document.getElementById('sc').textContent=sc;
      if(foundSet.size>=q.jawaban.length){done=true;st++;document.getElementById('st').textContent=st;showMsg('🎉 Semua jawaban Family 100 tertebak!');}
      else showMsg('✅ Benar! '+q.jawaban[hit]+' ('+foundSet.size+'/'+q.jawaban.length+')');
      renderSlots(q);
    }else{showMsg('❌ Belum ada di daftar, coba lagi!');}
    return;
  }
  if(sim(val,q.jawaban)>=0.85){
    done=true;st++;sc+=10+st*2;
    document.getElementById('sc').textContent=sc;document.getElementById('st').textContent=st;
    showMsg('🎉 BENAR! Jawaban: '+q.jawaban+(q.deskripsi?' — '+q.deskripsi:''));
  }else{
    st=0;document.getElementById('st').textContent=st;
    showMsg('❌ Kurang tepat, coba lagi!');
  }
}
function giveUp(){
  const q=ITEMS[idx%ITEMS.length];
  done=true;st=0;document.getElementById('st').textContent=st;
  renderSlots(q);
  const ans=Array.isArray(q.jawaban)?q.jawaban.join(', '):q.jawaban;
  showMsg('💡 Jawaban: '+ans+(q.deskripsi?' — '+q.deskripsi:''));
}
function nextQ(){idx++;renderQ();}
renderQ();
</script>
</body>
</html>`;
}

async function runRichGame(ctx, gameKey) {
    const { sock, m, Reply } = ctx;
    await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
    try {
        await sendRichGame(sock, m, gameKey);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
    } catch (err) {
        await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
        return Reply(`❌ Gagal memuat Rich Game *${gameKey}*: ${err.message}`);
    }
    return true;
}

async function runRichQuiz(ctx, quizKey) {
    const { sock, m, Reply } = ctx;
    const meta = RICH_QUIZ_META[quizKey];
    if (!meta) return Reply(`❌ Rich Quiz *${quizKey}* tidak ditemukan.`);

    await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

    let items = [];
    const bank = QUIZ_BANK[quizKey];
    if (Array.isArray(bank) && bank.length > 0) {
        items = shufflePick(bank, 15).map(normalizeQuizItem).filter(Boolean);
    } else if (global.apiBaseUrl) {
        try {
            const res = await axios.get(`${global.apiBaseUrl}/game/${quizKey}?apikey=${global.apiKey}`, { timeout: 12000 });
            const item = normalizeQuizItem(res.data?.result);
            if (item) items.push(item);
        } catch (err) {
            console.error(`[RichQuiz] API error (${quizKey}):`, err?.message || err);
        }
    }

    if (items.length === 0) {
        await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
        return Reply(`❌ Gagal mengambil soal *${meta.title}* dari server API.`);
    }

    try {
        const botName = global.botname || 'ASTA';
        const htmlPayload = buildRichQuizHtml(quizKey, meta, items);
        await sendRichHtml(sock, m, {
            title: `${meta.title} - ${botName}`,
            htmlPayload,
            trustedSources: ['nox.dev'],
            bypassDownload: true
        });
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
    } catch (err) {
        await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
        return Reply(`❌ Gagal mengirim Rich Quiz *${meta.title}*: ${err.message}`);
    }
    return true;
}

export default {
    os,
    formatCard,
    RICH_GAMES,
    RICH_QUIZ_META,
    sendRichGame,
    sendRichPingDashboard,
    sendRichTable,
    sendRichCode,
    sendRichCard,
    formatBytes,
    formatUptime,
    runRichGame,
    runRichQuiz
};

export {
    os,
    formatCard,
    RICH_GAMES,
    RICH_QUIZ_META,
    sendRichGame,
    sendRichPingDashboard,
    sendRichTable,
    sendRichCode,
    sendRichCard,
    formatBytes,
    formatUptime,
    runRichGame,
    runRichQuiz
};
