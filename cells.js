// Glowing "cells" on a canvas: one per company, coloured by field and clustered by
// field. Used by the home hero (small drifting cells) and the Fields page (bubbles
// sized by money raised). Vanilla canvas, no library.
//
// The canvas is decorative for screen readers: the same companies are links in the
// list and on the Fields page. With reduced motion it draws one still frame, and the
// drift pauses whenever the canvas is off-screen or the tab is hidden.

import { FIELDS } from './model.js';

// The "stains": one vivid colour per field, drawn on the dark ink of the hero and
// the Fields chart (both are dark in light and dark mode).
export const STAINS = {
  ther: '#a78bfa',
  gene: '#f472b6',
  ai: '#60a5fa',
  dx: '#fb923c',
  micro: '#facc15',
  ind: '#a3e635',
  tools: '#22d3ee',
  other: '#94a3b8',
};

const GOLDEN_ANGLE = 2.39996;

/* ---------- Layout ---------- */

// Pushes overlapping circles apart a few times, so a cluster packs without gaps
// or overlaps. Circles only meet others in their own cluster, so it stays cheap.
function relax(nodes, gap, rounds = 60) {
  for (let round = 0; round < rounds; round++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      // Pull gently towards the centre, so the cluster stays round.
      a.x *= 0.995;
      a.y *= 0.995;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r + gap;
        const distSq = dx * dx + dy * dy;
        if (distSq >= min * min) continue;
        const dist = Math.sqrt(distSq) || 0.01;
        const push = (min - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

// Places each cluster on an outward spiral at the first spot that overlaps no other.
function placeClusters(clusters, gap, aspect) {
  const placed = [];
  for (const cluster of clusters) {
    for (let step = 0; ; step++) {
      const angle = step * 0.45;
      const x = Math.cos(angle) * step * 2.4 * aspect;
      const y = Math.sin(angle) * step * 2.4;
      if (placed.every(other => Math.hypot(other.x - x, other.y - y) >= other.r + cluster.r + gap)) {
        placed.push(Object.assign(cluster, { x, y }));
        break;
      }
    }
  }
  return placed;
}

// companies -> { nodes, clusters }, in layout units centred on 0,0.
// radiusOf(company) gives each cell's radius; aspect > 1 spreads clusters sideways.
export function layoutCells(companies, { radiusOf, gap = 1.5, clusterGap = 14, aspect = 1 }) {
  const clusters = Object.keys(FIELDS)
    .map(field => ({ field, label: FIELDS[field].label, members: companies.filter(company => company.field === field) }))
    .filter(cluster => cluster.members.length)
    .sort((a, b) => b.members.length - a.members.length)
    .map(cluster => {
      // Biggest cells in the middle, in a sunflower spiral, then packed.
      const members = [...cluster.members].sort((a, b) => radiusOf(b) - radiusOf(a));
      const spacing = members.reduce((sum, company) => sum + radiusOf(company), 0) / members.length * 2 + gap;
      const nodes = members.map((company, index) => {
        const distance = spacing * 0.5 * Math.sqrt(index + 0.5);
        return { company, field: cluster.field, r: radiusOf(company), x: Math.cos(index * GOLDEN_ANGLE) * distance, y: Math.sin(index * GOLDEN_ANGLE) * distance };
      });
      relax(nodes, gap);
      const r = Math.max(...nodes.map(node => Math.hypot(node.x, node.y) + node.r));
      return { ...cluster, nodes, r };
    });
  placeClusters(clusters, clusterGap, aspect);
  const nodes = [];
  clusters.forEach((cluster, index) => cluster.nodes.forEach(node => {
    node.x += cluster.x;
    node.y += cluster.y;
    node.cluster = index;
    nodes.push(node);
  }));
  return { nodes, clusters };
}

/* ---------- Drawing ---------- */

// One soft glow per colour, drawn once and stamped for every cell.
function glowSprite(colour) {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const context = sprite.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // A crisp bright core inside a faint halo, like a stained cell under the microscope.
  gradient.addColorStop(0, '#ffffffff');
  gradient.addColorStop(0.12, `${colour}ff`);
  gradient.addColorStop(0.3, `${colour}d0`);
  gradient.addColorStop(0.38, `${colour}30`);
  gradient.addColorStop(1, `${colour}00`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return sprite;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Starts the cells on a canvas. Options:
//   layout     from layoutCells
//   area(w, h) the part of the canvas to fit the cells into: { x, y, w, h } in CSS px
//   drift      true for the hero's slow movement
//   bubbles    true to draw solid discs (the Fields chart) rather than small glows
//   tooltip    an element to show the hovered company's name in
//   onOpen     called with the company when a cell is clicked
//   labels     an element over the canvas: each cluster gets a label under it,
//              from labelOf(cluster)
// Returns { redraw, drawFrame, highlight(field or null), stop }.
export function startCells(canvas, { layout, area, drift = false, bubbles = false, tooltip = null, onOpen = null, describe = null, labels = null, labelOf = null }) {
  const context = canvas.getContext('2d');
  const sprites = Object.fromEntries(Object.entries(STAINS).map(([field, colour]) => [field, glowSprite(colour)]));
  const { nodes } = layout;
  const minX = Math.min(...nodes.map(node => node.x - node.r));
  const maxX = Math.max(...nodes.map(node => node.x + node.r));
  const minY = Math.min(...nodes.map(node => node.y - node.r));
  const maxY = Math.max(...nodes.map(node => node.y + node.r));
  // Each cell drifts on its own slow loop; the phases make them move independently.
  nodes.forEach((node, index) => {
    node.phase = (index * 1.618) % (Math.PI * 2);
    node.speed = 0.00018 + (index % 7) * 0.000025;
  });

  let width = 0;
  let height = 0;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let hovered = null;
  let highlighted = null;
  let visible = true;
  let frame = 0;
  let grow = bubbles && !reducedMotion() ? 0 : 1;
  let growStart = 0;

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const box = area(width, height);
    scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
    offsetX = box.x + (box.w - (maxX - minX) * scale) / 2 - minX * scale;
    offsetY = box.y + (box.h - (maxY - minY) * scale) / 2 - minY * scale;
    placeLabels();
  }

  // One label centred under each cluster.
  function placeLabels() {
    if (!labels || !labelOf) return;
    labels.innerHTML = layout.clusters.map(cluster => {
      const xs = cluster.nodes.map(node => node.x);
      const bottom = Math.max(...cluster.nodes.map(node => node.y + node.r));
      const x = (Math.min(...xs) + Math.max(...xs)) / 2 * scale + offsetX;
      const y = bottom * scale + offsetY + 6;
      return `<span class="cluster-label field-${cluster.field}" data-cluster-field="${cluster.field}" data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}">${labelOf(cluster)}</span>`;
    }).join('');
    // Centred under the cluster, but kept inside the canvas.
    labels.querySelectorAll('.cluster-label').forEach(label => {
      const left = Math.min(width - label.offsetWidth - 6, Math.max(6, label.dataset.x - label.offsetWidth / 2));
      const top = Math.min(height - label.offsetHeight - 6, Number(label.dataset.y));
      label.style.transform = `translate(${left}px, ${top}px)`;
    });
  }

  const positionOf = (node, time) => {
    if (!drift) return [node.x * scale + offsetX, node.y * scale + offsetY];
    const t = time * node.speed + node.phase;
    // A slow wobble, a few pixels, plus a gentle breathing of the whole cluster.
    return [
      (node.x + Math.sin(t) * 2.2 + Math.sin(time * 0.00011 + node.cluster) * 1.2) * scale + offsetX,
      (node.y + Math.cos(t * 1.3) * 2.2 + Math.cos(time * 0.00009 + node.cluster) * 1.2) * scale + offsetY,
    ];
  };

  function draw(time) {
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = 'lighter';
    for (const node of nodes) {
      const [x, y] = positionOf(node, time);
      node.sx = x;
      node.sy = y;
      const r = node.r * scale * grow;
      if (bubbles) {
        const dimmed = (hovered && hovered !== node) || (highlighted && highlighted !== node.field);
        context.globalAlpha = dimmed ? (highlighted && highlighted !== node.field ? 0.18 : 0.45) : 0.85;
        const glow = r * 2.6;
        context.drawImage(sprites[node.field], x - glow, y - glow, glow * 2, glow * 2);
      } else {
        const glow = r * 2.7;
        context.globalAlpha = node === hovered ? 1 : 0.72;
        context.drawImage(sprites[node.field], x - glow, y - glow, glow * 2, glow * 2);
      }
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    if (hovered) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(hovered.sx, hovered.sy, Math.max(4, hovered.r * scale * (bubbles ? 1 : 1.6)) + 3, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function loop(time) {
    frame = 0;
    if (bubbles && grow < 1) {
      growStart ||= time;
      grow = Math.min(1, (time - growStart) / 700);
      grow = 1 - (1 - grow) ** 3;
    }
    draw(time);
    if (visible && !document.hidden && ((drift && !reducedMotion()) || grow < 1)) frame = requestAnimationFrame(loop);
  }

  const start = () => {
    if (!frame) frame = requestAnimationFrame(loop);
  };
  const redraw = () => {
    if (!frame) draw(performance.now());
  };

  function nodeAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best = null;
    let bestDistance = Infinity;
    for (const node of nodes) {
      const distance = Math.hypot(node.sx - x, node.sy - y);
      const reach = Math.max(9, node.r * scale + 3);
      if (distance < reach && distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
    return best;
  }

  function showTooltip(node) {
    if (!tooltip) return;
    if (!node) {
      tooltip.hidden = true;
      return;
    }
    tooltip.textContent = describe ? describe(node.company) : node.company.name;
    tooltip.hidden = false;
    const left = Math.min(width - tooltip.offsetWidth - 8, Math.max(8, node.sx - tooltip.offsetWidth / 2));
    tooltip.style.transform = `translate(${left}px, ${Math.max(4, node.sy - node.r * scale - tooltip.offsetHeight - 12)}px)`;
  }

  canvas.addEventListener('pointermove', event => {
    const node = nodeAt(event);
    if (node === hovered) return;
    hovered = node;
    canvas.style.cursor = node ? 'pointer' : '';
    showTooltip(node);
    redraw();
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    showTooltip(null);
    redraw();
  });
  canvas.addEventListener('click', event => {
    const node = nodeAt(event);
    if (node && onOpen) onOpen(node.company);
  });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
  });
  observer.observe(canvas);
  const onVisibility = () => {
    if (!document.hidden) start();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const resizeObserver = new ResizeObserver(() => {
    resize();
    redraw();
  });
  resizeObserver.observe(canvas);

  resize();
  start();
  return {
    redraw,
    // Draws one frame now (used to time a frame in tests).
    drawFrame: () => draw(performance.now()),
    highlight(field) {
      highlighted = field;
      labels?.querySelectorAll('[data-cluster-field]').forEach(label => {
        label.classList.toggle('is-dimmed', Boolean(field) && label.dataset.clusterField !== field);
      });
      redraw();
    },
    stop() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
