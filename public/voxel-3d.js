import {bit, indices} from './games/common.js';
import {placements, projection} from './games/voxel.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const center = points => points.reduce((result, point) => result.map((value, i) => value + point[i] / points.length), [0, 0, 0]);

const winding = points => points.reduce((sum, [x, y], i) => {
  const [u, v] = points[(i + 1) % points.length];
  return sum + x * v - y * u;
}, 0);

function contains(points, [x, y]) {
  return points.every(([u, v], i) => {
    const [a, b] = points[(i + 1) % points.length];
    return (a - u) * (y - v) - (b - v) * (x - u) >= 0;
  });
}

function rawProjection(point, view) {
    const [x, y, z] = point;
    const dx = x - .5;
    const dy = y - .5;
    const dz = z - .5;
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);
    const rx = dx * cy - dy * sy;
    const ry = dx * sy + dy * cy;
    const depth = ry * cp + dz * sp;
    const perspective = clamp(5.5 / (5.5 - depth * .33), .78, 1.15);
  return [rx * perspective, (ry * sp - dz * cp) * perspective, depth];
}

const plinth = [[-1.7,-1.7,-.51],[1.78,-1.7,-.51],[1.78,1.78,-.51],[-1.7,1.78,-.51]];
const platePoint = (side, column, row, offset = 0) => side === 0
  ? [column - .5, -1.65 - offset, row - .5]
  : [-1.65 - offset, column - .5, row - .5];

function framingPoints(rows) {
  const points = [...plinth, ...plinth.map(([x,y,z]) => [x,y,z-.15])];
  for (const side of [0,1]) for (const c of [-.12,2.12]) for (const r of [-.12,rows+.12]) {
    points.push(platePoint(side,c,r));
  }
  for (const x of [-.43,1.43]) for (const y of [-.43,1.43]) for (const z of [-.43,rows-.57]) points.push([x,y,z]);
  return points;
}

