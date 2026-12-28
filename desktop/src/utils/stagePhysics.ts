/**
 * Shared real-time cursor & heavy-mass spring physics state for the PC Fullscreen Player
 * and WebGL Effects Stage. Updated via requestAnimationFrame with zero React re-renders.
 */
export interface StagePointerState {
  /** Raw normalized pointer position (-1..1, center = 0, y = +1 at top, -1 at bottom for WebGL) */
  ndcX: number;
  ndcY: number;
  /** Raw client pixels */
  clientX: number;
  clientY: number;
  /** Heavy-mass spring-damped normalized position (-1..1, y = +1 at bottom for CSS tilt) */
  massX: number;
  massY: number;
  /** Heavy-mass spring velocity */
  velX: number;
  velY: number;
  /** Pointer instantaneous movement speed (0..1+) */
  pointerSpeed: number;
  /** Whether pointer is inside the viewport */
  inside: boolean;
  /** Click shockwave burst (0..1 decaying) */
  clickBurst: number;
  clickNdcX: number;
  clickNdcY: number;
  /** Incrementing counter on every click so WebGL scenes can spawn comets / ripples */
  clickSeq: number;
}

export const stagePointer: StagePointerState = {
  ndcX: 0,
  ndcY: 0,
  clientX: 0,
  clientY: 0,
  massX: 0,
  massY: 0,
  velX: 0,
  velY: 0,
  pointerSpeed: 0,
  inside: false,
  clickBurst: 0,
  clickNdcX: 0,
  clickNdcY: 0,
  clickSeq: 0,
};

let prevRawX = 0;
let prevRawY = 0;
let lastStepTime = 0;

export function updateStagePointerRaw(clientX: number, clientY: number, width: number, height: number): void {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const nx = Math.max(-1, Math.min(1, (clientX / w) * 2 - 1));
  const nyCss = Math.max(-1, Math.min(1, (clientY / h) * 2 - 1));

  const dx = nx - prevRawX;
  const dy = nyCss - prevRawY;
  prevRawX = nx;
  prevRawY = nyCss;

  stagePointer.clientX = clientX;
  stagePointer.clientY = clientY;
  stagePointer.ndcX = nx;
  stagePointer.ndcY = -nyCss;
  stagePointer.inside = true;
  stagePointer.pointerSpeed = Math.min(2.5, stagePointer.pointerSpeed * 0.65 + Math.hypot(dx, dy) * 14);
}

export function clearStagePointerInside(): void {
  stagePointer.inside = false;
}

export function triggerStagePointerClick(clientX: number, clientY: number, width: number, height: number): void {
  updateStagePointerRaw(clientX, clientY, width, height);
  stagePointer.clickBurst = 1.0;
  stagePointer.clickNdcX = stagePointer.ndcX;
  stagePointer.clickNdcY = stagePointer.ndcY;
  stagePointer.clickSeq += 1;
}

/**
 * Steps the heavy-mass spring simulation once per frame.
 * Returns normalized tilt coordinates (-1..1) with weighty inertia and smooth recoil.
 */
export function stepStagePhysics(nowMs: number): void {
  if (lastStepTime === 0) {
    lastStepTime = nowMs;
    return;
  }
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastStepTime) / 1000));
  lastStepTime = nowMs;

  const targetX = stagePointer.inside ? stagePointer.ndcX : 0;
  const targetY = stagePointer.inside ? -stagePointer.ndcY : 0; // CSS Y (+1 bottom)

  // Heavy weighted slab spring parameters: substantial inertia, silky oil-damped settle
  const stiffness = 26;
  const damping = 7.4;

  const ax = (targetX - stagePointer.massX) * stiffness - stagePointer.velX * damping;
  const ay = (targetY - stagePointer.massY) * stiffness - stagePointer.velY * damping;

  stagePointer.velX += ax * dt;
  stagePointer.velY += ay * dt;
  stagePointer.massX += stagePointer.velX * dt;
  stagePointer.massY += stagePointer.velY * dt;

  // Smooth speed and click burst decay
  stagePointer.pointerSpeed *= Math.pow(0.08, dt);
  stagePointer.clickBurst *= Math.pow(0.05, dt);
  if (stagePointer.clickBurst < 0.002) stagePointer.clickBurst = 0;
}
