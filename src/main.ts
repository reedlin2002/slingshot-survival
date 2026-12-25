import { createBot } from './bots/bots.ts';
import { CONFIG, FEEL } from './config.ts';
import { DISPLAY } from './gfx/paint.ts';
import { portraits } from './gfx/portrait.ts';
import { Stage, type Cine } from './gfx/stage.ts';
import { View, type AimView } from './gfx/view.ts';
import { applyInput, closeDoorInput, createGame, isWaiting, step } from './sim/game.ts';
import { canTurn } from './sim/shot.ts';
import { forecast, previewShot, type Forecast } from './sim/trial.ts';
import type { GameEvent, GameState, Input } from './sim/types.ts';
import { Clock } from './ui/clock.ts';
import { attachDrag, type Pull } from './ui/drag.ts';
import { Hud } from './ui/hud.ts';
import { save, saved, submit } from './ui/record.ts';
import { Screens } from './ui/screens.ts';
import { moodOf, Sound } from './ui/sound.ts';
import { EDGE_TEXT, HERO_NAME, TIPS, TITLE } from './ui/text.ts';

const params = new URLSearchParams(location.search);
const auto = params.get('autoplay') === '1';
const newSeed = () => (params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 2 ** 31));

// 招牌和路面字是畫進貼圖的，字型要先載好
await Promise.all([
  document.fonts.load('400 40px "Dela Gothic One"', TITLE),
  document.fonts.load('900 20px "Noto Sans TC Black"', TITLE),
]).catch(() => console.warn(`字型沒載到，改用系統字型：${DISPLAY}`));

const app = document.querySelector<HTMLElement>('#app')!;
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

const stage = new Stage(canvas);
const view = new View(stage);
const clock = new Clock();
const sound = new Sound();

/** 鏡頭：標題從低處看四個人的背後是整條街；過關時往門口拍 */
const TITLE_SHOT: Cine = { eye: [180, 54, 1050], at: [180, 92, 500], fov: 44 };
const TITLE_SPOTS = [[153, 640], [121, 596], [241, 594], [209, 638]] as const;
const WIN_SHOT: Cine = { eye: [180, 66, 560], at: [180, 58, 90], fov: 45 };
/** 合照怎麼站：進門幾個人就用第幾組 */
const WIN_SPOTS = [
  [],
  [[180, 124]],
  [[142, 116], [218, 116]],
  [[180, 132], [118, 92], [240, 92]],
  [[158, 130], [116, 84], [242, 84], [208, 128]],
] as const;

type Mode = 'title' | 'play' | 'over';
let mode: Mode = 'title';
let state: GameState = createGame(newSeed());
let bot = createBot('expert', state.seed);
let danger: Forecast | null = null;

view.sync(state);
const faces = portraits(stage);
const screens = new Screens(faces);
const hud = new Hud(faces, {
  mute() {
    saved.mute = !saved.mute;
    sound.unlock();
    applySettings();
  },
  shake() {
    saved.shake = !saved.shake;
    applySettings();
  },
  close() {
    const input = closeDoorInput(state);
    if (input) send(input);
  },
});
ui.append(hud.root, screens.root);

function applySettings(): void {
  sound.setMuted(saved.mute);
  stage.shaking = saved.shake;
  hud.setTools(saved.mute, saved.shake);
  save();
}

// ---------- 流程 ----------

function showTitle(): void {
  mode = 'title';
  hud.root.classList.add('off');
  view.pose = 'title';
  view.sync(state);
  view.arrange([0, 1, 2, 3], TITLE_SPOTS);
  stage.door = 0;
  stage.film(TITLE_SHOT, true);
  screens.title(saved.best, () => {
    sound.unlock();
    sound.click();
    begin();
  });
}

function begin(seed = newSeed()): void {
  mode = 'play';
  state = createGame(seed);
  bot = createBot('expert', seed);
  clock.reset();
  clock.speed = auto ? Number(params.get('speed') ?? FEEL.autoplay.speed) : 1;
  view.pose = 'play';
  stage.door = 0;
  stage.post.uniforms.uGray.value = 0;
  screens.hide();
  hud.root.classList.remove('off');
  spot = null;
  letGo();
  view.sync(state);
  digest();
  stage.film(null);
}

