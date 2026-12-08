import { useSignals } from '@preact/signals-react/runtime'
import { type PropsWithChildren, useCallback, useEffect, useState } from 'react'
import {
  type NavigateFunction,
  type useLocation,
  useNavigate,
} from 'react-router-dom'
import { waitFor } from 'xstate'

import type { OnboardingStatus } from '@rust/kcl-lib/bindings/OnboardingStatus'
import { ActionButton } from '@src/components/ActionButton'
import { CustomIcon } from '@src/components/CustomIcon'
import { Logo } from '@src/components/Logo'
import Tooltip from '@src/components/Tooltip'
import { readActiveFlowsheet } from '@src/flowsheet/agent/tools'
import { flowsheetRevision } from '@src/flowsheet/simulationRun'
import { activeFlowsheetThermo } from '@src/flowsheet/thermoSelection'
import { useAbsoluteFilePath } from '@src/hooks/useAbsoluteFilePath'
import type { KclManager } from '@src/lang/KclManager'
import {
  DEFAULT_PROJECT_KCL_FILE,
  ONBOARDING_DATA_ATTRIBUTE,
  ONBOARDING_PROJECT_NAME,
  ONBOARDING_TOAST_ID,
} from '@src/lib/constants'
import {
  type OnboardingPath,
  isOnboardingPath,
  onboardingPaths,
  onboardingStartPath,
} from '@src/lib/onboardingPaths'
import { PATHS, joinRouterPaths } from '@src/lib/paths'
import { err, reportRejection } from '@src/lib/trap'
import { waitForToastAnimationEnd } from '@src/lib/toast'
import {
  type SystemIOActor,
  SystemIOMachineEvents,
} from '@src/machines/systemIO/utils'
import toast from 'react-hot-toast'
import {
  defaultLayout,
  setOpenPanes,
  type DefaultLayoutPaneID,
} from '@src/lib/layout'
import { openExternalBrowserIfDesktop } from '@src/lib/openWindow'
import { useApp } from '@src/lib/boot'
import type { SettingsActorType } from '@src/machines/settingsMachine'

// Get the 1-indexed step number of the current onboarding step
function getStepNumber(
  slug?: OnboardingPath,
  platform: keyof typeof onboardingPaths = 'desktop'
) {
  return slug ? Object.values(onboardingPaths[platform]).indexOf(slug) + 1 : -1
}

export const OnboardingCard = ({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={`relative max-w-3xl min-w-80 cursor-auto bg-chalkboard-10 dark:bg-chalkboard-90 py-6 px-8 rounded border border-chalkboard-50 dark:border-chalkboard-80 shadow-lg ${className || ''}`}
    {...props}
  >
    {children}
  </div>
)

export function useActiveFlowsheet() {
  useSignals()
  void flowsheetRevision.value
  void activeFlowsheetThermo.value
  return readActiveFlowsheet()
}

export function OnboardingTask({
  done,
  onDoItForMe,
  children,
}: PropsWithChildren<{
  done: boolean
  onDoItForMe?: () => Promise<unknown>
}>) {
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)

  async function doItForMe() {
    if (!onDoItForMe) {
      return
    }
    setWorking(true)
    setError(null)
    const result = await onDoItForMe().catch((e: unknown) => ({
      error: e instanceof Error ? e.message : String(e),
    }))
    setWorking(false)
    if (result && typeof result === 'object' && 'error' in result) {
      setError(String(result.error))
    }
  }

  return (
    <li className="flex flex-col gap-1 py-1">
      <div className="flex items-center gap-2">
        <CustomIcon
          name={done ? 'checkmark' : 'arrowShortRight'}
          className={`w-5 h-5 flex-none rounded-sm ${done ? 'bg-primary text-chalkboard-10' : 'text-2'}`}
        />
        <span className={`flex-1 ${done ? 'text-2 line-through' : ''}`}>
          {children}
        </span>
        {!done && onDoItForMe && (
          <ActionButton
            Element="button"
            disabled={working}
            onClick={() => void doItForMe()}
            className="text-xs flex-none"
            data-testid="onboarding-do-it-for-me"
          >
            {working ? 'Working…' : 'Do it for me'}
          </ActionButton>
        )}
      </div>
      {error && <p className="ml-7 text-xs text-destroy-60">{error}</p>}
    </li>
  )
}

