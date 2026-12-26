export function projection(width, height, court) {
  const length = court.length/2;
  const scale = Math.min(width/(length+2), height/(court.width+2));
  return {scale, point: ({x,y}) => [width/2 + (x-length/2)*scale, height/2-y*scale]};
}

export function overlays(f, shooter, showArea, showDistance) {
  const byId = new Map(f.players.filter(p => p.status !== 'missing').map(p => [p.id,p]));
  const hull = (f.hullPlayerIds ?? []).map(id => byId.get(id));
  const pair = [byId.get(shooter), byId.get(f.nearestDefenderId)];
  return {
    hull: showArea && f.offensiveArea != null && hull.length >= 3 && hull.every(Boolean) ? hull : [],
    pair: showDistance && f.shooterSeparation != null && pair.every(Boolean) ? pair : []
  };
}

export function draw(canvas, court, doc, frame, area, distance) {
  const {width:w, height:h} = canvas.getBoundingClientRect();
  if (!w || !h) return;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  ctx.clearRect(0,0,w,h);
  const {point,scale:s} = projection(w,h,court);
  const [x0,y0] = point({x:0,y:0});
  const aqua = '#55D6BE', gold = '#F3BD69', white = '#F3F4EF';
  const base = court.length/2, rim = court.hoopX;
  ctx.save();
  ctx.translate(x0,y0);
  ctx.scale(s,-s);
  ctx.fillStyle = '#182635';
  ctx.fillRect(0,-7.5,base,15);
  ctx.fillStyle = '#1e3042';
  ctx.fillRect(base-5.8,-2.45,5.8,4.9);
  ctx.strokeStyle = '#768ba0';
  ctx.lineWidth = 0.045;
  ctx.strokeRect(0,-7.5,base,15);
  ctx.strokeRect(base-5.8,-2.45,5.8,4.9);
  function arc(x,y,r,a=0,b=Math.PI*2) {
    ctx.beginPath();
    ctx.arc(x,y,r,a,b);
    ctx.stroke();
  }
  arc(0,0,1.8,-Math.PI/2,Math.PI/2);
  arc(base-5.8,0,1.8);
  arc(rim,0,1.3,Math.PI/2,Math.PI*1.5);
  const angle = Math.asin(6.6/6.75);
  ctx.beginPath();
  ctx.moveTo(base,6.6);
  ctx.arc(rim,0,6.75,Math.PI-angle,Math.PI+angle);
  ctx.lineTo(base,-6.6);
  ctx.stroke();
  ctx.strokeStyle = white;
  ctx.lineWidth = .075;
  ctx.beginPath();
  ctx.moveTo(base-1.2,-.9);
  ctx.lineTo(base-1.2,.9);
  ctx.stroke();
  ctx.strokeStyle = gold;
  arc(rim,0,.225);
  ctx.restore();

  const {hull,pair} = overlays(frame,doc.shot.shooterId,area,distance);
  const polygon = (points,color,estimated,closed) => {
    if (!points.length) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = closed ? 2 : 3;
    if (estimated) ctx.setLineDash([6,4]);
    ctx.beginPath();
    points.forEach((p,i) => i ? ctx.lineTo(...point(p)) : ctx.moveTo(...point(p)));
    if (closed) {
      ctx.closePath();
      ctx.fillStyle = color+'30';
      ctx.fill();
    }
    ctx.stroke();
    ctx.restore();
  };
  polygon(hull,aqua,frame.metricQuality.offensiveArea === 'estimated',true);
  polygon(pair,gold,frame.metricQuality.shooterSeparation === 'estimated',false);
  const roster = [...doc.lineups.offense,...doc.lineups.defense];
  const r = Math.min(.53*s,13);
  ctx.font = 'bold ' + r*.95 + 'px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const order = frame.players.map((p,i) => i);
  const shooter = frame.players.findIndex(p => p.id === doc.shot.shooterId);
  if (shooter >= 0) order.push(...order.splice(shooter,1));
  order.forEach(i => {
    const p = frame.players[i];
    if (p.status === 'missing') return;
    const [x,y] = point(p);
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = white;
    if (p.id === doc.shot.shooterId) arc(x,y,r*1.36);
    ctx.fillStyle = i<5 ? aqua : '#91A7C0';
    if (p.status === 'extrapolated') {
      ctx.setLineDash([3,3]);
      ctx.fillStyle = '#182635';
    } else ctx.strokeStyle = '#0B1118';
    if (pair[1]?.id === p.id) ctx.strokeStyle = gold;
    ctx.beginPath();
    if (i<5) ctx.arc(x,y,r,0,Math.PI*2);
    else ctx.roundRect(x-r,y-r,2*r,2*r,r*.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.status === 'extrapolated' ? white : '#0B1118';
    ctx.fillText(roster[i].jersey ?? '·',x,y);
    ctx.restore();
  });
  if (frame.ball) {
    const [x,y] = point(frame.ball);
    ctx.save();
    ctx.fillStyle = '#F8F1D4';
    ctx.strokeStyle = '#0B1118';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x,y,r*.39,0,Math.PI*2);
    ctx.fill();
    ctx.stroke();
    if (frame.ball.status === 'extrapolated') {
      ctx.strokeStyle = '#F8F1D4';
      ctx.setLineDash([2,3]);
      arc(x,y,r*.58);
    }
    ctx.restore();
  }
  canvas.dataset.frame = frame.frameIndex;
  canvas.dataset.hull = hull.map(p => p.id).join(',');
  canvas.dataset.pair = pair.map(p => p.id).join(',');
}
