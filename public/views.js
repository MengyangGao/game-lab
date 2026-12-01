import {extraGames} from './extra-views.js';
import * as mirror from './games/mirror.js';
import * as flood from './games/flood.js';
import * as relay from './games/switch.js';
import {bit, indices} from './games/common.js';
import {atmosphere, bearing, crystal, defs, floorTiles, isoPoint, isoUnit, position, sceneSvg, sourcePoint} from './scene.js';

const symbols = ['●', '◆', '▲', '■', '✦'];
const colorNames = ['蓝色', '红色', '黄色', '绿色', '粉色'];

function tiles(level, inner) {
  return indices(level.n * (level.rows ?? level.n)).map(inner).join('');
}

function opticalDevice(level, i, state, mirrorIndex, prefix) {
  const {x, y} = isoPoint(level.n, i);
  const angle = mirror.orientation(state, mirrorIndex);
  return `<g class="mirror-assembly" data-mirror-index="${mirrorIndex}" transform="translate(${x} ${y}) scale(.78)" filter="url(#${prefix}-shadow)">
    <ellipse cx="0" cy="4" rx="30" ry="13" fill="#071019" opacity=".6"/>
    <ellipse cx="0" cy="-1" rx="27" ry="13" fill="url(#${prefix}-metal)" stroke="#c2c7a766" stroke-width="2"/>
    <ellipse cx="0" cy="-5" rx="19" ry="8" fill="#142b32" stroke="#b6a87b" stroke-width="2"/>
    <path d="M-12-7-9-36M12-7 9-36" stroke="url(#${prefix}-brass)" stroke-width="5"/>
    <ellipse cx="0" cy="-40" rx="24" ry="13" fill="#183a35" stroke="#c3d7a1" stroke-width="2"/>
    <ellipse cx="0" cy="-42" rx="17" ry="9" fill="#74c99a" stroke="#e1ffc2" stroke-width="2"/>
    <g class="mirror-rotor" transform="rotate(${bearing(level.n,angle)} 0 -41)">
      <circle cx="0" cy="-41" r="13" fill="#1c4e43" stroke="#c9f5ba" stroke-width="2"/>
      <path d="M-4-41H28M20-47 28-41 20-35" fill="none" stroke="#e9ffc0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="0" cy="-41" r="4" fill="#c8ff9f" filter="url(#${prefix}-glow)"/>
    </g>
    <path d="M-23 0H23" stroke="#d1b87a" stroke-width="2"/>
  </g>`;
}

