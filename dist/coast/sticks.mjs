// Coordinates are screen-right and screen-up. Each stick owns exactly one pointer.
export function attachStick(pad) {
  const knob = pad.querySelector('.knob');
  const axes = { x: 0, y: 0 };
  let pointer = null;
  function clear() {
    const id = pointer;
    pointer = null;
    axes.x = axes.y = 0;
    knob.style.transform = '';
    pad.classList.remove('active');
    if (id !== null && pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
  }
  function move(event) {
    if (event.pointerId !== pointer) return;
    const box = pad.getBoundingClientRect();
    const radius = (box.width - knob.offsetWidth) / 2;
    let x = (event.clientX - box.left - box.width / 2) / radius;
    let y = (box.top + box.height / 2 - event.clientY) / radius;
    const axis = pad.dataset.axis;
    if (axis === 'x') y = 0;
    if (axis === 'y') x = 0;
    const length = Math.hypot(x, y);
    const scale = 1 / Math.max(1, length);
    x *= scale;
    y *= scale;
    const response = Math.max(0, Math.min(1, length) - .08) / .92;
    axes.x = length ? x * response / Math.min(1, length) : 0;
    axes.y = length ? y * response / Math.min(1, length) : 0;
    knob.style.transform = 'translate(' + x * radius + 'px,' + -y * radius + 'px)';
  }
  pad.onpointerdown = event => {
    if (pointer !== null || event.button !== 0) return;
    event.preventDefault();
    pointer = event.pointerId;
    pad.setPointerCapture(pointer);
    pad.classList.add('active');
    move(event);
  };
  pad.onpointermove = move;
  pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = event => {
    if (event.pointerId === pointer) clear();
  };
  return { axes, clear };
}
