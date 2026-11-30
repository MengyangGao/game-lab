import * as crateEngine from './games/crate.js';
import * as echo from './games/echo.js';
import * as voxel from './games/voxel.js';
import * as mosaic from './games/mosaic.js';
import {bit, indices, step} from './games/common.js';
import {atmosphere, block, crate, defs, entity, floorTiles, hit, isoPoint, person, position, sceneSvg, traveler} from './scene.js';

const arrows = {up: '↑', right: '→', down: '↓', left: '←', wait: '·'};
const directionNames = {up: '向上', right: '向右', down: '向下', left: '向左', wait: '等待'};
const directionClue = (_, action) => `尝试${action.direction === 'wait' ? '等待一步' : directionNames[action.direction] + '移动一格'}，观察自己与黑暗的位置变化。`;

function altar(prefix, lit) {
  return `<svg viewBox="-70 -135 140 145" aria-hidden="true">
    <ellipse cx="0" cy="0" rx="47" ry="14" fill="#030711" opacity=".7"/>
    <path d="M-44-7-28-31H28L44-7 28 3H-28Z" fill="url(#${prefix}-brass)" stroke="#d9bc7b"/>
    <path d="M-31-31-21-48H21L31-31 17-23H-17Z" fill="#554326" stroke="#c9a767"/>
    <path d="M-15-47Q-25-79 0-112 25-79 15-47 0-32-15-47Z" fill="${lit ? '#fff1a6' : '#d68b38'}" filter="url(#${prefix}-glow)"/>
    <path d="M-6-50Q-12-71 1-91 13-68 7-50Z" fill="#fffbd8"/>
    <path d="M-45-18-57-38M45-18 57-38" stroke="url(#${prefix}-brass)" stroke-width="7"/>
    <circle cy="-26" r="7" fill="#f4d384"/>
  </svg>`;
}

