import {bearing, isoPoint, VIEW_HEIGHT, VIEW_WIDTH} from './scene.js';
import {regionDepths} from './games/flood.js';
import {mirrorPositions, orientation} from './games/mirror.js';

export const beamTravelMs = 590;
export const beamImpactMs = 265;

const ease = 'cubic-bezier(.22,.76,.28,1)';

export function inferUndoAction(id, level, before, after) {
  if (id === 'crate' || id === 'echo') {
    if (before.rescued && !after.rescued) return {type: 'interact'};
    return {type: 'move'};
  }
  if (id === 'flood') {
    const i = [...before].findIndex((color, index) => color !== after[index]);
    return i < 0 ? null : {type: 'paint', i, color: Number(after[i])};
  }
  if (id === 'mirror') {
    const beforePositions = mirrorPositions(level, before);
    const afterPositions = mirrorPositions(level, after);
    const shifted = beforePositions.findIndex((position, i) => position !== afterPositions[i]);
    if (shifted >= 0) {
      const track = level.tracks.findIndex(track => track.mirror === shifted);
      return {type: 'shift', i: track};
    }
    const i = level.mirrors.findIndex((_, index) => ((before >> (index * 3)) & 7) !== ((after >> (index * 3)) & 7));
    if (i < 0) return null;
    const delta = (((after >> (i * 3)) & 7) - ((before >> (i * 3)) & 7) + 8) % 8;
    return {type: 'rotate', i, direction: delta === 1 ? 1 : -1};
  }
  if (id === 'mosaic') {
    const tile = before.findIndex((value, i) => value !== after[i]);
    if (tile < 0) return null;
    return Math.floor(before[tile] / 4) === Math.floor(after[tile] / 4)
      ? {type: 'turn', tile, direction: -1}
      : {type: 'place', tile, location: Math.floor(after[tile] / 4)};
  }
  if (id === 'relay') return {type: 'toggle'};
  return null;
}

