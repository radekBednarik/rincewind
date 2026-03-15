import { BoxRenderable, TextRenderable } from "@opentui/core"
import type { CliRenderer } from "@opentui/core"

const COLORS = {
  bg: "#0f1117",
  text: "#6b7399",
  accent: "#7aa2f7",
  syncing: "#e0af68",
  error: "#f7768e",
}

export const createStatusBar = (renderer: CliRenderer, countryCount: number) => {
  const bar = new BoxRenderable(renderer, {
    id: "status-bar",
    width: "100%",
    height: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: COLORS.bg,
    paddingX: 1,
  })

  const leftText = new TextRenderable(renderer, {
    id: "status-left",
    content: `Countries: ${countryCount}  |  Syncing...`,
    fg: COLORS.text,
    flexGrow: 1,
  })

  const rightText = new TextRenderable(renderer, {
    id: "status-right",
    content: "Tab: next focus  Shift+Tab: prev  Ctrl+C: quit",
    fg: COLORS.text,
  })

  bar.add(leftText)
  bar.add(rightText)

  const setSyncing = () => {
    leftText.content = `Countries: ${countryCount}  |  Syncing...`
    leftText.fg = COLORS.syncing
  }

  const setSynced = (lastSyncAt: number, errorCount: number) => {
    const time = new Date(lastSyncAt).toLocaleTimeString()
    const errPart = errorCount > 0 ? `  Errors: ${errorCount}` : ""
    leftText.content = `Countries: ${countryCount}  |  Last sync: ${time}${errPart}`
    leftText.fg = errorCount > 0 ? COLORS.error : COLORS.accent
  }

  const setMessage = (msg: string) => {
    leftText.content = msg
    leftText.fg = COLORS.text
  }

  return { bar, setSyncing, setSynced, setMessage }
}

export type StatusBar = ReturnType<typeof createStatusBar>
