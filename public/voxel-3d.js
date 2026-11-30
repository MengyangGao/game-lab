import {bit, indices} from './games/common.js';
import {placements, projection} from './games/voxel.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const center = points => points.reduce((result, point) => result.map((value, i) => value + point[i] / points.length), [0, 0, 0]);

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
    this.width = Math.max(rect.width, 280);
    this.height = Math.max(rect.height, 260);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = this.width * ratio;
    this.canvas.height = this.height * ratio;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.render();
  }

  project(point) {
    const [x, y, z] = point;
    const dx = x - .5;
    const dy = y - .5;
    const dz = z - .5;
    const cy = Math.cos(this.view.yaw);
    const sy = Math.sin(this.view.yaw);
    const cp = Math.cos(this.view.pitch);
    const sp = Math.sin(this.view.pitch);
    const rx = dx * cy - dy * sy;
    const ry = dx * sy + dy * cy;
    const depth = ry * cp + dz * sp;
    const perspective = clamp(5.5 / (5.5 + depth * .4), .78, 1.15);
    const scale = Math.min(this.width, this.height) / 4.25;
    return [this.width / 2 + rx * scale * perspective, this.height * .59 + (ry * sp - dz * cp) * scale * perspective, depth];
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
    const point = (column, row, offset = 0) => side === 0
      ? [-2.1 - offset, .5 + column * 1.35, -.45 + row * 1.02]
      : [-.55 + column * 1.35, -2.1 - offset, -.45 + row * 1.02];
    const complete = projection(this.level, this.state)[side] === this.level.targets[side];
    output.push({points: [point(0,0), point(2.7,0), point(2.7,rows), point(0,rows)], fill: complete ? '#e5bd4526' : '#bc9b4308', stroke: complete ? '#fff0a5' : '#e5bd59', width: complete ? 3 : 2});
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < 2; column++) {
        const required = Boolean(this.level.targets[side] & bit(row * 2 + column));
        output.push({
          points: [point(column+.08,row+.08,.005), point(column+1.27,row+.08,.005), point(column+1.27,row+.94,.005), point(column+.08,row+.94,.005)],
          fill: required ? '#f4d36528' : '#4c726010', stroke: required ? '#ffe399' : '#7d955e', width: required ? 1.5 : .7
        });
      }
    }
    return output;
  }

  render() {
    if (!this.context) return;
    const context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    const background = context.createRadialGradient(this.width*.5,this.height*.48,10,this.width*.5,this.height*.55,this.width*.52);
    background.addColorStop(0, '#244b452e');
    background.addColorStop(1, '#07131b00');
    context.fillStyle = background;
    context.fillRect(0,0,this.width,this.height);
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
      for (const item of this.cube(i, !filled)) items.push({...item, ghost, i, depth: this.project(center(item.points))[2]});
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const item of items) this.polygon(item.points, item.fill, item.stroke, item.width, item.inset);
    this.renderHits(available);
    if (this.view.lastPlacement && performance.now() - this.view.lastPlacement.time < 420 && !this.freshTimer) {
      this.freshTimer = setTimeout(() => {
        this.freshTimer = null;
        this.render();
      }, 430);
    }
    this.root.dataset.yaw = this.view.yaw.toFixed(3);
    this.root.dataset.pitch = this.view.pitch.toFixed(3);
  }

  renderHits(available) {
    const buttons = [];
    for (const i of indices(this.level.count)) {
      const filled = Boolean(this.state & bit(i));
      if (!filled && !available.includes(i)) continue;
      const point = [i % 2, Math.floor(i / 2) % 2, Math.floor(i / 4) + .5];
      const [x, y, depth] = this.project(point);
      buttons.push(`<button type="button" class="voxel-hit ${this.selected === i ? 'selected' : ''} ${this.hint?.i === i ? 'marked' : ''}" style="left:${x/this.width*100}%;top:${y/this.height*100}%;z-index:${Math.round(100-depth*10)}" data-${filled ? 'base' : 'cube'}="${i}" aria-pressed="${filled && this.selected === i}" aria-label="${filled ? '选择' : '搭建'}第 ${Math.floor(i/4)+1} 层${filled ? '基座' : '资源'}方块"></button>`);
    }
    this.hitLayer.innerHTML = buttons.join('');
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
      this.render();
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
