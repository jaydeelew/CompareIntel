import { beforeEach, describe, expect, it, vi } from 'vitest'

const tabsCreate = vi.fn()
const tabsUpdate = vi.fn()
const tabsQuery = vi.fn()
const windowsGetCurrent = vi.fn()
const sidebarClose = vi.fn()
const sidebarOpen = vi.fn()

vi.mock('webextension-polyfill', () => ({
  default: {
    tabs: {
      create: (...args: unknown[]) => tabsCreate(...args),
      update: (...args: unknown[]) => tabsUpdate(...args),
      query: (...args: unknown[]) => tabsQuery(...args),
    },
    windows: {
      getCurrent: (...args: unknown[]) => windowsGetCurrent(...args),
    },
    storage: {
      local: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn(),
      },
    },
    sidebarAction: {
      close: (...args: unknown[]) => sidebarClose(...args),
      open: (...args: unknown[]) => sidebarOpen(...args),
    },
  },
}))

import {
  applyPanelScope,
  handleToolbarActionClick,
  openPanelFromActionClick,
  openUrlWithoutSidePanel,
} from '../sidePanelController'

describe('openUrlWithoutSidePanel', () => {
  beforeEach(() => {
    tabsCreate.mockReset()
    tabsUpdate.mockReset()
    tabsQuery.mockReset()
    windowsGetCurrent.mockReset()
    sidebarClose.mockReset()
    sidebarOpen.mockReset()
    tabsCreate.mockResolvedValue({ id: 42, windowId: 7 })
    tabsUpdate.mockResolvedValue({ id: 42, windowId: 7 })
    tabsQuery.mockResolvedValue([])
    windowsGetCurrent.mockResolvedValue({ id: 1 })
    sidebarClose.mockResolvedValue(undefined)
    sidebarOpen.mockResolvedValue(undefined)
  })

  it('opens the tab with the side panel disabled and closed', async () => {
    const setOptions = vi.fn().mockResolvedValue(undefined)
    const close = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('chrome', {
      sidePanel: { setOptions, close },
    })

    const tabId = await openUrlWithoutSidePanel('https://compareintel.com/?handoff=1')
    expect(tabId).toBe(42)

    expect(tabsCreate).toHaveBeenCalledWith({
      url: 'https://compareintel.com/?handoff=1',
      active: false,
    })
    expect(setOptions).toHaveBeenCalledWith({ tabId: 42, enabled: false })
    expect(tabsUpdate).toHaveBeenCalledWith(42, { active: true })
    expect(close).toHaveBeenCalledWith({ windowId: 7 })
    expect(close).toHaveBeenCalledWith({ tabId: 42 })
    expect(sidebarClose).toHaveBeenCalled()

    const setOptionsOrder = setOptions.mock.invocationCallOrder[0]
    const updateOrder = tabsUpdate.mock.invocationCallOrder[0]
    const closeOrder = close.mock.invocationCallOrder[0]
    expect(setOptionsOrder).toBeLessThan(updateOrder)
    expect(updateOrder).toBeLessThan(closeOrder)

    vi.unstubAllGlobals()
  })

  it('creates the tab in the provided window', async () => {
    const setOptions = vi.fn().mockResolvedValue(undefined)
    const close = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('chrome', {
      sidePanel: { setOptions, close },
    })

    await openUrlWithoutSidePanel('https://compareintel.com/?handoff=1', 7)

    expect(tabsCreate).toHaveBeenCalledWith({
      url: 'https://compareintel.com/?handoff=1',
      active: false,
      windowId: 7,
    })

    vi.unstubAllGlobals()
  })
})

describe('toolbar action click', () => {
  beforeEach(() => {
    tabsQuery.mockReset()
    windowsGetCurrent.mockReset()
    sidebarOpen.mockReset()
    tabsQuery.mockResolvedValue([])
    windowsGetCurrent.mockResolvedValue({ id: 1 })
    sidebarOpen.mockResolvedValue(undefined)
  })

  it('remembers the tab and opens the panel before notifying, with no await', () => {
    const order: string[] = []
    handleToolbarActionClick(
      { id: 3, windowId: 1, url: 'https://example.com/docs', title: 'Docs' },
      {
        rememberInvokedTab: () => order.push('remember'),
        openPanel: () => order.push('open'),
        notifyPanel: () => order.push('notify'),
      },
    )
    expect(order).toEqual(['remember', 'open', 'notify'])
  })

  it('ignores a click that has no tab id', () => {
    const rememberInvokedTab = vi.fn()
    const openPanel = vi.fn()
    const notifyPanel = vi.fn()
    handleToolbarActionClick({}, { rememberInvokedTab, openPanel, notifyPanel })
    expect(rememberInvokedTab).not.toHaveBeenCalled()
    expect(openPanel).not.toHaveBeenCalled()
    expect(notifyPanel).not.toHaveBeenCalled()
  })

  it('turns off openPanelOnActionClick so the click grants activeTab', async () => {
    const setPanelBehavior = vi.fn().mockResolvedValue(undefined)
    const setOptions = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('chrome', {
      sidePanel: { setPanelBehavior, setOptions, open: vi.fn(), close: vi.fn() },
    })

    await applyPanelScope('always_open')

    expect(setPanelBehavior).toHaveBeenCalledWith({ openPanelOnActionClick: false })
    expect(setOptions).toHaveBeenCalledWith({ enabled: true })
    vi.unstubAllGlobals()
  })

  it('opens the window panel synchronously for keep-open-across-tabs', async () => {
    const open = vi.fn().mockResolvedValue(undefined)
    const setPanelBehavior = vi.fn().mockResolvedValue(undefined)
    const setOptions = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('chrome', {
      sidePanel: { open, setPanelBehavior, setOptions, close: vi.fn() },
    })
    await applyPanelScope('always_open')
    open.mockClear()

    openPanelFromActionClick({ id: 5, windowId: 9 })

    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith({ windowId: 9 })
    vi.unstubAllGlobals()
  })

  it('opens only the clicked tab when the panel is per-tab', async () => {
    const open = vi.fn().mockResolvedValue(undefined)
    const setPanelBehavior = vi.fn().mockResolvedValue(undefined)
    const setOptions = vi.fn().mockResolvedValue(undefined)
    const close = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('chrome', {
      sidePanel: { open, setPanelBehavior, setOptions, close },
    })
    await applyPanelScope('per_tab')
    open.mockClear()
    setOptions.mockClear()

    openPanelFromActionClick({ id: 5, windowId: 9 })

    expect(open).toHaveBeenCalledWith({ tabId: 5 })
    expect(setOptions).toHaveBeenCalledWith({ tabId: 5, enabled: true })
    const openOrder = open.mock.invocationCallOrder[0]
    const enableOrder = setOptions.mock.invocationCallOrder[0]
    expect(openOrder).toBeLessThan(enableOrder)
    vi.unstubAllGlobals()
  })

  it('opens the Firefox sidebar when Chrome sidePanel is unavailable', () => {
    vi.stubGlobal('chrome', {})
    openPanelFromActionClick({ id: 4, windowId: 2 })
    expect(sidebarOpen).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})
