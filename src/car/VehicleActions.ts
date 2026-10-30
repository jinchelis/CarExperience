import type { CarState } from './CarState.ts'
export function createVehicleActions(state: CarState) {
  return {
    toggleEngine: state.toggleEngine, toggleHeadlights: state.toggleHeadlights, toggleHazards: state.toggleHazards,
    cycleWipers: state.cycleWipers, cycleIndicators: state.cycleIndicators,
    leftIndicator: () => state.toggleIndicator('left'), rightIndicator: () => state.toggleIndicator('right'),
    leftDoor: () => state.toggleDoor('left'), rightDoor: () => state.toggleDoor('right'),
    toggleHood: state.toggleHood, toggleTrunk: state.toggleTrunk, setThrottle: state.setThrottle.bind(state),
  }
}
export type VehicleActions = ReturnType<typeof createVehicleActions>
const registries = new WeakMap<CarState, VehicleActions>()
/** One action registry per authoritative state, shared by keyboards and physical interactions. */
export function getVehicleActions(state: CarState) { let actions = registries.get(state); if (!actions) { actions = createVehicleActions(state); registries.set(state, actions) } return actions }
