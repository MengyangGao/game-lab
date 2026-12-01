import {games} from './views.js';
import {campaign} from './campaign.js';
import {readSave, writeSave} from './storage.js';
import {connectGestures, playMotion, inferUndoAction} from './motion.js';
import {directions, step} from './games/common.js';
import {mountVoxel} from './voxel-3d.js';

const app = document.querySelector('#app');
const settings = document.querySelector('#settings');
const help = document.querySelector('#help');
const difficulties = ['简单', '进阶', '困难'];
const gameIds = Object.keys(games);
const data = readSave();

let current;
let hint = 0;
let hintAction;
let selected = null;
let voxelScene;
let modelView = {yaw: .95, pitch: .65};
let installPrompt;

const icon = name => ({
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H5v-4M5 7c2-3 5-4 8-3 4 1 6 5 5 9s-5 7-9 6c-3-1-5-3-5-6"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 6M4 5v6h6"/></svg>',
  hint: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M8 14c-4-5-1-11 4-11s8 6 4 11l-2 2h-4Z"/></svg>',
  levels: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
}[name] ?? '');

function save() {
  if (!writeSave(data)) document.querySelector('#offline').textContent = '无法写入本地存档';
}

function done(id) {
  return campaign[id].filter(level => Number.isInteger(data.best[`${id}/${level.id}`])).length;
}

function home() {
  const total = gameIds.reduce((sum, id) => sum + done(id), 0);
  const last = /^#[a-z]+\/(?:[1-9]|random\/[0-2]\/\d{1,10})$/.test(data.last)
    && gameIds.includes(data.last.split('/')[0].slice(1)) ? data.last : null;
  const totalLevels = Object.values(campaign).reduce((sum, levels) => sum + levels.length, 0);
  app.innerHTML = `<section class="hero">
    <img class="hero-image" src="./assets/optical-archive.webp" alt="光线穿过青铜机关，照亮古老的工造司" fetchpriority="high">
    <div class="hero-shade"></div>
    <div class="hero-copy">
      <h1>GAME <em>LAB</em></h1>
      <p class="hero-description">经典机关，梦境重临。</p>
      <div class="hero-actions">
        <a class="primary" href="${last || '#mirror/1'}">${last ? '继续游戏' : '开始游戏'}<span>→</span></a>
        <a class="quiet" href="#collection" data-collection>浏览全部玩法</a>
      </div>
    </div>
  </section>
  <section aria-labelledby="collection" class="archive"><div class="section-heading">
    <div><h2 id="collection" tabindex="-1">选择玩法</h2></div>
    <span class="progress-pill"><i></i>总进度 <strong>${total}</strong> / ${totalLevels}</span>
  </div><div class="cards">${Object.entries(games).map(([id, game], index) => {
    const sample = campaign[id][Math.min(4, campaign[id].length - 1)];
    const next = campaign[id].find(level => data.best[`${id}/${level.id}`] === undefined)?.id ?? 1;
    return `<article class="card ${id}"><a href="#${id}/${next}">
      <div class="card-preview" aria-hidden="true"><span class="card-number">${String(index + 1).padStart(2, '0')}</span>${game.draw(sample, sample.initial, true)}<span class="preview-shade"></span></div>
      <div class="card-info"><div class="card-meta"><span>${game.source}</span></div>
      <h3>${game.title}</h3>
      <div class="card-bottom"><span class="card-completion">${done(id)} / ${campaign[id].length}</span><span class="card-enter">→</span></div></div>
    </a></article>`;
  }).join('')}</div></section>`;
}

