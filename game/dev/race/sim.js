import * as THREE from 'three';
import { Race } from '../../src/race/race.js';
const q = new URLSearchParams(location.search);
const track = q.get('t') || 'city', human = q.get('h') === '1', shotAt = +(q.get('shot') || 0);
const r = new THREE.WebGLRenderer({ antialias: true, canvas: document.getElementById('c') });
r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
const app = { ui: document.getElementById('ui'), quality: 'high', w: innerWidth, h: innerHeight, renderer: r,
  raceControls: { apply(I) { I.steer = 0; }, setHud() {} },
  endRaceResults(res) { window.result = res; } };
const players = ['duck', 'capybara', 'hamster', 'penguin'].map((c, i) => ({ char: c, bot: !(human && i === 0), level: 3, input: human && i === 0 ? 'local' : null }));
const race = new Race(app, { track, laps: 3, players });
window.race = race;
if (human) { // let a bot brain drive the human so the screenshot is meaningful
  const h = race.humans[0]; const orig = race.readInput.bind(race);
  race.readInput = (x) => { orig(x); const bot = x.isBot; x.isBot = true; race.think(x, 1 / 60); x.isBot = bot; };
}
let t = 0;
window.step = (sec) => { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { race.update(1 / 30); t += 1 / 30; } };
window.shot = () => { race.render(r); };
window.done = true;
