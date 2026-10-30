import { readCarFixture } from './read-car-fixture.mjs'
import { CarState } from '../src/car/CarState.ts'
import { getVehicleActions } from '../src/car/VehicleActions.ts'
import { createCockpitControls } from '../src/car/CockpitControls.ts'

// Regenerate runtime placements from embedded atlas evidence and the stalk endcap fit.
// Positions/radii are in imported model-root units, before studio placement.
const state = new CarState()
console.log(JSON.stringify(createCockpitControls(readCarFixture(), getVehicleActions(state), state)
  .map(({ id, label, position, radius, enabled, kind, evidence }) => ({ id, label,
    position: position.toArray(), radius, enabled, kind, evidence })), null, 2))