function seed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function route() {
  voxelScene?.destroy();
  voxelScene = null;
  selected = null;
  modelView = {yaw: .95, pitch: .65};
  hint = 0;
  hintAction = null;
  const [id, selection, tier, code] = location.hash.slice(1).split('/');
  current = null;
  if (!gameIds.includes(id)) {
    home();
    if (id === 'collection') app.querySelector('#collection')?.focus();
    return;
  }
  const game = games[id];
  const random = selection === 'random' && /^[0-2]$/.test(tier) && /^\d{1,10}$/.test(code) && Number(code) <= 0xffffffff;
  const found = campaign[id].find(level => level.id === selection);
  const level = random ? {...game.engine.generate(Number(code), Number(tier)), title: '随机关卡'} : found ?? campaign[id][0];
  const slot = random ? `${id}/random` : `${id}/${level.id}`;
  const identity = random ? `${tier}/${code}` : level.id;
  const record = data.sessions[slot];
  const history = record?.identity === identity && Array.isArray(record.history) ? record.history : [];
  current = {id, game, level, slot, identity, history, random, fired: record?.identity === identity && record.fired === true};
  data.last = random ? `#${id}/random/${identity}` : `#${id}/${level.id}`;
  save();
  play();
  app.querySelector('h1').focus();
}

