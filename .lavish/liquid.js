window.addEventListener('load', () => {
  const hero = document.querySelector('.hero');
  const image = hero.querySelector('img');
  const canvas = hero.querySelector('canvas');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.SimplexNoise || !image.naturalWidth) return;
  const noise = new SimplexNoise();
  const source = document.createElement('canvas').getContext('2d');
  const bands = document.createElement('canvas').getContext('2d');
  const output = canvas.getContext('2d');
  if (!source || !bands || !output) return;

  let visible = false, frame = 0, last = 0, time = 0;
  let width, height, pad;
  // Crop once per resize, leaving extra pixels on every edge for the two displacement passes.
  function resize() {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, 1200/w, 680/h);
    width = canvas.width = Math.round(w*scale);
    height = canvas.height = Math.round(h*scale);
    pad = Math.ceil(Math.min(width,height)*.115);
    source.canvas.width = width+2*pad;
    bands.canvas.width = width;
    source.canvas.height = bands.canvas.height = height+2*pad;
    const zoom = Math.max(source.canvas.width/image.naturalWidth,source.canvas.height/image.naturalHeight);
    const sw = image.naturalWidth*zoom, sh = image.naturalHeight*zoom;
    source.drawImage(image,(source.canvas.width-sw)*.5,(source.canvas.height-sh)*.48,sw,sh);
    draw();
    canvas.hidden = false;
  }
  function draw() {
    // Smoothly shear rows, then columns. No pixel readback or additional frames over the network.
    for (let y=0;y<height+2*pad;y+=2) {
      const wave=.46*noise.noise((y-pad)/height*1.23,time);
      bands.drawImage(source.canvas,pad*(1+wave),y,width,2,0,y,width,2);
    }
    for (let x=0;x<width;x+=2) {
      const wave=.52*noise.noise(time*.75+4,x/width*1.9);
      output.drawImage(bands.canvas,x,pad*(1+wave),2,height,x,0,2,height);
    }
  }
  function tick(now) {
    frame=requestAnimationFrame(tick);
    if (now-last<1000/24) return;
    const dt=Math.min(65,now-last);
    time+=dt*.000095;
    last=now;
    draw();
  }
  function sync() {
    cancelAnimationFrame(frame);
    if (reduced.matches) {
      canvas.hidden = true;
      return;
    }
    if (!visible || document.hidden) return;
    if (canvas.hidden) resize();
    last=performance.now();
    frame=requestAnimationFrame(tick);
  }
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange',sync);
  new ResizeObserver(()=>{ if (!canvas.hidden) resize() }).observe(hero);
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; sync() }).observe(hero);
  sync();
});
