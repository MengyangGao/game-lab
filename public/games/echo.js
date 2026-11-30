import {indices, neighbors, step, movement, shortest, choose, campaign} from './common.js';

export const actions = (_, state) => state?.failed ? [] : [...movement, {type: 'move', direction: 'wait'}];
const directions = actions().map(action => action.direction);

export const opened = (level, state) => state.queue.length === level.delay && state.shadow === level.plate;

export function reduce(level, state, action) {
  if (state.failed || action?.type !== 'move' || !directions.includes(action.direction)) return state;
  const walk = (i, direction, shadow) => {
    if (direction === 'wait') return i;
    const next = step(i, level.n, direction);
    const closedGate = level.gates?.includes(next) && !(state.queue.length === level.delay && shadow === level.plate);
    return next < 0 || level.walls.includes(next) || closedGate ? -1 : next;
  };
  const {p, shadow, queue, cursor} = state;
  if (queue.length < level.delay) {
    const nextP = walk(p, action.direction, shadow);
    return {...state, p: nextP, queue: [...queue, action.direction], failed: nextP < 0};
  }
  const nextShadow = cursor < queue.length ? walk(shadow, queue[cursor], shadow) : shadow;
  const nextP = walk(p, action.direction, nextShadow);
  const failed = Boolean(nextP < 0 || nextShadow < 0 || nextP === nextShadow || (nextP === shadow && nextShadow === p) || (level.gates?.includes(nextP) && nextShadow !== level.plate));
  return {p: nextP, shadow: nextShadow, queue, cursor: Math.min(cursor + 1, queue.length), failed};
}

export const won = (level, state) => !state.failed && opened(level, state) && state.p === level.exit;
export const solve = (level, state) => shortest(level, state, {
  key: ({p, shadow, queue, cursor, failed}) => failed ? 'failed' : [p, shadow, cursor, ...queue].join(','),
  won, actions, reduce
});

function candidate(rand, difficulty) {
  const n = 4 + Number(difficulty === 2);
  const cells = indices(n * n);
  const take = () => cells.splice(rand(cells.length), 1)[0];
  const p = take();
  const exit = take();
  const plate = take();
  const entrances = neighbors(exit, n);
  const gate = entrances.splice(rand(entrances.length), 1)[0];
  for (const i of neighbors(exit, n)) cells.splice(cells.indexOf(i), 1);
  const walls = [...entrances, ...Array.from({length: 2 + difficulty * 2}, take)];
  return {
    n, exit, plate, walls, gates: [gate], delay: 2 + difficulty,
    initial: {p, shadow: p, queue: [], cursor: 0, failed: false}
  };
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[3,5], [6,8], [9,13]], candidate, solve);
export const levels = () => campaign({generate}, [
  [0, 18, '隔两拍'], [0, 51, '脚步回响'], [0, 303, '同步'],
  [1, 20, '晚来的同伴'], [1, 53, '错开一步'], [1, 304, '留在原地'],
  [2, 21, '空房间'], [2, 56, '穿过长廊'], [2, 305, '两条时间线']
]);