function play(refocus, announcement, displayState) {
  voxelScene?.destroy();
  voxelScene = null;
  const {id, game, level, history, random, slot} = current;
  const state = displayState ?? history.at(-1) ?? level.initial;
  const moves = history.length;
  const aligned = !displayState && game.engine.won(level, state);
  const solved = aligned && (id !== 'mirror' || current.fired);
  const hintText = hint === 1 ? game.tip : hint === 2
    ? (hintAction ? game.clue(level, hintAction) : '当前局面已无法抵达目标。可以撤销几步，或重置后重新尝试。') : '';
  const next = random ? `#${id}/random/${level.difficulty}/${seed()}` : Number(level.id) < campaign[id].length ? `#${id}/${Number(level.id) + 1}` : `#${id}/random/0/${seed()}`;
  const [filled, all] = id === 'flood' ? game.engine.coverage(level, state) : [];
  const remaining = (level.limit ?? level.par + 1) - moves;
  const limited = id === 'flood';
  const unsolvable = !displayState && !solved && !state.failed && ((id === 'echo' && state.queue.length === level.delay) || id === 'voxel') && game.engine.solve(level, state) === null;
  const failed = state.failed || unsolvable || (limited && remaining <= 0 && !solved);
  const failure = unsolvable ? '当前局面已无法完成。撤销一步，或重置后重新规划。' : state.failed ? (state.p < 0 || state.shadow < 0 ? '有一方掉下了平台。撤销一步，重新规划路线。' : '你触碰了黑暗。撤销一步，错开两条轨迹后再试。') : '步数已用尽。撤销一步调整染色顺序，或重置后再试。';
  const best = Number.isInteger(data.best[slot]) ? data.best[slot] : '—';
  const clear = solved ? `<div class="clear-overlay"><div class="clear-sigil"><i></i><b>✓</b></div><h2>${id === 'echo' ? '挑战成功！' : '挑战成功'}</h2>${id === 'echo' ? '<span>世界已被点亮，正如巨石被推上山顶。</span>' : ''}<a class="primary" href="${next}">${random ? '新的挑战' : Number(level.id) < campaign[id].length ? '下一关' : '继续挑战'}<b>→</b></a></div>` : '';
  app.innerHTML = `<div class="game-nav"><a href="#">${icon('levels')}返回</a></div>
  <div class="workbench ${id}" aria-busy="${Boolean(current.turn || current.firing)}">
    <section class="play-panel ${solved ? 'cleared' : failed ? 'failed' : ''}" aria-labelledby="game-title">
      <div class="game-heading"><h1 id="game-title" tabindex="-1">${game.title}<small>${random ? '随机关卡' : `${level.id} · ${level.title}`}</small></h1><div class="heading-actions"><span class="difficulty-badge">${difficulties[level.difficulty]}</span><button class="rules-button" data-command="help" aria-label="玩法说明">?</button></div></div>
      <div class="board-area"><div class="board-content">${game.draw(level, state, false, hint > 1 ? hintAction : null, selected, modelView, current.fired || current.firing)}</div>${clear}<span class="corner-mark top-left"></span><span class="corner-mark top-right"></span><span class="corner-mark bottom-left"></span><span class="corner-mark bottom-right"></span></div>
      <div class="play-status"><div class="stats"><span><strong>${moves}</strong> 步</span>${Number.isInteger(data.best[slot]) ? `<i></i><span>最佳 <strong>${best}</strong></span>` : ''}${limited ? `<i></i><span>剩余 <strong>${Math.max(remaining, 0)}</strong></span><i></i><span>目标 <strong>${filled}/${all}</strong></span>` : ''}</div></div>
      <div class="controls">
        <button class="quiet" data-command="undo" ${moves ? '' : 'disabled'}>${icon('undo')}撤销</button>
        <button class="quiet" data-command="reset" ${moves ? '' : 'disabled'}>${icon('reset')}重置</button>
        <button class="quiet hint-button" data-command="hint" ${current.turn || current.firing || aligned || failed || (hint === 2 && !hintAction) ? 'disabled' : ''}>${icon('hint')}${['玩法提示', '标出位置', hintAction ? '执行提示' : '无可用提示'][hint]}</button>
      </div>
      <div class="feedback" role="status">${failed ? failure : hintText || announcement || (solved ? '机关已完成，进度与最佳记录已保存。' : '')}</div>
    </section>
    <aside class="level-panel" aria-label="关卡选择">
      <section class="levels-section"><div class="level-title"><h2>关卡</h2><span>${done(id)} / ${campaign[id].length}</span></div>
      <div class="level-grid">${campaign[id].map(item => {
        const cleared = Number.isInteger(data.best[`${id}/${item.id}`]);
        return `<a href="#${id}/${item.id}" ${!random && item.id === level.id ? 'aria-current="page"' : ''} aria-label="${item.id}. ${item.title}${cleared ? '，已完成' : ''}"><span>${String(item.id).padStart(2, '0')}</span>${cleared ? '<small aria-hidden="true">✓</small>' : ''}</a>`;
      }).join('')}</div></section>
      <form id="random-form"><div class="random-controls"><select id="difficulty" aria-label="随机关卡难度">${difficulties.map((label, i) => `<option value="${i}" ${i === level.difficulty ? 'selected' : ''}>${label}</option>`).join('')}</select><button class="primary">随机</button></div></form>
    </aside>
  </div>`;
  if (id === 'voxel') voxelScene = mountVoxel(app.querySelector('.voxel-3d-stage'), {level, state, selected, view: modelView, hint: hint > 1 ? hintAction : null, motion: !data.preferences.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches});
  if (refocus) {
    const target = app.querySelector(refocus);
    const fallback = app.querySelector('.clear-overlay a') ?? app.querySelector('[data-cell], [data-color], [data-move], [data-cube], [data-piece], [data-shift], [data-base]');
    (target?.disabled ? fallback : target)?.focus({preventScroll: true});
  }
}

