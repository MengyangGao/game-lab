import {indices, choose, campaign} from './common.js';

const size = level => level.n ** 2;
const location = (state, tile) => Math.floor(state[tile] / 4);

export function actions(level, state) {
  const count = size(level);
  return indices(count).flatMap(tile => [
    {type: 'turn', tile},
    ...indices(count * 2).filter(slot => slot !== location(state, tile) &&
      (slot === tile || (slot >= count && (location(state, tile) >= count || !state.some(value => Math.floor(value / 4) === slot))))).map(slot => ({type: 'place', tile, location: slot}))
  ]);
}

export function reduce(level, state, action) {
  const {type, tile} = action ?? {};
  if (type === 'collect') return state.map((value, index) => (size(level) + index) * 4 + value % 4);
  if (!Number.isInteger(tile) || tile < 0 || tile >= size(level)) return state;
  const result = state.slice();
  if (type === 'turn') {
    result[tile] = state[tile] % 4 === 3 ? state[tile] - 3 : state[tile] + 1;
    return result;
  }
  const destination = action.location;
  if (type !== 'place' || !Number.isInteger(destination) || destination < 0 || destination >= size(level) * 2) return state;
  if (destination < size(level) && destination !== tile) return state;
  const from = location(state, tile);
  if (from === destination) return state;
  const occupant = state.findIndex((value, index) => index !== tile && location(state, index) === destination);
  const count = size(level);
  if (occupant >= 0 && destination >= count && from < count) return state;
  result[tile] = destination * 4 + state[tile] % 4;
  if (occupant >= 0) {
    const displaced = from >= count ? from : indices(count)
      .map(i => i + count)
      .find(slot => !state.some(value => Math.floor(value / 4) === slot));
    result[occupant] = displaced * 4 + state[occupant] % 4;
  }
  return result;
}

export const won = (level, state) => state.every((value, tile) => value === tile * 4);

export function solve(level, state) {
  const result = [];
  const working = state.slice();
  for (let tile = 0; tile < size(level); tile++) {
    if (location(working, tile) !== tile) {
      const action = {type: 'place', tile, location: tile};
      working.splice(0, working.length, ...reduce(level, working, action));
      result.push(action);
    }
    while (working[tile] % 4) {
      const action = {type: 'turn', tile};
      working.splice(0, working.length, ...reduce(level, working, action));
      result.push(action);
    }
  }
  return result;
}

function candidate(rand, difficulty) {
  const n = difficulty === 0 ? 2 : 3;
  const count = n * n;
  const level = {n, art: rand(8)};
  let initial = indices(count).map(tile => (count + tile) * 4);
  for (let move = 0; move < count * 2; move++) {
    const tile = rand(count);
    const slot = count + rand(count);
    initial = reduce(level, initial, {type: 'place', tile, location: slot});
  }
  for (let turn = 0; turn < 1 + difficulty * 2; turn++) {
    const tile = rand(count);
    const turns = 1 + rand(3);
    for (let i = 0; i < turns; i++) initial = reduce(level, initial, {type: 'turn', tile});
  }
  return {...level, initial};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[5,8], [10,16], [14,22]], candidate, solve);
export const levels = () => {
  const result = campaign({generate}, [
    [0, 17, '初入梦境'], [0, 81, '折纸飞鸟'], [0, 819, '夜色回廊'],
    [1, 27, '大厅回声'], [1, 82, '书页之间'], [1, 820, '阶梯与星光'],
    [2, 37, '梦中剧场'], [2, 83, '月相回廊'], [2, 821, '梦醒时分']
  ]);
  const missing = [[1,3],[0,2],[1],[0,3,7],[2,5,8],[1,4,6],[0,2,5,8],[1,3,6,7],[0,4,7,8]];
  for (const [index,tiles] of missing.entries()) {
    const level = result[index];
    const initial = level.initial.map((value,tile) => tiles.includes(tile) ? value : tile * 4);
    const artwork = index === 6 ? 3 : index === 7 ? 4 : level.art % 4;
    result[index] = {...level,art:artwork,initial,par:solve(level,initial).length};
  }
  return result;
};
