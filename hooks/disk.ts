import type { EngineInterface } from 'claude-code'

import type { SessionPlace, SessionRow } from '../types'
import { messagesOf, parseTranscript } from './sessions'

// The engine follows `$` into another file only through function declarations, so these are not arrows.

// Leaves out the `agent-*.jsonl` files that hold subagents.
const SESSION_FILE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jsonl$/
const EDGE = 64 * 1024
const MEBIBYTE = 1024 * 1024

export const sessionId = (row: SessionRow) => row.id.slice(-'.jsonl'.length - 36, -'.jsonl'.length)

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
  return (await $.session.info()).transcriptPath.replace(/[\\/][^\\/]+[\\/][^\\/]+$/, '')
}

// shortcut: reads the default WSL distro and its default user, list the distros when sessions live in another
export function wslProjects($: EngineInterface) {
  return run($, ['wsl.exe', '-e', 'sh', '-c', 'wslpath -w "$HOME/.claude/projects"'])
}

export async function scan($: EngineInterface, root: string, place: SessionPlace, old: readonly SessionRow[]) {
  const known = new Map(old.map(row => [row.id, row]))
  const rows: SessionRow[] = []
  for (const project of await $.fs.list(root)) {
    if (project.kind !== 'dir') continue
    const files = (await $.fs.list(`${root}\\${project.name}`)).filter(one => one.kind === 'file' && SESSION_FILE.test(one.name))
    const found = await Promise.all(
      files.map(async ({ name, size, mtimeMs }) => {
        const file = { id: `${root}\\${project.name}\\${name}`, place, size, lastActive: new Date(mtimeMs).toISOString() }
        const same = known.get(file.id)
        if (same?.lastActive === file.lastActive && same.size === size) return same
        const [head, tail] = await Promise.all([
          $.fs.read(file.id, { length: EDGE }),
          $.fs.read(file.id, { offset: Math.max(0, size - EDGE), length: EDGE }),
        ])
        return parseTranscript(file, head, tail)
      }),
    )
    rows.push(...found.filter(row => row !== null))
  }
  return rows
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
