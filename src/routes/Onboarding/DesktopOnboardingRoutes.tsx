import { useSignals } from '@preact/signals-react/runtime'
import type { FlowsheetDocument } from '@src/flowsheet/agent/document'
import { applyToActiveFlowsheet } from '@src/flowsheet/agent/tools'
import { runSimulation, simulationRun } from '@src/flowsheet/simulationRun'
import type { UnitType } from '@src/flowsheet/types'
import { useApp } from '@src/lib/boot'
import {
  DEFAULT_PROJECT_KCL_FILE,
  ONBOARDING_PROJECT_NAME,
} from '@src/lib/constants'
import { DefaultLayoutPaneID } from '@src/lib/layout'
import {
  type DesktopOnboardingPath,
  desktopOnboardingPaths,
} from '@src/lib/onboardingPaths'
import { openExternalBrowserIfDesktop } from '@src/lib/openWindow'
import { PATHS, joinRouterPaths } from '@src/lib/paths'
import { withSiteBaseURL } from '@src/lib/withBaseURL'
import { SystemIOMachineEvents } from '@src/machines/systemIO/utils'
import {
  OnboardingButtons,
  OnboardingCard,
  OnboardingTask,
  useActiveFlowsheet,
  useOnboardingHighlight,
  useOnboardingPanes,
} from '@src/routes/Onboarding/utils'
import { type PropsWithChildren, useEffect } from 'react'
import type { RouteObject } from 'react-router-dom'

type DesktopOnboardingRoute = RouteObject & {
  path: keyof typeof desktopOnboardingPaths
}

const TUTORIAL_COMPOUNDS = ['Water', 'Methanol']
const HEATER_OUTLET_TEMPERATURE_K = 353.15
const STREAMS_PANE = [DefaultLayoutPaneID.FeatureTree]

const FEED_SPEC_PROPERTIES = [
  'Phases[0].Properties.temperature',
  'Phases[0].Properties.pressure',
  'Phases[0].Properties.massflow',
]

function objectsOfType(
  flowsheet: FlowsheetDocument | undefined,
  type: UnitType
) {
  return flowsheet?.objects.filter((object) => object.type === type) ?? []
}

function findTutorialObjects(flowsheet: FlowsheetDocument | undefined) {
  const [feed, product] = objectsOfType(flowsheet, 'MaterialStream')
  const [heater] = objectsOfType(flowsheet, 'Heater')
  const [energy] = objectsOfType(flowsheet, 'EnergyStream')
  return { feed, product, heater, energy }
}

function hasConnection(
  flowsheet: FlowsheetDocument | undefined,
  from: string | undefined,
  to: string | undefined
) {
  return (
    !!from &&
    !!to &&
    !!flowsheet?.connections.some(
      (connection) =>
        (connection.from === from || connection.from.startsWith(`${from}.`)) &&
        (connection.to === to || connection.to.startsWith(`${to}.`))
    )
  )
}

function useTutorialConnections() {
  const flowsheet = useActiveFlowsheet()
  const { feed, product, heater, energy } = findTutorialObjects(flowsheet)
  return {
    flowsheet,
    feedToHeater:
      !!heater && hasConnection(flowsheet, feed?.tag, `${heater.tag}.inlet`),
    heaterToProduct:
      !!heater &&
      hasConnection(flowsheet, `${heater.tag}.outlet`, product?.tag),
    energyToHeater:
      !!heater &&
      hasConnection(flowsheet, energy?.tag, `${heater.tag}.energyIn`),
  }
}

function useTutorialSpecs() {
  const flowsheet = useActiveFlowsheet()
  const { feed, heater } = findTutorialObjects(flowsheet)
  return {
    flowsheet,
    feedSpecified:
      !!feed &&
      FEED_SPEC_PROPERTIES.every((property) => property in feed.inputs),
    compositionSpecified:
      !!feed &&
      Object.keys(feed.inputs).some((property) =>
        property.endsWith('.MoleFraction')
      ),
    heaterSpecified: !!heater && heater.inputs.CalcMode === 'OutletTemperature',
  }
}

