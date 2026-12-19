// Runs the app's own PowerShell script on temporary files: node check.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const page = fs.readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8').replaceAll('\r\n', '\n') // git may have changed the line endings
const script = /id="ps">([\s\S]*?)<\/script>/.exec(page)[1]
const ps = request => JSON.parse(Buffer.from(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
  { input: JSON.stringify(request), encoding: 'utf8' }), 'base64').toString('utf8'))

const diskOf = new Function(`${/const diskOf = [\s\S]*?\n}\n/.exec(page)[0]} return diskOf`)()
const session = '-srv-shop/00000001-0000-4000-8000-000000000000'
assert.deepEqual(diskOf([`8 ${session}.jsonl`, `16 ${session}/subagents/a b.jsonl`, '8 -srv-shop/memory/MEMORY.md', '']), { [session]: 12_288 })

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sessions-app-'))
try {
  const root = path.join(home, '.claude', 'projects')
  const folder = path.join(root, 'X--shop')
  fs.mkdirSync(folder, { recursive: true })
  const add = (n, entrypoint, end = '\n') => {
    const file = path.join(folder, `0000000${n}-0000-4000-8000-000000000000.jsonl`)
    fs.writeFileSync(file, JSON.stringify({ type: 'user', entrypoint, cwd: 'X:\\shop', message: { content: 'hi' } }) + end)
    fs.utimesSync(file, 1_790_000_000, 1_790_000_000)
    return file
  }
  const cut = add(1, 'cli', '') // stopped while writing: no newline at the end
  const busy = add(2, 'claude-vscode')
  const gone = add(3, 'cli')
  add(4, 'claude-desktop')
  fs.mkdirSync(gone.replace('.jsonl', '/subagents'), { recursive: true })
  fs.writeFileSync(gone.replace('.jsonl', '/subagents/agent.jsonl'), 'x'.repeat(5000))

  const { rows, unread } = ps({ do: 'list', root, known: [] })
  assert.deepEqual([unread, rows.map(row => row.id).sort()], [0, [cut, busy, gone]])
  const known = rows.map(row => `${row.id}|${row.ticks}|${row.size}`)
  const again = ps({ do: 'list', root, known }).rows
  assert.ok(again.every(row => row.same))
  for (const list of [rows, again]) assert.deepEqual([busy, gone].map(id => list.find(row => row.id === id).disk), [4096, 4096 + 8192])

  // A WSL path looks like this one to the script, and must answer null there, not {}.
  assert.deepEqual(ps({ do: 'list', root: `\\\\?\\${root}`, known: [] }).rows.map(row => row.disk), [null, null, null])

  const line = JSON.stringify({ type: 'custom-title', customTitle: 'Новий' }).replace(/[\u0080-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  assert.equal(ps({ do: 'rename', ops: [{ id: cut, line }] }).done[0].size, fs.statSync(cut).size)
  assert.deepEqual(fs.readFileSync(cut, 'utf8').trim().split('\n').map(one => JSON.parse(one).type), ['user', 'custom-title'])
  assert.equal(fs.statSync(cut).mtimeMs, 1_790_000_000_000)

  fs.appendFileSync(busy, '{}\n')
  const seen = file => { const { id, size, ticks } = rows.find(row => row.id === file); return { id, size, ticks } }
  const outside = path.join(home, 'notes.jsonl')
  fs.writeFileSync(outside, '')
  const { done } = ps({ do: 'delete', ops: [seen(busy), seen(gone), { id: outside, size: 0, ticks: '0' }] })
  assert.match(done[0].error, /changed since/)
  assert.equal(done[1].error, undefined)
  assert.match(done[2].error, /not a session file/)
  assert.deepEqual([busy, gone, gone.replace('.jsonl', ''), outside].map(file => fs.existsSync(file)), [true, false, false, true])
  console.log('ok')
} finally {
  fs.rmSync(home, { recursive: true, force: true })
}
