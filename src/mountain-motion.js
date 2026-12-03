const MAX_STRETCH = 0.1;
const RISE_SECONDS = 0.52;
const FALL_SECONDS = 0.95;

export function createMountainMotion(
  writeScale,
  requestFrame = requestAnimationFrame,
  cancelFrame = cancelAnimationFrame,
) {
  let current = 0;
  let target = 0;
  let frame = null;
  let previousTime = null;

  function stop() {
    if (frame !== null) cancelFrame(frame);
    frame = null;
    previousTime = null;
  }

  function draw(time) {
    frame = null;
    if (previousTime !== null) {
      const gap = (time - previousTime) / 1000;
      const elapsed = gap > 0.25 ? 1 / 60 : gap;
      const decayTime = target > current ? RISE_SECONDS : FALL_SECONDS;
      current += (target - current) * -Math.expm1(-elapsed / decayTime);
    }
    previousTime = time;
    if (Math.abs(current - target) < 0.001) current = target;
    writeScale(1 + current * MAX_STRETCH);
    if (current !== target) frame = requestFrame(draw);
    else previousTime = null;
  }

  return {
    follow(bass, strength) {
      target = Math.min(1, Math.max(0, bass)) * Math.min(1, Math.max(0, strength));
      if (strength <= 0) {
        stop();
        if (current !== 0) writeScale(1);
        current = 0;
      } else if (frame === null && current !== target) {
        frame = requestFrame(draw);
      }
    },
    stop,
  };
}
