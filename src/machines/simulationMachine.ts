import { setup } from 'xstate'

export const simulationMachine = setup({
  types: {
    events: {} as
      | { type: 'Open compounds dialog' }
      | { type: 'Close compounds dialog' },
  },
}).createMachine({
  id: 'simulation',
  initial: 'idle',
  states: {
    idle: {
      on: {
        'Open compounds dialog': 'compoundsDialogOpen',
      },
    },
    compoundsDialogOpen: {
      on: {
        'Close compounds dialog': 'idle',
      },
    },
  },
})