function optical(level, state, preview, hint, selected, _, firing = false) {
  const {path, lit, won, outgoing} = mirror.trace(level, state);
  const energized = preview || (firing && firing !== true);
  const prefix = 'optical';
  const unit = isoUnit(level.n);
  const point = ([r, c]) => sourcePoint(level.n, [r, c]);
  const projectedPath = path.map(point);
  const distance = [0];
  for (let i = 1; i < projectedPath.length; i++) {
    const previous = projectedPath[i - 1];
    const current = projectedPath[i];
    distance.push(distance[i - 1] + Math.hypot(current.x - previous.x, current.y - previous.y));
  }
  const points = projectedPath.map(({x,y}) => `${x},${y - 45}`).join(' ');
  const walls = level.walls.map(i => {
    const {x, y} = isoPoint(level.n, i);
    return `<g transform="translate(${x} ${y})"><path d="M-${unit * .8} 0 0 ${unit * .43} ${unit * .8} 0 0-${unit * .43}Z" fill="#111d25" stroke="#60716d"/><path d="M-22-8 0-22 22-8 0 5Z" fill="#2f4143" stroke="#9aab9144"/></g>`;
  }).join('');
  const positions = mirror.mirrorPositions(level, state);
  const activeOutput = !preview && !energized && outgoing.get(selected);
  const guide = activeOutput ? (() => {
    const i = positions[selected];
    const r = Math.floor(i/level.n), c = i%level.n;
    const from = point([r,c]);
    const to = point([r + activeOutput[0]*.57,c + activeOutput[1]*.57]);
    return `<path class="optical-output" d="M${from.x} ${from.y-45}L${to.x} ${to.y-45}" aria-hidden="true"/><circle class="optical-output-tip" cx="${to.x}" cy="${to.y-45}" r="3"/>`;
  })() : '';
  const mirrors = positions.map((i, index) => opticalDevice(level, i, state, index, prefix)).join('');
  const trackMarks = (level.tracks ?? []).map(track => {
    const points = track.cells.map(i => isoPoint(level.n,i));
    const rail = points.length > 1 ? `<path d="M${points.map(point => `${point.x} ${point.y}`).join('L')}" fill="none" stroke="#101b25" stroke-width="11"/><path d="M${points.map(point => `${point.x} ${point.y}`).join('L')}" fill="none" stroke="#a8b88a" stroke-width="2" stroke-dasharray="5 4"/>` : '';
    return rail + points.map(({x,y}) => `<path d="M${x - 18} ${y}L${x} ${y + 10}L${x + 18} ${y}L${x} ${y - 10}Z" fill="#c9b66c22" stroke="#d5c47d" stroke-width="1.5"/><path d="M${x - 7} ${y}H${x + 7}M${x + 3} ${y - 4}L${x + 7} ${y}L${x + 3} ${y + 4}" fill="none" stroke="#e3d397" stroke-width="1.5"/>`).join('');
  }).join('');
  const sensors = level.sensors.map(i => {
    const {x, y} = isoPoint(level.n, i);
    const active = energized && lit.has(i);
    const destroyed = firing === true && won && lit.has(i);
    const hit = path.findIndex(([r,c]) => r * level.n + c === i && c >= 0 && c < level.n);
    const sparks = active && !preview ? [[-35,-22],[-17,-35],[12,-31],[37,-9],[27,20],[-26,18]].map(([x,y]) =>
      `<circle class="lantern-spark" cx="0" cy="-43" r="2" fill="#d9ffba" opacity="0" data-x="${x}" data-y="${y}"/>`).join('') : '';
    return `<g class="wood-sensor lantern-sensor ${active ? 'lit' : ''} ${destroyed ? 'destroyed' : ''}" ${active && !destroyed ? `data-beam-hit="${(distance[hit] ?? 0)/Math.max(1,distance.at(-1))}"` : ''} transform="translate(${x} ${y})">
      ${active ? `<ellipse cx="0" cy="-42" rx="58" ry="58" fill="url(#${prefix}-light)"/>` : ''}
      ${sparks}<g class="lantern-shell">
      <ellipse cx="0" cy="1" rx="19" ry="7" fill="#050d12" opacity=".65"/>
      <path d="M-9-69Q0-82 9-69" fill="none" stroke="url(#${prefix}-brass)" stroke-width="3"/>
      <path d="M-17-61H17L21-28 13-16H-13L-21-28Z" fill="${active ? '#8ed9a7' : '#294c45'}" stroke="${active ? '#e2ffc5' : '#83a88d'}" stroke-width="2"/>
      <path d="M-19-59H19M-20-30H20M-13-16H13" stroke="url(#${prefix}-brass)" stroke-width="4"/>
      <path d="M-8-58-10-31M0-59V-29M8-58 10-31" stroke="${active ? '#e9ffd5' : '#547c68'}" stroke-width="2"/>
      <path d="M0-15V-3M-5-5 0 1 5-5" stroke="#c5a66b" stroke-width="2"/>
    </g></g>`;
  }).join('');
  const target = Number.isInteger(level.target) ? (() => {
    const targetPoint = isoPoint(level.n, level.target);
    return `<g class="optical-target ${won ? 'lit' : ''}" transform="translate(${targetPoint.x} ${targetPoint.y})">
      <ellipse cx="0" cy="-36" rx="62" ry="62" fill="url(#${prefix}-light)" opacity="${won ? 1 : .22}"/>
      <path d="M-26 0-18-17H18L26 0 14 8H-14Z" fill="url(#${prefix}-brass)" stroke="#dbc994"/>
      <path d="M0-92 18-58 0-25-18-58Z" fill="${won ? '#a4f3c9' : '#28534f'}" stroke="${won ? '#e4ffe2' : '#79a393'}" stroke-width="2"/>
      <path d="M0-92V-25L-18-58Z" fill="#e6fff0" opacity=".34"/>
      <circle cx="0" cy="-55" r="5" fill="${won ? '#f4ffe4' : '#77a49a'}" filter="url(#${prefix}-glow)"/>
    </g>`;
  })() : '';
  const emitterPoint = sourcePoint(level.n, level.source);
  const emitter = `<g class="emitter-control" data-command="fire" role="button" tabindex="0" aria-label="激发器" transform="translate(${emitterPoint.x} ${emitterPoint.y})"><ellipse cy="-42" rx="58" ry="58" fill="url(#${prefix}-light)"/><path d="M-27 0-20-22H20L27 0" fill="url(#${prefix}-brass)"/><path d="M0-99 20-66 0-27-20-66Z" fill="#5cb9a6" stroke="#c3ffe7" stroke-width="2"/><path d="M0-99V-27L-20-66Z" fill="#e3fff0" opacity=".4"/><circle cy="-59" r="6" fill="#f1ffe4" filter="url(#${prefix}-glow)"/></g>`;
  const scene = `${floorTiles(level.n, prefix)}${trackMarks}${energized ? `<g class="beam fired"><polyline class="beam-halo" points="${points}"/><polyline class="beam-core" pathLength="1" points="${points}"/></g>` : ''}${walls}${sensors}${target}${emitter}${mirrors}${guide}`;
  const highlighted = hint?.type === 'shift' ? level.tracks?.[hint.i]?.mirror : hint?.i;
  const active = highlighted ?? selected;
  const buttons = preview ? '' : positions.map((i, index) => {
    const point = isoPoint(level.n, i);
    return `<button type="button" class="scene-hit optical-hit ${active === index ? 'selected' : ''}" style="${position(point)}" data-cell="${i}" data-mirror="${index}" aria-pressed="${active === index}" aria-label="选择第 ${index + 1} 个承接器"></button>`;
  }).join('');
  const selectors = preview ? '' : `<div class="optical-select" aria-label="承接器列表">${positions.map((_, index) =>
    `<button class="quiet ${highlighted === index ? 'marked' : ''}" type="button" data-pick-mirror="${index}" aria-label="承接器 ${index + 1}" aria-pressed="${active === index}">${index + 1}</button>`).join('')}<button type="button" class="primary" data-command="fire">激发</button></div>`;
  const track = level.tracks?.findIndex(item => item.mirror === active) ?? -1;
  const tools = preview || !Number.isInteger(active) ? '' : `<div class="optical-actions" aria-label="承接器操作">
    ${[-1,1].map(direction => `<button type="button" class="quiet ${hint?.type === 'rotate' && direction === hint.direction ? 'marked' : ''}" data-rotate="${active}" data-direction="${direction}">${direction < 0 ? '逆时针' : '顺时针'} 45°</button>`).join('')}
    ${track >= 0 ? `<button type="button" class="quiet ${hint?.type === 'shift' ? 'marked' : ''}" data-shift="${track}">移动承接器</button>` : ''}
  </div>`;
  return `<div class="optical-assembly"><div class="board scene-board optical" style="--n:${level.n}">${atmosphere(prefix)}${sceneSvg(prefix, 'jade', scene)}${buttons}<span class="scene-caption">工造司 · 匣里流光</span><span class="scene-legend"><i></i>激发器<b></b>承接器</span></div>${selectors}${tools}</div>`;
}

