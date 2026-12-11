for (const canvas of document.querySelectorAll('[data-diagram]')) {
  canvas.width = 720;
  canvas.height = 360;
  const c = canvas.getContext('2d');
  c.scale(2,2);
  const mint = '#dcfb8e';
  const amber = '#f0ad68';
  function line(points, color, width = 1.5) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    points.forEach(([x,y],i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
    c.stroke();
  }
  function ray(points, color) {
    line(points,color,2);
    const [x,y] = points.at(-1);
    const [u,v] = points.at(-2);
    const a = Math.atan2(y-v,x-u);
    line([[x-8*Math.cos(a-.45),y-8*Math.sin(a-.45)],[x,y],[x-8*Math.cos(a+.45),y-8*Math.sin(a+.45)]],color,2);
  }
  function ellipse(x,y,rx,ry) {
    c.beginPath();
    c.ellipse(x,y,rx,ry,0,0,2*Math.PI);
    c.fillStyle = '#243b32';
    c.fill();
    c.strokeStyle = '#77988a';
    c.stroke();
  }
  c.fillStyle = '#293d34';
  for (let x=12; x<360; x+=12) for (let y=12; y<180; y+=12) c.fillRect(x,y,1,1);
  if (canvas.dataset.diagram === 'cube') {
    const project = ([x,y,z]) => [181+57*x-56*y-24*z,128+11*x+18*y-53*z];
    const o = [0,0,0], a = [1.6,0,0], b = [0,1.6,0], d = [0,0,1.6];
    for (const [u,v,fill] of [[a,b,'#1c3029'],[b,d,'#28483e'],[d,a,'#37584a']]) {
      const pts = [o,u,v,o].map(project);
      c.beginPath();
      pts.forEach(([x,y],i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
      c.fillStyle=fill;
      c.fill();
      line(pts,'#78988a');
    }
    // Trace a ray against the x=0, y=0 and z=0 mirrors, through the x+y+z=1.6 aperture.
    let p = [.81,.51,.28];
    const v = [-.21,-.26,-.32];
    const entry = p.map((n,i) => n-1.3*v[i]);
    const points = [entry,p];
    for (let i=0; i<3; i++) {
      const times = p.map((n,j) => v[j]<0 ? -n/v[j] : Infinity);
      const time = Math.min(...times);
      p = p.map((n,j) => n+time*v[j]);
      points.push(p);
      v[times.indexOf(time)] *= -1;
    }
    const exitTime = (1.6-p.reduce((s,n)=>s+n,0))/v.reduce((s,n)=>s+n,0);
    const exit = p.map((n,i)=>n+exitTime*v[i]);
    ray(points.slice(0,2).map(project),amber);
    line([...points.slice(1),exit].map(project),'#f8d9a1',2);
    ray([exit,exit.map((n,i)=>n+1.3*v[i])].map(project),mint);
    for (const point of points.slice(2)) {
      const [x,y] = project(point);
      c.fillStyle = '#fff1cb';
      c.beginPath();
      c.arc(x,y,2.8,0,2*Math.PI);
      c.fill();
    }
  } else if (canvas.dataset.diagram === 'bead') {
    ellipse(181,90,50,50);
    c.beginPath();
    c.arc(181,90,53,-.85,.85);
    c.strokeStyle='#8aa293';
    c.lineWidth=7;
    c.stroke();
    ray([[48,70],[135,70]],amber);
    line([[135,70],[231,90],[135,110]],'#f8d9a1',2);
    ray([[135,110],[48,110]],mint);
  } else {
    ellipse(188,90,78,52);
    c.beginPath();
    c.ellipse(188,90,76,50,0,-.95,.95);
    c.strokeStyle=mint;
    c.lineWidth=4;
    c.stroke();
    c.beginPath();
    c.ellipse(188,90,70,45,0,-.95,.95);
    c.strokeStyle='#e2ad83';
    c.lineWidth=2;
    c.stroke();
    ellipse(133,90,12,24);
    ray([[43,82],[134,82]],amber);
    line([[134,82],[263,90],[134,98]],'#f8d9a1',2);
    ray([[134,98],[43,98]],mint);
  }
}
