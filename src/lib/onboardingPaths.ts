import type { OnboardingStatus } from '@rust/kcl-lib/bindings/OnboardingStatus'

export type OnboardingPath = OnboardingStatus & `/${string}`
export type DesktopOnboardingPath = OnboardingPath & `/desktop${string}`

// companion to "desktop routes" in `OnboardingRoutes` enum in Rust
export const desktopOnboardingPaths: Record<string, DesktopOnboardingPath> = {
  welcome: '/desktop',
  flowsheet: '/desktop/flowsheet',
  propertyPackage: '/desktop/property-package',
  compounds: '/desktop/compounds',
  feedStream: '/desktop/feed-stream',
  heater: '/desktop/heater',
  connect: '/desktop/connect',
  specify: '/desktop/specify',
  run: '/desktop/run',
  results: '/desktop/results',
  gibbs: '/desktop/gibbs',
  conclusion: '/desktop/conclusion',
}

export const onboardingPaths = {
  desktop: desktopOnboardingPaths,
}
/** Whatever the first onboarding path on the current platform is. */
export const onboardingStartPath = Object.values(onboardingPaths['desktop'])[0]

export const isOnboardingPath = (input: string): input is OnboardingStatus => {
  return Object.values(onboardingPaths)
    .flatMap((o) => Object.values(o))
    .includes(input as OnboardingPath)
}
