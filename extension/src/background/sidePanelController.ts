import browser from 'webextension-polyfill'

import {
  DEFAULT_PANEL_SCOPE,
  getPanelScope,
  type PanelScope,
} from '../shared/extensionSettings'

const panelEnabledTabs = new Set<number>()
const tabsWithoutPanel = new Set<number>()
let panelScope: PanelScope = DEFAULT_PANEL_SCOPE
let scopeVersion = 0

type SidePanelApi = typeof chrome.sidePanel & {
  close?: (options: { tabId?: number; windowId?: number }) => Promise<void>
}

type FirefoxBrowser = typeof browser & {
  sidebarAction?: {
    close?: () => Promise<void>
    open?: () => Promise<void>
  }
}

function getSidePanelApi(): SidePanelApi | undefined {
  return globalThis.chrome?.sidePanel as SidePanelApi | undefined
}

/**
 * openPanelOnActionClick opens the panel without firing action.onClicked and
 * does not grant activeTab (crbug.com/40916430). The toolbar click has to
 * reach this worker so sidePanel.open() runs in that user gesture.
 */
function disableOpenOnActionClick(): void {
  void getSidePanelApi()
    ?.setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => undefined)
}

disableOpenOnActionClick()

void getPanelScope()
  .then((scope) => {
    if (scopeVersion === 0) panelScope = scope
  })
  .catch(() => undefined)

async function setSidePanelEnabledForTab(tabId: number, enabled: boolean): Promise<void> {
  await getSidePanelApi()?.setOptions({ tabId, enabled }).catch(() => undefined)
}

async function closeGlobalSidePanel(options: { tabId?: number; windowId?: number }): Promise<void> {
  const sidePanel = getSidePanelApi()
  if (typeof sidePanel?.close === 'function') {
    // A globally open panel (always_open / manifest default_path) is closed by
    // windowId. close({ tabId }) rejects on Chrome 145+ when only a global panel
    // is open, so windowId must come first.
    if (options.windowId != null) {
      await sidePanel.close({ windowId: options.windowId }).catch(() => undefined)
    }
    if (options.tabId != null) {
      await sidePanel.close({ tabId: options.tabId }).catch(() => undefined)
    }
  }

  const sidebarAction = (browser as FirefoxBrowser).sidebarAction
  if (typeof sidebarAction?.close === 'function') {
    await sidebarAction.close().catch(() => undefined)
  }
}

export async function applyPanelScope(scope: PanelScope): Promise<void> {
  scopeVersion += 1
  panelScope = scope
  const sidePanel = getSidePanelApi()
  await sidePanel?.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined)

  if (scope === 'always_open') {
    await sidePanel?.setOptions({ enabled: true }).catch(() => undefined)
    return
  }

  // Keep the panel globally enabled so sidePanel.open() from the toolbar click
  // is not rejected. open({ tabId }) still limits that open to one tab.
  await sidePanel?.setOptions({ enabled: true }).catch(() => undefined)
  const tabs = await browser.tabs.query({})
  await Promise.all(
    (tabs ?? []).map(async (tab) => {
      if (tab.id == null) return
      if (tabsWithoutPanel.has(tab.id)) {
        await setSidePanelEnabledForTab(tab.id, false)
      }
    }),
  )

  try {
    const current = await browser.windows.getCurrent()
    if (current?.id != null) {
      await closeGlobalSidePanel({ windowId: current.id })
    }
  } catch {
    // No current window while the worker is starting.
  }
}

export async function initializeSidePanel(): Promise<void> {
  const scope = await getPanelScope()
  await applyPanelScope(scope)
}

export interface ToolbarActionTab {
  id?: number
  windowId?: number
  url?: string
  title?: string
  favIconUrl?: string
}

export interface ToolbarActionHandlers {
  rememberInvokedTab: (tab: ToolbarActionTab) => void
  openPanel: (tab: ToolbarActionTab) => void
  notifyPanel: () => void
}

/** Runs in the click turn. Nothing here may await before the panel opens. */
export function handleToolbarActionClick(
  tab: ToolbarActionTab,
  handlers: ToolbarActionHandlers,
): void {
  if (tab.id == null) return
  handlers.rememberInvokedTab(tab)
  handlers.openPanel(tab)
  handlers.notifyPanel()
}

/**
 * Open the side panel from action.onClicked. Call this synchronously — awaiting
 * first drops the user gesture, and activeTab is only granted for that click.
 * Page text is read later, on submit, with scripting under that grant.
 */
export function openPanelFromActionClick(tab: { id?: number; windowId?: number }): void {
  if (tab.id == null) return
  tabsWithoutPanel.delete(tab.id)

  const sidePanel = getSidePanelApi()
  if (sidePanel?.open) {
    const perTab = panelScope === 'per_tab'
    if (perTab) panelEnabledTabs.add(tab.id)
    const target =
      perTab || tab.windowId == null ? { tabId: tab.id } : { windowId: tab.windowId }
    let opened: Promise<void>
    try {
      opened = Promise.resolve(sidePanel.open(target))
    } catch (error) {
      opened = Promise.reject(error)
    }
    if (perTab) {
      void sidePanel.setOptions({ tabId: tab.id, enabled: true }).catch(() => undefined)
      void opened.catch(() =>
        sidePanel
          .setOptions({ tabId: tab.id, enabled: true })
          .then(() => sidePanel.open(target))
          .catch(() => undefined),
      )
    } else {
      void opened.catch(() => undefined)
    }
    return
  }

  const sidebarAction = (browser as FirefoxBrowser).sidebarAction
  if (typeof sidebarAction?.open === 'function') {
    void sidebarAction.open().catch(() => undefined)
  }
}

export async function openPanelForTab(tabId: number): Promise<void> {
  tabsWithoutPanel.delete(tabId)
  if (panelScope === 'per_tab') {
    panelEnabledTabs.add(tabId)
  }
  await setSidePanelEnabledForTab(tabId, true)
  await getSidePanelApi()?.open({ tabId }).catch(() => undefined)
}

export async function openUrlWithoutSidePanel(
  url: string,
  windowId?: number,
): Promise<number | undefined> {
  const tab = await browser.tabs.create({
    url,
    active: false,
    ...(windowId != null ? { windowId } : {}),
  })
  if (tab.id == null) return undefined

  tabsWithoutPanel.add(tab.id)
  await setSidePanelEnabledForTab(tab.id, false)
  await browser.tabs.update(tab.id, { active: true }).catch(() => undefined)
  await closeGlobalSidePanel({
    tabId: tab.id,
    windowId: tab.windowId ?? windowId,
  })
  return tab.id
}

export async function handleTabActivated(tabId: number, windowId: number): Promise<void> {
  if (tabsWithoutPanel.has(tabId)) {
    await setSidePanelEnabledForTab(tabId, false)
    await closeGlobalSidePanel({ tabId, windowId })
    return
  }
  if (panelScope === 'per_tab') {
    await setSidePanelEnabledForTab(tabId, true)
  }
}

export async function handleNewTab(tabId: number): Promise<void> {
  const scope = await getPanelScope()
  if (scope === 'per_tab') {
    await setSidePanelEnabledForTab(tabId, false)
  }
}

export function handleTabRemoved(tabId: number): void {
  panelEnabledTabs.delete(tabId)
  tabsWithoutPanel.delete(tabId)
}