function pigment(level, state, preview, hint, selected) {
  const region = Number.isInteger(hint?.i) ? flood.regionAt(level, state, hint.i) : new Set();
  const marks = tiles(level, i => {
    const color = Number(state[i]);
    const name = `第 ${Math.floor(i / level.n) + 1} 行第 ${i % level.n + 1} 列，${colorNames[color]}，点击染色`;
    const highlighted = region.has(i);
    if (state[i] === 'x') return '<span class="cell pigment-blocked" aria-hidden="true"></span>';
    return `<button type="button" class="cell pigment-color c${color} ${highlighted ? 'filled marked' : ''}" data-cell="${i}" aria-label="${name}"><span>${symbols[color]}</span></button>`;
  });
  const palette = indices(level.colors).map(color =>
    `<button type="button" class="swatch c${color} ${hint?.color === color ? 'marked' : ''}" data-color="${color}" aria-label="选择${colorNames[color]}颜料" aria-pressed="${selected === color}"><i></i><span>${symbols[color]}</span><small>${colorNames[color]}</small></button>`).join('');
  return `<div class="pigment-shell"><div class="board pigment" style="--n:${level.n};--rows:${level.rows ?? level.n};--ratio:${level.n / (level.rows ?? level.n)}">${marks}<i class="frame-corner tl"></i><i class="frame-corner tr"></i><i class="frame-corner bl"></i><i class="frame-corner br"></i></div>${preview ? '' : `<div class="paint-tools"><span class="paint-instruction">选择颜料</span><div class="palette" aria-label="颜料列表">${palette}</div><div class="paint-target">目标色彩 <span class="paint-chip c${level.target}">${colorNames[level.target]}</span></div></div>`}</div>`;
}