export function useNextClick(newStatus: OnboardingStatus) {
  const { settings } = useApp()
  const filePath = useAbsoluteFilePath()
  const navigate = useNavigate()

  return useCallback(() => {
    if (!filePath) {
      return new Error(`filePath is undefined`)
    }

    if (!isOnboardingPath(newStatus)) {
      return new Error(
        `Failed to navigate to invalid onboarding status ${newStatus}`
      )
    }
    settings.send({
      type: 'set.app.onboardingStatus',
      data: { level: 'user', value: newStatus },
    })
    const targetRoute = joinRouterPaths(filePath, PATHS.ONBOARDING, newStatus)
    void navigate(targetRoute)
  }, [filePath, newStatus, navigate, settings])
}

export function useDismiss() {
  const { settings } = useApp()
  const filePath = useAbsoluteFilePath()
  const navigate = useNavigate()

  const settingsCallback = useCallback(
    (
      dismissalType:
        | Extract<OnboardingStatus, 'completed' | 'dismissed'>
        | undefined = 'dismissed'
    ) => {
      if (!filePath) {
        return new Error('filePath is undefined')
      }

      settings.send({
        type: 'set.app.onboardingStatus',
        data: { level: 'user', value: dismissalType },
      })
      waitFor(settings.actor, (state) => state.matches('idle'))
        .then(() => {
          if (!filePath) {
            return Promise.reject(new Error('bug: filePath is undefined'))
          }

          void navigate(filePath)
          toast.success(
            'Click the question mark in the lower-right corner if you ever want to redo the tutorial!',
            {
              duration: 5_000,
            }
          )
        })
        .catch(reportRejection)
    },
    [settings, filePath, navigate]
  )

  return settingsCallback
}

export function useAdjacentOnboardingSteps(
  currentSlug?: OnboardingPath,
  platform: undefined | keyof typeof onboardingPaths = 'desktop'
) {
  const onboardingPathsArray = Object.values(onboardingPaths[platform])
  const stepNumber = getStepNumber(currentSlug, platform)
  const previousStep =
    !stepNumber || stepNumber <= 1 ? null : onboardingPathsArray[stepNumber - 2]
  const nextStep =
    !stepNumber || stepNumber === onboardingPathsArray.length
      ? null
      : onboardingPathsArray[stepNumber]

  const previousOnboardingStatus: OnboardingStatus = previousStep ?? 'dismissed'
  const nextOnboardingStatus: OnboardingStatus = nextStep ?? 'completed'

  return [previousOnboardingStatus, nextOnboardingStatus]
}

export function useOnboardingClicks(
  currentSlug?: OnboardingPath,
  platform: undefined | keyof typeof onboardingPaths = 'desktop'
) {
  const [previousOnboardingStatus, nextOnboardingStatus] =
    useAdjacentOnboardingSteps(currentSlug, platform)
  const goToPrevious = useNextClick(previousOnboardingStatus)
  const goToNext = useNextClick(nextOnboardingStatus)

  return [goToPrevious, goToNext]
}

