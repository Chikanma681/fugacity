import { useMachine } from '@xstate/react'
import { type ReactNode, createContext, useContext } from 'react'
import type { ActorRefFrom, StateFrom } from 'xstate'

import { simulationMachine } from '@src/machines/simulationMachine'

const SimulationContext = createContext<{
  simulationState: StateFrom<typeof simulationMachine>
  simulationSend: ActorRefFrom<typeof simulationMachine>['send']
} | null>(null)

export function SimulationProvider({ children }: { children: ReactNode }) {
  const [simulationState, simulationSend] = useMachine(simulationMachine)

  return (
    <SimulationContext.Provider value={{ simulationState, simulationSend }}>
      {children}
    </SimulationContext.Provider>
  )
}

export function useSimulation() {
  const simulation = useContext(SimulationContext)
  if (!simulation) {
    // eslint-disable-next-line suggest-no-throw/suggest-no-throw
    throw new Error('SimulationProvider is required to access the simulation.')
  }
  return simulation
}
