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

function vertices(x, y, z, hx, hy, hz) {
  return [
    [x-hx,y-hy,z-hz], [x+hx,y-hy,z-hz], [x+hx,y+hy,z-hz], [x-hx,y+hy,z-hz],
    [x-hx,y-hy,z+hz], [x+hx,y-hy,z+hz], [x+hx,y+hy,z+hz], [x-hx,y+hy,z+hz]
  ];
}

const faceIds = [[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[0,3,2,1]];
const palettes = {
  base: {top:['#628c80','#284d47'], left:['#315f55','#142f2f'], right:['#234b45','#0b2427'], dark:['#183b38','#081c22']},
  resource: {top:['#9db4b2','#536f74'], left:['#647f82','#2a474f'], right:['#45646b','#18343e'], dark:['#2a4650','#102933']},
  selected: {top:['#d4bd70','#6b704b'], left:['#8c814b','#343c30'], right:['#5c613d','#202e29'], dark:['#3e4d37','#152923']},
  ghost: {top:['#e7cb7538','#a9893420'], left:['#d8b45c28','#80622616'], right:['#b9994924','#5c451b16'], dark:['#8c6c2c20','#3c2d1510']},
  required: {top:['#e3e8dc','#879b91'], left:['#a7b9ac','#536c61'], right:['#748e81','#344f48'], dark:['#506c62','#233f3a']},
  matching: {top:['#9dd6a0','#3e8064'], left:['#5a9e7b','#215443'], right:['#39765e','#123c34'], dark:['#275c48','#0d302a']},
  extra: {top:['#dc9680','#8c4e44'], left:['#a86555','#522f2d'], right:['#78413b','#341f24'], dark:['#542d2b','#25171c']},
  empty: {top:['#355f52','#173d36'], left:['#274b42','#102f2c'], right:['#1b3d37','#092625'], dark:['#16352f','#081e20']},
  complete: {top:['#ffe38a','#b58a32'], left:['#d9ae4c','#76551f'], right:['#a6792e','#493517'], dark:['#72511f','#302313']}
};

function blockFaces(points, palette, stroke, inset = 'panel') {
  return faceIds.map((ids,index) => ({
    points:ids.map(i=>points[i]),
    colors:palette[index === 0 ? 'top' : index < 3 ? 'left' : index < 5 ? 'right' : 'dark'],
    stroke,
    width:1.05,
    inset
  }));
}

class VoxelScene {
  constructor(root, {level, state, selected, view, hint, motion = true}) {
    this.root = root;
    this.motion = motion;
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

  gradient(points, colors) {
    const screen = points.map(point => this.project(point));
    const xs = screen.map(([x])=>x), ys = screen.map(([,y])=>y);
    const gradient = this.context.createLinearGradient(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys));
    gradient.addColorStop(0,colors[0]);
    gradient.addColorStop(1,colors[1]);
    return gradient;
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
      context.fillStyle = typeof fill === 'function' ? fill() : fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.stroke();
    }
    if (inset) {
      const middle = center(points);
      const smaller = points.map(point => point.map((value, i) => middle[i] + (value - middle[i]) * .72));
      this.polygon(smaller, inset === 'panel' ? '#06191db8' : null, stroke, width * .72);
      if (inset === 'panel') {
        const inner = points.map(point => point.map((value, i) => middle[i] + (value - middle[i]) * .8));
        this.polygon(inner, null, '#b4d4c52c', .65);
      }
    }
  }

  polyline(points, stroke, width = 1) {
    const context = this.context;
    context.beginPath();
    points.forEach((point,index) => {
      const [x,y] = this.project(point);
      if (index) context.lineTo(x,y);
      else context.moveTo(x,y);
    });
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.stroke();
  }

  cube(i, ghost = false) {
    const x = i % 2;
    const y = Math.floor(i / 2) % 2;
    const z = Math.floor(i / 4);
    const fresh = this.view.lastPlacement?.i === i && performance.now() - this.view.lastPlacement.time < 480;
    const a = .43;
    const resource = !(this.level.initial & bit(i));
    const palette = ghost ? palettes.ghost : this.selected === i ? palettes.selected : resource ? palettes.resource : palettes.base;
    const stroke = this.hint?.i === i ? '#fff0a5' : this.selected === i ? '#ffe394' : ghost ? '#e8c76e' : resource ? '#b1ceca' : '#72a393';
    return blockFaces(vertices(x,y,z,a,a,a),palette,stroke).map(face => ({...face,ghost,i,fresh}));
  }

  plate(side) {
    const rows = this.level.count / 4;
    const output = [];
    const projected = projection(this.level, this.state)[side];
    const complete = projected === this.level.targets[side];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < 2; column++) {
        const required = Boolean(this.level.targets[side] & bit(row * 2 + column));
        const matching = required && Boolean(projected & bit(row * 2 + column));
        const extra = !required && Boolean(projected & bit(row * 2 + column));
        const palette = complete ? palettes.complete : matching ? palettes.matching : extra ? palettes.extra : required ? palettes.required : palettes.empty;
        const stroke = complete ? '#ffe49a' : matching ? '#c9f2c1' : extra ? '#ef9b88' : required ? '#e6eee2' : '#58796a';
        const [x,y,z] = platePoint(side,column,row);
        const points = side === 0 ? vertices(x,y,z,.4,.09,.4) : vertices(x,y,z,.09,.4,.4);
        output.push(...blockFaces(points,palette,stroke));
      }
    }
    return output;
  }

  drawFloor() {
    for (let x = -4; x < 5; x++) for (let y = -4; y < 5; y++) {
      const shade = (x+y)%2 ? '#49635a80' : '#3b554e88';
      this.polygon([[x,y,-.58],[x+1,y,-.58],[x+1,y+1,-.58],[x,y+1,-.58]],shade,'#a7b8a538',.8);
      if ((x*7+y*11)%3 === 0) this.polyline([[x+.08,y+.18,-.575],[x+.38,y+.31,-.575],[x+.55,y+.62,-.575],[x+.86,y+.79,-.575]],'#142b2966',1.1);
      if ((x*5-y*3)%4 === 0) this.polyline([[x+.42,y+.06,-.574],[x+.48,y+.35,-.574],[x+.31,y+.53,-.574]],'#79908338',.8);
    }
    const [x,y] = this.project([.5,.5,-.57]);
    const context = this.context;
    context.save();
    context.filter = 'blur(10px)';
    context.fillStyle = '#010b0c80';
    context.beginPath();
    context.ellipse(x,y,this.frame.scale*1.25,this.frame.scale*.38,0,0,Math.PI*2);
    context.fill();
    context.restore();
  }

  drawLinks(available) {
    if (this.selected === null || this.selected === undefined) return;
    const from = [this.selected%2,Math.floor(this.selected/2)%2,Math.floor(this.selected/4)];
    const context = this.context;
    context.save();
    context.strokeStyle = '#e6c467aa';
    context.lineWidth = 1.5;
    context.setLineDash([4,3]);
    for (const i of available) {
      const to = [i%2,Math.floor(i/2)%2,Math.floor(i/4)];
      const a = this.project(from), b = this.project(to);
      context.beginPath();
      context.moveTo(a[0],a[1]);
      context.lineTo(b[0],b[1]);
      context.stroke();
    }
    context.restore();
  }

  drawGhostIcons(available) {
    const context = this.context;
    context.save();
    for (const i of available) {
      const [x,y] = this.project([i%2,Math.floor(i/2)%2,Math.floor(i/4)]);
      context.fillStyle = '#f2b75a';
      context.strokeStyle = '#fff0b3';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x,y-6);
      context.lineTo(x+6,y);
      context.lineTo(x,y+6);
      context.lineTo(x-6,y);
      context.closePath();
      context.fill();
      context.stroke();
    }
    context.restore();
  }

  drawPlacementParticles() {
    const placement = this.view.lastPlacement;
    if (!placement) return;
    const elapsed = performance.now() - placement.time;
    if (elapsed >= 480) return;
    const t = elapsed / 480;
    const [x,y] = this.project([placement.i%2,Math.floor(placement.i/2)%2,Math.floor(placement.i/4)]);
    const context = this.context;
    context.save();
    context.fillStyle = `rgba(255,220,135,${1-t})`;
    for (let k = 0; k < 14; k++) {
      const angle = k * 2.39996;
      const radius = 8 + t * (28 + k%4*5);
      context.beginPath();
      context.arc(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius-t*18,1.2+(k%3)*.45,0,Math.PI*2);
      context.fill();
    }
    context.restore();
  }

  drawCompletion() {
    if (!this.view.completedAt) return false;
    const elapsed = performance.now() - this.view.completedAt;
    if (elapsed >= 1050) return false;
    const t = elapsed / 1050;
    const rows = this.level.count / 4;
    const min = [-.62,-.62,-.62], max = [1.62,1.62,rows-.38];
    const corners = [
      [min[0],min[1],min[2]],[max[0],min[1],min[2]],[max[0],max[1],min[2]],[min[0],max[1],min[2]],
      [min[0],min[1],max[2]],[max[0],min[1],max[2]],[max[0],max[1],max[2]],[min[0],max[1],max[2]]
    ];
    const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
    const context = this.context;
    context.save();
    context.globalAlpha = Math.sin(Math.min(1,t*1.4)*Math.PI) * .9;
    context.strokeStyle = '#ffe08a';
    context.shadowColor = '#ffc54d';
    context.shadowBlur = 16;
    context.lineWidth = 2.2;
    for (const [a,b] of edges) this.polyline([corners[a],corners[b]],'#ffe08a',2.2);
    context.shadowBlur = 0;
    context.fillStyle = '#ffe7a4';
    const [x,y] = this.project([.5,.5,(rows-1)/2]);
    for (let k = 0; k < 22; k++) {
      const angle = k * 2.39996;
      const radius = 12 + t * (35 + k%5*8);
      context.beginPath();
      context.arc(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius-t*24,1.3+(k%3)*.5,0,Math.PI*2);
      context.fill();
    }
    context.restore();
    return true;
  }

  requestRender() {
    if (!this.frameRequest) this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = null;
      this.render();
    });
  }

  render() {
    if (!this.context) return;
    this.frame = fitCamera(this.width,this.height,this.view,this.level.count/4);
    const context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    const background = context.createLinearGradient(0,0,0,this.height);
    background.addColorStop(0, '#172d30');
    background.addColorStop(.58, '#314944');
    background.addColorStop(1, '#172a2b');
    context.fillStyle = background;
    context.fillRect(0,0,this.width,this.height);
    this.drawFloor();
    const items = [];
    for (let side = 0; side < 2; side++) {
      for (const item of this.plate(side)) items.push({...item,depth:this.project(center(item.points))[2]});
    }
    const available = this.selected === null || this.selected === undefined ? [] : placements(this.level, this.state, this.selected);
    if (this.hint?.type === 'cube' && !available.includes(this.hint.i)) available.push(this.hint.i);
    this.drawLinks(available);
    let fresh = false;
    for (const i of indices(this.level.count)) {
      const filled = Boolean(this.state & bit(i));
      const ghost = available.includes(i);
      if (!filled && !ghost) continue;
      for (const item of this.cube(i, !filled)) {
        const screen = item.points.map(point => this.project(point).slice(0, 2));
        if (winding(screen) < .1) continue;
        fresh ||= item.fresh;
        items.push({...item, screen, depth: this.project(center(item.points))[2]});
      }
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) this.polygon(item.points, item.colors ? () => this.gradient(item.points,item.colors) : null, item.stroke, item.width, item.inset);
    this.drawGhostIcons(available);
    this.drawPlacementParticles();
    const completing = this.drawCompletion();
    this.renderHits(items.filter(item => item.screen));
    if (fresh || completing) this.requestRender();
    this.root.dataset.yaw = this.view.yaw.toFixed(3);
    this.root.dataset.pitch = this.view.pitch.toFixed(3);
  }

  renderHits(faces) {
    const accessible = new Set();
    const ordered = [...faces.filter(face => face.ghost), ...faces.filter(face => !face.ghost)];
    this.faces = ordered;
    const polygons = ordered.map(({i, ghost, screen}, index) => {
      const center = screen.reduce(([x, y], [a, b]) => [x + a / screen.length, y + b / screen.length], [0, 0]);
      const samples = [center, ...screen.map(([x,y]) => [(x+center[0])/2,(y+center[1])/2])];
      const visible = samples.some(sample => !ordered.slice(index + 1).some(face => face.i !== i && contains(face.screen, sample)));
      const tabbable = visible && !accessible.has(i);
      if (tabbable) accessible.add(i);
      const points = screen.map(point => point.map(value => value.toFixed(2)).join(',')).join(' ');
      return `<polygon points="${points}" class="voxel-hit ${this.hint?.i === i ? 'marked' : ''}"
        data-${ghost ? 'ghost-face' : 'base'}="${i}" data-visible="${visible}" role="${ghost ? 'presentation' : 'button'}" tabindex="${!ghost && tabbable ? 0 : -1}"
        aria-hidden="${ghost || !tabbable}" aria-pressed="${!ghost && this.selected === i}" aria-label="选择基座方块 ${i + 1}"/>`;
    });
    const ghostIcons = [...new Set(faces.filter(face => face.ghost).map(face => face.i))].map(i => {
      const [x,y] = this.project([i%2,Math.floor(i/2)%2,Math.floor(i/4)]);
      const points = `${x},${y-8} ${x+8},${y} ${x},${y+8} ${x-8},${y}`;
      return `<polygon points="${points}" class="voxel-hit ghost-hit" data-cube="${i}" data-visible="true" role="button" tabindex="-1" aria-hidden="true" aria-label="搭建资源方块 ${i+1}"/>`;
    }).join('');
    const markup = `<svg viewBox="0 0 ${this.width} ${this.height}" role="group" aria-label="方块可见面">${polygons.join('')}${ghostIcons}</svg>`;
    if (this.hitMarkup !== markup) {
      this.hitMarkup = markup;
      this.hitLayer.innerHTML = markup;
    }
  }

  destroy() {
    this.observer?.disconnect();
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    if (this.inertiaRequest) cancelAnimationFrame(this.inertiaRequest);
  }

  startInertia() {
    if (!this.motion) {
      this.inertia = null;
      return;
    }
    if (!this.inertia) return;
    const tick = () => {
      this.view.yaw += this.inertia.yaw;
      this.view.pitch = clamp(this.view.pitch + this.inertia.pitch,.35,1.12);
      this.inertia.yaw *= .9;
      this.inertia.pitch *= .88;
      this.render();
      if (Math.hypot(this.inertia.yaw,this.inertia.pitch) > .00008) this.inertiaRequest = requestAnimationFrame(tick);
      else this.inertia = null;
    };
    this.inertiaRequest = requestAnimationFrame(tick);
  }

  bind() {
    this.root.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      if (this.inertiaRequest) cancelAnimationFrame(this.inertiaRequest);
      if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
      this.frameRequest = null;
      this.inertia = null;
      this.tapHandled = false;
      delete this.root.dataset.dragged;
      this.pointerSource = event.target.closest('.voxel-hit');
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
      const dx = event.clientX - this.drag.lastX;
      const dy = event.clientY - this.drag.lastY;
      this.view.yaw += dx * .009;
      this.view.pitch = clamp(this.view.pitch + dy * .005, .35, 1.12);
      this.drag.lastX = event.clientX;
      this.drag.lastY = event.clientY;
      this.inertia = {yaw:dx*.0018,pitch:dy*.001};
      this.requestRender();
      event.preventDefault();
    });
    const finish = event => {
      if (!this.drag || event.pointerId !== this.drag.id) return;
      if (this.drag.moved) {
        this.root.dataset.dragged = 'true';
        setTimeout(() => delete this.root.dataset.dragged, 120);
        this.startInertia();
      } else {
        this.inertia = null;
        if (this.pointerSource) {
          this.retargeting = true;
          this.pointerSource.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
          this.retargeting = false;
          this.tapHandled = true;
          setTimeout(() => this.tapHandled = false,120);
          this.pointerSource = null;
        }
      }
      this.drag = null;
    };
    this.root.addEventListener('pointerup', finish);
    this.root.addEventListener('pointercancel', finish);
    this.root.addEventListener('lostpointercapture', finish);
    this.root.addEventListener('click', event => {
      if (this.tapHandled) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.tapHandled = false;
        return;
      }
      if (this.retargeting || this.root.dataset.dragged) return;
      const source = this.pointerSource ?? event.target.closest('.voxel-hit');
      if (!source && event.detail === 0) return;
      let face = source ? (this.faces ?? []).find(item => item.i === Number(source.dataset.base ?? source.dataset.cube) && item.ghost === (source.dataset.cube !== undefined)) : null;
      if (!face && event.detail > 0) {
        const rect = this.root.getBoundingClientRect();
        const point = [event.clientX-rect.left,event.clientY-rect.top];
        const hits = (this.faces ?? []).filter(item => contains(item.screen,point));
        face = hits.find(item => !item.ghost) ?? hits[0];
      }
      if (!face) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const target = this.hitLayer.querySelector(`[data-${face.ghost ? 'cube' : 'base'}="${face.i}"]`);
      this.retargeting = true;
      target?.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:event.detail}));
      this.retargeting = false;
      this.pointerSource = null;
    },true);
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
