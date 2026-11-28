type AppFolderNameOptions = {
  packageName: string
  platform: string
  isStaging: boolean
  isStagingOrDebug: boolean
  appIdBase?: string
}

export const getAppFolderName = ({
  packageName,
  platform,
  isStaging,
  isStagingOrDebug,
  appIdBase = 'com.fugacity.app',
}: AppFolderNameOptions) => {
  const appId = isStaging
    ? `${appIdBase}-staging`
    : isStagingOrDebug
      ? `${appIdBase}-local`
      : appIdBase

  return platform === 'linux' ? packageName : appId
}
