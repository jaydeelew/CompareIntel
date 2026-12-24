/**
 * Copy for the Advanced settings notice shown when a selected model does not
 * accept temperature. Max output tokens still apply; Top P depends on the model.
 */

export function formatModelNameList(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
}

export function shouldShowAdvancedSettingsLimitedNotice(options: {
  temperature: number
  topP: number
  noTemperatureModelCount: number
  showImageConfig?: boolean
}): boolean {
  if (options.showImageConfig) return false
  if (options.noTemperatureModelCount === 0) return false
  return options.temperature !== 0.7 || options.topP !== 1
}

export function formatAdvancedSettingsLimitedNotice(names: string[]): string {
  const list = formatModelNameList(names)
  const verb = names.length === 1 ? 'ignores' : 'ignore'
  return `${list} ${verb} temperature. Top P is ignored when a model does not support it. Max output tokens still apply.`
}
