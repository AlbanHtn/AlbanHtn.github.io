import { Playback } from './playback.js';
import { getManifest, caseLoader, EmptyData } from './data-loader.js';
import { cases } from './editorial.js';
import { draw } from './court.js';
import { chart } from './charts.js';

const el = id => document.getElementById(id);
const number = (v, digits=2) => v == null ? '—' : v.toFixed(digits).replace('.',',');
const time = ms => number(ms/1000)+' s';
const status = {playing:'En lecture',paused:'En pause',ended:'Fin au lâcher'};
const quality = {detected:'détectée', estimated:'estimée', unavailable:'indisponible'};
let manifest, load, selected = 0, current, cursors = [];

function showProblem(error) {
  engine.reset(null,error instanceof EmptyData ? 'empty' : 'error');
}

function select(i) {
  selected = i;
  engine.reset();
  [...el('cases').children].forEach((b,j) => b.setAttribute('aria-pressed',String(i===j)));
  load(manifest.possessions[i]);
}

function button(parent, text, action) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = action;
  el(parent).append(b);
  return b;
}

function span(text, className = '') {
  const node = document.createElement('span');
  node.textContent = text;
  node.className = className;
  return node;
}

function showPlayer() {
  const player = engine.frame?.players.find(p => p.id === el('player').value);
  if (!player || player.status === 'missing') {
    el('position').textContent = 'Position indisponible sur cette image.';
    return;
  }
  const state = player.status === 'detected' ? 'détectée' : 'extrapolée';
  el('position').textContent = 'Position '+state+' · x = '+number(player.x)+' m · y = '+number(player.y)+' m';
}

function rebuildCharts(doc) {
  cursors = [['areaChart','offensiveArea'],['distanceChart','shooterSeparation']]
    .map(([id,k]) => chart(el(id),doc.frames,k,manifest.metricDomains[k],i => engine.seek(i)));
}

function mount(doc) {
  const md = doc.metadata;
  const story = cases[selected];
  if (md.chanceId !== story.source || story.anchors.some(i => !doc.events.some(e => e.frameIndex === i))) {
    throw Error('Editorial source mismatch');
  }
  el('caseLabel').textContent = 'Possession 0'+(selected+1);
  el('title').textContent = md.title;
  el('summary').textContent = md.summary;
  el('teams').replaceChildren(span(md.offTeamName,'team'),span(md.defTeamName,'team'));
  el('reading').textContent = story.reading;
  el('shotContext').textContent = 'Distance au panier au lâcher · '+number(doc.shot.distanceM)+' m. Les joueurs nécessaires aux mesures sont détectés aux instants cités.';
  const q = doc.quality;
  const ball = q.counts.ball;
  el('ballCoverage').textContent = ball.extrapolated === q.expectedFrameCount
    ? 'Le ballon est extrapolé sur toute la séquence.'
    : 'Ballon · positions détectées '+ball.detected+' · extrapolées '+ball.extrapolated+' · manquantes '+ball.missing+'.';
  const {offensiveArea:a,shooterSeparation:s} = q.counts;
  el('coverage').textContent = a.unavailable || s.unavailable
    ? 'Mesures indisponibles sur '+q.expectedFrameCount+' images · aire '+a.unavailable+' · séparation '+s.unavailable+'.'
    : a.estimated || s.estimated
    ? 'Sur les '+q.expectedFrameCount+' images, '+a.estimated+' comportent une estimation de l’aire et '+
      s.estimated+' une estimation de la séparation. Les deux mesures sont disponibles sur toute la séquence.'
    : 'Les dix joueurs sont détectés sur les '+q.expectedFrameCount+' images. Les deux mesures sont donc calculées sans position extrapolée.';
  const jersey = doc.lineups.offense.find(p => p.id === doc.shot.shooterId)?.jersey;
  el('shooter').textContent = '◎ Tireur' + (jersey != null ? ' nº '+jersey : '');
  el('player').replaceChildren();
  for (const [side,team] of [['offense','Attaque'],['defense','Défense']]) {
    for (const p of doc.lineups[side]) {
      el('player').add(new Option(team+' · nº '+(p.jersey ?? '—'),p.id));
    }
  }
  el('player').value = doc.shot.shooterId;
  el('seek').max = doc.frames.length-1;
  el('events').replaceChildren();
  el('marks').replaceChildren();
  for (const event of doc.events) {
    const index = event.frameIndex - md.startFrame;
    const b = button('events','',() => engine.seek(index));
    b.append(span(time(doc.frames[index].timeMs)),event.label);
    b.dataset.frame = event.frameIndex;
    const marker = document.createElement('i');
    marker.style.left = (100*index/(doc.frames.length-1))+'%';
    el('marks').append(marker);
  }
  rebuildCharts(doc);
}

function paint(p) {
  draw(el('court'), manifest.court, p.doc, p.frame, el('area').checked,el('distance').checked);
  for (const update of cursors) update(p.index);
}