function switches(level, state, preview, hint) {
  return `<div class="board switches" style="--n:${level.n}">${tiles(level, i => {
    const on = Boolean(state & bit(i));
    const body = `<span class="switch-core"><i></i><b></b></span>`;
    return `<button type="button" class="cell ${on ? 'on' : ''} ${hint?.i === i ? 'marked' : ''}" data-cell="${i}" aria-label="第 ${Math.floor(i / level.n) + 1} 行第 ${i % level.n + 1} 列机关，${on ? '亮' : '灭'}">${body}</button>`;
  })}</div>`;
}

export const games = {
  mirror: {
    engine: mirror, title: '匣里流光', english: 'LUMINFLUX PYXIS', source: '崩坏：星穹铁道',
    location: '仙舟「罗浮」 · 工造司', tags: '光路解谜', summary: '转动或移动承接器，让激发器的光线击破所有灯笼。',
    objective: '转动或移动承接器改变光路，击破所有灯笼。',
    rule: '先选择承接器，再逆时针或顺时针旋转 45°；带轨道的承接器可以移动。调整后点击激发器或「激发」，同时击破所有灯笼即可完成。',
    tip: '从激发器出发逐段观察光路。先调整激发器前方的承接器。校准后按「激发」，观察光束是否击中所有灯笼。',
    clue: (level, action) => {
      if (action.type === 'shift') return `移动描边的承接器，让光路经过它原本无法到达的位置。`;
      const i = mirror.mirrorPositions(level, level.initial)[action.i];
      return `观察第 ${Math.floor(i / level.n) + 1} 行第 ${i % level.n + 1} 列的承接器，旋转后光线会改变方向。`;
    },
    clear: '所有灯笼已经击破，匣中机关重新运转。',
    action: i => ({type: 'rotate', i, direction: 1}), draw: optical
  },
  flood: {
    engine: flood, title: '溢彩画', english: 'OVERFLOWING PALETTE', source: '鸣潮',
    location: '阿维纽林 · 溢彩画', tags: '色彩扩散', summary: '清除杂乱色块，将画中色彩归还给大地。',
    objective: level => `在限定步数内，将画中所有色块染为${colorNames[level.target]}。`,
    rule: '先点击右侧列表选色，再点击左侧画框涂色。被涂色的格子会向四周相连的同色格子扩散。',
    tip: '利用扩散一次合并多个相邻区域。不要急于染成目标色，先减少画面中的色块种类。',
    clue: (_, action) => `选择${colorNames[action.color]}，再点击描边画格，让颜色向相连的同色区域扩散。`,
    clear: '杂乱色块已清除，色彩重新流淌。',
    draw: pigment
  },
  ...extraGames,
  relay: {
    engine: relay, title: '熄灯', english: 'LIGHTS OUT', source: '番外 · 经典逻辑',
    location: '机关档案 · 联动矩阵', tags: '联动逻辑', summary: '每次触发都会联动四邻，让整座矩阵沉寂。',
    objective: '点击机关会同时翻转自身与上下左右四邻。让所有机关熄灭即可过关。',
    rule: '每次点击会翻转自身及上下左右相邻的机关。同一位置点击两次，效果会相互抵消。',
    tip: '从角落开始观察。一个机关的最后状态，只与它和四邻被触发的次数有关。',
    clue: () => '观察描边机关及其上下左右四邻，预演这些位置同时翻转后的状态。',
    clear: '最后一盏灯已经熄灭，矩阵恢复寂静。',
    action: i => ({type: 'toggle', i}), draw: switches
  }
};

export {colorNames};