export function OnboardingButtons({
  currentSlug,
  platform = 'desktop',
  dismissPosition = 'left',
  className,
  dismissClassName,
  onNextOverride,
  ...props
}: {
  currentSlug?: OnboardingPath
  platform?: keyof typeof onboardingPaths
  dismissPosition?: 'left' | 'right'
  className?: string
  dismissClassName?: string
  onNextOverride?: () => void
} & React.HTMLAttributes<HTMLDivElement>) {
  const dismiss = useDismiss()
  const onboardingPathsArray = Object.values(onboardingPaths[platform])
  const stepNumber = getStepNumber(currentSlug, platform)
  const [previousStep, nextStep] = useAdjacentOnboardingSteps(
    currentSlug,
    platform
  )
  const [goToPrevious, goToNext] = useOnboardingClicks(currentSlug, platform)

  return (
    <>
      <button
        type="button"
        onClick={() => dismiss()}
        className={`group block !absolute top-[-3px] m-2.5 p-0 border-none bg-transparent hover:bg-transparent ${
          dismissClassName
        }`}
        style={{
          left: dismissPosition === 'left' ? 'auto' : '100%',
          right: dismissPosition === 'left' ? '100%' : 'auto',
        }}
        data-testid="onboarding-dismiss"
      >
        <CustomIcon
          name="close"
          className="w-5 h-5 rounded-sm bg-destroy-10 text-destroy-80 dark:bg-destroy-80 dark:text-destroy-10 group-hover:brightness-110"
        />
        <Tooltip position="bottom">
          Dismiss <kbd className="hotkey ml-4 dark:!bg-chalkboard-80">esc</kbd>
        </Tooltip>
      </button>
      <div
        className={`flex items-center justify-between ${className ?? ''}`}
        {...props}
      >
        <ActionButton
          Element="button"
          onClick={() =>
            previousStep && previousStep !== 'dismissed'
              ? goToPrevious()
              : dismiss()
          }
          iconStart={{
            icon:
              previousStep && previousStep !== 'dismissed'
                ? 'arrowShortLeft'
                : 'close',
            className: 'text-chalkboard-10',
            bgClassName: 'bg-destroy-80 group-hover:bg-destroy-80',
          }}
          className="hover:border-destroy-40 hover:bg-destroy-10/50 dark:hover:bg-destroy-80/50"
          data-testid="onboarding-prev"
          id="onboarding-prev"
          tabIndex={0}
        >
          {previousStep && previousStep !== 'dismissed' ? 'Back' : 'Dismiss'}
        </ActionButton>
        {stepNumber !== undefined && (
          <p className="font-mono text-xs text-center m-0">
            {stepNumber} / {onboardingPathsArray.length}
          </p>
        )}
        <ActionButton
          autoFocus
          tabIndex={0}
          Element="button"
          onClick={() => {
            if (nextStep && nextStep !== 'completed') {
              const result = onNextOverride ? onNextOverride() : goToNext()
              if (err(result)) {
                reportRejection(result)
              }
            } else {
              dismiss('completed')
            }
          }}
          iconStart={{
            icon:
              nextStep && nextStep !== 'completed'
                ? 'arrowShortRight'
                : 'checkmark',
            bgClassName: 'dark:bg-chalkboard-80',
          }}
          className="dark:hover:bg-chalkboard-80/50"
          data-testid="onboarding-next"
          id="onboarding-next"
        >
          {nextStep && nextStep !== 'completed' ? 'Next' : 'Finish'}
        </ActionButton>
      </div>
    </>
  )
}

export interface OnboardingUtilDeps {
  onboardingStatus: OnboardingStatus
  kclManager: KclManager
  systemIOActor: SystemIOActor
  settingsActor: SettingsActorType
  navigate: NavigateFunction
  executingPath?: string
}

/**
 * Accept to begin the onboarding tutorial,
 */
export function acceptOnboarding(deps: OnboardingUtilDeps) {
  // Non-path statuses should be coerced to the start path
  const onboardingStatus = !isOnboardingPath(deps.onboardingStatus)
    ? onboardingStartPath
    : deps.onboardingStatus

  deps.systemIOActor.send({
    type: SystemIOMachineEvents.bulkCreateKCLFilesAndNavigateToProject,
    data: {
      files: [
        {
          requestedProjectName: ONBOARDING_PROJECT_NAME,
          requestedFileName: DEFAULT_PROJECT_KCL_FILE,
          requestedCode: '',
        },
      ],
      override: true,
      requestedProjectName: ONBOARDING_PROJECT_NAME,
      requestedSubRoute: joinRouterPaths(PATHS.ONBOARDING, onboardingStatus),
    },
  })
}

export function needsToOnboard(
  location: ReturnType<typeof useLocation>,
  onboardingStatus: OnboardingStatus
) {
  return (
    !location.pathname.includes(String(PATHS.ONBOARDING)) &&
    (onboardingStatus.length === 0 ||
      !(onboardingStatus === 'completed' || onboardingStatus === 'dismissed'))
  )
}

export function onDismissOnboardingInvite(settingsActor: SettingsActorType) {
  settingsActor.send({
    type: 'set.app.onboardingStatus',
    data: { level: 'user', value: 'dismissed' },
  })
  void waitForToastAnimationEnd(ONBOARDING_TOAST_ID, () => {
    toast.dismiss(ONBOARDING_TOAST_ID)
  })
  toast.success(
    'Click the question mark in the lower-right corner if you ever want to do the tutorial!',
    {
      duration: 5_000,
    }
  )
}