function walkBoard(level, state, preview, hint, hasEcho) {
  const prefix = hasEcho ? 'omen' : 'belobog';
  const tone = hasEcho ? 'gold' : 'snow';
  const rescueCages = hasEcho ? [] : crateEngine.openCages(level,state);
  const special = (hasEcho ? [level.exit,level.plate] : rescueCages.map(cage=>cage.i)).map(i => {
    const {x, y} = isoPoint(level.n, i);
    const plate = i === level.plate;
    const active = plate && state.shadow === i && state.queue?.length === level.delay;
    return `<g transform="translate(${x} ${y})" class="${plate ? `pressure-plate ${active ? 'active' : ''}` : 'exit-rune'}">
      <path d="M0-23 42 0 0 23-42 0Z" fill="${plate ? active ? '#b9974e' : '#544a37' : '#284e51'}" stroke="${active ? '#ffe5a0' : '#c3b47d'}" stroke-width="2"/>
      <path d="M0-13 24 0 0 13-24 0Z" fill="none" stroke="${active ? '#fff0b5' : '#9e9875'}" stroke-width="2"/>
      <circle r="5" fill="${active ? '#fff3ba' : '#c0af76'}"/>
    </g>`;
  }).join('');
  const walls = level.walls.map(i => block(level.n, i, prefix, 'wall', .83, hasEcho ? 65 : 50)).join('');
  const tokens = [
    ...(state.boxes ?? []).map(i => entity(level.n, i, 'crate-token', crate(prefix), '军械箱', 'data-token="crate-token"')),
    ...(hasEcho && state.queue.length >= level.delay ? [entity(level.n, state.shadow, 'echo-token', person(prefix, true), '黑暗中的自己', 'data-token="echo-token"')] : []),
    ...rescueCages.map(cage => entity(level.n,cage.i,'rescue-token',traveler(prefix,true),'等待救援的希莉儿')),
    ...(hasEcho ? [entity(level.n, level.exit, 'altar-token', altar(prefix, state.p === level.exit), '祭坛')] : []),
    entity(level.n, state.p, 'player-token', hasEcho ? person(prefix) : traveler(prefix), hasEcho ? '持火的自己' : '开拓者', 'data-token="player-token"')
  ].join('');
  const floorHits = preview ? '' : indices(level.n ** 2).filter(i => !level.walls.includes(i)).map(i =>
    hit(level.n, i, `data-floor="${i}"`, `第 ${Math.floor(i / level.n) + 1} 行第 ${i % level.n + 1} 列`, 'walk-hit')).join('');
  const playable = hasEcho ? echo.actions(level, state) : crateEngine.actions(level, state).filter(action => action.type === 'move');
  const buttons = (hasEcho ? echo.actions() : playable).map(({direction}) =>
    `<button type="button" class="quiet move-button ${hint?.direction === direction ? 'marked' : ''}" data-move="${direction}" aria-label="${directionNames[direction]}" ${state.failed ? 'disabled' : ''}><span>${arrows[direction]}</span><small>${direction === 'wait' ? '等待' : ''}</small></button>`).join('');
  const interaction = !hasEcho && crateEngine.actions(level, state).some(action => action.type === 'interact')
    ? '<button type="button" class="quiet interact-button" data-interact aria-label="解救希莉儿">解救</button>' : '';
  const recording = state.queue?.length < level.delay;
  const timeline = hasEcho ? `<div class="timeline"><div class="timeline-label"><span>${recording ? '黑暗记录' : state.cursor < level.delay ? '黑暗复现' : '黑暗停驻'}</span><strong>${recording ? level.delay - state.queue.length : Math.max(level.delay - state.cursor, 0)}</strong></div><ol>${indices(level.delay).map(i =>
    `<li class="${!recording && state.cursor === i ? 'current' : ''} ${!recording && state.cursor > i ? 'played' : ''}" aria-label="${directionNames[state.queue[i]] ?? '待记录'}">${arrows[state.queue[i]] ?? '·'}</li>`).join('')}</ol></div>` : '';
  const doorway = rescueCages.map(cage => {
    const opposite = {up:'down',down:'up',left:'right',right:'left'}[cage.opening];
    const approach = step(cage.i,level.n,opposite);
    if (approach < 0) return '';
    const from = isoPoint(level.n,approach), to = isoPoint(level.n,cage.i);
    return `<path d="M${from.x} ${from.y}L${to.x} ${to.y}" fill="none" stroke="#d6b777" stroke-width="2" stroke-dasharray="4 3" opacity=".8"/>`;
  }).join('');
  const barriers = rescueCages.map(({i,opening}) => {
    const {x,y} = isoPoint(level.n,i);
    const corners = [[0,-21],[39,0],[0,21],[-39,0]];
    const entrance = {down:0,left:1,up:2,right:3}[opening];
    const rails = corners.map(([a,b],index) => {
      if (index === entrance) return '';
      const [c,d] = corners[(index+1)%4];
      return `<path d="M${a} ${b}v-37L${c} ${d-37}v37M${a} ${b-21}L${c} ${d-21}" stroke="#b7a584" stroke-width="2.3" fill="none"/>`;
    }).join('');
    return `<g transform="translate(${x} ${y})" class="rescue-cage">${rails}</g>`;
  }).join('');
  const content = `${floorTiles(level.n,prefix)}${special}${doorway}${walls}${barriers}`;
  return `<div class="walk-scene"><div class="board scene-board walk-board ${hasEcho ? 'omen-board' : 'belobog-board'}" style="--n:${level.n}" ${preview ? 'aria-hidden="true"' : 'aria-label="机关移动区域"'}>${atmosphere(prefix, hasEcho ? '#d2a959' : '#8aa6c0')}${sceneSvg(prefix, tone, content)}${floorHits}${tokens}<span class="scene-caption">${hasEcho ? '翁法罗斯 · 命运回廊' : '雅利洛-Ⅵ · 边缘通路'}</span></div>${preview ? '' : `${timeline}<div class="direction-pad">${buttons}${interaction}</div>`}</div>`;
}

