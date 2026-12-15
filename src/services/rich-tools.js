// Pembangun kartu HTML Rich interaktif serbaguna untuk ASTA (100% lokal, tanpa CDN eksternal).

function esc(value = '') {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
body{background:#0f172a;color:#f8fafc;padding:10px}
.card{max-width:420px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:14px;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #334155;padding-bottom:8px}
.ttl{font-size:15px;font-weight:700;color:#38bdf8}
.bdg{font-size:11px;background:#0f172a;color:#94a3b8;padding:3px 8px;border-radius:999px;border:1px solid #334155}
.btn{border:none;border-radius:10px;padding:10px 12px;font-size:14px;font-weight:600;cursor:pointer;background:#334155;color:#f8fafc;transition:opacity .15s}
.btn:active{opacity:.75}
.btn.pri{background:#0284c7;color:#fff}
.btn.ok{background:#10b981;color:#062e22}
.btn.warn{background:#f59e0b;color:#1e1b0a}
.btn.err{background:#ef4444;color:#fff}
.inp{width:100%;padding:9px 11px;border-radius:10px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:14px}
.ft{margin-top:10px;font-size:11px;color:#64748b;text-align:center}
`;

function wrapPage(title, bodyHtml, scriptCode = '', extraCss = '') {
    return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${BASE_CSS}${extraCss}</style></head><body><div class="card">${bodyHtml}<div class="ft">ASTA • Rich Interactive</div></div>${scriptCode ? `<script>${scriptCode}</script>` : ''}</body></html>`;
}

function evaluateCalcExpression(expr = '') {
    const src = String(expr || '').replace(/\s+/g, '');
    if (!src) return '0';
    const tokens = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if ((ch >= '0' && ch <= '9') || ch === '.') {
            let num = '';
            let dots = 0;
            while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.')) {
                if (src[i] === '.') dots++;
                if (dots > 1) return 'Error';
                num += src[i++];
            }
            if (num === '.') return 'Error';
            tokens.push({ t: 'n', v: parseFloat(num) });
        } else if ('+-*/()%'.indexOf(ch) !== -1) {
            tokens.push({ t: 'o', v: ch });
            i++;
        } else {
            return 'Error';
        }
    }
    let pos = 0;
    function peek() { return tokens[pos]; }
    function consume() { return tokens[pos++]; }
    function parseExpr() {
        let left = parseTerm();
        while (peek() && peek().t === 'o' && (peek().v === '+' || peek().v === '-')) {
            const op = consume().v;
            const right = parseTerm();
            left = op === '+' ? left + right : left - right;
        }
        return left;
    }
    function parseTerm() {
        let left = parseUnary();
        while (peek() && peek().t === 'o' && (peek().v === '*' || peek().v === '/')) {
            const op = consume().v;
            const right = parseUnary();
            if (op === '/') {
                if (right === 0) throw new Error('div0');
                left = left / right;
            } else {
                left = left * right;
            }
        }
        return left;
    }
    function parseUnary() {
        if (peek() && peek().t === 'o' && (peek().v === '+' || peek().v === '-')) {
            const op = consume().v;
            const val = parseUnary();
            return op === '-' ? -val : val;
        }
        return parsePostfix();
    }
    function parsePostfix() {
        let val = parsePrimary();
        while (peek() && peek().t === 'o' && peek().v === '%') {
            consume();
            val = val / 100;
        }
        return val;
    }
    function parsePrimary() {
        const tok = peek();
        if (!tok) throw new Error('eof');
        if (tok.t === 'n') {
            consume();
            return tok.v;
        }
        if (tok.t === 'o' && tok.v === '(') {
            consume();
            const val = parseExpr();
            if (!peek() || peek().t !== 'o' || peek().v !== ')') throw new Error('paren');
            consume();
            return val;
        }
        throw new Error('bad');
    }
    try {
        const res = parseExpr();
        if (pos !== tokens.length || !Number.isFinite(res)) return 'Error';
        return String(Math.round(res * 1e10) / 1e10);
    } catch (_) {
        return 'Error';
    }
}

function buildCalcHtml() {
    const css = `.scr{background:#0f172a;border:1px solid #334155;border-radius:12px;padding:12px;text-align:right;margin-bottom:10px;min-height:64px}.expr{font-size:12px;color:#94a3b8;min-height:16px;word-break:break-all}.res{font-size:24px;font-weight:700;color:#f8fafc;margin-top:4px;word-break:break-all}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.span2{grid-column:span 2}`;
    const body = `<div class="hdr"><div class="ttl">Kalkulator</div><div class="bdg">LIVE</div></div><div class="scr"><div class="expr" id="ex"></div><div class="res" id="rs">0</div></div><div class="grid" id="g"></div>`;
    const evalFnStr = evaluateCalcExpression.toString();
    const js = `
var cur="0",justEvaluated=false,ex=document.getElementById("ex"),rs=document.getElementById("rs"),g=document.getElementById("g");
var keys=[["C","err"],["DEL","warn"],["%",""],["/","pri"],["7",""],["8",""],["9",""],["*","pri"],["4",""],["5",""],["6",""],["-","pri"],["1",""],["2",""],["3",""],["+","pri"],["0","span2"],[".",""],["=","ok"]];
${evalFnStr}
function safeEval(s){return evaluateCalcExpression(s);}
function isOp(ch){return ch==="+"||ch==="-"||ch==="*"||ch==="/";}
function tap(k){
if(k==="C"){cur="0";justEvaluated=false;ex.textContent="";}
else if(k==="DEL"){justEvaluated=false;cur=cur==="Error"?"0":(cur.length>1?cur.slice(0,-1):"0");}
else if(k==="="){ex.textContent=cur;cur=safeEval(cur);justEvaluated=true;}
else{
if(cur==="Error"){cur=/[0-9]/.test(k)?k:(k==="."?"0.":"0");justEvaluated=false;}
else if(justEvaluated&&/[0-9.]/.test(k)){cur=k==="."?"0.":k;justEvaluated=false;ex.textContent="";}
else{
justEvaluated=false;
if(k==="."){var seg=cur.split(/[+\\-*/]/).pop();if(seg.indexOf(".")!==-1){rs.textContent=cur;return;}if(!seg)cur+="0";}
if(isOp(k)&&isOp(cur.slice(-1))){cur=cur.slice(0,-1)+k;}
else if(cur==="0"&&/[0-9]/.test(k)){cur=k;}
else if(cur==="0"&&k==="."){cur="0.";}
else{cur+=k;}
}
}
rs.textContent=cur;
}
keys.forEach(function(it){var b=document.createElement("button");b.className="btn "+it[1];b.textContent=it[0];b.onclick=function(){tap(it[0]);};g.appendChild(b);});
`;
    return wrapPage('Kalkulator Rich', body, js, css);
}

function buildPomodoroHtml() {
    const css = `.tabs{display:flex;gap:6px;margin-bottom:12px}.tabs .btn{flex:1;padding:8px;font-size:12px}.clk{text-align:center;font-size:44px;font-weight:800;letter-spacing:2px;margin:14px 0;color:#38bdf8}.ctrls{display:flex;gap:8px;justify-content:center}.ctrls .btn{flex:1}.cnt{text-align:center;margin-top:10px;font-size:12px;color:#94a3b8}`;
    const body = `<div class="hdr"><div class="ttl">Pomodoro Timer</div><div class="bdg" id="st">FOKUS</div></div><div class="tabs"><button class="btn pri" id="m1">Fokus 25m</button><button class="btn" id="m2">Rehat 5m</button><button class="btn" id="m3">Panjang 15m</button></div><div class="clk" id="clk">25:00</div><div class="ctrls"><button class="btn ok" id="go">Mulai</button><button class="btn warn" id="rst">Reset</button></div><div class="cnt" id="cnt">Sesi selesai: 0</div>`;
    const js = `
var sec=1500,mode=1500,t=null,done=0,clk=document.getElementById("clk"),st=document.getElementById("st"),go=document.getElementById("go"),cnt=document.getElementById("cnt");
function fmt(s){var m=Math.floor(s/60),r=s%60;return (m<10?"0":"")+m+":"+(r<10?"0":"")+r;}
function draw(){clk.textContent=fmt(sec);}
function setMode(s,lbl,id){clearInterval(t);t=null;go.textContent="Mulai";mode=s;sec=s;st.textContent=lbl;["m1","m2","m3"].forEach(function(k){document.getElementById(k).className="btn"+(k===id?" pri":"");});draw();}
document.getElementById("m1").onclick=function(){setMode(1500,"FOKUS","m1");};
document.getElementById("m2").onclick=function(){setMode(300,"REHAT","m2");};
document.getElementById("m3").onclick=function(){setMode(900,"PANJANG","m3");};
document.getElementById("rst").onclick=function(){clearInterval(t);t=null;go.textContent="Mulai";sec=mode;draw();};
go.onclick=function(){if(t){clearInterval(t);t=null;go.textContent="Lanjut";return;}go.textContent="Jeda";t=setInterval(function(){if(sec>0){sec--;draw();}else{clearInterval(t);t=null;done++;cnt.textContent="Sesi selesai: "+done;go.textContent="Mulai";}},1000);};
`;
    return wrapPage('Pomodoro Timer', body, js, css);
}

function buildConverterHtml() {
    const css = `.row{display:flex;gap:8px;margin-bottom:10px}.row select,.row input{flex:1}.out{background:#0f172a;border:1px solid #334155;border-radius:12px;padding:12px;font-size:18px;font-weight:700;color:#10b981;text-align:center}`;
    const body = `<div class="hdr"><div class="ttl">Konverter Satuan</div><div class="bdg">INSTAN</div></div><div class="row"><select class="inp" id="cat"><option value="len">Panjang</option><option value="mass">Berat</option><option value="temp">Suhu</option><option value="data">Data Digital</option></select></div><div class="row"><input class="inp" id="val" type="number" value="1" step="any"></div><div class="row"><select class="inp" id="u1"></select><select class="inp" id="u2"></select></div><div class="out" id="out">1</div>`;
    const js = `
var U={len:{m:1,km:1000,cm:0.01,mm:0.001,inch:0.0254,ft:0.3048,mile:1609.344},mass:{kg:1,g:0.001,mg:1e-6,lb:0.45359237,oz:0.0283495},data:{B:1,KB:1024,MB:1048576,GB:1073741824,TB:1099511627776},temp:{C:1,F:2,K:3}};
var cat=document.getElementById("cat"),val=document.getElementById("val"),u1=document.getElementById("u1"),u2=document.getElementById("u2"),out=document.getElementById("out");
function fill(){var keys=Object.keys(U[cat.value]);u1.innerHTML="";u2.innerHTML="";keys.forEach(function(k,i){u1.add(new Option(k,k));u2.add(new Option(k,k));});if(keys.length>1)u2.selectedIndex=1;calc();}
function calc(){var v=parseFloat(val.value)||0,c=cat.value,a=u1.value,b=u2.value,r=v;if(c==="temp"){var cel=a==="C"?v:a==="F"?(v-32)*5/9:v-273.15;r=b==="C"?cel:b==="F"?cel*9/5+32:cel+273.15;}else{r=v*U[c][a]/U[c][b];}out.textContent=(Math.round(r*1e6)/1e6)+" "+b;}
cat.onchange=fill;val.oninput=calc;u1.onchange=calc;u2.onchange=calc;fill();
`;
    return wrapPage('Konverter Satuan', body, js, css);
}

function buildNoteHtml(initialNotes = []) {
    const safeInitial = Array.isArray(initialNotes)
        ? initialNotes.slice(0, 20).map((t) => ({ t: String(t || '').slice(0, 120), d: false }))
        : [];
    const json = JSON.stringify(safeInitial).replace(/</g, '\\u003c');
    const css = `.add{display:flex;gap:8px;margin-bottom:10px}.list{display:flex;flex-direction:column;gap:6px}.item{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#0f172a;border:1px solid #334155;border-radius:10px;padding:8px 10px;font-size:13px}.item.done span{text-decoration:line-through;color:#64748b}.item span{flex:1;cursor:pointer;word-break:break-word}.del{background:transparent;border:none;color:#f87171;font-weight:700;cursor:pointer;padding:2px 6px}`;
    const body = `<div class="hdr"><div class="ttl">Catatan Cepat</div><div class="bdg" id="cnt">0</div></div><div class="add"><input class="inp" id="inp" placeholder="Tambah catatan..." maxlength="120"><button class="btn pri" id="add">+</button></div><div class="list" id="lst"></div>`;
    const js = `
var items=${json},lst=document.getElementById("lst"),inp=document.getElementById("inp"),cnt=document.getElementById("cnt");
function render(){lst.innerHTML="";cnt.textContent=items.length+" item";items.forEach(function(it,idx){var d=document.createElement("div");d.className="item"+(it.d?" done":"");var s=document.createElement("span");s.textContent=it.t;s.onclick=function(){it.d=!it.d;render();};var b=document.createElement("button");b.className="del";b.textContent="✕";b.onclick=function(){items.splice(idx,1);render();};d.appendChild(s);d.appendChild(b);lst.appendChild(d);});}
function addItem(){var v=inp.value.trim();if(!v)return;items.unshift({t:v,d:false});inp.value="";render();}
document.getElementById("add").onclick=addItem;inp.onkeydown=function(e){if(e.key==="Enter")addItem();};render();
`;
    return wrapPage('Catatan Cepat', body, js, css);
}

function buildProfileHtml({ name = 'User', number = '-', role = 'Free', limit = '25', balance = 0, level = 1, chatType = 'Private' } = {}) {
    const css = `.top{display:flex;align-items:center;gap:12px;margin-bottom:12px}.av{width:48px;height:48px;border-radius:12px;background:#0284c7;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:800;color:#fff}.nm{font-size:16px;font-weight:700}.sub{font-size:12px;color:#94a3b8;margin-top:2px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.tile{background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px}.k{font-size:11px;color:#94a3b8}.v{font-size:14px;font-weight:700;margin-top:3px;color:#f8fafc}`;
    const initial = esc(String(name || 'U').trim().charAt(0).toUpperCase() || 'U');
    const body = `<div class="hdr"><div class="ttl">Profil Pengguna</div><div class="bdg">${esc(role)}</div></div><div class="top"><div class="av">${initial}</div><div><div class="nm">${esc(name)}</div><div class="sub">+${esc(number)} • ${esc(chatType)}</div></div></div><div class="grid"><div class="tile"><div class="k">Limit Harian</div><div class="v">${esc(limit)}</div></div><div class="tile"><div class="k">Level</div><div class="v">${esc(level)}</div></div><div class="tile"><div class="k">Saldo</div><div class="v">${esc(Number(balance || 0).toLocaleString('id-ID'))}</div></div><div class="tile"><div class="k">Status</div><div class="v">${esc(role)}</div></div></div>`;
    return wrapPage(`Profil ${name}`, body, '', css);
}

export {
    evaluateCalcExpression,
    buildCalcHtml,
    buildPomodoroHtml,
    buildConverterHtml,
    buildNoteHtml,
    buildProfileHtml
};

export default {
    evaluateCalcExpression,
    buildCalcHtml,
    buildPomodoroHtml,
    buildConverterHtml,
    buildNoteHtml,
    buildProfileHtml
};
