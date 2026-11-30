import {indices, step, movement, shortest, choose, campaign} from './common.js';

export const actions = (_, state) => state?.failed ? [] : movement;
const directions = actions().map(action => action.direction);

export function pressed(level, state, color) {
  return level.buttons?.some(button => button.color === color && (state.p === button.i || (state.queue.length === level.delay && state.shadow === button.i)));
}

export function panelActive(level, state, panel) {
  return panel.activeWhen === 'pressed' ? pressed(level, state, panel.color) : !pressed(level, state, panel.color);
}

export function supported(level, state, i) {
  const panel = level.panels?.find(panel => panel.cells.includes(i));
  if (panel) return panelActive(level, state, panel);
  return !level.walls.includes(i) && !level.thorns?.includes(i);
}

function gravity(level, state, i) {
  if (i < 0) return -1;
  if (level.thorns?.includes(i)) return -1;
  if (supported(level, state, i)) return i;
  while (true) {
    const below = i + level.n;
    if (below >= level.n * (level.rows ?? level.n) || level.thorns?.includes(below)) return -1;
    if (level.solids?.includes(below)) return i;
    if (supported(level, state, below)) return below;
    i = below;
  }
}

export function moveActor(level, state, i, direction) {
  if (direction === 'left' || direction === 'right') {
    const next = step(i, level.n, direction);
    return next < 0 || level.solids?.includes(next) ? -2 : gravity(level, state, next);
  }
  const next = step(i, level.n, direction);
  if (next < 0 || level.solids?.includes(next)) return -2;
  if (level.ladders?.includes(i) && level.ladders.includes(next)) return gravity(level, state, next);
  return direction === 'down' ? gravity(level, state, next) : -2;
}

export function reduce(level, state, action) {
  if (state.failed || action?.type !== 'move' || !directions.includes(action.direction)) return state;
  const recording = state.queue.length < level.delay;
  const attempted = moveActor(level, state, state.p, action.direction);
  if (recording && attempted === -2) return state;
  const p = attempted === -2 ? state.p : attempted;
  if (p === -1) return {...state, p, queue: recording ? [...state.queue, action.direction] : state.queue, failed: true};
  let shadow = state.shadow;
  let cursor = state.cursor;
  if (!recording && cursor < state.queue.length) {
    shadow = moveActor(level, {...state, p}, shadow, state.queue[cursor]);
    cursor++;
    if (shadow === -1) return {...state, p, shadow, cursor, failed: true};
  }
  const moved = {...state, p, shadow, cursor, queue: recording ? [...state.queue, action.direction] : state.queue};
  const landedP = gravity(level, moved, p);
  const landedShadow = recording ? shadow : gravity(level, moved, shadow);
  const failed = landedP < 0 || landedShadow < 0 || landedP === landedShadow || (landedP === state.shadow && landedShadow === state.p);
  return {p: landedP, shadow: landedShadow, queue: recording ? [...state.queue, action.direction] : state.queue, cursor, failed};
}

export const won = (level, state) => !state.failed && state.p === level.exit;
export const solve = (level, state) => shortest(level, state, {
  key: ({p, shadow, queue, cursor, failed}) => failed ? 'failed' : [p, shadow, cursor, ...queue].join(','),
  won, actions, reduce
});

function baseRooms() {
  return [
    {
      n: 6, rows: 2, walls: [7, 8, 9, 10], ladders: [0, 6], delay: 3, exit: 11,
      buttons: [{i: 3, color: 'yellow'}], panels: [{cells: [5], color: 'yellow', activeWhen: 'unpressed'}]
    },
    {
      n: 6, rows: 2, walls: [3, 6, 7, 8, 9, 10, 11], ladders: [], delay: 3, exit: 5,
      buttons: [{i: 1, color: 'yellow'}], panels: [{cells: [3], color: 'yellow', activeWhen: 'pressed'}]
    },
    {
      n: 6, rows: 2, walls: [3, 4, 7, 8, 9, 10, 11], ladders: [0, 6], delay: 5, exit: 5,
      buttons: [{i: 1, color: 'yellow'}, {i: 2, color: 'blue'}],
      panels: [{cells: [3], color: 'blue', activeWhen: 'pressed'}, {cells: [4], color: 'yellow', activeWhen: 'unpressed'}]
    }
  ];
}

function candidate(rand, difficulty) {
  const level = baseRooms()[difficulty];
  if (difficulty === 0) {
    level.buttons[0].i = 2 + rand(3);
    level.delay = 3 + rand(3);
  }
  if (difficulty === 1) {
    level.panels[0].activeWhen = rand(2) ? 'unpressed' : 'pressed';
    const cell = 3 + rand(2);
    level.walls = level.walls.filter(i => i !== 3).concat(cell);
    level.panels[0].cells = [cell];
    level.delay = 3 + rand(3);
  }
  if (difficulty === 2) {
    level.delay = 5 + rand(2);
    if (rand(2)) {
      const swap = color => color === 'yellow' ? 'blue' : 'yellow';
      level.buttons = level.buttons.map(button => ({...button, color: swap(button.color)}));
      level.panels = level.panels.map(panel => ({...panel, color: swap(panel.color)}));
    }
  }
  let p = [0, 0, 6][difficulty];
  if (rand(2)) {
    const flip = i => Math.floor(i / level.n) * level.n + level.n - 1 - i % level.n;
    level.walls = level.walls.map(flip);
    level.ladders = level.ladders.map(flip);
    level.exit = flip(level.exit);
    level.buttons = level.buttons.map(button => ({...button, i: flip(button.i)}));
    level.panels = level.panels.map(panel => ({...panel, cells: panel.cells.map(flip)}));
    p = flip(p);
  }
  return {...level, initial: {p, shadow: p, queue: [], cursor: 0, failed: false}};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[3,6], [5,9], [7,14]], candidate, solve);
export const levels = () => {
  const result = campaign({generate}, [
    [0, 18, '圣火之路'], [0, 51, '脚下虚空'], [0, 303, '落层'],
    [1, 20, '按钮之后'], [1, 53, '错开一步'], [1, 304, '留在原地'],
    [2, 21, '黄色踏板'], [2, 58, '蓝色踏板'], [2, 305, '两条时间线']
  ]);
  result[0].delay = 3;
  result[0].buttons = [{i: 3, color: 'yellow'}];
  result[0].par = solve(result[0], result[0].initial).length;
  const swap = color => color === 'yellow' ? 'blue' : 'yellow';
  result[7].buttons = result[7].buttons.map(button => ({...button, color: swap(button.color)}));
  result[7].panels = result[7].panels.map(panel => ({...panel, color: swap(panel.color)}));
  return result;
};