export function playMotion(root, level, before, after, action) {
  const animate = (selector, frames, duration = 260, delay = 0) => root.querySelector(selector)?.animate(frames, {duration, delay, easing: ease, fill: 'backwards'});
  const slide = (selector, from, to, duration = 245, easing = ease) => {
    if (from === to) return;
    if (from < 0 || to < 0) {
      animate(selector, [{opacity: 0}, {opacity: 1}], 300);
      return;
    }
    const token = root.querySelector(selector);
    if (!token) return;
    const board = token.closest('.scene-board');
    if (board) {
      const start = isoPoint(level.n, from);
      const end = isoPoint(level.n, to);
      const rect = board.getBoundingClientRect();
      const x = (start.x - end.x) / VIEW_WIDTH * rect.width;
      const y = (start.y - end.y) / VIEW_HEIGHT * rect.height;
      token.animate([
        {transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`},
        {transform: 'translate(-50%, -50%)'}
      ], {duration, easing, fill:'backwards'});
      return;
    }
    const x = (from % level.n - to % level.n) * 100;
    const sideView = token.classList.contains('side-token');
    const y = (Math.floor(from / level.n) - Math.floor(to / level.n)) * (sideView ? 154 : 100);
    const frames = [{translate: `${x}% ${y}%`}];
    if (sideView && x && y) {
      frames.push({translate: y < 0 ? `0% ${y}%` : `${x}% 0%`, offset: y < 0 ? .43 : .57});
    }
    frames.push({translate: '0% 0%'});
    token.animate(frames, {duration:duration + (sideView && x && y ? 100 : 0), easing, fill:'backwards'});
  };
  switch (action.type) {
    case 'rotate': {
      const prior = bearing(level.n,orientation(before,action.i));
      const current = bearing(level.n,orientation(after,action.i));
      const delta = ((prior-current+270)%180)-90;
      animate(`[data-mirror-index="${action.i}"] .mirror-rotor`, [
        {rotate: `${delta}deg`, filter: 'brightness(1.5)'},
        {rotate: '0deg', filter: 'brightness(1)'}
      ], 280);
      animate('.beam-core', [{opacity: .25}, {opacity: 1}], 400, 130);
      break;
    }
    case 'shift': {
      const track = level.tracks[action.i];
      const beforePositions = mirrorPositions(level, before);
      const afterPositions = mirrorPositions(level, after);
      const start = isoPoint(level.n, beforePositions[track.mirror]);
      const end = isoPoint(level.n, afterPositions[track.mirror]);
      const board = root.querySelector('.scene-board');
      if (board) {
        const rect = board.getBoundingClientRect();
        const x = (start.x - end.x) / VIEW_WIDTH * rect.width;
        const y = (start.y - end.y) / VIEW_HEIGHT * rect.height;
        animate(`[data-mirror-index="${track.mirror}"]`, [{translate: `${x}px ${y}px`}, {translate: '0 0'}], 430);
      }
      animate('.beam-core', [{opacity: .2}, {opacity: 1}], 420, 180);
      break;
    }
    case 'fire': {
      const beam = root.querySelector('.beam-core');
      beam?.animate([{strokeDashoffset: '1'}, {strokeDashoffset: '0'}],
        {duration: beamTravelMs, easing: 'linear', fill: 'backwards'});
      animate('.beam-halo', [{opacity: 0}, {opacity: .25}], beamTravelMs);
      for (const target of root.querySelectorAll('[data-beam-hit]')) {
        const delay = beamTravelMs * Number(target.dataset.beamHit);
        const frames = action.success
          ? [{opacity:.3,scale:1,filter:'brightness(.7)'},{opacity:1,scale:1.12,filter:'brightness(2.4)',offset:.22},{opacity:0,scale:.8,filter:'brightness(1.6)'}]
          : [{opacity:.45,filter:'brightness(.75)'},{opacity:1,filter:'brightness(2)'},{opacity:1,filter:'none'}];
        target.querySelector('.lantern-shell')?.animate(frames,{duration:beamImpactMs,delay,fill:'both'});
        for (const fleck of target.querySelectorAll('.lantern-spark')) {
          fleck.animate([{opacity:0,transform:'translate(0, 0)'},{opacity:1,offset:.23},
            {opacity:0,transform:`translate(${fleck.dataset.x}px, ${fleck.dataset.y}px)`}],
          {duration:beamImpactMs,delay,fill:'both'});
        }
      }
      break;
    }
    case 'paint': {
      const tiles = root.querySelectorAll('.pigment .cell');
      const depths = regionDepths(level,before,action.i);
      after.split('').forEach((color, i) => {
        if (color === before[i]) return;
        const old = document.createElement('i');
        old.className = `paint-before c${before[i]}`;
        tiles[i].append(old);
        const delay = 45 * (depths.get(i) ?? 0);
        const animation = old.animate([
          {opacity: 1, clipPath: 'inset(0% round 5px)'},
          {opacity: .1, clipPath: 'inset(44% round 45%)'}
        ], {duration: 300, delay, fill: 'backwards', easing: ease});
        animation.onfinish = () => old.remove();
      });
      break;
    }
    case 'move': {
      const movementEase = action.phase === 'fall' ? 'cubic-bezier(.55,.05,.8,.4)' : ease;
      slide('[data-token="player-token"]', before.p, after.p, action.duration ?? 235, movementEase);
      if (after.shadow !== undefined) {
        slide('[data-token="echo-token"]', before.shadow, after.shadow, action.duration ?? 270, movementEase);
        if (before.queue.length < level.delay && after.queue.length === level.delay) {
          animate('[data-token="echo-token"]',[{opacity:0,scale:'.8'},{opacity:1,scale:'1'}],150);
        }
      }
      const pushed = before.boxes?.find(i => !after.boxes.includes(i));
      const moved = after.boxes?.find(i => !before.boxes.includes(i));
      if (pushed !== undefined) {
        slide(`[data-token="crate-token"][data-position="${moved}"]`, pushed, moved, action.duration ?? 235, movementEase);
        animate(`[data-token="crate-token"][data-position="${moved}"]`, [{filter: 'brightness(.82)'}, {filter: 'brightness(1)'}], action.duration ?? 235);
      }
      if (after.failed) animate('.walk-board, .scapegoat-board', [{filter: 'brightness(1.5) saturate(.4)'}, {filter: 'none'}], 450);
      break;
    }
    case 'interact':
      animate('.rescue-token', [{filter: 'brightness(1.8) drop-shadow(0 0 18px #ffe5a5)'}, {filter: 'brightness(1)'}], 520);
      break;
    case 'place':
      animate(`[data-piece="${action.tile}"]`, [{scale: '1.14', filter: 'brightness(1.35)'}, {scale: '1', filter: 'brightness(1)'}], 300);
      break;
    case 'turn': {
      const direction = action.direction ?? 1;
      animate(`[data-piece="${action.tile}"]`, [{transform: `rotate(${-direction * 90}deg) scale(.88)`}, {transform: 'rotate(0) scale(1)'}], 330);
      break;
    }
    case 'toggle':
      for (let i = 0; i < level.n ** 2; i++) {
        if ((before ^ after) & (1 << i)) animate(`[data-cell="${i}"]`, [{filter: 'brightness(.65)'}, {filter: 'none'}], 320);
      }
      break;
    case 'cube':
      animate(`[data-cube="${action.i}"]`, [{scale: '.8'}, {scale: '1'}], 230);
      animate(`.isometric [data-voxel="${action.i}"]`, [{opacity: .1, translate: '0 -15px'}, {opacity: 1, translate: '0 0'}], 340);
      break;
  }
}

export function connectGestures(root, {place, move, turn}) {
  let gesture;
  let compatibilityClick;

  function finish() {
    if (!gesture) return;
    gesture.piece?.classList.remove('drag-source');
    gesture.ghost?.remove();
    gesture = null;
  }

  root.addEventListener('pointerdown', event => {
    compatibilityClick = null;
    if (!event.isPrimary || event.button !== 0) return;
    const piece = event.target.closest('[data-piece]');
    const moveButton = event.target.closest('[data-move]:not(:disabled)');
    const emitter = event.target.closest('[data-command=fire]:not(:disabled)');
    const board = piece?.closest('.jigsaw-shell') ?? piece?.closest('.picture') ??
      event.target.closest('.workbench .walk-board, .workbench .scapegoat-board');
    if (!board && !moveButton && !emitter) return;
    gesture = {id: event.pointerId, x: event.clientX, y: event.clientY, board, piece, moveButton, emitter};
  });

  root.addEventListener('pointermove', event => {
    if (!gesture?.piece || event.pointerId !== gesture.id) return;
    if (!gesture.ghost) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 9) return;
      gesture.board.setPointerCapture(event.pointerId);
      const tile = gesture.piece;
      const rect = tile.getBoundingClientRect();
      const ghost = tile.cloneNode(true);
      ghost.removeAttribute('data-piece');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className = 'drag-ghost';
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      document.body.append(ghost);
      gesture.offsetX = gesture.x - rect.left;
      gesture.offsetY = gesture.y - rect.top;
      ghost.style.transform = 'none';
      tile.classList.add('drag-source');
      gesture.ghost = ghost;
    }
    gesture.ghost.style.left = `${event.clientX - gesture.offsetX}px`;
    gesture.ghost.style.top = `${event.clientY - gesture.offsetY}px`;
  });

  globalThis.addEventListener?.('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const {piece, ghost, board, x, y, moveButton, emitter} = gesture;
    finish();
    const target = document.elementFromPoint(event.clientX, event.clientY);
    if (emitter) {
      if (target?.closest('[data-command=fire]') === emitter &&
          Math.hypot(event.clientX-x,event.clientY-y) < 18) emitter.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      compatibilityClick = {hash:location.hash,until:Date.now()+180};
      return;
    }
    if (moveButton) {
      compatibilityClick = {hash: location.hash, until: Date.now() + 180};
      if (target?.closest('[data-move]') === moveButton && Math.hypot(event.clientX - x, event.clientY - y) < 18) {
        move(moveButton.dataset.move);
      }
      return;
    }
    if (piece) {
      compatibilityClick = {hash: location.hash, until: Date.now() + 180};
      if (!ghost) {
        if (target?.closest('[data-piece]') === piece && Math.hypot(event.clientX - x, event.clientY - y) < 9) {
          turn(Number(piece.dataset.piece));
        }
        return;
      }
      const destination = target?.closest('[data-slot]');
      if (destination && board.contains(destination)) {
        place(Number(piece.dataset.piece), Number(destination.dataset.slot));
      }
      return;
    }
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if (Math.hypot(dx, dy) > 27) {
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    } else {
      const floor = target?.closest('[data-floor]');
      if (floor && board.contains(floor)) move(Number(floor.dataset.floor));
    }
  });
  root.addEventListener('click', event => {
    const pending = compatibilityClick;
    compatibilityClick = null;
    if (!pending || pending.hash !== location.hash || Date.now() > pending.until || event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  globalThis.addEventListener?.('pointercancel', finish);
}