function scapegoatBoard(level, state, preview, hint) {
  const prefix = 'omen';
  const recording = state.queue.length < level.delay;
  const cells = indices(level.n * (level.rows ?? level.n)).map(i => {
    const panel = level.panels?.find(panel => panel.cells.includes(i));
    const button = level.buttons?.find(button => button.i === i);
    const active = echo.supported(level, state.plateState ?? state, i);
    const classes = `scapegoat-cell ${active ? 'platform' : 'gap'} ${level.solids?.includes(i) ? 'solid' : ''} ${level.ladders?.includes(i) ? 'ladder' : ''} ${level.thorns?.includes(i) ? 'thorns' : ''} ${panel ? `panel panel-${panel.color} ${active ? 'active' : ''}` : ''} ${button ? `button-${button.color} ${echo.pressed(level, state.plateState ?? state, button.color) ? 'active' : ''}` : ''} ${i === level.exit ? 'exit' : ''}`;
    return preview ? `<span class="${classes}"></span>` : `<button type="button" class="${classes}" data-floor="${i}" aria-label="第 ${Math.floor(i / level.n) + 1} 层第 ${i % level.n + 1} 个位置"></button>`;
  }).join('');
  const token = (kind, i, content, label) => i < 0 ? '' : `<span class="side-token ${kind}" data-token="${kind}" data-position="${i}" style="--row:${Math.floor(i / level.n)};--col:${i % level.n}" role="img" aria-label="${label}">${content}</span>`;
  const buttons = echo.actions().map(({direction}) => `<button type="button" class="quiet move-button ${hint?.direction === direction ? 'marked' : ''}" data-move="${direction}" aria-label="${directionNames[direction]}" ${state.failed ? 'disabled' : ''}><span>${arrows[direction]}</span><small>${{up: 'W', right: 'D', down: 'S', left: 'A'}[direction]}</small></button>`).join('');
  const timeline = `<div class="timeline"><div class="timeline-label"><span>${recording ? '命运的脚步' : state.cursor < level.delay ? '黑暗复现' : '黑暗停驻'}</span><strong>${recording ? level.delay - state.queue.length : Math.max(level.delay - state.cursor, 0)}</strong></div><ol>${indices(level.delay).map(i => `<li class="${!recording && state.cursor === i ? 'current' : ''} ${!recording && state.cursor > i ? 'played' : ''}" aria-label="${directionNames[state.queue[i]] ?? '待记录'}">${arrows[state.queue[i]] ?? '·'}</li>`).join('')}</ol></div>`;
  return `<div class="scapegoat-shell"><div class="board scapegoat-board" style="--n:${level.n};--rows:${level.rows ?? level.n}"><svg width="0" height="0" aria-hidden="true">${defs(prefix, 'gold')}</svg><div class="omen-moon"></div><i class="hanging-chain one"></i><i class="hanging-chain two"></i><div class="scapegoat-grid">${cells}${token('altar-token', level.exit, altar(prefix, state.p === level.exit), '祭坛')}${!recording ? token('echo-token', state.shadow, person(prefix, true), '黑暗中的自己') : ''}${token('player-token', state.p, person(prefix), '持火的自己')}</div>${preview ? '' : timeline}</div>${preview ? '' : `<div class="direction-pad">${buttons}</div>`}</div>`;
}

function targetPlate(level, side, className) {
  const rows = level.count / 4;
  const height = rows * 34 + 37;
  const cells = indices(rows * 2).map(i => {
    const required = Boolean(level.targets[side] & bit(i));
    return `<rect class="${required ? 'required' : ''}" x="${21 + (i % 2) * 30}" y="${18 + (rows - 1 - Math.floor(i / 2)) * 34}" width="27" height="30" rx="1"/>`;
  }).join('');
  return `<svg class="target-plate ${className}" viewBox="0 0 100 ${height}" aria-hidden="true"><path class="plate-frame" d="M8 4H92V${height - 6}H8ZM14 10H86V${height - 12}H14Z"/>${cells}<path class="plate-corner" d="M3 17V0H20M80 0H97V17M3 ${height - 17}V${height}H20M80 ${height}H97V${height - 17}"/></svg>`;
}

function isometric(level, state, view = 0, preview = false, hint = null, selected = null) {
  const hits = [];
  const available = preview || selected === null || selected === undefined ? [] : voxel.placements(level, state, selected);
  if (!preview && hint?.type === 'cube' && !available.includes(hint.i)) available.push(hint.i);
  const cubes = indices(level.count).map(i => {
    const x = i % 2;
    const y = Math.floor(i / 2) % 2;
    const [u, v] = [[x, y], [1 - y, x], [1 - x, 1 - y], [y, 1 - x]][view];
    return {i, x: u, y: v, z: Math.floor(i / 4)};
  }).sort((a, b) => (a.z - b.z) * 3 + a.x + a.y - b.x - b.y).map(({i, x, y, z}) => {
    const dx = 100 + (x - y) * 38;
    const dy = 145 + (x + y) * 20 - z * 42;
    const filled = Boolean(state & bit(i));
    const placeable = available.includes(i);
    if (!preview && filled) hits.push(`<button type="button" class="voxel-hit base-hit ${selected === i ? 'selected' : ''}" style="left:${dx / 2}%;top:${(dy + 1) / 185 * 100}%" data-base="${i}" aria-pressed="${selected === i}" aria-label="选择第 ${z + 1} 层基座方块"></button>`);
    if (!preview && placeable) hits.push(`<button type="button" class="voxel-hit ${hint?.i === i ? 'marked' : ''}" style="left:${dx / 2}%;top:${(dy + 1) / 185 * 100}%" data-cube="${i}" aria-pressed="false" aria-label="在第 ${z + 1} 层搭建资源块"></button>`);
    return `<g transform="translate(${dx} ${dy})" data-voxel="${i}" class="${filled ? 'occupied' : placeable ? 'empty target' : 'empty void'} ${selected === i ? 'selected' : ''}">
      <path class="cube-left" d="M-38 0 0 20 0 62-38 42Z"/>
      <path class="cube-right" d="M0 20 38 0 38 42 0 62Z"/>
      <path class="cube-top" d="M0-20 38 0 0 20-38 0Z"/>
      <path class="cube-inset" d="M0-11 26 2 0 14-26 2Z"/>
      <path class="cube-detail" d="M-29 8-9 19V43L-29 32ZM29 8 9 19V43L29 32Z"/>
      <path class="cube-rune" d="M0-6 11 1 0 7-11 1Z"/>
    </g>`;
  }).join('');
  return `<div class="voxel-stage">${preview ? '' : `${targetPlate(level, 0, 'target-left')}${targetPlate(level, 1, 'target-right')}`}<svg class="isometric" viewBox="0 20 200 185" aria-hidden="true">${defs('voxel-model', 'jade')}<ellipse cx="100" cy="175" rx="85" ry="20" fill="#55d8c7" opacity=".08" filter="url(#voxel-model-soft)"/>${cubes}</svg>${hits.join('')}</div>`;
}

