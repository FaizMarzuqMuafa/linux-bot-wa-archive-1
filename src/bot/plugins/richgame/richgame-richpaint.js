import { sendRichHtml } from '../../../services/rich-message.js';

function buildPaintHtml() {
    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;padding:10px;display:flex;flex-direction:column;gap:8px;align-items:center}
  .bar{display:flex;flex-wrap:wrap;gap:6px;width:100%;max-width:340px;align-items:center;justify-content:space-between}
  .colors{display:flex;gap:5px}
  .c{width:22px;height:22px;border-radius:50%;border:2px solid #334155;cursor:pointer}
  .c.active{border-color:#fff;transform:scale(1.12)}
  button,select{background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer}
  canvas{background:#ffffff;border-radius:10px;touch-action:none;width:100%;max-width:340px;height:240px;border:1px solid #334155}
</style>
</head>
<body>
  <div class="bar">
    <div class="colors" id="pal">
      <div class="c active" style="background:#0f172a" data-c="#0f172a"></div>
      <div class="c" style="background:#ef4444" data-c="#ef4444"></div>
      <div class="c" style="background:#22c55e" data-c="#22c55e"></div>
      <div class="c" style="background:#3b82f6" data-c="#3b82f6"></div>
      <div class="c" style="background:#eab308" data-c="#eab308"></div>
      <div class="c" style="background:#ffffff" data-c="#ffffff"></div>
    </div>
    <select id="sz"><option value="3">Tipis</option><option value="6" selected>Sedang</option><option value="12">Tebal</option></select>
    <button id="clr">Hapus</button>
  </div>
  <canvas id="cv" width="340" height="240"></canvas>
  <script>
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
    let color='#0f172a',size=6,down=false;
    const pos=e=>{const r=cv.getBoundingClientRect();const t=e.touches?e.touches[0]:e;return{x:(t.clientX-r.left)*(cv.width/r.width),y:(t.clientY-r.top)*(cv.height/r.height)}};
    const start=e=>{down=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y)};
    const move=e=>{if(!down)return;e.preventDefault();const p=pos(e);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=color;ctx.lineWidth=size;ctx.lineTo(p.x,p.y);ctx.stroke()};
    const end=()=>{down=false;ctx.closePath()};
    cv.addEventListener('mousedown',start);cv.addEventListener('mousemove',move);window.addEventListener('mouseup',end);
    cv.addEventListener('touchstart',start,{passive:true});cv.addEventListener('touchmove',move,{passive:false});cv.addEventListener('touchend',end);
    document.getElementById('pal').addEventListener('click',e=>{const d=e.target.closest('.c');if(!d)return;color=d.dataset.c;document.querySelectorAll('.c').forEach(x=>x.classList.remove('active'));d.classList.add('active')});
    document.getElementById('sz').addEventListener('change',e=>{size=Number(e.target.value)||6});
    document.getElementById('clr').addEventListener('click',()=>{ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height)});
  </script>
</body>
</html>`;
}

export default {
    name: 'richpaint',
    category: 'richgame',
    commands: ['richpaint', 'paintlive', 'kanvaslive'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        try {
            await sendRichHtml(sock, m, {
                title: 'Kanvas Paint Interaktif',
                htmlPayload: buildPaintHtml(),
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Kanvas Paint: ${err?.message || err}`);
        }
        return true;
    }
};