export function fitCamera(width, height, view, rows) {
  const coords = framingPoints(rows).map(point => rawProjection(point, view));
  const xs = coords.map(([x]) => x), ys = coords.map(([,y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const margin = Math.min(width,height) * .07;
  const scale = Math.min((width-2*margin)/(maxX-minX), (height-2*margin)/(maxY-minY));
  return {scale, x:width/2-(minX+maxX)/2*scale, y:height/2-(minY+maxY)/2*scale};
}

export function projectedBounds(width, height, view, rows) {
  const frame = fitCamera(width,height,view,rows);
  return framingPoints(rows).map(point => {
    const [x,y] = rawProjection(point,view);
    return [frame.x+x*frame.scale,frame.y+y*frame.scale];
  });
}

class VoxelScene {
  constructor(root, {level, state, selected, view, hint}) {
    this.root = root;
    this.level = level;
    this.state = state;
    this.selected = selected;
    this.view = view;
    this.hint = hint;
    this.hits = [];
    root.innerHTML = '<canvas class="voxel-canvas" aria-label="可拖拽旋转的枘凿六合三维模型"></canvas><div class="voxel-3d-hits"></div>';
    this.canvas = root.querySelector('canvas');
    this.hitLayer = root.querySelector('.voxel-3d-hits');
    this.context = this.canvas.getContext?.('2d');
    if (!this.context) return;
    this.bind();
    this.resize();
  }

  resize() {
    const rect = this.root.getBoundingClientRect();
    this.width = Math.max(rect.width, 1);
    this.height = Math.max(rect.height, 1);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = this.width * ratio;
    this.canvas.height = this.height * ratio;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.render();
  }

  project(point) {
    const [x,y,depth] = rawProjection(point, this.view);
    const {scale, x: centerX, y: centerY} = this.frame;
    return [centerX + x * scale, centerY + y * scale, depth];
  }

  polygon(points, fill, stroke, width = 1.2, inset = false) {
    const context = this.context;
    context.beginPath();
    points.forEach((point, index) => {
      const [x, y] = this.project(point);
      if (index) context.lineTo(x, y);
      else context.moveTo(x, y);
    });
    context.closePath();
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.stroke();
    }
    if (inset) {
      const middle = center(points);
      const smaller = points.map(point => point.map((value, i) => middle[i] + (value - middle[i]) * .7));
      this.polygon(smaller, null, stroke, width * .75);
    }
  }

  cube(i, ghost = false) {
    const x = i % 2;
    const y = Math.floor(i / 2) % 2;
    const z = Math.floor(i / 4);
    const a = .43;
    const vertices = [
      [x-a,y-a,z-a], [x+a,y-a,z-a], [x+a,y+a,z-a], [x-a,y+a,z-a],
      [x-a,y-a,z+a], [x+a,y-a,z+a], [x+a,y+a,z+a], [x-a,y+a,z+a]
    ];
    const selected = this.selected === i;
    const fresh = this.view.lastPlacement?.i === i && performance.now() - this.view.lastPlacement.time < 420;
    const faces = [
      {ids: [4,5,6,7], color: ghost ? '#b9d3ca38' : selected ? '#b8a76b' : fresh ? '#829b92' : '#527e74'},
      {ids: [0,1,5,4], color: ghost ? '#a9c8c025' : '#254b47'},
      {ids: [1,2,6,5], color: ghost ? '#9dbcb724' : '#173c3c'},
      {ids: [2,3,7,6], color: ghost ? '#a9c8c025' : '#214640'},
      {ids: [3,0,4,7], color: ghost ? '#9dbcb724' : '#102f33'},
      {ids: [0,3,2,1], color: '#102a2c'}
    ];
    return faces.map(face => ({
      points: face.ids.map(id => vertices[id]),
      fill: face.color,
      stroke: selected ? '#ffe394' : ghost ? '#c5ddd4aa' : '#719b87',
      width: selected ? 2.4 : 1.15,
      inset: true,
      depth: center(face.ids.map(id => vertices[id]))[2]
    }));
  }

  plate(side) {
    const rows = this.level.count / 4;
    const output = [];
    const point = (column, row, offset) => platePoint(side,column,row,offset);
    const projected = projection(this.level, this.state)[side];
    const complete = projected === this.level.targets[side];
    output.push({points: [point(-.12,-.12), point(2.12,-.12), point(2.12,rows+.12), point(-.12,rows+.12)], fill: complete ? '#e5bd4526' : '#bc9b4308', stroke: complete ? '#fff0a5' : '#e5bd59', width: complete ? 3 : 2});
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < 2; column++) {
        const required = Boolean(this.level.targets[side] & bit(row * 2 + column));
        const matching = required && Boolean(projected & bit(row * 2 + column));
        const extra = !required && Boolean(projected & bit(row * 2 + column));
        output.push({
          points: [point(column+.06,row+.06), point(column+.94,row+.06), point(column+.94,row+.94), point(column+.06,row+.94)],
          fill: matching ? '#c5e5a069' : extra ? '#c6605b54' : required ? '#f4d36528' : '#4c726010',
          stroke: matching ? '#e0ffd1' : extra ? '#e88a80' : required ? '#ffe399' : '#7d955e', width: required ? 1.5 : .7
        });
      }
    }
    return output;
  }

  render() {
    if (!this.context) return;
    this.frame = fitCamera(this.width,this.height,this.view,this.level.count/4);
    const context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    const background = context.createRadialGradient(this.width*.5,this.height*.48,10,this.width*.5,this.height*.55,this.width*.52);
    background.addColorStop(0, '#244b452e');
    background.addColorStop(1, '#07131b00');
    context.fillStyle = background;
    context.fillRect(0,0,this.width,this.height);
    this.polygon(plinth.map(([x,y,z]) => [x,y,z-.15]), '#091d22', '#365853', 1.8);
    this.polygon(plinth, '#183730', '#779d75', 1.8, true);
    const items = [];
    for (let side = 0; side < 2; side++) {
      for (const item of this.plate(side)) items.push({...item, depth: this.project(center(item.points))[2]});
    }
    const available = this.selected === null || this.selected === undefined ? [] : placements(this.level, this.state, this.selected);
    if (this.hint?.type === 'cube' && !available.includes(this.hint.i)) available.push(this.hint.i);
    for (const i of indices(this.level.count)) {
      const filled = Boolean(this.state & bit(i));
      const ghost = available.includes(i);
      if (!filled && !ghost) continue;
      for (const item of this.cube(i, !filled)) {
        const screen = item.points.map(point => this.project(point).slice(0, 2));
        if (winding(screen) < .1) continue;
        items.push({...item, screen, ghost, i, depth: this.project(center(item.points))[2]});
      }
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) this.polygon(item.points, item.fill, item.stroke, item.width, item.inset);
    this.renderHits(items.filter(item => item.screen));
    if (this.view.lastPlacement && performance.now() - this.view.lastPlacement.time < 420 && !this.freshTimer) {
      this.freshTimer = setTimeout(() => {
        this.freshTimer = null;
        this.render();
      }, 430);
    }
    this.root.dataset.yaw = this.view.yaw.toFixed(3);
    this.root.dataset.pitch = this.view.pitch.toFixed(3);
  }

  renderHits(faces) {
    const accessible = new Set();
    const ordered = [...faces.filter(face => face.ghost), ...faces.filter(face => !face.ghost)];
    const polygons = ordered.map(({i, ghost, screen}, index) => {
      const center = screen.reduce(([x, y], [a, b]) => [x + a / screen.length, y + b / screen.length], [0, 0]);
      const samples = [center, ...screen.map(([x,y]) => [(x+center[0])/2,(y+center[1])/2])];
      const visible = samples.some(sample => !ordered.slice(index + 1).some(face => face.i !== i && contains(face.screen, sample)));
      const tabbable = visible && !accessible.has(i);
      if (tabbable) accessible.add(i);
      const points = screen.map(point => point.map(value => value.toFixed(2)).join(',')).join(' ');
      return `<polygon points="${points}" class="voxel-hit ${this.hint?.i === i ? 'marked' : ''}"
        data-${ghost ? 'cube' : 'base'}="${i}" data-visible="${visible}" role="button" tabindex="${tabbable ? 0 : -1}"
        aria-hidden="${!tabbable}" aria-pressed="${!ghost && this.selected === i}" aria-label="${ghost ? '搭建资源方块' : '选择基座方块'} ${i + 1}"/>`;
    });
    this.hitLayer.innerHTML = `<svg viewBox="0 0 ${this.width} ${this.height}" role="group" aria-label="方块可见面">${polygons.join('')}</svg>`;
  }

  destroy() {
    this.observer?.disconnect();
    clearTimeout(this.freshTimer);
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
  }

  bind() {
    this.root.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      this.drag = {id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false};
    });
    this.root.addEventListener('pointermove', event => {
      if (!this.drag || event.pointerId !== this.drag.id) return;
      const total = Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y);
      if (total > 5 && !this.drag.moved) {
        this.drag.moved = true;
        this.root.setPointerCapture(event.pointerId);
      }
      if (!this.drag.moved) return;
      this.view.yaw += (event.clientX - this.drag.lastX) * .009;
      this.view.pitch = clamp(this.view.pitch + (event.clientY - this.drag.lastY) * .005, .35, 1.12);
      this.drag.lastX = event.clientX;
      this.drag.lastY = event.clientY;
      if (!this.frameRequest) this.frameRequest = requestAnimationFrame(() => {
        this.frameRequest = null;
        this.render();
      });
      event.preventDefault();
    });
    const finish = event => {
      if (!this.drag || event.pointerId !== this.drag.id) return;
      if (this.drag.moved) {
        this.root.dataset.dragged = 'true';
        setTimeout(() => delete this.root.dataset.dragged, 0);
      }
      this.drag = null;
    };
    this.root.addEventListener('pointerup', finish);
    this.root.addEventListener('pointercancel', finish);
    this.root.addEventListener('lostpointercapture', finish);
    this.hitLayer.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"]')) {
        event.preventDefault();
        event.target.dispatchEvent(new MouseEvent('click', {bubbles: true}));
      }
    });
    if (globalThis.ResizeObserver) {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.root);
    }
  }
}

export function mountVoxel(root, options) {
  if (!root?.append || !options.view) return null;
  return new VoxelScene(root, options);
}