function useOpenTutorialFlowsheet(slug: DesktopOnboardingPath) {
  const { systemIOActor, project } = useApp()
  useEffect(() => {
    systemIOActor.send({
      type: SystemIOMachineEvents.navigateToFile,
      data: {
        requestedProjectName: project?.name || ONBOARDING_PROJECT_NAME,
        requestedFileName: DEFAULT_PROJECT_KCL_FILE,
        requestedSubRoute: joinRouterPaths(String(PATHS.ONBOARDING), slug),
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on entering the step
  }, [systemIOActor])
}

function BlockingStep({
  className = 'items-end justify-center',
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={`cursor-not-allowed fixed inset-0 z-50 grid p-8 ${className}`}
    >
      {children}
    </div>
  )
}

function InteractiveStep({
  className = 'items-end justify-center',
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={`pointer-events-none fixed inset-0 z-50 grid p-8 ${className}`}
    >
      <OnboardingCard className="pointer-events-auto max-w-xl">
        {children}
      </OnboardingCard>
    </div>
  )
}

function Welcome() {
  const slug: DesktopOnboardingPath = '/desktop'
  useOnboardingPanes()
  useOpenTutorialFlowsheet(slug)

  return (
    <BlockingStep className="items-center justify-center">
      <OnboardingCard className="max-w-xl">
        <h1 className="text-xl font-bold">Welcome to Fugacity</h1>
        <p className="my-4">
          Fugacity is an agentic chemical process simulator. Its thermodynamics
          are powered by DWSIM, so the property packages and compounds you use
          here are the same ones DWSIM calculates with.
        </p>
        <p className="my-4">
          In this tutorial you will build and solve a small flowsheet: a
          water–methanol feed heated to 80 °C. You can do every step yourself,
          or click <strong>Do it for me</strong> to skip ahead.
        </p>
        <OnboardingButtons currentSlug={slug} platform="desktop" />
      </OnboardingCard>
    </BlockingStep>
  )
}

function Flowsheet() {
  const slug: DesktopOnboardingPath = '/desktop/flowsheet'
  useOnboardingPanes()

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">The flowsheet canvas</h1>
      <p className="my-4">
        This canvas is your flowsheet. Drag the background to pan and scroll to
        zoom. Every project has its own flowsheet, saved automatically next to
        the project files.
      </p>
      <p className="my-4">Try moving around the canvas, then click Next.</p>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function PropertyPackage() {
  const slug: DesktopOnboardingPath = '/desktop/property-package'
  const flowsheet = useActiveFlowsheet()
  useOnboardingHighlight('property-packages-group')
  useOnboardingPanes()

  return (
    <InteractiveStep className="items-start justify-center pt-24">
      <h1 className="text-xl font-bold">Property package</h1>
      <p className="my-4">
        The property package decides how phase equilibrium and physical
        properties are calculated. Use the highlighted dropdown in the toolbar
        to choose one. Peng-Robinson is a good default for hydrocarbons and
        light gases; activity models like NRTL suit polar liquid mixtures.
      </p>
      <ul className="my-4">
        <OnboardingTask done={!!flowsheet?.propertyPackage}>
          Property package:{' '}
          <strong>{flowsheet?.propertyPackage || 'none'}</strong>
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Compounds() {
  const slug: DesktopOnboardingPath = '/desktop/compounds'
  const flowsheet = useActiveFlowsheet()
  useOnboardingHighlight('compounds')
  useOnboardingPanes()

  const compounds = flowsheet?.compounds ?? []

  return (
    <InteractiveStep className="items-start justify-center pt-24">
      <h1 className="text-xl font-bold">Compounds</h1>
      <p className="my-4">
        Click <strong>Compounds</strong> in the toolbar and add{' '}
        <strong>Water</strong> and <strong>Methanol</strong>. Every stream in
        the flowsheet can only contain the compounds you select here.
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={compounds.length >= 2}
          onDoItForMe={() =>
            applyToActiveFlowsheet([
              { op: 'add_compounds', compounds: TUTORIAL_COMPOUNDS },
            ])
          }
        >
          Select at least two compounds
          {compounds.length > 0 && ` (${compounds.join(', ')})`}
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function FeedStream() {
  const slug: DesktopOnboardingPath = '/desktop/feed-stream'
  const flowsheet = useActiveFlowsheet()
  const { feed } = findTutorialObjects(flowsheet)
  useOnboardingHighlight('feature-tree-pane-button')
  useOnboardingPanes(STREAMS_PANE)

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">Add a feed stream</h1>
      <p className="my-4">
        The Streams pane on the left holds every stream and unit operation. Drag
        a <strong>Material Stream</strong> onto the canvas. This will be the
        feed entering the process.
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={!!feed}
          onDoItForMe={() =>
            applyToActiveFlowsheet([
              {
                op: 'add_object',
                type: 'MaterialStream',
                tag: 'FEED',
                x: 0,
                y: 0,
              },
            ])
          }
        >
          Add a material stream
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Heater() {
  const slug: DesktopOnboardingPath = '/desktop/heater'
  const flowsheet = useActiveFlowsheet()
  const { product, heater, energy } = findTutorialObjects(flowsheet)
  useOnboardingPanes(STREAMS_PANE)

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">Add a heater</h1>
      <p className="my-4">
        Unit operations change the streams that flow through them. Drag these
        from the Streams pane onto the canvas, to the right of your feed:
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={!!heater}
          onDoItForMe={() =>
            applyToActiveFlowsheet([
              { op: 'add_object', type: 'Heater', tag: 'HEAT-1', x: 200, y: 0 },
            ])
          }
        >
          A <strong>Heater</strong>
        </OnboardingTask>
        <OnboardingTask
          done={!!product}
          onDoItForMe={() =>
            applyToActiveFlowsheet([
              {
                op: 'add_object',
                type: 'MaterialStream',
                tag: 'PRODUCT',
                x: 400,
                y: 0,
              },
            ])
          }
        >
          A second <strong>Material Stream</strong> for the product
        </OnboardingTask>
        <OnboardingTask
          done={!!energy}
          onDoItForMe={() =>
            applyToActiveFlowsheet([
              {
                op: 'add_object',
                type: 'EnergyStream',
                tag: 'Q-1',
                x: 200,
                y: 160,
              },
            ])
          }
        >
          An <strong>Energy Stream</strong> to supply the heat duty
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Connect() {
  const slug: DesktopOnboardingPath = '/desktop/connect'
  const { flowsheet, feedToHeater, heaterToProduct, energyToHeater } =
    useTutorialConnections()
  const { feed, product, heater, energy } = findTutorialObjects(flowsheet)
  useOnboardingPanes()

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">Connect the ports</h1>
      <p className="my-4">
        Drag from one port to another to connect them. Connections always join a
        stream to a unit operation, and energy streams only attach to energy
        ports.
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={feedToHeater}
          onDoItForMe={
            feed && heater
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'connect',
                      from: feed.tag,
                      to: `${heater.tag}.inlet`,
                    },
                  ])
              : undefined
          }
        >
          Feed stream → heater inlet
        </OnboardingTask>
        <OnboardingTask
          done={heaterToProduct}
          onDoItForMe={
            product && heater
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'connect',
                      from: `${heater.tag}.outlet`,
                      to: product.tag,
                    },
                  ])
              : undefined
          }
        >
          Heater outlet → product stream
        </OnboardingTask>
        <OnboardingTask
          done={energyToHeater}
          onDoItForMe={
            energy && heater
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'connect',
                      from: energy.tag,
                      to: `${heater.tag}.energyIn`,
                    },
                  ])
              : undefined
          }
        >
          Energy stream → heater energy port
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Specify() {
  const slug: DesktopOnboardingPath = '/desktop/specify'
  const { flowsheet, feedSpecified, compositionSpecified, heaterSpecified } =
    useTutorialSpecs()
  const { feed, heater } = findTutorialObjects(flowsheet)
  const compounds = flowsheet?.compounds ?? []
  useOnboardingPanes()

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">Specify the inputs</h1>
      <p className="my-4">
        Click an object on the canvas to open its properties. A feed needs two
        state variables, a flow rate and a composition. The heater needs a
        calculation mode.
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={feedSpecified}
          onDoItForMe={
            feed
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'set_inputs',
                      tag: feed.tag,
                      inputs: {
                        'Phases[0].Properties.temperature': 298.15,
                        'Phases[0].Properties.pressure': 101325,
                        'Phases[0].Properties.massflow': 1,
                      },
                    },
                  ])
              : undefined
          }
        >
          Feed: temperature, pressure and mass flow
        </OnboardingTask>
        <OnboardingTask
          done={compositionSpecified}
          onDoItForMe={
            feed && compounds.length > 0
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'set_inputs',
                      tag: feed.tag,
                      inputs: Object.fromEntries(
                        compounds.map((compound) => [
                          `Phases[0].Compounds[${JSON.stringify(compound)}].MoleFraction`,
                          1 / compounds.length,
                        ])
                      ),
                    },
                  ])
              : undefined
          }
        >
          Feed: mole fractions summing to 1
        </OnboardingTask>
        <OnboardingTask
          done={heaterSpecified}
          onDoItForMe={
            heater
              ? () =>
                  applyToActiveFlowsheet([
                    {
                      op: 'set_inputs',
                      tag: heater.tag,
                      inputs: {
                        CalcMode: 'OutletTemperature',
                        OutletTemperature: HEATER_OUTLET_TEMPERATURE_K,
                        DeltaP: 0,
                      },
                    },
                  ])
              : undefined
          }
        >
          Heater: outlet temperature of 80 °C
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Run() {
  useSignals()
  const slug: DesktopOnboardingPath = '/desktop/run'
  const run = simulationRun.value
  const solved = run.status === 'finished' && run.result.solved
  useOnboardingHighlight('Run Simulation')
  useOnboardingPanes()

  return (
    <InteractiveStep className="items-start justify-center pt-24">
      <h1 className="text-xl font-bold">Run the simulation</h1>
      <p className="my-4">
        Click <strong>Run Simulation</strong> in the toolbar. Fugacity sends the
        flowsheet to DWSIM, which flashes every stream and solves each unit
        operation.
      </p>
      <ul className="my-4">
        <OnboardingTask
          done={solved}
          onDoItForMe={run.status === 'running' ? undefined : runSimulation}
        >
          {run.status === 'running'
            ? 'Solving…'
            : run.status === 'failed'
              ? `Run failed: ${run.error}`
              : run.status === 'finished' && !run.result.solved
                ? 'The simulation did not converge. Check the inputs and try again.'
                : 'Solve the flowsheet'}
        </OnboardingTask>
      </ul>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Results() {
  const slug: DesktopOnboardingPath = '/desktop/results'
  useOnboardingHighlight('results-pane-button')
  useOnboardingPanes()

  return (
    <InteractiveStep>
      <h1 className="text-xl font-bold">Results</h1>
      <p className="my-4">
        Open the highlighted <strong>Results</strong> tab to see temperature,
        pressure, flow and composition for every stream, plus the duty the
        heater needed. Results go stale when you edit the flowsheet, so run
        again after changes.
      </p>
      <p className="my-4">
        You can export the results table from the Results menu.
      </p>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function Gibbs() {
  const slug: DesktopOnboardingPath = '/desktop/gibbs'
  useOnboardingHighlight('ttc-pane-button')
  useOnboardingPanes([DefaultLayoutPaneID.TTC])

  return (
    <InteractiveStep className="items-center justify-center">
      <h1 className="text-xl font-bold">Meet Gibbs</h1>
      <p className="my-4">
        Gibbs is the AI assistant in the right sidebar. It can read your
        flowsheet, add and connect equipment, select compounds and fill in
        specifications, all with the same tools you just used.
      </p>
      <p className="my-4">
        Try asking:{' '}
        <em>
          “Add a cooler after the heater that brings the product back to 30 °C.”
        </em>
      </p>
      <OnboardingButtons currentSlug={slug} platform="desktop" />
    </InteractiveStep>
  )
}

function OnboardingConclusion() {
  const slug: DesktopOnboardingPath = '/desktop/conclusion'
  useOnboardingHighlight('app-logo')
  useOnboardingPanes(STREAMS_PANE, STREAMS_PANE)

  return (
    <BlockingStep className="items-center justify-center">
      <OnboardingCard className="max-w-xl">
        <h1 className="text-xl font-bold">Time to start simulating</h1>
        <p className="my-4">
          You built, specified and solved your first flowsheet. To create your
          own project, click the Fugacity logo in the top left to go home. To
          learn more,{' '}
          <a
            onClick={openExternalBrowserIfDesktop(withSiteBaseURL('/docs'))}
            href={withSiteBaseURL('/docs')}
          >
            check out our docs
          </a>
          .
        </p>
        <OnboardingButtons currentSlug={slug} platform="desktop" />
      </OnboardingCard>
    </BlockingStep>
  )
}

const onboardingComponents: Record<DesktopOnboardingPath, React.JSX.Element> = {
  '/desktop': <Welcome />,
  '/desktop/flowsheet': <Flowsheet />,
  '/desktop/property-package': <PropertyPackage />,
  '/desktop/compounds': <Compounds />,
  '/desktop/feed-stream': <FeedStream />,
  '/desktop/heater': <Heater />,
  '/desktop/connect': <Connect />,
  '/desktop/specify': <Specify />,
  '/desktop/run': <Run />,
  '/desktop/results': <Results />,
  '/desktop/gibbs': <Gibbs />,
  '/desktop/conclusion': <OnboardingConclusion />,
}

export const desktopOnboardingRoutes: DesktopOnboardingRoute[] = Object.values(
  desktopOnboardingPaths
).map((path) => ({
  path,
  index: true,
  element: onboardingComponents[path],
}))