function finish(): void {
  mode = 'over';
  const win = state.result === 'win';
  const broke = auto
    ? []
    : submit({ room: state.room, won: win, kills: state.stats.kills, combo: state.stats.bestCombo, rescues: state.stats.rescues });
  hud.root.classList.add('off');
  setTimeout(() => mode === 'over' && view.prepare(state, 1), 1400);
  view.pose = win ? 'win' : 'lose';
  if (win) {
    const made = state.heroes.filter((h) => h.status === 'inside').map((h) => h.id);
    view.arrange(made, WIN_SPOTS[made.length]!);
    stage.door = 1;
    stage.film(WIN_SHOT);
  }
  screens.over(state, broke, () => {
    sound.unlock();
    sound.click();
    state = createGame(newSeed());
    begin(state.seed);
  });
}

// ---------- 輸入 ----------

/** 手指按著的時候在做什麼。early = 還沒輪到就先按住了，輪到時直接接著瞄準 */
type Grip = 'launch' | 'turn' | 'early';
let grip: Grip | null = null;
let pull: Pull | null = null;
let bulletLeft = 0;
/** 急轉的教學還剩多久可以放慢，用完或學會就不再出現 */
let lessonLeft = FEEL.lesson.ms;

function letGo(): void {
  grip = null;
  pull = null;
  drag.cancel();
}

const drag = attachDrag(canvas, {
  start() {
    sound.unlock();
    if (mode !== 'play' || auto || state.phase === 'pick' || state.phase === 'over') return false;
    grip = state.phase === 'aim' ? 'launch' : canTurn(state) ? 'turn' : 'early';
    if (grip === 'turn') {
      bulletLeft = FEEL.bullet.ms;
      sound.focus(true);
    }
    return true;
  },
  move(p) {
    pull = p;
  },
  end(p) {
    release(p);
  },
});

function release(p: Pull | null): void {
  const was = grip;
  const angle = p?.ready ? angleOf(p) : null;
  if (was === 'turn') sound.focus(false);
  letGo();
  if (angle === null || was === null || was === 'early') return;
  send({ who: was === 'launch' ? state.turn : state.shot!.who, angle });
}

/** 畫面上往哪拉，換成地面上往哪飛：鏡頭是斜的，直接用螢幕角度會歪 */
function angleOf(p: Pull): number {
  const h = heroNow();
  const on = stage.toScreen(h.x, 0, h.y);
  const far = stage.toGround(on.x + (p.x / p.length) * 40, on.y + (p.y / p.length) * 40);
  return Math.atan2(far.y - h.y, far.x - h.x);
}

function heroNow(): { x: number; y: number } {
  return view.heroAt(state.shot?.who ?? state.turn, clock.alpha);
}

/** 唯一送輸入的地方，玩家和電腦都走這裡 */
function send(input: Input): boolean {
  state.events.length = 0;
  if (!applyInput(state, input)) return false;
  digest();
  state.events.length = 0;
  return true;
}

// ---------- 每一步 ----------

function tick(): void {
  if (auto && !isWaiting(state)) {
    const turn = bot.steer(state);
    if (turn) send(turn);
  }
  step(state);
  digest();
}

function digest(): void {
  view.onStep(state);
  for (const e of state.events) react(e);
}

/** 鏡頭要特別看哪裡一下 */
let spot: { x: number; z: number; ms: number } | null = null;
const learned = { launch: false, turn: false, skill: false, rescue: false };

