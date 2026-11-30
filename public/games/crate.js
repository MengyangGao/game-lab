import {indices, neighbors, step, movement, bit, shortest, choose, campaign} from './common.js';

export const cages = level => level.cages ?? [{i:level.exit, opening:level.opening}];
export const openCages = (level,state) => cages(level).filter((_,j) => !(state.freed & bit(j)) && !state.rescued);
const access = (level,state,cage) => cage.opening ? step(state.p,level.n,cage.opening) === cage.i
  : neighbors(state.p,level.n).includes(cage.i);

export function reduce(level, state, action) {
  if (state.rescued) return state;
  const blocked = i => i < 0 || level.walls.includes(i) || openCages(level,state).some(cage => cage.i === i);
  if (action?.type === 'interact') {
    const j = cages(level).findIndex((cage,index) => !(state.freed & bit(index)) && access(level,state,cage) &&
      (action.i === undefined || action.i === cage.i));
    if (j === -1) return state;
    if (!level.cages) return {...state,rescued:true};
    const freed = (state.freed ?? 0) | bit(j);
    return {...state,freed,rescued:freed === bit(level.cages.length)-1};
  }
  if (action?.type !== 'move') return state;
  const p = step(state.p, level.n, action.direction);
  if (blocked(p)) return state;
  if (!state.boxes.includes(p)) return {...state,p};
  const destination = step(p, level.n, action.direction);
  if (blocked(destination) || state.boxes.includes(destination)) return state;
  return {...state,p,boxes:state.boxes.map(box=>box===p?destination:box).sort((a,b)=>a-b)};
}

export const won = (_,state) => Boolean(state.rescued);
export const actions = (level,state) => [...movement, ...openCages(level,state)
  .filter(cage=>access(level,state,cage)).map(cage=>level.cages ? {type:'interact',i:cage.i} : {type:'interact'})];
export const solve = (level,state) => shortest(level,state,{
  key:({p,boxes,rescued,freed})=>[p,...boxes,rescued?1:0,freed??0].join(','),won,actions,reduce
});

function candidate(rand, difficulty) {
  const n = 5 + (difficulty > 0 ? 1 : 0);
  const cells = indices(n * n);
  const exit = n * n - n - 1;
  const walls = [exit - n, exit + n];
  const boxes = [exit - 1];
  const available = cells.filter(i => i !== exit && !walls.includes(i) && !boxes.includes(i));
  const take = () => available.splice(rand(available.length), 1)[0];
  for (let i = 0; i < 3 + difficulty * 2; i++) walls.push(take());
  for (let i = 0; i < difficulty + 1; i++) boxes.push(take());
  return {n, exit, opening: 'right', walls, initial: {p: take(), boxes: boxes.sort((a,b) => a-b), rescued: false}};
}

export const generate = (seed, difficulty) => choose(seed, difficulty, [[4,6], [7,9], [10,14]], candidate, solve);
export const levels = () => {
  const result = campaign({generate}, [
  [0, 22, '出门之前'], [0, 56, '窄巷'], [0, 88, '让出一格'],
  [1, 13, '货架之间'], [1, 37, '借道'], [1, 94, '仓库尽头'],
  [2, 19, '转身的空间'], [2, 49, '暗门'], [2, 76, '最后一扇窗']
  ]);
  const variants = [
    {start:7, open:[3,7,8,9,10,14,15], boxes:[9], cages:[{i:8,opening:'right'},{i:10,opening:'right'}]},
    {start:19, open:[13,14,15,19,20,21,22,23,26,27,28], boxes:[21], cages:[{i:20,opening:'right'},{i:15,opening:'up'},{i:28,opening:'down'}]}
  ];
  for (const [i,{start,open,boxes,cages}] of variants.entries()) {
    const level = {...result[i+7],n:6,walls:indices(36).filter(cell=>!open.includes(cell)),cages,
      initial:{p:start,boxes,freed:0,rescued:false}};
    result[i+7] = {...level,par:solve(level,level.initial).length};
  }
  return result;
};
