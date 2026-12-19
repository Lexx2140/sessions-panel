/** Where a session is kept: by the desktop app, or as a transcript file on Windows or in WSL. */
export type SessionPlace = 'app' | 'windows' | 'wsl'

export type SessionRow = {
  /** The app's session id, or the transcript file's path. */
  id: string
  place: SessionPlace
  /** What the session was started in: `Claude app`, `VS Code` or `Terminal`. */
  startedIn: string
  title: string
  label: string
  cwd: string
  /** The project's folder: `cwd` without a worktree's part, or `No folder`. */
  folder: string
  section: { id: string; name: string } | null
  isArchived: boolean
  isWorktree: boolean
  parent: string | null
  lastActive: string
  /** The transcript file's bytes; 0 for the app's own. */
  size: number
  /** Bytes on disk of the transcript and its side folder, what a delete frees; 0 for the app's own. */
  disk: number
}

export type SessionSummary = { summary: string; title: string; lastActive: string }

export type SessionView = {
  text: string
  place: SessionPlace | 'any'
  folder: string
  section: string
  show: 'active' | 'archived' | 'all'
  sort: 'recent' | 'oldest' | 'title' | 'largest'
}

export type SessionAction = 'summarize' | 'rename' | 'archive' | 'restore' | 'delete'

export type SessionPanel = {
  picked: string[]
  drawn: number
  ask: { action: SessionAction; ids: string[]; isBulk: boolean } | null
  work: { action: SessionAction; ids: string[]; done: number; isStopping: boolean } | null
  isLoading: boolean
  problems: string[]
  notice: { text: string; isError: boolean } | null
}

declare module 'claude-code' {
  interface PluginState {
    'sessions-panel': {
      rows: Shaped<SessionRow[]>
      summaries: Shaped<Record<string, SessionSummary>>
      view: Shaped<SessionView>
      panel: Shaped<SessionPanel>
    }
  }
}
