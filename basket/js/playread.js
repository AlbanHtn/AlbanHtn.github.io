import {getManifest, caseLoader} from './data-loader.js';
import {Playback} from './playback.js';
import {draw} from './court.js';

const canvas = document.querySelector('canvas');
const panel = document.querySelector('section');
const clock = document.querySelector('time');
const format = value => value.toFixed(2).replace('.', ',');
const metres = value => format(value) + ' m';
const freeze = 220;

function show(step, title, body, buttons = []) {
  panel.innerHTML = '<small>' + step + '</small><h1 id="question">' + title + '</h1>' + body;
  const controls = document.createElement('div');
  controls.className = 'choices';
  for (const [label, action] of buttons) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = action;
    controls.append(button);
  }
  panel.append(controls);
  panel.focus({preventScroll:true});
  if (panel.getBoundingClientRect().bottom > innerHeight) panel.scrollIntoView({block:'end'});
}

function challenge(manifest, doc) {
  const {frames, shot, lineups, events} = doc;
  const pass = events.filter(e => e.sourceType === 'passes').at(-1).frameIndex - frames[0].frameIndex;
  const release = shot.releaseFrame - frames[0].frameIndex;
  const start = frames[pass], end = frames[release];
  if (freeze >= pass || start.nearestDefenderId !== end.nearestDefenderId ||
      [start,end].some(f => f.metricQuality.shooterSeparation !== 'detected')) {
    throw Error('Invalid challenge frames');
  }
  const initial = start.shooterSeparation, actual = end.shooterSeparation;
  const neutral = {lineups, shot:{}};
  let correct, estimate, done;

  function paint(player) {
    if (!player.frame) return;
    const reveal = player.index >= pass;
    draw(canvas, manifest.court, reveal ? doc : neutral, player.frame, false, reveal);
    clock.textContent = format(player.frame.timeMs / 1000) + ' s';
  }
  const player = new Playback(state => {
    paint(state);
    if (state.status === 'ended') done();
  });
  new ResizeObserver(() => paint(player)).observe(canvas);

  // The clock cannot overshoot a question boundary, even after a delayed tick.
  function play(from, to, next) {
    done = next;
    player.reset({frames:frames.slice(0, to + 1)});
    player.seek(from);
    player.play();
  }

  function intro() {
    player.reset({frames:frames.slice(0, freeze + 1)});
    show('01 / OBSERVER', 'Lis le jeu', '<p>Suis le ballon jusqu’à l’arrêt sur image. Les ronds attaquent le panier de droite.</p>',
      [['Lancer le défi', observe]]);
  }

  function observe() {
    show('01 / OBSERVER', 'Suis le ballon', '<p>L’action s’arrêtera toute seule.</p>',
      [['Pause', event => {
        if (player.status === 'playing') player.pause();
        else player.play();
        event.target.textContent = player.status === 'playing' ? 'Pause' : 'Reprendre';
      }]]);
    play(0, freeze, decide);
  }

  const choices = answer => ['Tirer','Passer','Attaquer le panier'].map(label =>
    [label, () => answer(label)]);

  function decide() {
    show('02 / DÉCIDER', 'Tu as le ballon. Que fais-tu ?',
      '<p>Ton choix ne sera pas noté.</p>', choices(predict));
  }

  function predict(choice) {
    show('03 / LIRE LE PORTEUR', 'À ton avis, qu’a-t-il fait ?',
      '<p>Ton choix personnel (« ' + choice + ' ») reste libre. Seule ta lecture compte.</p>',
      choices(answer => {
        correct = answer === 'Passer';
        show('03 / LIRE LE PORTEUR', correct ? 'Juste ! Il a fait une passe.' : 'Faux. Il a fait une passe.',
          '', [['Voir le départ de la passe', () => {
            panel.querySelector('button').disabled = true;
            play(freeze, pass, space);
          }]]);
      }));
  }

  function space() {
    show('04 / LIRE L’ESPACE', 'À quelle distance sera le défenseur le plus proche au moment du tir ?',
      '<p>Le joueur cerclé va tirer. Au départ de la passe, son défenseur le plus proche est à <b>' +
      metres(initial) + '</b>.</p><label for="guess">Ton estimation</label> <output for="guess"></output>' +
      '<input id="guess" type="range" min="0" max="10" step="0.01" value="3">',
      [['Valider et voir le tir', replay]]);
    const slider = panel.querySelector('input');
    slider.oninput = () => {
      estimate = slider.valueAsNumber;
      panel.querySelector('output').value = metres(estimate);
      slider.setAttribute('aria-valuetext', metres(estimate));
    };
    slider.oninput();
  }

  function replay() {
    show('05 / REVOIR', 'Du départ de la passe au tir',
      '<div class="row"><b>Toi · ' + metres(estimate) + '</b><b>Mesure au tir · …</b></div>');
    play(pass, release, () => {
      show('05 / REVOIR', 'Au lâcher du ballon',
        '<div class="row"><b>Toi · ' + metres(estimate) + '</b><b>Mesure · ' + metres(actual) + '</b></div>',
        [['Comprendre l’action', review]]);
    });
  }

  function review() {
    show('06 / COMPRENDRE', metres(initial - actual) + ' d’espace perdu en ' +
      format((end.timeMs - start.timeMs) / 1000) + ' s',
      '<p>Le même défenseur est le plus proche à la passe et au tir. Leur écart a diminué de cette distance, qui ne mesure pas sa course.</p>' +
      '<p>On ignore si un autre choix aurait mieux marché.</p>' +
      '<div class="row">Action lue <b>' + (correct ? 'Oui' : 'Non') + '</b></div>' +
      '<div class="row">Espace <b>à ' + metres(Math.abs(estimate - actual)) + ' de la mesure</b></div>' +
      '<details><summary>Pourquoi je ne note pas ta décision</summary>' +
      '<p>On voit ce qui a été joué, pas ce qui se serait passé avec un autre choix.</p>' +
      '<p>Sur 0,4 s, projeter le déplacement d’un défenseur est plus précis que le supposer immobile, mais aucune des 407 passes étudiées n’arrive aussi vite depuis la prise de balle et plus de la moitié mettent plus de 2 secondes.</p>' +
      '<p>Sur 223 tirs de trois matchs, ajouter la distance du défenseur n’améliore pas les prévisions moyennes de notre modèle, une limite qui vaut pour ce modèle et ces matchs seulement.</p></details>' +
      '<b>' + (shot.made ? 'Tir réussi' : 'Tir manqué') + (shot.isThree ? ' à trois points.' : '.') + '</b>',
      [['Rejouer', intro]]);
  }
  intro();
}

function fail() {
  show('PLAYREAD', 'Action indisponible', '<p>Vérifie la connexion au site local.</p>',
    [['Réessayer', () => location.reload()]]);
}
getManifest().then(m => caseLoader(m, doc => challenge(m, doc), fail)(m.possessions[0])).catch(fail);
