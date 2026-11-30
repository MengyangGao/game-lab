import {indices, bit, choose, campaign, popcount, shortest} from './common.js';

export function projection(level, mask) {
  const sides = [0, 0];
  for (let i = 0; i < level.count; i++) {
    if (!(mask & bit(i))) continue;
    const z = Math.floor(i / 4);
    const x = i % 2;
    const y = Math.floor(i / 2) % 2;
    sides[0] |= bit(z * 2 + x);
    sides[1] |= bit(z * 2 + y);
  }
  return sides;
}

export const remaining = (level, state) => level.capacity - popcount(state & ~level.initial);

export function adjacent(level, state, i, base) {
  if (Math.floor(i / 4) !== Math.floor(base / 4)) return false;
  return (i ^ base) === 1 || (i ^ base) === 2;
}

function supported(level, state, i) {
  const z = Math.floor(i / 4);
  if (z > 0 && state & bit(i - 4)) return true;
  return [i ^ 1, i ^ 2].some(base => base >= 0 && base < level.count && state & bit(base) && adjacent(level, state, i, base));
}

function legal(level, state, i) {
  return Number.isInteger(i) && i >= 0 && i < level.count && !(state & bit(i)) && remaining(level, state) > 0 && supported(level, state, i);
}

export function placements(level, state, base) {
  return indices(level.count).filter(i => legal(level, state, i) && (base === undefined || base === null ||
    (Math.floor(i / 4) === Math.floor(base / 4) + 1 && i % 4 === base % 4) || adjacent(level, state, i, base)));
}

export const actions = (level, state) => placements(level, state).map(i => ({type: 'cube', i}));

export function reduce(level, state, action) {
  const i = action?.i;
  return action?.type === 'cube' && legal(level, state, i) ? state | bit(i) : state;
}

export const won = (level, state) => projection(level, state).every((mask, side) => mask === level.targets[side]);

export function solve(level, state) {
  if (won(level, state)) return [];
  return shortest(level, state, {key: String, won, actions, reduce});
}

function candidate(rand, difficulty) {
  const count = difficulty > 0 ? 12 : 8;
  const level = {count, initial: bit(rand(4)), capacity: 0};
  const fixed = 1 + difficulty;
  for (let i = 0; i < fixed; i++) {
    const options = placements({...level, capacity: count}, level.initial);
    if (!options.length) break;
    level.initial |= bit(options[rand(options.length)]);
  }
  let target = level.initial;
  const additions = 2 + difficulty * 2;
  for (let i = 0; i < additions; i++) {
    const options = placements({...level, capacity: count}, target);
    if (!options.length) return null;
    target |= bit(options[rand(options.length)]);
  }
  level.capacity = popcount(target & ~level.initial);
  level.targets = projection(level, target);
  return level;
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[1,2], [3,4], [5,6]], candidate, solve);
export const levels = () => {
  const result = campaign({generate}, [
    [0, 7, '一枚方块'], [0, 91, '正侧之间'], [0, 291, '缺角'],
    [1, 8, '隐于投影'], [1, 92, '向上搭建'], [1, 292, '两侧交汇'],
    [2, 9, '层叠结构'], [2, 93, '转折剪影'], [2, 294, '光之雕塑']
  ]);
  const target = 95;
  result[0].initial = 23;
  result[0].targets = projection(result[0], target);
  result[0].par = solve(result[0], result[0].initial).length;
  return result;
};
