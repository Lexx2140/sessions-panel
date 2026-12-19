import type { SessionAction, SessionRow, SessionSummary, SessionView } from '../types'

export const NO_FOLDER = 'No folder'
export const ANY = 'any'
export const NO_SECTION = 'none'

type ListedSession = {
  sessionId: string
  title?: string
  label?: string
  cwd?: string
  isArchived?: boolean
  group?: { id: string; name: string } | null
  nestedUnder?: string
  lastActivityAt?: string
}

const WORKTREE = /[\\/]\.claude[\\/]worktrees[\\/].*$/
const APP_MADE_FOLDER = /[\\/]scratch-workspaces[\\/]/

const folderOf = (cwd: string) =>
  cwd === '' || APP_MADE_FOLDER.test(cwd)
    ? NO_FOLDER
    : cwd.replace(WORKTREE, '').replace(/^[a-z]:/, drive => drive.toUpperCase())

export const parseRows = (json: string): SessionRow[] =>
  (JSON.parse(json) as ListedSession[]).map(one => ({
    id: one.sessionId,
    place: 'app',
    startedIn: 'Claude app',
    title: one.title || 'Untitled',
    label: one.label ?? '',
    cwd: one.cwd ?? '',
    folder: folderOf(one.cwd ?? ''),
    section: one.group ?? null,
    isArchived: one.isArchived === true,
    isWorktree: WORKTREE.test(one.cwd ?? ''),
    parent: one.nestedUnder ?? null,
    lastActive: one.lastActivityAt ?? '',
    size: 0,
    disk: 0,
  }))

type TranscriptLine = {
  type?: string
  isMeta?: boolean
  isSidechain?: boolean
  customTitle?: string
  aiTitle?: string
  message?: { content?: string | { type?: string; text?: string }[] }
}

const linesOf = (chunk: string, kinds: RegExp) =>
  chunk.split('\n').flatMap(line => {
    if (!kinds.test(line)) return []
    try {
      return [JSON.parse(line) as TranscriptLine]
    } catch {
      return [] // a line the read range cut
    }
  })

export const messagesOf = (chunk: string) =>
  linesOf(chunk, /"type":"(user|assistant)"/).flatMap(line => {
    if ((line.type !== 'user' && line.type !== 'assistant') || line.isMeta || line.isSidechain) return []
    const content = line.message?.content ?? ''
    const text = typeof content === 'string' ? content : content.map(block => (block.type === 'text' ? block.text : '')).join('\n')
    return text.trim() === '' ? [] : [`[${line.type}] ${text.trim()}`]
  })

// The desktop app lists its own sessions, and `sdk-cli` ones are scripted runs.
const STARTED_IN: Record<string, string> = { 'claude-vscode': 'VS Code', cli: 'Terminal' }

/** A row from a transcript file's first and last part, or null for one that is not listed from disk. */
export const parseTranscript = (
  file: { id: string; place: SessionRow['place']; lastActive: string; size: number },
  head: string,
  tail: string,
): SessionRow | null => {
  const field = (name: string) => {
    const found = new RegExp(`"${name}":("(?:[^"\\\\]|\\\\.)*")`).exec(head)?.[1]
    return found === undefined ? '' : (JSON.parse(found) as string)
  }
  const startedIn = STARTED_IN[field('entrypoint')]
  if (startedIn === undefined) return null
  const titles = linesOf(tail, /"type":"(custom|ai)-title"/)
  const cwd = field('cwd')
  return {
    ...file,
    startedIn,
    title:
      titles.findLast(line => line.type === 'custom-title')?.customTitle ||
      titles.findLast(line => line.type === 'ai-title')?.aiTitle ||
      messagesOf(head)[0]?.replace(/^\[\w+\] /, '').slice(0, 80) ||
      'Untitled',
    label: '',
    cwd,
    folder: folderOf(cwd),
    section: null,
    isArchived: false,
    isWorktree: WORKTREE.test(cwd),
    parent: null,
    disk: 0, // the scan knows it
  }
}

