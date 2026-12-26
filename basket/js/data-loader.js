export class EmptyData extends Error {}

async function json(url, signal) {
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response.json();
}

export async function getManifest() {
  const m = await json('data/manifest.json');
  if (m?.possessions?.length === 0) throw new EmptyData('No cases');
  if (m.schemaVersion !== '1.0.0' || m.frameRate !== 25 || m.coordinateUnit !== 'm'
      || m.court.view !== 'half' || m.possessions.length !== 3 ||
      !m.possessions.every((e, i) => e.path === 'possessions/possession-0' + (i+1) + '.json' &&
        e.id === 'possession-0' + (i+1))) throw Error('Invalid manifest');
  for (const k of ['offensiveArea', 'shooterSeparation']) {
    const [a,b] = m.metricDomains[k];
    if (!(Number.isFinite(a) && Number.isFinite(b) && a < b)) throw Error('Invalid domain');
  }
  return m;
}

export function checkDocument(d, m, entry) {
  if (d?.frames?.length === 0) throw new EmptyData('No frames');
  const {startFrame, endFrame, id} = d.metadata;
  const roster = [...d.lineups.offense, ...d.lineups.defense].map(x => x.id);
  if (d.schemaVersion !== m.schemaVersion || d.provenance.sourceCommit !== m.sourceCommit ||
      id !== entry.id || entry.gameId !== d.metadata.gameId || !d.frames.length ||
      d.frames.length !== endFrame-startFrame+1 || endFrame !== d.shot.releaseFrame ||
      roster.length !== 10 || new Set(roster).size !== 10 ||
      !roster.slice(0,5).includes(d.shot.shooterId) ||
      !Array.isArray(d.annotations) || !d.quality?.counts || !d.events.length ||
      !d.events.every(e => Number.isInteger(e.frameIndex) &&
        e.frameIndex >= startFrame && e.frameIndex <= endFrame)) throw Error('Invalid case');
  for (const [i,f] of d.frames.entries()) {
    if (f.frameIndex !== startFrame+i || f.timeMs !== 40*i || f.players.length !== 10 ||
        !f.players.every((p,j) => p.id === roster[j])) throw Error('Invalid frame');
    if (f.ball?.status === 'missing') throw Error('Expected null ball');
    for (const p of [...f.players, f.ball].filter(Boolean)) {
      if (p.status === 'missing' ? p.x !== null || p.y !== null :
          !['detected','extrapolated'].includes(p.status) ||
          !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw Error('Invalid position');
    }
    for (const k of ['offensiveArea','shooterSeparation']) {
      const q = f.metricQuality[k];
      if (q === 'unavailable' ? f[k] !== null :
          !['estimated','detected'].includes(q) || !Number.isFinite(f[k])) throw Error('Invalid metric');
    }
  }
  return d;
}

// The generation check also protects a late response that ignored abort.
export function latest(load, accept, fail) {
  let generation = 0, controller;
  return async entry => {
    const token = ++generation;
    controller?.abort();
    controller = new AbortController();
    try {
      const result = await load(entry, controller.signal);
      if (token === generation) accept(result);
    } catch (error) {
      if (token === generation) fail(error);
    }
  };
}

export function caseLoader(manifest, accept, fail) {
  return latest(async (entry, signal) =>
    checkDocument(await json('data/' + entry.path, signal), manifest, entry), accept, fail);
}