function update(action, refocus, pending = []) {
  const {id, game, level, history, slot, identity, random} = current;
  const state = history.at(-1) ?? level.initial;
  const animated = !data.preferences.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (current.turn || current.firing) {
    if (action === 'undo' || action === 'reset') {
      current.turn = null;
      current.firing = false;
    } else {
      if (current.turn && action?.type === 'move') {
        const queue = current.turn.queue;
        if (queue.length < 8) queue.push({action,refocus});
        else {
          current.turn.overflow = true;
          const feedback = app.querySelector('.feedback');
          if (feedback) feedback.textContent = '待播放脚步已满，这一步未记录。';
        }
      }
      return;
    }
  }
  const phases = [];
  if (action === 'undo') history.pop();
  else if (action === 'reset') history.length = 0;
  else {
    if (state.failed || (game.engine.won(level, state) && (id !== 'mirror' || current.fired)) || (id === 'flood' && history.length >= (level.limit ?? level.par + 1))) return;
    const next = game.engine.reduce(level, state, action, id === 'echo' && animated ? phase => phases.push(phase) : undefined);
    if (next === state) {
      if (id === 'mosaic' && action.type === 'place') play(refocus, '这块碎片与缺口不匹配。');
      if (game.movement) {
        play(refocus, id === 'echo' ? '这个方向走不通，脚步未被记录。' : '这个方向无法移动。换个方向，或先绕到箱子的另一侧。');
        if (id === 'echo') app.querySelector('.scapegoat-board')?.classList.add('denied');
      }
      if (current.id === 'flood') play(refocus, '这片画格已经是所选颜色，请选择其他颜色或画格。');
      if (pending.length) {
        const [nextInput,...rest] = pending;
        update(nextInput.action,nextInput.refocus,rest);
      }
      return;
    }
    history.push(next);
    if (!random && id !== 'mirror' && game.engine.won(level, next)) data.best[slot] = Math.min(data.best[slot] ?? Infinity, history.length);
  }
  if (action === 'undo' || action === 'reset' || action.type === 'collect') selected = null;
  else if (action.type === 'cube') selected = action.i;
  current.fired = false;
  data.sessions[slot] = {identity, history};
  hint = 0;
  hintAction = null;
  save();
  if (id === 'voxel' && action.type === 'cube' && animated) {
    modelView.lastPlacement = {i: action.i, time: globalThis.performance?.now() ?? 0};
    if (game.engine.won(level,history.at(-1) ?? level.initial)) modelView.completedAt = globalThis.performance?.now() ?? 0;
  }
  if (phases.length) {
    const turn = {queue:pending};
    const session = current;
    session.turn = turn;
    const finalState = history.at(-1);
    let previous = state;
    if (phases.at(-1).state.p !== finalState.p || phases.at(-1).state.shadow !== finalState.shadow) {
      phases.push({type:'fall',state:finalState});
    }
    const advance = () => {
      if (current !== session || session.turn !== turn) return;
      const phase = phases.shift();
      if (phase) {
        play(refocus, '', {...phase.state, plateState:previous, phase:phase.type});
        playMotion(app,level,previous,phase.state,{type:'move', phase:phase.type, duration: phase.type === 'step' ? 180 : 240});
        previous = phase.state;
        setTimeout(advance,phase.type === 'step' ? 180 : 240);
      } else {
        session.turn = null;
        play(refocus,turn.overflow ? '待播放脚步已满，部分输入未记录。' : '');
        const [nextInput,...rest] = turn.queue;
        if (nextInput) update(nextInput.action,nextInput.refocus,rest);
      }
    };
    advance();
    return;
  }
  play(refocus, action === 'undo' ? '已撤销上一步。' : action === 'reset' ? '机关已恢复到初始状态。' : '');
  const motionAction = typeof action === 'object' ? action : action === 'undo' ? inferUndoAction(id, level, state, history.at(-1) ?? level.initial) : null;
  if (motionAction && !data.preferences.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    playMotion(app, level, state, history.at(-1) ?? level.initial, motionAction);
  }
  const [nextInput,...rest] = pending;
  if (nextInput) update(nextInput.action,nextInput.refocus,rest);
}

connectGestures(app, {
  turn: tile => {
    selected = tile;
    update({type: 'turn', tile}, `[data-piece="${tile}"]`);
  },
  place: (tile, location) => {
    selected = tile;
    update({type: 'place', tile, location}, `[data-piece="${tile}"]`);
  },
  move: input => {
    if (!current?.game.movement) return;
    const {level, history} = current;
    const {p} = history.at(-1) ?? level.initial;
    if (current.id === 'crate' && Number.isInteger(input)) {
      const rescue = current.game.engine.actions(level,history.at(-1) ?? level.initial)
        .find(action => action.type === 'interact' && input === (action.i ?? level.exit));
      if (rescue) return update(rescue);
    }
    const direction = typeof input === 'string' ? input : directions.find(key => step(p, level.n, key) === input);
    if (direction) update({type: 'move', direction});
  }
});