function react(e: GameEvent): void {
  sound.play(state, e);
  const name = (i: number) => HERO_NAME[state.heroes[i]!.kind];
  switch (e.t) {
    case 'turn':
      danger = forecast(state);
      return;
    case 'launch':
      danger = null;
      learned.launch = true;
      return;
    case 'turnShot':
      learned.turn = true;
      clock.freeze(FEEL.hitStop.heavy);
      return;
    case 'hit':
      clock.freeze(e.dead ? FEEL.hitStop.kill : FEEL.hitStop.hit);
      hud.hit(e.combo);
      return;
    case 'bump':
      hud.hit(e.combo);
      return;
    case 'kill':
      if (e.last || e.kind === 'giant') {
        clock.slow(FEEL.slowmo.rate, FEEL.slowmo.ms);
        spot = { x: e.x, z: e.y, ms: FEEL.slowmo.ms };
      }
      return;
    case 'skill':
      learned.skill = true;
      return;
    case 'blast':
    case 'knock':
      clock.freeze(FEEL.hitStop.heavy);
      return;
    case 'rescue':
    case 'revive': {
      const h = state.heroes[e.who]!;
      learned.rescue = true;
      clock.slow(FEEL.slowmo.rate, FEEL.slowmo.ms);
      spot = { x: h.x, z: h.y, ms: FEEL.slowmo.ms };
      hud.announce(e.t === 'rescue' ? '救到了' : '站起來', `${name(e.who)}可以動了`, 'good', 1000);
      return;
    }
    case 'grab':
      hud.announce(`${name(e.who)}被抓走`, '撞到他就能救回來', 'danger', 1300);
      return;
    case 'down':
      hud.announce(`${name(e.who)}倒下了`, `${CONFIG.hero.downRounds} 輪內撞到他就能扶起來`, 'danger', 1300);
      return;
    case 'dead':
      hud.announce(`${name(e.who)}陣亡`, `下一間會帶 ${CONFIG.hero.returnHp} 血回來`, 'danger', 1300);
      return;
    case 'warn':
      hud.announce('屍潮要來了', `下一輪從${EDGE_TEXT[e.edge]}衝進來`, 'danger', 1500);
      return;
    case 'door':
      hud.announce('門開了', '彈進門口就安全', 'good', 1500);
      return;
    case 'spawn':
      if (e.kind === 'giant') hud.announce('巨漢來了', '一拳會把人打飛', 'boss', 1700);
      return;
    case 'clear':
      stage.door = 0;
      return;
    case 'room':
      stage.door = 0;
      hud.root.classList.remove('off');
      return;
    case 'offer': {
      hud.root.classList.add('off');
      // 卡片的動畫播完再蓋下一間；手快的人已經選好走進去了，就不用蓋
      const next = state.room + 1;
      setTimeout(() => state.phase === 'pick' && view.prepare(state, next), 650);
      screens.pick(state, (i) => {
        sound.click();
        setTimeout(() => {
          screens.hide();
          send({ who: 0, angle: i });
        }, 260);
      });
      return;
    }
    case 'over':
      endIn = 1100;
      return;
  }
}

/** 分出勝負後隔一下才切到結算 */
let endIn = -1;

// ---------- 電腦代打 ----------

let think = 0;
let botAim: Input | null = null;

/** 瞄準線先亮一下再射，三選一也停一下，看得出它在做什麼 */
function autopilot(ms: number): void {
  if (!isWaiting(state) || state.phase === 'over') return;
  if (!botAim) {
    botAim = bot.decide(state);
    think = state.phase === 'pick' ? FEEL.autoplay.pickMs : 220 / clock.speed;
    return;
  }
  think -= ms;
  if (think > 0) return;
  const input = botAim;
  botAim = null;
  if (state.phase === 'pick') screens.hide();
  send(input);
}

// ---------- 每一幀 ----------

let aimCache: { key: string; view: AimView } | null = null;

function aimNow(): AimView | null {
  const mine = auto ? botAim && state.phase === 'aim' : pull && (grip === 'launch' || grip === 'turn');
  if (!mine) return null;
  const h = heroNow();
  const who = state.shot?.who ?? state.turn;
  const ready = auto || pull!.ready;
  const angle = auto ? botAim!.angle : pull!.length > 4 ? angleOf(pull!) : -Math.PI / 2;
  const full = auto ? 1 : Math.min(1, pull!.length / FEEL.dragFull);
  // 角度和位置都沒變就不用重算
  const key = `${who},${ready},${angle.toFixed(4)},${h.x.toFixed(1)},${h.y.toFixed(1)}`;
  if (aimCache?.key !== key) {
    aimCache = { key, view: { who, x: h.x, y: h.y, angle, pull: full, ready, preview: ready ? previewShot(state, who, angle, 2) : null } };
  }
  aimCache.view.pull = full;
  return aimCache.view;
}

function tipNow(): string | null {
  if (mode !== 'play' || auto || state.room !== 1) return null;
  if (state.phase === 'shot') return !pull && !learned.turn && canTurn(state) && state.round > 0 ? TIPS.turn : null;
  if (state.phase !== 'aim') return null;
  if (!learned.launch) return TIPS.launch;
  if (pull) return null;
  if (!learned.rescue && state.heroes.some((h) => h.status === 'grabbed')) return TIPS.rescue;
  return !learned.skill && state.round > 0 ? TIPS.skill : null;
}

let last = performance.now();
let time = 0;

