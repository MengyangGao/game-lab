import {indices, movement, shortest, choose, campaign} from './common.js';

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

function fall(level, state, start) {
  const path = [start];
  for (let i = start; ; i += level.n) {
    if (level.thorns?.includes(i)) return {at: -1, path};
    if (supported(level, state, i) || level.solids?.includes(i + level.n)) return {at: i, path};
    if (i + level.n >= level.n * (level.rows ?? level.n)) return {at: -1, path};
    path.push(i + level.n);
  }
}

function intent(level, i, direction) {
  const column = i % level.n;
  if (direction === 'left' || direction === 'right') {
    const offset = direction === 'right' ? 1 : -1;
    if (column + offset < 0 || column + offset >= level.n || level.solids?.includes(i + offset)) return [];
    return [i + offset];
  }
  if (!level.ladders?.includes(i)) return [];
  const stride = direction === 'up' ? -level.n : level.n;
  const path = [];
  for (let j = i + stride; level.ladders.includes(j) && !level.solids?.includes(j); j += stride) path.push(j);
  return path;
}

export function moveActor(level, state, i, direction) {
  if (!directions.includes(direction) || i < 0) return -2;
  const path = intent(level, i, direction);
  return path.length ? fall(level, state, path.at(-1)).at : -2;
}

export function reduce(level, state, action, onPhase) {
  if (state.failed || action?.type !== 'move' || !directions.includes(action.direction)) return state;
  const playerPath = intent(level, state.p, action.direction);
  if (!playerPath.length) return state;
  const recording = state.queue.length < level.delay;
  const queue = recording ? [...state.queue, action.direction] : state.queue;
  const replay = !recording && state.cursor < queue.length;
  const shadowPath = replay ? intent(level, state.shadow, queue[state.cursor]) : [];
  const next = {...state, queue, cursor: state.cursor + Number(replay), p: playerPath.at(-1), shadow: shadowPath.at(-1) ?? state.shadow};
  const active = queue.length === level.delay;
  const touches = (one, two) => {
    for (let i = 0; i < Math.max(one.length, two.length); i++) {
      const a = one[Math.min(i, one.length - 1)];
      const b = two[Math.min(i, two.length - 1)];
      if (a === b || (i > 0 && a === two[Math.min(i - 1, two.length - 1)] &&
          b === one[Math.min(i - 1, one.length - 1)])) return true;
    }
    return false;
  };
  if (!recording && touches([state.p, ...playerPath], [state.shadow, ...shadowPath])) return {...next, failed: true};
  if (active && next.p === next.shadow) return {...next, failed: true};

  onPhase?.({type:'step', state:{...next}});

  // Resolve both falls against the same plate occupancy. Landing on or stepping
  // off a controller can retract another floor, so settle until both stop.
  while (true) {
    const p = fall(level, next, next.p);
    const shadow = active ? fall(level, next, next.shadow) : {at: next.shadow, path: []};
    if (p.at < 0 || shadow.at < 0 || (active && touches(p.path, shadow.path))) {
      return {...next, p: p.at, shadow: shadow.at, failed: true};
    }
    if (p.at === next.p && shadow.at === next.shadow) return next;
    next.p = p.at;
    next.shadow = shadow.at;
    onPhase?.({type:'fall', state:{...next}});
  }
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
      n: 6, rows: 2, walls: [3, 4, 10, 11], ladders: [0, 6, 2, 8, 3, 9], delay: 5, exit: 5,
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
    [0, 18, '圣火之路'], [0, 51, '长梯'], [0, 303, '落层'],
    [1, 20, '按钮之后'], [1, 53, '错开一步'], [1, 304, '留在原地'],
    [2, 21, '黄色踏板'], [2, 58, '蓝色踏板'], [2, 1, '两条时间线']
  ]);
  const open = [0, 1, 2, 3, 7, 13, 19, 20];
  const ladder = {
    ...result[1], n: 6, rows: 4, walls: indices(24).filter(i => !open.includes(i)),
    ladders: [1, 7, 13, 19], delay: 4, exit: 3,
    buttons: [{i: 20, color: 'yellow'}], panels: [{cells: [3], color: 'yellow', activeWhen: 'unpressed'}],
    initial: {p: 19, shadow: 19, queue: [], cursor: 0, failed: false}
  };
  result[1] = {...ladder, par: solve(ladder, ladder.initial).length};
  const verticalRooms = [
    {
      n:6, rows:3, walls:[7,8,9,10,14,16], ladders:[0,6,12,5,11,17], delay:6, exit:17,
      buttons:[{i:2,color:'yellow'},{i:15,color:'blue'}],
      panels:[{cells:[3],color:'blue',activeWhen:'unpressed'},{cells:[4],color:'yellow',activeWhen:'pressed'}],
      initial:{p:12,shadow:12,queue:[],cursor:0,failed:false}
    },
    {
      n:6, rows:3, walls:[7,8,9,10], ladders:[0,6,12,5,11,17], delay:6, exit:5,
      buttons:[{i:16,color:'yellow'},{i:13,color:'blue'}],
      panels:[{cells:[1],color:'blue',activeWhen:'pressed'},{cells:[15],color:'yellow',activeWhen:'pressed'}],
      initial:{p:0,shadow:0,queue:[],cursor:0,failed:false}
    }
  ];
  for (const [index,room] of verticalRooms.entries()) {
    const level = {...result[index+7],...room,title:['三层回廊','交错落点'][index]};
    result[index+7] = {...level,par:solve(level,level.initial).length};
  }
  return result;
};