function volume(level, state, preview, hint, selected, view = 0) {
  if (preview) return `<div class="voxel-preview">${isometric(level, state, 0, true)}</div>`;
  return `<div class="voxel-layout"><div class="voxel-inventory"><span>剩余可放置数量</span><strong>${voxel.remaining(level, state)}</strong></div><div class="voxel-model"><div class="voxel-stage voxel-3d-stage" data-hint-cube="${hint?.i ?? ''}" aria-label="拖动旋转三维场景"></div><button class="quiet camera-reset" data-command="camera">复位视角</button></div></div>`;
}

function puzzleEdge(x1, y1, x2, y2, nx, ny, sign) {
  if (!sign) return `L${x2} ${y2}`;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const point = (t, depth = 0) => `${x1 + dx * t + nx * depth} ${y1 + dy * t + ny * depth}`;
  return `L${point(.34)}C${point(.38, sign * 20)} ${point(.62, sign * 20)} ${point(.66)}L${x2} ${y2}`;
}

function jigsawPath(level, tile) {
  const row = Math.floor(tile / level.n);
  const column = tile % level.n;
  const horizontal = (r, c) => (r + c) % 2 ? 1 : -1;
  const vertical = (r, c) => (r * 2 + c) % 2 ? 1 : -1;
  return `M0 0${puzzleEdge(0, 0, 100, 0, 0, -1, row ? -horizontal(row - 1, column) : 0)}${puzzleEdge(100, 0, 100, 100, 1, 0, column < level.n - 1 ? vertical(row, column) : 0)}${puzzleEdge(100, 100, 0, 100, 0, 1, row < level.n - 1 ? horizontal(row, column) : 0)}${puzzleEdge(0, 100, 0, 0, -1, 0, column ? -vertical(row, column - 1) : 0)}Z`;
}

function jigsawArt(level, tile, turns = 0) {
  const id = `jigsaw-${level.art}-${tile}`;
  const path = jigsawPath(level, tile);
  return `<svg class="jigsaw-art" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${path}"/></clipPath></defs><g transform="rotate(${turns * 90} 50 50)"><g clip-path="url(#${id})"><image href="./assets/dream-jigsaw.svg" x="${-(tile % level.n) * 100}" y="${-Math.floor(tile / level.n) * 100}" width="${level.n * 100}" height="${level.n * 100}"/></g><path class="jigsaw-outline" d="${path}"/></g></svg>`;
}

function picture(level, state, preview, hint, selected) {
  const count = level.n ** 2;
  if (preview) return `<div class="dream-preview"><img src="./assets/dream-jigsaw.svg" alt=""/><i></i><b></b></div>`;
  const pieceAt = slot => {
    const tile = state.findIndex(value => Math.floor(value / 4) === slot);
    if (tile < 0) return '';
    return `<button type="button" class="jigsaw-piece ${selected === tile ? 'selected' : ''} ${hint?.tile === tile ? 'marked' : ''}" data-piece="${tile}" data-slot="${slot}" aria-pressed="${selected === tile}" aria-label="碎片 ${tile + 1}，点击旋转，拖到画框中拼合">${jigsawArt(level, tile, state[tile] % 4)}</button>`;
  };
  const board = indices(count).map(slot => `<div class="jigsaw-slot ${hint?.location === slot ? 'marked' : ''}" data-slot="${slot}"><span class="slot-shape"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${jigsawPath(level, slot)}"/></svg></span>${pieceAt(slot)}</div>`).join('');
  const tray = indices(count).map(index => {
    const slot = count + index;
    return `<div class="jigsaw-slot tray-slot ${hint?.location === slot ? 'marked' : ''}" data-slot="${slot}">${pieceAt(slot)}</div>`;
  }).join('');
  const hasPieces = state.some(value => Math.floor(value / 4) < count);
  return `<div class="jigsaw-shell"><div class="jigsaw-frame"><div class="board picture jigsaw-picture" style="--n:${level.n}">${board}</div></div><aside class="jigsaw-tray"><h3>拼图碎片</h3><div style="--n:2">${tray}</div><button type="button" class="collect-pieces" data-collect ${hasPieces ? '' : 'disabled'}>↩ 收回碎片</button><i></i></aside></div>`;
}