function render(p) {
  document.body.dataset.state = p.status;
  el('replay').hidden = !p.doc;
  el('retry').hidden = !['empty','error'].includes(p.status);
  el('feedback').hidden = Boolean(p.doc);
  if (!p.doc) {
    current = null;
    cursors = [];
    const message = {empty:'Aucune image disponible pour cette sélection.',
      error:'Le chargement a échoué.',loading:'Chargement de la séquence…'};
    el('message').textContent = message[p.status] + (p.status === 'loading' ? '' :
      (load ? ' Réessayez ou choisissez une autre possession.' : ' Réessayez dans un instant.'));
    return;
  }
  const {doc,frame:f,index} = p;
  if (current !== doc) { mount(doc); current = doc; }
  paint(p);
  showPlayer();
  el('state').textContent = status[p.status];
  el('frame').textContent = 'Image '+f.frameIndex;
  el('time').textContent = time(f.timeMs)+' / '+time(doc.frames[p.last].timeMs);
  el('play').textContent = p.status === 'playing' ? 'Pause' : p.status === 'ended' ? 'Relire' : 'Lecture';
  el('seek').value = index;
  el('seek').style.setProperty('--progress', (100*index/p.last)+'%');
  el('seek').setAttribute('aria-valuetext',time(f.timeMs));
  const clock = f.gameClock == null ? '—' :
    Math.floor(f.gameClock/60)+':'+String(Math.floor(f.gameClock%60)).padStart(2,'0');
  el('clock').textContent = 'Q'+doc.metadata.period+' · '+clock+' · Tir '+number(f.shotClock,1)+' s';
  el('ball').textContent = !f.ball ? 'Ballon absent' :
    f.ball.status === 'extrapolated' ? '◌ Ballon extrapolé' : '● Ballon détecté';
  const defender = doc.lineups.defense.find(d => d.id === f.nearestDefenderId);
  el('nearest').textContent = defender?.jersey != null
    ? 'Défenseur le plus proche · nº '+defender.jersey
    : 'Défenseur le plus proche indisponible';
  for (const [id,k,unit] of [['areaValue','offensiveArea','m²'],['distanceValue','shooterSeparation','m']]) {
    const value = document.createElement('strong');
    const suffix = document.createElement('small');
    suffix.textContent = unit;
    value.append(number(f[k])+' ',suffix);
    el(id).replaceChildren(value,' · '+quality[f.metricQuality[k]]);
  }
  for (const b of el('events').children) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.frame) === f.frameIndex));
  }
  const note = doc.annotations.find(a => a.frameIndex === f.frameIndex);
  const missing = f.players.filter(player => player.status === 'missing');
  el('missing').hidden = !missing.length;
  el('missing').textContent = missing.length ? 'Positions manquantes · '+missing.length+' sur 10' : '';
  el('note').textContent = note && f.shooterSeparation != null ? note.text+' '+note.qualityNote :
    f.shooterSeparation == null ? 'Séparation indisponible sur cette image.' :
    'Sur les courbes, cliquez à l’instant voulu. Au clavier, utilisez les flèches sur le curseur de lecture.';
}

const engine = new Playback(render);
el('method').onclick = () => {
  engine.pause();
  el('methodology').showModal();
  el('methodology').querySelector('.prose').scrollTop = 0;
};
el('player').onchange = showPlayer;
el('play').onclick = () => {
  if (engine.status === 'playing') return engine.pause();
  if (engine.status === 'ended') engine.seek(0);
  engine.play();
};
el('reset').onclick = () => engine.seek(0);
el('seek').oninput = e => engine.seek(e.target.valueAsNumber);
el('speed').onchange = e => engine.setSpeed(Number(e.target.value));
for (const id of ['area','distance']) el(id).onchange = () => engine.doc && paint(engine);
document.addEventListener('visibilitychange', () => { if (document.hidden) engine.pause(); });
let chartWidth = 0;
new ResizeObserver(() => {
  if (engine.doc) {
    const width = el('areaChart').getBoundingClientRect().width;
    if (width !== chartWidth) {
      chartWidth = width;
      rebuildCharts(engine.doc);
    }
    paint(engine);
  }
}).observe(el('replay'));

async function init() {
  engine.reset();
  try {
    manifest = await getManifest();
    load = caseLoader(manifest, doc => engine.reset(doc), showProblem);
    el('cases').replaceChildren();
    manifest.possessions.forEach((_,i) => {
      const b = button('cases','',() => select(i));
      const n = document.createElement('b');
      n.textContent = '0'+(i+1);
      b.append(n,cases[i].label);
      b.setAttribute('aria-label','Possession 0'+(i+1)+' · '+cases[i].label);
    });
    select(0);
  } catch (error) { showProblem(error); }
}
el('retry').onclick = () => load ? select(selected) : init();
init();