/** The day in the user's own time zone; the app and the files give UTC. */
export const localDay = (iso: string) => (iso === '' ? '' : new Date(iso).toLocaleDateString('sv-SE'))

export const MEBIBYTE = 1024 * 1024

export const diskText = (bytes: number) => (bytes < MEBIBYTE ? `${bytes / 1024} KB` : `${(bytes / MEBIBYTE).toFixed(1)} MB`)

/** Bytes on disk per `project/session`, from Linux's lines of 512-byte blocks and path. */
export const diskOf = (lines: string[]) => {
  const disk: Record<string, number> = {}
  for (const line of lines) {
    const [, blocks, session] = /^(\d+) ([^/]+\/[0-9a-f-]{36})(?:\.jsonl$|\/)/.exec(line) ?? []
    if (session !== undefined) disk[session] = (disk[session] ?? 0) + Number(blocks) * 512
  }
  return disk
}

export const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder

const ORDER: Record<SessionView['sort'], (a: SessionRow, b: SessionRow) => number> = {
  recent: (a, b) => b.lastActive.localeCompare(a.lastActive),
  oldest: (a, b) => a.lastActive.localeCompare(b.lastActive),
  title: (a, b) => a.title.localeCompare(b.title),
  largest: (a, b) => b.disk - a.disk,
}

export const visibleRows = (
  rows: readonly SessionRow[],
  view: SessionView,
  summaries: Readonly<Record<string, SessionSummary>>,
): SessionRow[] => {
  const words = view.text.toLowerCase().split(/\s+/).filter(Boolean)
  return rows
    .filter(row => view.show === 'all' || row.isArchived === (view.show === 'archived'))
    .filter(row => view.place === ANY || row.place === view.place)
    .filter(row => view.folder === ANY || row.folder === view.folder)
    .filter(row => view.section === ANY || (row.section?.id ?? NO_SECTION) === view.section)
    .filter(row => {
      const text = [row.title, row.folder, row.section?.name, summaries[row.id]?.summary].join(' ').toLowerCase()
      return words.every(word => text.includes(word))
    })
    .sort(ORDER[view.sort])
}

export const hasNewTitle = (row: SessionRow, made: SessionSummary | undefined): made is SessionSummary =>
  made !== undefined && made.title !== '' && made.title !== row.title

/** The picked rows an action applies to: only the app's own sessions can be archived. */
export const rowsFor = (
  action: SessionAction,
  rows: readonly SessionRow[],
  summaries: Readonly<Record<string, SessionSummary>>,
) =>
  rows.filter(row => {
    const made = summaries[row.id]
    if (action === 'archive') return row.place === 'app' && !row.isArchived
    if (action === 'restore') return row.isArchived
    if (action === 'rename') return hasNewTitle(row, made)
    if (action === 'summarize') return made?.lastActive !== row.lastActive
    return true
  })

// The cursor stands in the answer's own header, never in the transcript below it.
export const olderPage = (page: string) => /^Pass before_uuid="([^"]+)"/m.exec(page.split('\n', 3).join('\n'))?.[1]

const HEAD = 6_000
const TAIL = 10_000

// The start says what was asked, the end how it went. The app's own setup text would crowd out the first request.
export const excerpt = (transcript: string) => {
  const text = transcript.replace(/<system-reminder>[\s\S]*?<\/system-reminder>\s*/g, '')
  return text.length <= HEAD + TAIL ? text : `${text.slice(0, HEAD)}\n[... cut ...]\n${text.slice(-TAIL)}`
}

export const parseSummary = (reply: string, lastActive: string): SessionSummary => {
  const { title, summary } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as Record<string, unknown>
  if (typeof title !== 'string' || typeof summary !== 'string' || summary.trim() === '')
    throw new Error('the reply had no summary')
  return { title: title.trim(), summary: summary.trim(), lastActive }
}