app.addEventListener('click', event => {
  const collection = event.target.closest?.('[data-collection]');
  if (collection) {
    event.preventDefault();
    app.querySelector('#collection').focus();
    return;
  }
  if (!current) return;
  const button = event.target.closest('button, [role=button]');
  if (!button) {
    if (current.id === 'mirror' && selected !== null) {
      selected = null;
      play();
    }
    return;
  }
  // Physical input is committed by the scene's pointerup. Native compatibility
  // clicks can arrive after play() has mounted a completely new scene.
  if (event.isTrusted && event.detail > 0 && event.target.closest('.voxel-3d-stage')) return;
  if ((current.turn || current.firing) && button.dataset.move === undefined &&
      !['undo','reset'].includes(button.dataset.command)) return;
  const {cell, color, command, cube, move, piece, shift, base, rotate, direction, interact, mirror, pickMirror, collect} = button.dataset;
  if (collect !== undefined) return update({type: 'collect'}, '[data-collect]');
  if ((mirror !== undefined || pickMirror !== undefined) && current.id === 'mirror') {
    selected = Number(pickMirror ?? mirror);
    return play(`[data-pick-mirror="${selected}"]`);
  }
  if (interact !== undefined) return update({type: 'interact'}, '[data-interact]');
  if (rotate !== undefined) return update({type: 'rotate', i: Number(rotate), direction: Number(direction)}, `[data-rotate="${rotate}"][data-direction="${direction}"]`);
  if (shift !== undefined) return update({type: 'shift', i: Number(shift)}, `[data-shift="${shift}"]`);
  if (base !== undefined && current.id === 'voxel') {
    selected = Number(base);
    return play(`[data-base="${base}"][data-visible="true"]`);
  }
  if (move !== undefined) return update({type: 'move', direction: move}, `[data-move="${move}"]`);
  if (cube !== undefined) return update({type: 'cube', i: Number(cube)}, `[data-cube="${cube}"]`);
  if (piece !== undefined) {
    if (event.detail > 0) return;
    selected = Number(piece);
    return update({type: 'turn', tile: selected}, `[data-piece="${piece}"]`);
  }
  if (cell !== undefined) {
    const i = Number(cell);
    const focus = `[data-cell="${cell}"]`;
    if (current.id === 'flood') {
      if (selected === null) return play(focus, '请先在右侧选择一种颜料，再点击画框中的格子。');
      return update({type: 'paint', i, color: selected}, focus);
    }
    return update(current.game.action(current.level.mirrors?.indexOf(i) ?? i), focus);
  }
  if (color !== undefined) {
    selected = Number(color);
    return play(`[data-color="${color}"]`, `已选择颜料，点击画框中的格子开始染色。`);
  }
  if (command === 'camera' && current.id === 'voxel') {
    modelView.yaw = .95;
    modelView.pitch = .65;
    return play('[data-command="camera"]');
  }
  if (command === 'fire' && current.id === 'mirror') {
    const session = current;
    if (session.firing || session.fired) return;
    const {level, game, history, slot, identity, random} = session;
    const state = history.at(-1) ?? level.initial;
    const animation = !data.preferences.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shot = {};
    session.firing = shot;
    hint = 0;
    hintAction = null;
    const finish = () => {
      if (current !== session || session.firing !== shot) return;
      session.firing = false;
      session.fired = game.engine.won(level,state);
      if (session.fired && !random) data.best[slot] = Math.min(data.best[slot] ?? Infinity,history.length);
      data.sessions[slot] = {identity,history,fired:session.fired};
      save();
      play('[data-command="fire"]', session.fired ? '' : '未能同时击破全部灯笼，调整承接器后再次激发。');
    };
    if (!animation) return finish();
    play('[data-command="fire"]');
    playMotion(app,level,state,state,{type:'fire',success:game.engine.won(level,state)});
    setTimeout(finish,710);
    return;
  }
  if (command === 'help') {
    const objective = typeof current.game.objective === 'function' ? current.game.objective(current.level) : current.game.objective;
    help.querySelector('#help-title').textContent = current.game.title;
    help.querySelector('#help-objective').textContent = objective;
    help.querySelector('#help-rule').textContent = current.game.rule;
    help.showModal();
    return;
  }
  if (command === 'hint') {
    const selector = '[data-command="hint"]';
    if (hint === 2 && hintAction) return update(hintAction, selector);
    if (hint === 0) hint = 1;
    else {
      const {game, level, history} = current;
      const solution = game.engine.solve(level, history.at(-1) ?? level.initial);
      hintAction = current.id === 'flood' && solution?.length > (level.limit ?? level.par + 1) - history.length ? null : solution?.[0];
      hint = 2;
    }
    play(selector);
  } else if (command) update(command, `[data-command="${command}"]`);
});