function frame(now: number): void {
  const real = now - last;
  // 第一幀的時間戳可能比載入完成還早，會是負的
  const dt = Math.max(0, Math.min(50, real));
  last = now;
  time += dt / 1000;
  adapt(real);

  const bullet = grip === 'turn' && canTurn(state);
  if (grip === 'turn') {
    bulletLeft -= dt;
    if (!bullet) {
      sound.focus(false);
      letGo();
    } else if (bulletLeft <= 0) release(pull);
  } else if (grip === 'early' && state.phase === 'aim') grip = 'launch';
  const lesson = lessonLeft > 0 && grip === null && tipNow() === TIPS.turn;
  if (lesson) lessonLeft -= dt;
  const ease = (rate: number) => 1 - Math.exp((-dt / 1000) * rate);
  clock.bullet += ((bullet ? FEEL.bullet.rate : lesson ? FEEL.lesson.rate : 1) - clock.bullet) * ease(bullet ? 34 : lesson ? 9 : 22);

  const shot = state.shot;
  const idle = shot !== null && !shot.done && shot.turns === 0 && shot.speed < FEEL.coast.below;
  clock.coast += ((idle ? FEEL.coast.rate : 1) - clock.coast) * ease(idle ? 5 : 30);

  if (mode === 'play') {
    if (auto && !clock.paused) autopilot(dt);
    const fxMs = clock.advance(dt, tick);
    const aim = aimNow();
    if (grip === 'launch' && pull) sound.creak(Math.min(1, pull.length / FEEL.dragFull));
    camera(bullet, dt);
    view.frame(state, clock.alpha, fxMs, aim, danger, lesson);
    hud.update(state, { street: stage.theme.name, danger, bullet, left: bulletLeft / FEEL.bullet.ms }, dt);
    hud.say(tipNow(), pull !== null);
    sound.mood(moodOf(state), state.room);
    if (endIn >= 0 && !clock.paused && (endIn -= dt) < 0) finish();
  } else {
    sound.mood(mode === 'title' ? 0.05 : null);
    view.frame(state, 1, dt, null, null);
  }

  const post = stage.post.uniforms;
  post.uFocus.value += ((bullet ? 1 : lesson ? 0.7 : 0) - post.uFocus.value) * ease(14);
  post.uGray.value += ((mode === 'over' && state.result === 'lose' ? 0.85 : 0) - post.uGray.value) * ease(3);
  const alarm = mode === 'play' && (state.director.hordeAt > 0 || state.heroes.some((h) => h.status === 'grabbed'));
  post.uDanger.value += ((alarm ? 0.5 + 0.35 * Math.sin(time * 5) : 0) - post.uDanger.value) * ease(6);
  stage.update(dt, time);
  stage.render();
  requestAnimationFrame(frame);
}

function camera(bullet: boolean, dt: number): void {
  const h = heroNow();
  const on = stage.toScreen(h.x, 20, h.y);
  stage.post.uniforms.uEye.value.set(on.x / app.clientWidth, 1 - on.y / app.clientHeight);
  if (spot) {
    stage.focus(spot.x, spot.z, 0.9);
    if ((spot.ms -= dt) < 0) spot = null;
  } else if (bullet) stage.focus(h.x, h.y, 0.1); // 只靠過去一點點：要看得到全場才好決定往哪轉
  else if (state.phase === 'shot' && clock.speed === 1) stage.focus(h.x, h.y, 0.14);
  else stage.focus(CONFIG.field.w / 2, CONFIG.field.h / 2, 0);
}

// ---------- 畫面大小與流暢度 ----------

const RATIOS = [2, 1.6, 1.3, 1];
let level = 0;
let heavy = 0;

function resize(): void {
  const box = app.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, RATIOS[level]!);
  const top = hud.top.getBoundingClientRect().bottom - box.top;
  const bottom = box.bottom - hud.strip.getBoundingClientRect().top;
  stage.resize(Math.round(box.width), Math.round(box.height), ratio, { top: top + 34, bottom: bottom + 8 });
}

/** 連續跑不動就降一級解析度，不會升回來，免得忽大忽小 */
function adapt(ms: number): void {
  if (ms > 250 || auto) return;
  heavy = ms > FEEL.slowFrame ? heavy + 1 : Math.max(0, heavy - 2);
  if (heavy < 45 || level === RATIOS.length - 1) return;
  heavy = 0;
  level++;
  if (RATIOS[level - 1]! > 1) resize();
}

new ResizeObserver(resize).observe(app);
resize();
applySettings();
if (auto) begin();
else showTitle();
document.querySelector('#boot')!.classList.add('gone');
requestAnimationFrame(frame);

/** 給 e2e 和除錯用：看狀態、暫停畫面 */
declare global {
  interface Window {
    __game: { readonly state: GameState; readonly mode: Mode; clock: Clock; stage: Stage; begin(seed?: number): void };
  }
}
window.__game = {
  get state() {
    return state;
  },
  get mode() {
    return mode;
  },
  clock,
  stage,
  begin,
};
