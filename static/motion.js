(() => {
  const body = document.body, canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.id = 'total-sky';
  canvas.setAttribute('aria-hidden','true');
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'total-motion';
  body.append(canvas,button);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const login = body.classList.contains('login');
  const low = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;
  const format = new Intl.NumberFormat('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2});
  let paused = false, frame, last = 0, dots = [], w, h;
  try { paused = localStorage.getItem('total.pause') === '1'; } catch {}
  function resize() {
    w = innerWidth; h = innerHeight;
    const scale = Math.min(devicePixelRatio,low ? 1 : 1.5,Math.sqrt(3000000/(w*h)));
    canvas.width = w*scale; canvas.height = h*scale;
    ctx.setTransform(scale,0,0,scale,0,0);
    const count = Math.min(low ? 22 : w < 700 ? 28 : 65,Math.ceil(w*h/18000)+10);
    dots = Array.from({length:count},()=>({
      x:Math.random()*w,y:Math.random()*h,r:.7+Math.random()*1.45,a:Math.random()*6.28
    }));
  }
  const ticks = new Map();
  function countUp() {
    if (!body.classList.contains('flow') || document.hidden) return;
    for (const el of document.querySelectorAll('#report .stat .number')) {
      const m = el.textContent.match(/^(\+?\$\s*|\+?)(-?[\d.]+,\d\d)(\s*%?)$/);
      if (!m || el.children.length) continue;
      const value = Number(m[2].replaceAll('.','').replace(',','.'));
      if (Number.isFinite(value) && value) ticks.set(el,{value,m,start:performance.now()});
    }
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now-last < (low ? 50 : 33)) return;
    const dt = Math.min(now-last,80)/1000;
    last = now;
    for (const [el,t] of ticks) {
      const f = (now-t.start)/650;
      if (f>=1 || !el.isConnected) {el.removeAttribute('data-tick');ticks.delete(el);continue;}
      el.dataset.tick = t.m[1]+format.format(t.value*(1-(1-Math.max(0,f))**3))+t.m[3];
    }
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle = ctx.strokeStyle = login ? '#c0ffff' : '#008da5';
    dots.forEach((p,i)=>{
      p.x += Math.sin(now/5200+p.a)*dt*7;
      p.y -= dt*(3+3*p.r);
      if (p.y < -3) p.y=h+3;
      if (p.x < -3) p.x=w+3;
      if (p.x > w+3) p.x=-3;
      ctx.globalAlpha = (login ? .56 : .32)+.12*Math.sin(now/2100+p.a);
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
      for (let j=0;j<i;j++) {
        const q=dots[j], dist=(p.x-q.x)**2+(p.y-q.y)**2;
        if (dist>13500) continue;
        ctx.globalAlpha = .18*(1-dist/13500);
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
      }
    });
  }
  function sync() {
    cancelAnimationFrame(frame);
    ticks.forEach((_,el)=>el.removeAttribute('data-tick'));
    ticks.clear();
    const on = !paused && !reduced.matches;
    body.classList.toggle('flow',on);
    button.textContent = on ? 'Ⅱ' : '▶';
    button.title = on ? 'Pausar animaciones' : 'Activar animaciones';
    button.setAttribute('aria-label',button.title);
    if (on && !document.hidden) {resize();frame=requestAnimationFrame(draw);}
  }
  button.onclick = () => {
    paused = !paused;
    try {localStorage.setItem('total.pause',paused?'1':'0');} catch {}
    sync();
  };
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',sync);
  addEventListener('resize',()=>{if(body.classList.contains('flow')) resize();});
  sync();
  const report = document.getElementById('report');
  if (report) {
    new MutationObserver(countUp).observe(report,{childList:true});
    countUp();
  }
})();