function TutorialTip(props: PropsWithChildren<{ title: string }>) {
  return (
    <div className="border b-3 rounded p-3 text-sm">
      <h3 className="font-bold mb-1">{props.title}</h3>
      <p className="text-2">{props.children}</p>
    </div>
  )
}

export function TutorialRequestToast(
  props: OnboardingUtilDeps & { accountUrl: string }
) {
  const { settings } = useApp()
  function onAccept() {
    acceptOnboarding(props)
    toast.dismiss(ONBOARDING_TOAST_ID)
  }

  return (
    <div
      data-testid="onboarding-toast"
      id={ONBOARDING_TOAST_ID}
      className="flex flex-col justify-between gap-6 text-default"
    >
      <section className="flex items-center gap-4">
        <Logo className="w-auto h-10 flex-none" />
        <div>
          <h2 className="font-bold text-2xl">Welcome to Fugacity</h2>
          <p className="text-lg text-2">
            Build and solve your first flowsheet in a few minutes
          </p>
        </div>
      </section>
      <div className="grid grid-cols-3 gap-4">
        <TutorialTip title="Thermodynamics">
          Pick a property package and compounds from the toolbar. Calculations
          run on DWSIM's thermodynamics engine.
        </TutorialTip>
        <TutorialTip title="Flowsheet">
          Drag streams and unit operations from the Streams pane onto the
          canvas, then connect their ports.
        </TutorialTip>
        <TutorialTip title="Gibbs">
          Ask Gibbs in the right sidebar to build or edit a flowsheet for you.
        </TutorialTip>
      </div>
      <div className="flex justify-between gap-8">
        <ActionButton
          Element="button"
          iconStart={{
            icon: 'close',
            iconClassName: 'bg-destroy-80 text-6',
          }}
          data-negative-button="dismiss"
          data-testid="onboarding-not-right-now"
          name="dismiss"
          onClick={() => onDismissOnboardingInvite(settings.actor)}
        >
          Not right now
        </ActionButton>
        <p className="text-center text-2 text-xs">
          <em>
            To view your account, manage payment methods, or change tiers,
            simply{' '}
            <a
              href={props.accountUrl}
              onClick={openExternalBrowserIfDesktop(props.accountUrl)}
              target="_blank"
              rel="noreferrer"
              className="text-default underline underline-offset-2"
            >
              click here.
            </a>
          </em>
        </p>
        <ActionButton
          Element="button"
          iconStart={{
            icon: 'arrowShortRight',
          }}
          name="accept"
          onClick={onAccept}
        >
          Start tutorial
        </ActionButton>
      </div>
    </div>
  )
}

/**
 * Find the the element with a given `data-onboarding-id` attribute
 * and highlight it on mount, unhighlighting on unmount.
 */
export function useOnboardingHighlight(elementId: string) {
  useEffect(() => {
    const elementToHighlight = document.querySelector(
      `[data-${ONBOARDING_DATA_ATTRIBUTE}="${elementId}"]`
    )
    if (elementToHighlight === null) {
      console.error('Dropdown element not found')
      return
    }
    // There is an ".onboarding-highlight" class defined in index.css
    elementToHighlight?.classList.add('onboarding-highlight')

    // Remove the highlight on unmount
    return () => {
      elementToHighlight?.classList.remove('onboarding-highlight')
    }
  }, [elementId])
}

/**
 * Utility hook to set the pane state on mount and unmount.
 */
const NO_PANES: DefaultLayoutPaneID[] = []

export function useOnboardingPanes(
  onMount: DefaultLayoutPaneID[] = NO_PANES,
  onUnmount: DefaultLayoutPaneID[] = NO_PANES
) {
  const { layout } = useApp()
  useEffect(() => {
    layout.set(
      setOpenPanes(structuredClone(layout.get() || defaultLayout), onMount)
    )

    return () =>
      layout.set(
        setOpenPanes(structuredClone(layout.get() || defaultLayout), onUnmount)
      )
  }, [onMount, onUnmount, layout])
}
