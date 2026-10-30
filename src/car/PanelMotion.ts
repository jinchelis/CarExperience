/** Exact critically damped step; reusable by doors, hood and trunk. */
export function advancePanel(value: { targetOpen: boolean; openness: number }, velocity: number, omega: number, delta: number) {
  const target = value.targetOpen ? 1 : 0, offset = value.openness - target
  const c = velocity + omega * offset, decay = Math.exp(-omega * delta)
  value.openness = target + (offset + c * delta) * decay
  velocity = (velocity - omega * c * delta) * decay
  if (value.openness < 0 || value.openness > 1) { value.openness = Math.max(0, Math.min(1, value.openness)); velocity = 0 }
  if (Math.abs(value.openness - target) < 0.0001 && Math.abs(velocity) < 0.0005) { value.openness = target; velocity = 0 }
  return velocity
}
