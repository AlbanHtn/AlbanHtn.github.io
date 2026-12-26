const left = 32, right = 12;
const svgNS = 'http://www.w3.org/2000/svg';
function node(tag, attrs, text) {
  const el = document.createElementNS(svgNS,tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if (text != null) el.textContent = text;
  return el;
}

export function chartX(index,last,width) {
  return left + index / last * (width-left-right);
}

export function nearestIndex(x,last,width) {
  return Math.round(Math.max(0, Math.min(1,(x-left)/(width-left-right))) * last);
}

export function paths(frames,key,xy) {
  const result = {detected:'', estimated:''};
  let prev = null, run = null;
  for (const [i,f] of frames.entries()) {
    if (f[key] == null) { prev = run = null; continue; }
    const p = xy(i,f[key]).join(',');
    const q = f.metricQuality[key];
    if (prev) {
      const kind = q === 'estimated' || prev.q === 'estimated' ? 'estimated' : 'detected';
      if (run !== kind) result[kind] += 'M'+prev.p;
      result[kind] += 'L'+p;
      run = kind;
    }
    prev = {p,q};
  }
  return result;
}

export function chart(svg,frames,key,domain,seek) {
  const w = svg.getBoundingClientRect().width;
  const last = frames.length-1, [lo,hi] = domain;
  const xy = (i,v) => [chartX(i,last,w), 12 + (hi-v)/(hi-lo)*78];
  svg.replaceChildren();
  svg.setAttribute('viewBox','0 0 '+w+' 112');
  for (const value of [hi,(hi+lo)/2,lo]) {
    const y = xy(0,value)[1];
    svg.append(node('line',{x1:left,x2:w-right,y1:y,y2:y,stroke:'#314355'}),
      node('text',{x:0,y:y+4},value));
  }
  svg.append(node('text',{x:left,y:108},'0 s'),
    node('text',{x:w-right,y:108,'text-anchor':'end'},(frames[last].timeMs/1000).toFixed(2).replace('.',',')+' s'));
  for (const [kind,d] of Object.entries(paths(frames,key,xy))) {
    svg.append(node('path',{d,fill:'none',stroke:'currentColor','stroke-width':2,
      'stroke-dasharray':kind === 'estimated' ? '4 3' : 'none'}));
  }
  const cursor = node('line',{y1:6,y2:94,stroke:'#F3F4EF','stroke-width':1.5});
  const dot = node('circle',{r:4,fill:'currentColor',stroke:'#0B1118'});
  svg.append(cursor,dot);
  svg.onclick = e => {
    const box = svg.getBoundingClientRect();
    seek(nearestIndex((e.clientX-box.left)*w/box.width,last,w));
  };
  return i => {
    const [x,y] = xy(i,frames[i][key] ?? lo);
    cursor.setAttribute('x1',x);
    cursor.setAttribute('x2',x);
    dot.setAttribute('cx',x);
    dot.setAttribute('cy',y);
    dot.setAttribute('visibility',frames[i][key] == null ? 'hidden' : 'visible');
    svg.dataset.frame = frames[i].frameIndex;
  };
}
