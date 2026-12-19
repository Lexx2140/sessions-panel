import type { EngineInterface } from 'claude-code'

import type { SessionPlace, SessionRow } from '../types'
import { MEBIBYTE, diskOf, messagesOf, parseTranscript } from './sessions'

// The engine follows `$` into another file only through function declarations, so these are not arrows.

// Leaves out the `agent-*.jsonl` files that hold subagents.
const SESSION_FILE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jsonl$/
const EDGE = 64 * 1024

export const sessionId = (row: SessionRow) => row.id.slice(-'.jsonl'.length - 36, -'.jsonl'.length)

// Single quotes keep `$` in a folder name from running as code. PowerShell also ends such a string at a curly quote.
export const resumeCommand = (row: SessionRow) => {
  const folder = row.place === 'wsl' ? row.cwd.replaceAll("'", "'\\''") : row.cwd.replace(/['‘’‚‛]/g, '$&$&')
  return `cd '${folder}'; claude --resume ${sessionId(row)}`
}

async function run($: EngineInterface, argv: string[], env: Record<string, string> = {}) {
  const { exitCode, stdout, stderr } = await $.process.run(argv, { env, timeoutMs: 60_000 })
  if (exitCode !== 0) throw new Error((stderr || stdout).replaceAll('\0', '').trim() || `${argv[0]} failed (${exitCode})`)
  return stdout.trim()
}

function powershell($: EngineInterface, script: string, env: Record<string, string>) {
  return run($, ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference="Stop"; ${script}`], env)
}

/** `<projects>\<project>\<session>.jsonl` is where this session's own transcript stands. */
export async function windowsProjects($: EngineInterface) {
  return { root: (await $.session.info()).transcriptPath.replace(/[\\/][^\\/]+[\\/][^\\/]+$/, ''), linuxDisk: null }
}

// shortcut: reads the default WSL distro and its default user, list the distros when sessions live in another
// Linux adds up the sizes itself: opening every side folder over the Windows path to WSL takes seconds.
export async function wslProjects($: EngineInterface) {
  const projects = '"$HOME/.claude/projects"'
  const script = `wslpath -w ${projects} && cd ${projects} && { find . -type f -printf '%b %P\\n'; true; }`
  const [root = '', ...lines] = (await run($, ['wsl.exe', '-e', 'sh', '-c', script])).split('\n')
  return { root, linuxDisk: diskOf(lines) }
}

// shortcut: counts whole 4 KB blocks, ask Windows for the real size if these folders are ever compressed
const onDisk = (size: number) => Math.ceil(size / 4096) * 4096

async function folderDisk($: EngineInterface, folder: string): Promise<number> {
  const entries = await $.fs.list(folder).catch(() => [])
  const sizes = await Promise.all(
    entries.map(one => (one.kind === 'dir' ? folderDisk($, `${folder}\\${one.name}`) : onDisk(one.size))),
  )
  return sizes.reduce((sum, size) => sum + size, 0)
}

export async function scan(
  $: EngineInterface,
  { root, linuxDisk }: { root: string; linuxDisk: Record<string, number> | null },
  place: SessionPlace,
  old: readonly SessionRow[],
) {
  const known = new Map(old.map(row => [row.id, row]))
  const rows: SessionRow[] = []
  // One locked file or folder must not hide the others, and keeps the rows it had.
  let unread = 0
  for (const project of await $.fs.list(root)) {
    if (project.kind !== 'dir') continue
    const folder = `${root}\\${project.name}\\`
    const entries = await $.fs.list(folder.slice(0, -1)).catch(() => null)
    if (entries === null) {
      unread += 1
      rows.push(...old.filter(row => row.id.startsWith(folder)))
      continue
    }
    const sideFolders = new Set(entries.filter(one => one.kind === 'dir').map(one => one.name))
    const files = entries.filter(one => one.kind === 'file' && SESSION_FILE.test(one.name))
    const found = await Promise.all(
      files.map(async ({ name, size, mtimeMs }) => {
        const file = { id: folder + name, place, size, lastActive: new Date(mtimeMs).toISOString() }
        const same = known.get(file.id)
        const addDisk = async (row: SessionRow) => {
          const session = sessionId(row)
          if (linuxDisk !== null) return { ...row, disk: linuxDisk[`${project.name}/${session}`] ?? 0 }
          return { ...row, disk: onDisk(size) + (sideFolders.has(session) ? await folderDisk($, folder + session) : 0) }
        }
        if (same?.lastActive === file.lastActive && same.size === size) return addDisk(same)
        try {
          const [head, tail] = await Promise.all([
            $.fs.read(file.id, { length: EDGE }),
            $.fs.read(file.id, { offset: Math.max(0, size - EDGE), length: EDGE }),
          ])
          const row = parseTranscript(file, head, tail)
          return row && (await addDisk(row))
        } catch {
          unread += 1
          return same ?? null
        }
      }),
    )
    rows.push(...found.filter(row => row !== null))
  }
  return { rows, unread }
}

// shortcut: a file over 2 MiB gives its first and last MiB, enough for a summary's start and end
export async function readMessages($: EngineInterface, row: SessionRow) {
  const parts =
    row.size <= 2 * MEBIBYTE
      ? [await $.fs.read(row.id, { length: 2 * MEBIBYTE })]
      : await Promise.all([
          $.fs.read(row.id, { length: MEBIBYTE }),
          $.fs.read(row.id, { offset: row.size - MEBIBYTE, length: MEBIBYTE }),
        ])
  const messages = parts.flatMap(messagesOf)
  if (messages.length === 0) throw new Error('it has no readable messages')
  return messages.join('\n')
}

// Claude Code stores a title as one more line. Keeping the file's time keeps the session's place in lists.
export async function renameFile($: EngineInterface, row: SessionRow, title: string) {
  await powershell(
    $,
    '$file=Get-Item -LiteralPath $env:SP_FILE; $time=$file.LastWriteTimeUtc; [IO.File]::AppendAllText($env:SP_FILE, $env:SP_LINE + "`n"); $file.LastWriteTimeUtc=$time',
    { SP_FILE: row.id, SP_LINE: JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: sessionId(row) }) },
  )
}

// Windows drops the file for good when the Recycle Bin is off for its drive, and always over the WSL path.
export async function deleteFile($: EngineInterface, row: SessionRow) {
  const now = await $.fs.stat(row.id)
  if (now.size !== row.size || new Date(now.mtimeMs).toISOString() !== row.lastActive)
    throw new Error('it changed since the list was loaded, so it may be in use. Refresh and try again.')
  await powershell(
    $,
    'Add-Type -AssemblyName Microsoft.VisualBasic; $fs=[Microsoft.VisualBasic.FileIO.FileSystem]; $side=$env:SP_FILE -replace "\\.jsonl$",""; $fs::DeleteFile($env:SP_FILE,"OnlyErrorDialogs","SendToRecycleBin"); if (Test-Path -LiteralPath $side -PathType Container) { $fs::DeleteDirectory($side,"OnlyErrorDialogs","SendToRecycleBin") }',
    { SP_FILE: row.id },
  )
}
