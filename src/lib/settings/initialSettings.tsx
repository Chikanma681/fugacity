import { useRef } from 'react'
import type { NamedView } from '@rust/kcl-lib/bindings/NamedView'
import type { OnboardingStatus } from '@rust/kcl-lib/bindings/OnboardingStatus'
import type { GibbsMode } from '@src/lib/gibbs/types'

import { NIL as uuidNIL } from 'uuid'

import { CustomIcon } from '@src/components/CustomIcon'
import Tooltip from '@src/components/Tooltip'
import {
  DEFAULT_GIBBS_MODE,
  DEFAULT_PROJECT_NAME,
  REGEXP_UUIDV4,
} from '@src/lib/constants'
import { isDesktop } from '@src/lib/isDesktop'
import type {
  SettingProps,
  SettingsLevel,
} from '@src/lib/settings/settingsTypes'
import { Themes } from '@src/lib/theme'
import { reportRejection } from '@src/lib/trap'
import { isEnumMember } from '@src/lib/types'
import { isArray, toSync } from '@src/lib/utils'

/**
 * A setting that can be set at the user or project level
 * @constructor
 */
export class Setting<T = any> {
  /**
   * The current value of the setting, prioritizing project, then user, then default
   */
  public current: T
  public hideOnLevel: SettingProps<T>['hideOnLevel']
  public hideOnPlatform: SettingProps<T>['hideOnPlatform']
  public commandConfig: SettingProps<T>['commandConfig']
  public Component: SettingProps<T>['Component']
  public description?: string
  private validate: (v: T) => boolean
  public readonly isEnabled: (c: SettingsType) => boolean
  private _default: T
  private _user?: T
  private _project?: T

  constructor(props: SettingProps<T>) {
    this._default = props.defaultValue
    this.current = props.defaultValue
    this.validate = props.validate
    this.isEnabled = props.isEnabled || (() => true)
    this.description = props.description
    this.hideOnLevel = props.hideOnLevel
    this.hideOnPlatform = props.hideOnPlatform
    this.commandConfig = props.commandConfig
    this.Component = props.Component
  }
  /**
   * The default setting. Overridden by the user and project if set
   */
  get default(): T {
    return this._default
  }
  set default(v: T) {
    this._default = this.validate(v) ? v : this._default
    this.current = this.resolve()
  }
  /**
   * The user-level setting. Overrides the default, overridden by the project
   */
  get user(): T | undefined {
    return this._user
  }
  set user(v: T | undefined) {
    this._user = v !== undefined ? (this.validate(v) ? v : this._user) : v
    this.current = this.resolve()
  }
  /**
   * The project-level setting. Overrides the user and default
   */
  get project(): T | undefined {
    return this._project
  }
  set project(v: T | undefined) {
    this._project = v !== undefined ? (this.validate(v) ? v : this._project) : v
    this.current = this.resolve()
  }
  /**
   * @returns {T} - The value of the setting, prioritizing project, then user, then default
   * @todo - This may have issues if future settings can have a value that is valid but falsy
   */
  private resolve() {
    return this._project !== undefined
      ? this._project
      : this._user !== undefined
        ? this._user
        : this._default
  }
  /**
   * @param {SettingsLevel} level - The level to get the fallback for
   * @returns {T} - The value of the setting above the given level, falling back as needed
   */
  public getFallback(level: SettingsLevel | 'default'): T {
    return level === 'project'
      ? this._user !== undefined
        ? this._user
        : this._default
      : this._default
  }
  /**
   * For the purposes of showing the `current` label in the command bar,
   * is this setting at the given level the same as the given value?
   */
  public shouldShowCurrentLabel(
    level: SettingsLevel | 'default',
    valueToMatch: T
  ): boolean {
    return this[`_${level}`] === undefined
      ? this.getFallback(level) === valueToMatch
      : this[`_${level}`] === valueToMatch
  }
  public getParentLevel(level: SettingsLevel): SettingsLevel | 'default' {
    return level === 'project' ? 'user' : 'default'
  }
}

const MS_IN_MINUTE = 1000 * 60