export const extraGames = {
  crate: {
    engine: crateEngine, title: '庸人的容器', english: 'VESSEL OF MEDIOCRITY', source: '崩坏：星穹铁道',
    location: '雅利洛-Ⅵ · 愚者之箱', tags: '推箱解谜', summary: '推开军械箱，打通前往受困者身边的道路。',
    objective: '推动挡路的军械箱，抵达希莉儿所在的位置。箱子只能推动，无法拉回。',
    rule: '使用方向键、滑动或点击相邻格移动。接近军械箱继续前进即可推动。从囚笼开口靠近希莉儿，再点击「解救」或按 F 键。',
    tip: '从受困者的位置反向寻找路线。推箱之前，先确认箱子后方有空位，自己也能绕到推动的一侧。',
    clue: directionClue,
    clear: '道路已经打通，受困者终于可以离开。',
    draw: (level, state, preview, hint) => walkBoard(level, state, preview, hint, false),
    movement: true
  },
  voxel: {
    engine: voxel, title: '枘凿六合·Remake', english: 'HEXANEXUS: REMAKE', source: '崩坏：星穹铁道',
    location: '仙舟「罗浮」 · 庙趣满堂', tags: '空间构筑', summary: '搭建资源块，补全枘凿六合的结构。',
    objective: '在装置上堆叠资源块，使之与两侧金色薄板上的图案对应。',
    rule: '点击基座方块，再点击其上方或相邻的虚影搭建资源块。右上角显示剩余可放置数量，放错时可撤销。两侧金色薄板显示目标投影。',
    tip: '先搭建最底层的虚影，再逐层向上。被遮挡的位置可以旋转视角后观察。',
    clue: (_, {i}) => `检查第 ${Math.floor(i / 4) + 1} 层描边的位置，选择合适的基座搭建资源块。`,
    clear: '虚实相合，枘凿六合构筑完成。',
    draw: volume
  },
  mosaic: {
    engine: mosaic, title: '筑梦拼图', english: 'DREAM JIGSAW', source: '崩坏：星穹铁道',
    location: '匹诺康尼 · 筑梦边境', tags: '图形拼合', summary: '移动散落的画片，让破碎的梦境重新完整。',
    objective: '从右侧碎片栏拖出拼图，在左侧画框中复原梦境。点击碎片可顺时针旋转。',
    rule: '拖动碎片到画框或与其他碎片交换位置，点击碎片旋转。所有碎片的位置和方向正确即完成。',
    tip: '先找月亮、穹顶和折纸鸟等辨识度高的部分，再沿建筑轮廓与金色线条向外拼合。',
    clue: (_, action) => action.type === 'turn' ? `点击第 ${action.tile + 1} 张碎片，旋转到正确方向。` : `将第 ${action.tile + 1} 张碎片拖到描边位置。`,
    clear: '碎片各归其位，梦境重新完整。',
    draw: picture
  },
  echo: {
    engine: echo, title: '黄金替罪羊', english: 'GOLDEN SCAPEGOAT', source: '崩坏：星穹铁道',
    location: '翁法罗斯 · 黄金替罪羊', tags: '轨迹复现', summary: '利用黑暗复现的脚步，点亮最后的祭坛。',
    objective: '利用远古晶石控制器改变道路，携带圣火抵达祭坛。与黑暗接触，或任何一方掉下平台都会失败。',
    rule: '最初的行动会被记录。记录归零后，黑暗按相同顺序复现脚步并停在终点。本体与黑暗都能触发远古晶石控制器。同色踏板会随之伸出或收回，黑暗可能改走另一条路线。',
    tip: '记录阶段就是在为黑暗铺路。先规划它最终停下的位置，再考虑自己如何避开轨迹并抵达祭坛。',
    clue: directionClue,
    clear: '祭坛已被点亮。正如巨石被推上山顶。',
    draw: (level, state, preview, hint) => scapegoatBoard(level, state, preview, hint),
    movement: true
  }
};
