import {
  BoxRenderable,
  TabSelectRenderable,
  TabSelectRenderableEvents,
  type TabSelectOption,
} from "@opentui/core"
import type { CliRenderer } from "@opentui/core"
import type { WeatherService } from "../application/weather-service.ts"
import type { CollectorState } from "../application/collector.ts"
import { createCurrentView, type CurrentView } from "./views/current-view.ts"
import { createForecastView, type ForecastView } from "./views/forecast-view.ts"
import { createAggregateView, type AggregateView } from "./views/aggregate-view.ts"
import { createStatusBar } from "./components/status-bar.ts"
import type { Renderable } from "@opentui/core"

const COLORS = {
  bg: "#1a1e2e",
  tabBg: "#141824",
  tabFocusBg: "#1e2438",
  tabSelectedBg: "#3b5998",
  tabText: "#6b7399",
  tabSelectedText: "#ffffff",
}

const TAB_OPTIONS: TabSelectOption[] = [
  { name: "Current Weather", description: "Latest weather for any country", value: "current" },
  { name: "Forecast", description: "16-day daily forecast", value: "forecast" },
  { name: "Aggregates", description: "Historical averages and std deviation", value: "aggregates" },
]

export const createApp = (renderer: CliRenderer, service: WeatherService, countryCount: number) => {
  const root = new BoxRenderable(renderer, {
    id: "app-root",
    width: "100%",
    height: "100%",
    flexDirection: "column",
    backgroundColor: COLORS.bg,
  })

  // Tab bar
  const tabBar = new TabSelectRenderable(renderer, {
    id: "tab-bar",
    width: "100%",
    tabWidth: 22,
    options: TAB_OPTIONS,
    backgroundColor: COLORS.tabBg,
    focusedBackgroundColor: COLORS.tabFocusBg,
    selectedBackgroundColor: COLORS.tabSelectedBg,
    selectedTextColor: COLORS.tabSelectedText,
    textColor: COLORS.tabText,
    showDescription: false,
    showUnderline: true,
    wrapSelection: false,
  })

  // Content area
  const contentArea = new BoxRenderable(renderer, {
    id: "content-area",
    width: "100%",
    flexGrow: 1,
    backgroundColor: COLORS.bg,
  })

  // Status bar
  const statusBar = createStatusBar(renderer, countryCount)

  // Create views
  const currentView = createCurrentView(renderer, service)
  const forecastView = createForecastView(renderer, service)
  const aggregateView = createAggregateView(renderer, service)

  // Only current view visible initially
  forecastView.container.visible = false
  aggregateView.container.visible = false

  contentArea.add(currentView.container)
  contentArea.add(forecastView.container)
  contentArea.add(aggregateView.container)

  root.add(tabBar)
  root.add(contentArea)
  root.add(statusBar.bar)

  renderer.root.add(root)

  // Active view tracking
  type ViewKey = "current" | "forecast" | "aggregates"
  let activeViewKey: ViewKey = "current"

  const views: Record<ViewKey, CurrentView | ForecastView | AggregateView> = {
    current: currentView,
    forecast: forecastView,
    aggregates: aggregateView,
  }

  const activateView = (key: ViewKey) => {
    // Hide all views
    for (const [k, v] of Object.entries(views)) {
      v.container.visible = k === key
    }
    activeViewKey = key
    views[key].activate()
  }

  // Tab selection changes the visible view
  tabBar.on(TabSelectRenderableEvents.SELECTION_CHANGED, (_: number, option: TabSelectOption) => {
    activateView(option.value as ViewKey)
  })

  tabBar.on(TabSelectRenderableEvents.ITEM_SELECTED, (_: number, option: TabSelectOption) => {
    activateView(option.value as ViewKey)
  })

  // Global keyboard: Tab cycles focus within current view, backtick/F1-F3 switch tabs
  let focusIndex = 0

  const getFocusables = (): Renderable[] => {
    return [tabBar, ...views[activeViewKey].focusables]
  }

  const setFocus = (idx: number) => {
    const focusables = getFocusables()
    if (focusables.length === 0) return
    focusIndex = ((idx % focusables.length) + focusables.length) % focusables.length
    for (let i = 0; i < focusables.length; i++) {
      if (i === focusIndex) focusables[i].focus()
      else focusables[i].blur()
    }
  }

  renderer.keyInput.on("keypress", (key) => {
    if (key.name === "tab") {
      setFocus(focusIndex + (key.shift ? -1 : 1))
      return
    }
    // F1/F2/F3 direct tab jump
    if (key.name === "f1") { tabBar.setSelectedIndex(0); activateView("current"); setFocus(0) }
    if (key.name === "f2") { tabBar.setSelectedIndex(1); activateView("forecast"); setFocus(0) }
    if (key.name === "f3") { tabBar.setSelectedIndex(2); activateView("aggregates"); setFocus(0) }
  })

  const onCollectorUpdate = (state: CollectorState) => {
    if (state.syncing) {
      statusBar.setSyncing()
      return
    }
    if (state.lastSyncAt) {
      statusBar.setSynced(state.lastSyncAt, state.errorCount)
    }
  }

  // Initial focus
  setFocus(1) // start on search input of first view
  currentView.activate()

  return { onCollectorUpdate }
}

export type App = ReturnType<typeof createApp>