export function createSettings() {
  const settings = {
    // Gotcha: If you add a new setting here, you will likely need to update rust/kcl-lib/src/settings/types/mod.rs as well.
    app: {
      /**
       * The overall appearance of the app: light, dark, or system
       */
      theme: new Setting<Themes>({
        hideOnLevel: 'project',
        defaultValue: Themes.System,
        description: 'The overall appearance of the app',
        validate: (v) => isEnumMember(v, Themes),
        commandConfig: {
          inputType: 'options',
          defaultValueFromContext: (context) => context.app.theme.current,
          options: (cmdContext, settingsContext) =>
            Object.values(Themes).map((v) => ({
              name: v,
              value: v,
              isCurrent:
                v ===
                settingsContext.app.theme[
                  cmdContext.argumentsToSubmit.level as SettingsLevel
                ],
            })),
        },
      }),
      /**
       * Whether to show the debug panel, which lets you see
       * various states of the app to aid in development
       */
      showDebugPanel: new Setting<boolean>({
        defaultValue: false,
        hideOnPlatform: 'both',
        description: 'Whether to show the debug panel, a development tool',
        validate: (v) => typeof v === 'boolean',
        commandConfig: {
          inputType: 'boolean',
        },
      }),
      showPortLegend: new Setting<boolean>({
        defaultValue: false,
        hideOnLevel: 'user',
        description: 'Whether to show the port legend on the flowsheet canvas',
        validate: (v) => typeof v === 'boolean',
        commandConfig: {
          inputType: 'boolean',
        },
      }),
      /**
       * Gibbs reasoning mode
       */
      gibbsMode: new Setting<GibbsMode>({
        defaultValue: DEFAULT_GIBBS_MODE,
        // Fast mode is disabled until its model is replaced: validate: (v) => v === 'fast' || v === 'thoughtful',
        validate: (v) => v === 'thoughtful',
        hideOnPlatform: 'both', // this setting is managed by the Gibbs pane
      }),
      /**
       * Stream resource saving behavior toggle
       */
      streamIdleMode: new Setting<number | undefined>({
        defaultValue: 5 * MS_IN_MINUTE,
        hideOnLevel: 'project',
        hideOnPlatform: 'both',
        description: 'Save bandwidth & battery',
        validate: (v) =>
          String(v) == 'undefined' ||
          (Number(v) >= 0 && Number(v) <= 60 * MS_IN_MINUTE),
        commandConfig: {
          inputType: 'options',
          defaultValueFromContext: (context) =>
            context.app.streamIdleMode.current,
          options: (cmdContext, settingsContext) =>
            [
              undefined,
              5 * 1000,
              30 * 1000,
              1 * MS_IN_MINUTE,
              2 * MS_IN_MINUTE,
              5 * MS_IN_MINUTE,
              15 * MS_IN_MINUTE,
              30 * MS_IN_MINUTE,
              60 * MS_IN_MINUTE,
            ].map((v) => ({
              name:
                v === undefined
                  ? 'Off'
                  : v < MS_IN_MINUTE
                    ? `${Math.floor(v / 1000)} seconds`
                    : `${Math.floor(v / MS_IN_MINUTE)} minutes`,
              value: v,
              isCurrent:
                v ===
                settingsContext.app.streamIdleMode[
                  cmdContext.argumentsToSubmit.level as SettingsLevel
                ],
            })),
        },
      }),
      allowOrbitInSketchMode: new Setting<boolean>({
        /** Unhide this once we make sketch mode unbreakable */
        hideOnPlatform: 'both',
        defaultValue: false,
        description: 'Toggle free camera while in sketch mode',
        validate: (v) => typeof v === 'boolean',
      }),
      onboardingStatus: new Setting<OnboardingStatus>({
        defaultValue: '',
        // TODO: this could be better but we don't have a TS side real enum
        // for this yet
        validate: (v) => typeof v === 'string',
        hideOnPlatform: 'both',
      }),
      projectDirectory: new Setting<string>({
        defaultValue: '', // gets set async in settingsUtils.ts
        description: 'The directory to save and load projects from',
        hideOnLevel: 'project',
        hideOnPlatform: 'web',
        validate: (v) =>
          typeof v === 'string' && (v.length > 0 || !isDesktop()),
        Component: ({ value, updateValue }) => {
          const inputRef = useRef<HTMLInputElement>(null)
          return (
            <div className="flex gap-4 p-1 border rounded-sm border-chalkboard-30">
              <input
                className="flex-grow text-xs px-2 bg-transparent"
                value={value}
                disabled
                data-testid="project-directory-input"
                ref={inputRef}
              />
              <button
                onClick={toSync(async () => {
                  // In desktop end-to-end tests we can't control the file picker,
                  // so we seed the new directory value in the element's dataset
                  const inputRefVal = inputRef.current?.dataset.testValue
                  if (
                    inputRef.current &&
                    inputRefVal &&
                    !isArray(inputRefVal)
                  ) {
                    updateValue(inputRefVal)
                  } else {
                    if (!window.electron) {
                      return Promise.reject(new Error("Can't open file dialog"))
                    }
                    const newPath = await window.electron.open({
                      properties: ['openDirectory', 'createDirectory'],
                      defaultPath: value,
                      title: 'Choose a new project directory',
                    })
                    if (newPath.canceled) return
                    updateValue(newPath.filePaths[0])
                  }
                }, reportRejection)}
                className="p-0 m-0 border-none hover:bg-primary/10 focus:bg-primary/10 dark:hover:bg-primary/20 dark:focus::bg-primary/20"
                data-testid="project-directory-button"
              >
                <CustomIcon name="folder" className="w-5 h-5" />
                <Tooltip position="top-right">Choose a folder</Tooltip>
              </button>
            </div>
          )
        },
      }),
      namedViews: new Setting<{ [key in string]: NamedView }>({
        defaultValue: {},
        validate: (_v) => true,
        hideOnLevel: 'user',
      }),
    },
    /**
     * Settings that affect the behavior of project management.
     */
    projects: {
      /**
       * The default project name to use when creating a new project
       */
      defaultProjectName: new Setting<string>({
        defaultValue: DEFAULT_PROJECT_NAME,
        description:
          'The default project name to use when creating a new project',
        validate: (v) => typeof v === 'string' && v.length > 0,
        commandConfig: {
          inputType: 'string',
          defaultValueFromContext: (context) =>
            context.projects.defaultProjectName.current,
        },
        hideOnLevel: 'project',
        hideOnPlatform: 'web',
      }),
      /**
       * TODO: This setting is not yet implemented.
       * It requires more sophisticated fallback logic if the user sets this setting to a
       * non-existent file. This setting is currently hardcoded to PROJECT_ENTRYPOINT.
       * The default file to open when a project is loaded
       */
      // entryPointFileName: new Setting<string>({
      //   defaultValue: PROJECT_ENTRYPOINT,
      //   description: 'The default file to open when a project is loaded',
      //   validate: (v) => typeof v === 'string' && v.length > 0,
      //   commandConfig: {
      //     inputType: 'string',
      //     defaultValueFromContext: (context) =>
      //       context.projects.entryPointFileName.current,
      //   },
      //   hideOnLevel: 'project',
      // }),
    },
    /**
     * Settings that affect the behavior of the command bar.
     */
    commandBar: {
      /**
       * Whether to include settings in the command bar
       */
      includeSettings: new Setting<boolean>({
        defaultValue: true,
        description: 'Whether to include settings in the command bar',
        hideOnPlatform: 'both',
        validate: (v) => typeof v === 'boolean',
        commandConfig: {
          inputType: 'boolean',
        },
      }),
    },
    /** Settings that affect the behavior of the entire app,
     *  beyond just modeling or navigating, for example
     *  NOTE: before using the project id for anything, check it isn't the
     *  NIL uuid, which is the default value.
     */
    meta: {
      id: new Setting<string>({
        hideOnLevel: 'user',
        defaultValue: uuidNIL,
        description: 'The unique project identifier',
        // Never allow the user to change the id, only view it.
        validate: (v) => REGEXP_UUIDV4.test(v),
        Component: ({ value }) => {
          return (
            <div className="flex gap-4 p-1 border rounded-sm border-chalkboard-30">
              <input
                className="flex-grow text-xs px-2 bg-chalkboard-30 dark:bg-chalkboard-80 cursor-not-allowed"
                value={value}
                disabled
                data-testid="project-id"
              />
            </div>
          )
        },
      }),
    },
  }

  return settings
}

export type SettingsType = ReturnType<typeof createSettings>