document.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.dataset?.command === 'fire') {
    event.preventDefault();
    event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    return;
  }
  if (current?.id === 'crate' && event.key.toLowerCase() === 'f' && !settings.open && !help.open) {
    const {level, history, game} = current;
    if (game.engine.actions(level, history.at(-1) ?? level.initial).some(action => action.type === 'interact')) {
      event.preventDefault();
      return update({type: 'interact'}, '[data-interact]');
    }
  }
  const offsets = {ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1]};
  const delta = offsets[event.key];
  if (current?.game.movement && !settings.open && !help.open && event.target.tagName !== 'SELECT' && event.target.tagName !== 'INPUT') {
    const direction = delta ? event.key.slice(5).toLowerCase() : ({w: 'up', a: 'left', s: 'down', d: 'right'})[event.key.toLowerCase()] ?? null;
    if (direction && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      return update({type: 'move', direction}, `[data-move="${direction}"]`);
    }
  }
  if (!current || !delta) return;
  const {cell, color} = event.target.dataset;
  if (cell === undefined && color === undefined) return;
  event.preventDefault();
  if (color !== undefined) {
    const length = current.level.colors;
    const next = (Number(color) + delta[0] + delta[1] + length) % length;
    app.querySelector(`[data-color="${next}"]`)?.focus();
    return;
  }
  const {n} = current.level;
  let row = Math.floor(Number(cell) / n) + delta[0];
  let column = Number(cell) % n + delta[1];
  while (row >= 0 && row < (current.level.rows ?? n) && column >= 0 && column < n) {
    const target = app.querySelector(`[data-cell="${row * n + column}"]`);
    if (target) { target.focus(); return; }
    row += delta[0];
    column += delta[1];
  }
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'random-form') return;
  event.preventDefault();
  location.hash = `${current.id}/random/${event.target.querySelector('select').value}/${seed()}`;
});

document.querySelector('#settings-button').onclick = () => settings.showModal();
for (const name of ['motion', 'symbols']) {
  const field = document.querySelector(`#${name}`);
  const apply = () => document.documentElement.dataset[name] = String(field.checked);
  field.checked = data.preferences[name];
  field.onchange = () => { data.preferences[name] = field.checked; apply(); save(); };
  apply();
}

const install = document.querySelector('#install');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  install.hidden = false;
});
install.onclick = async () => {
  await installPrompt?.prompt();
  installPrompt = null;
  install.hidden = true;
};
if (!matchMedia('(display-mode: standalone)').matches) document.querySelector('#install-help').hidden = false;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    document.querySelector('#offline').textContent = '可离线游玩';
  }).catch(() => {});
}

window.addEventListener('hashchange', route);
route();
