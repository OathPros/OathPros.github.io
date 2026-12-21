const viewport = document.getElementById('viewport');
const stage = document.getElementById('mapStage');
const routeControls = document.querySelectorAll('[data-route]');
let zoom = 1;
let dx = 0;
let dy = 0;
let drag = null;

function selectRoute(id) {
  routeControls.forEach((element) => {
    const active = element.dataset.route === id;
    element.classList.toggle('active', active);
    if (element.matches('button, .hotspot')) {
      element.setAttribute('aria-pressed', String(active));
    }
  });
}

document.querySelectorAll('.route-select, .hotspot').forEach((element) => {
  element.addEventListener('click', () => selectRoute(element.dataset.route));
  if (element.classList.contains('hotspot')) {
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectRoute(element.dataset.route);
      }
    });
  }
});

function clamp() {
  dx = Math.min(0, Math.max(viewport.clientWidth - stage.offsetWidth * zoom, dx));
  dy = Math.min(0, Math.max(viewport.clientHeight - stage.offsetHeight * zoom, dy));
}

function apply() {
  clamp();
  stage.style.transform = `translate(${dx}px, ${dy}px) scale(${zoom})`;
}

function scaleTo(next, point = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 }) {
  const nextZoom = Math.min(3.2, Math.max(1, next));
  const ratio = nextZoom / zoom;
  dx = point.x - (point.x - dx) * ratio;
  dy = point.y - (point.y - dy) * ratio;
  zoom = nextZoom;
  apply();
}

document.getElementById('zoomIn').addEventListener('click', () => scaleTo(zoom * 1.3));
document.getElementById('zoomOut').addEventListener('click', () => scaleTo(zoom / 1.3));
document.getElementById('reset').addEventListener('click', () => {
  zoom = 1;
  dx = 0;
  dy = 0;
  apply();
});
viewport.addEventListener('wheel', (event) => {
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  scaleTo(zoom * (event.deltaY < 0 ? 1.13 : 1 / 1.13), { x: event.clientX - rect.left, y: event.clientY - rect.top });
}, { passive: false });
viewport.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || event.target.closest('.hotspot')) return;
  drag = { x: event.clientX, y: event.clientY, dx, dy };
  viewport.setPointerCapture(event.pointerId);
});
viewport.addEventListener('pointermove', (event) => {
  if (!drag) return;
  dx = drag.dx + event.clientX - drag.x;
  dy = drag.dy + event.clientY - drag.y;
  apply();
});
viewport.addEventListener('pointerup', () => { drag = null; });
viewport.addEventListener('pointercancel', () => { drag = null; });
viewport.addEventListener('keydown', (event) => {
  if (event.target !== viewport) return;
  const steps = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
  if (!steps[event.key]) return;
  event.preventDefault();
  dx += steps[event.key][0];
  dy += steps[event.key][1];
  apply();
});
window.addEventListener('resize', apply);
selectRoute('road');
