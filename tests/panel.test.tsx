import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { excerpt, localDay, messagesOf, olderPage, parseRows, parseSummary, parseTranscript, visibleRows } from '../hooks/sessions'

const LISTED = [
  { sessionId: 'a', title: 'Faster builds', label: 'Faster builds (a)', cwd: 'C:\\x\\scratch-workspaces\\1\\scratch-1', isArchived: false, group: { id: 'pc', name: 'PC' }, lastActivityAt: '2026-12-15T09:00:00.000Z' },
  { sessionId: 'b', title: 'Login fix', label: 'Login fix (b)', cwd: 'D:\\code\\shop\\.claude\\worktrees\\wt-1', isArchived: false, group: null, nestedUnder: 'c', lastActivityAt: '2026-12-06T09:00:00.000Z' },
  { sessionId: 'c', title: 'Checkout', label: 'Checkout (c)', cwd: 'D:\\code\\shop', isArchived: false, group: null, lastActivityAt: '2026-12-07T09:00:00.000Z' },
  { sessionId: 'd', title: 'Old notes', label: 'Old notes (d)', cwd: '/var/www/site', isArchived: true, group: null, lastActivityAt: '2026-11-01T09:00:00.000Z' },
]
const VIEW = { text: '', place: 'any', folder: 'any', section: 'any', show: 'active', sort: 'recent' } as const
const ids = (rows: { id: string }[]) => rows.map(row => row.id).join()

test('rows: folders, worktrees, filters and sorting', () => {
  const rows = parseRows(JSON.stringify(LISTED))
  expect(rows.map(row => row.folder)).toEqual(['No folder', 'D:\\code\\shop', 'D:\\code\\shop', '/var/www/site'])
  expect(rows.map(row => row.isWorktree)).toEqual([false, true, false, false])
  expect(ids(visibleRows(rows, VIEW, {}))).toBe('a,c,b')
  expect(ids(visibleRows(rows, { ...VIEW, show: 'archived' }, {}))).toBe('d')
  expect(ids(visibleRows(rows, { ...VIEW, show: 'all', sort: 'oldest' }, {}))).toBe('d,b,c,a')
  const sized = rows.map((row, i) => ({ ...row, disk: i }))
  expect(ids(visibleRows(sized, { ...VIEW, show: 'all', sort: 'largest' }, {}))).toBe('d,c,b,a')
  expect(ids(visibleRows(rows, { ...VIEW, section: 'none', sort: 'title' }, {}))).toBe('c,b')
  expect(ids(visibleRows(rows, { ...VIEW, text: 'SHOP fix' }, {}))).toBe('b')
  const made = { a: { title: '', summary: 'Turned on the build cache', lastActive: '' } }
  expect(ids(visibleRows(rows, { ...VIEW, text: 'cache' }, made))).toBe('a')
})

test('summaries: long transcripts keep both ends, bad replies are refused', () => {
  const cut = excerpt(`START${'x'.repeat(50_000)}END`)
  expect(cut.startsWith('START') && cut.endsWith('END') && cut.length < 17_000).toBe(true)
  expect(excerpt(`[user] <system-reminder>\n${'s'.repeat(9_000)}\n</system-reminder>\n\nFix the build`)).toBe('[user] Fix the build')
  expect(parseSummary('```json\n{"title":" T ","summary":" S "}\n```', 'now')).toEqual({ title: 'T', summary: 'S', lastActive: 'now' })
  expect(() => parseSummary('{"title":"T","summary":""}', 'now')).toThrow()
  expect(() => parseSummary('no json', 'now')).toThrow()
})

const line = (value: unknown) => JSON.stringify(value) + '\n'
const START = (entrypoint: string, cwd: string, text = 'First request') =>
  line({ type: 'user', message: { role: 'user', content: text }, entrypoint, cwd })

test('transcripts: what is listed, and under which title', () => {
  const file = { id: 'f', place: 'windows', lastActive: 'now', size: 1 } as const
  const ai = line({ type: 'ai-title', aiTitle: 'By Claude', sessionId: 'x' })
  const own = line({ type: 'custom-title', customTitle: 'Моя "назва"', sessionId: 'x' })
  const head = START('claude-vscode', 'd:\\code\\shop')
  expect(parseTranscript(file, head, `cut off line"}\n${own}${ai}`)).toMatchObject({ title: 'Моя "назва"', folder: 'D:\\code\\shop', startedIn: 'VS Code' })
  expect(parseTranscript(file, head, ai)?.title).toBe('By Claude')
  expect(parseTranscript(file, head, head)?.title).toBe('First request')
  expect(parseTranscript(file, START('claude-desktop', 'x:\\a'), ai)).toBeNull()
  expect(parseTranscript(file, START('sdk-cli', 'x:\\a'), ai)).toBeNull()
  const answer = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't' }, { type: 'text', text: 'Done' }] } }
  expect(messagesOf(`${head}${line({ ...answer, isSidechain: true })}${line(answer)}`)).toEqual(['[user] First request', '[assistant] Done'])
})

test('a day is the local one, not the UTC one', () => {
  expect(localDay(new Date(2026, 11, 18, 0, 30).toISOString())).toBe('2026-12-18')
  expect(localDay(new Date(2026, 11, 18, 23, 30).toISOString())).toBe('2026-12-18')
  expect(localDay('')).toBe('')
})

test('the older-page cursor is read from the header only', () => {
  expect(olderPage('Session "x" (idle)\nPass before_uuid="c_1" to page further back.\nnote\n[user] hi')).toBe('c_1')
  expect(olderPage('Session "x" (idle)\nnote\n\n[user] hi\nPass before_uuid="c_9" please')).toBeUndefined()
})

const WIN = 'C:\\me\\.claude\\projects'
const WSL = '\\\\wsl.localhost\\Ubuntu\\root\\.claude\\projects'
const CODE = `${WIN}\\proj\\11111111-1111-1111-1111-111111111111.jsonl`
const LINUX = `${WSL}\\proj\\22222222-2222-2222-2222-222222222222.jsonl`
const FILES: Record<string, string> = {
  [CODE]: START('claude-vscode', 'D:\\code\\shop', 'Tidy the code'),
  [LINUX]: START('cli', '/var/www/site', 'Fix the site'),
  [`${WIN}\\proj\\agent-a1.jsonl`]: START('claude-vscode', 'D:\\code\\shop'),
  [`${WIN}\\proj\\33333333-3333-3333-3333-333333333333.jsonl`]: START('claude-desktop', 'D:\\code\\shop'),
}
const EXIT = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }

// Stands for the app: answers the session tools and keeps what was called.
const app = (
  on: On,
  answers: Record<string, (args: Record<string, unknown>) => { text: string; isError?: boolean }> = {},
  saved: Record<string, unknown> = {},
  isClockHeld = false,
) => {
  const clock = isClockHeld ? mock.clock(on) : on('clock.after', () => ({ value: undefined }))
  // Transcript files by path; a delete through PowerShell takes one away.
  const files = new Map(Object.entries(FILES))
  const ran: { script: string; env: Record<string, string> }[] = []
  on('session.info', () => ({ value: { transcriptPath: answers['own'] ? CODE : `${WIN}\\this\\now.jsonl` } as never }))
  on('process.run', (_, e) => {
    const script = e.argv.at(-1) ?? ''
    const env = e.init?.env ?? {}
    if (e.argv[0] === 'wsl.exe') {
      const answer = answers['wsl']?.({})
      return { value: answer?.isError ? { ...EXIT, exitCode: 1, stderr: 'no distro' } : { ...EXIT, stdout: `${WSL}\n${answer?.text ?? ''}` } }
    }
    ran.push({ script, env })
    if (script.includes('DeleteFile')) files.delete(env.SP_FILE ?? '')
    return { value: EXIT }
  })
  on('fs.list', (_, e) => {
    const entry = { size: 0, mtimeMs: 0, isLink: false }
    const entries = new Map<string, typeof entry & { name: string; kind: 'dir' | 'file' }>()
    for (const [path, text] of files) {
      if (!path.startsWith(`${e.path}\\`)) continue
      const [name = '', ...below] = path.slice(e.path.length + 1).split('\\')
      entries.set(name, below.length > 0 ? { ...entry, name, kind: 'dir' } : { ...entry, name, kind: 'file', size: text.length, mtimeMs: 1 })
    }
    return { value: [...entries.values()] }
  })
  on('fs.read', (_, e) => {
    if (answers['locked'] && e.path === CODE) throw new Error('EBUSY')
    return { value: (files.get(e.path) ?? '').slice(e.offset ?? 0) }
  })
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length + (answers['grown'] ? 1 : 0), mtimeMs: 1, isLink: false } }))
  const calls: { tool: string; args: Record<string, unknown> }[] = []
  let listed = LISTED
  on('command.register', () => ({ value: { command: 'sessions' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  let isOpen = false
  on('ui.open', () => {
    isOpen = true
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'sessions', title: 'Sessions', isShown: true, isFocused: false, isPlaced: true }] : [] }))
  on('mcp.call', (_, e) => {
    calls.push({ tool: e.tool, args: e.args })
    if (e.tool === 'delete_session') listed = listed.filter(one => !(e.args.session_ids as string[]).includes(one.sessionId))
    if (e.tool === 'archive_session') listed = listed.map(one => (one.sessionId === e.args.session_id && one.sessionId !== 'b' ? { ...one, isArchived: true } : one))
    const answer = answers[e.tool]?.(e.args) ?? { text: e.tool === 'list_sessions' ? JSON.stringify(listed) : `${e.tool} done` }
    return { value: { content: [{ type: 'text', text: answer.text }], isError: answer.isError ?? false } }
  })
  const store = new Map<string, unknown>(Object.entries(saved))
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  return { clock, store, ran, files, named: (tool: string) => calls.filter(call => call.tool === tool) }
}

const OPEN = {
  command: 'sessions',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

const PANE = {
  plugin: 'sessions-panel',
  component: 'Pane',
  requestId: 'sessions',
  surface: 'desktop',
  props: { title: 'Sessions', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the command keeps the ticks of a panel that is already open', async ($, on) => {
  app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'pick:a' })
  await $.command.run(OPEN)
  expect(await ui.find({ type: 'Text', text: /^1 selected$/ })).toBeDefined()
  await ui.unmount()
})

test('the command loads the list, and typing filters it', async ($, on) => {
  app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /5 of 6 sessions \(Claude app 4, Windows 1, WSL 1\)/ })).toBeDefined()
  await ui.input({ key: 'filter', text: 'builds', kind: 'change' })
  expect(await ui.find({ key: 'pick:a' })).toBeDefined()
  expect(await ui.find({ key: 'pick:c' })).toBeUndefined()
  await ui.unmount()
})

test('a size counts the transcript and its side folder in whole disk blocks, and is read again each time', async ($, on) => {
  const linux = 'proj/22222222-2222-2222-2222-222222222222'
  const { files } = app(on, { wsl: () => ({ text: `8 ${linux}.jsonl\n10240 ${linux}/subagents/agent a.jsonl\n8 proj/memory/MEMORY.md\n` }) })
  const side = `${CODE.slice(0, -'.jsonl'.length)}\\subagents\\agent-a1.jsonl`
  files.set(side, 'x'.repeat(5000))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  const row = async (id: string) => JSON.stringify(await ui.find({ key: `hover:${id}` }))
  expect(await row(CODE)).toContain('12 KB · shop · VS Code')
  expect(await row(LINUX)).toContain('5.0 MB · site · Terminal in WSL')
  expect(await row('a')).not.toMatch(/\d (KB|MB)/)
  files.set(side, 'x'.repeat(9000)) // the transcript itself stays the same
  await $.command.run(OPEN)
  expect(await row(CODE)).toContain('16 KB · shop')
  await ui.unmount()
})

test('delete and archive run only after the confirming press', async ($, on) => {
  const { named, store } = app(on, {}, { 'summary:a': { title: 'T', summary: 'About the build', lastActive: '' } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'ask-archive:c' })
  expect(await ui.find({ type: 'Text', text: /side sessions are archived too \(there are 1 side sessions\)/ })).toBeDefined()
  await ui.press({ key: 'cancel' })
  expect(named('archive_session')).toHaveLength(0)

  await ui.press({ key: 'ask-delete:a' })
  expect(named('delete_session')).toHaveLength(0)
  await ui.press({ key: 'confirm' })
  expect(named('delete_session')).toEqual([{ tool: 'delete_session', args: { session_ids: ['a'] } }])
  expect(await ui.find({ key: 'pick:a' })).toBeUndefined()
  expect([...store.keys()]).toEqual([])
  await ui.unmount()
})

test('the delete question names everything that goes with a session', async ($, on) => {
  app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  const asked = async (id: string) => {
    await ui.press({ key: `ask-delete:${id}` })
    return (await ui.find({ type: 'Text', text: /^Delete this session/ }))?.text ?? ''
  }
  const [noFolder, withSide, onDisk] = [await asked('a'), await asked('c'), await asked(CODE)]
  expect(noFolder).toContain('Files stored with a "No folder" session can be lost too.')
  expect(noFolder).not.toContain('side sessions')
  expect(withSide).toContain('side sessions are archived too')
  expect(withSide).not.toContain('No folder')
  expect(onDisk).toContain('still open in VS Code or a terminal, close it first')
  expect(noFolder + withSide).not.toContain('close it first')
  await ui.unmount()
})

test('asking about another session drops a pending confirmation', async ($, on) => {
  const { named } = app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ask-delete:a' })
  await ui.press({ key: 'ask-rename:c' })
  expect(await ui.find({ key: 'confirm' })).toBeUndefined()
  expect(named('delete_session')).toHaveLength(0)
  await ui.unmount()
})

test('summarize saves the summary and offers its title', async ($, on) => {
  const { named, store } = app(on)
  on('model.complete', () => ({
    value: {
      isAnswered: true,
      text: '{"title":"Build cache tuning","summary":"Found the slow part."}',
      usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      model: 'haiku',
    },
  }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'summarize:a' })
  expect(await ui.find({ type: 'Text', text: /Found the slow part/ })).toBeDefined()
  expect([...store.keys()]).toEqual(['summary:a'])
  await ui.press({ key: 'use-title:a' })
  expect(named('set_session_title')[0]?.args).toEqual({ session_id: 'a', title: 'Build cache tuning' })
  await ui.unmount()
})

test('a summary of a long session covers its start and its end', async ($, on) => {
  const page = (cursor: string, text: string) => `Session "x"\n${cursor && `Pass before_uuid="${cursor}" to page further back.`}\nnote\n\n${text}`
  const { named } = app(on, {
    list_events: args => ({
      text:
        args.before_uuid === undefined
          ? page('c_2', '[user] the end')
          : args.before_uuid === 'c_2'
            ? page('c_1', '[user] the middle')
            : page('', '[user] the start'),
    }),
  })
  let asked = ''
  on('model.complete', (_, e) => {
    asked = e.prompt
    return { value: { isAnswered: false, reason: 'empty-reply', usage: { input_tokens: 1, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'summarize:a' })
  expect(named('list_events')).toHaveLength(3)
  expect(asked).toMatch(/the start[\s\S]*the middle[\s\S]*the end/)
  expect(await ui.find({ type: 'Text', text: /Faster builds: Claude gave no answer/ })).toBeDefined()
  await ui.unmount()
})

test('bulk delete takes only picked sessions the filter shows, after one confirmation', async ($, on) => {
  const { named, ran, files } = app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'pick:a' })
  await ui.press({ key: 'pick:c' })
  await ui.press({ key: 'pick:b' })
  await ui.press({ key: `pick:${CODE}` })
  await ui.press({ key: `pick:${LINUX}` })
  await ui.select({ key: 'section', value: 'none' }) // hides a, which stays picked
  expect(await ui.find({ type: 'Text', text: /^4 selected$/ })).toBeDefined()
  await ui.press({ key: 'bulk:delete' })
  expect(await ui.find({ type: 'Text', text: /Windows \(1\): deleted for good, unless the Recycle Bin is on for that drive\.\s+WSL \(1\): deleted for good/ })).toBeDefined()
  expect(named('delete_session')).toHaveLength(0)
  expect(ran).toHaveLength(0)
  await ui.press({ key: 'confirm' })
  expect(named('delete_session').map(call => [...(call.args.session_ids as string[])].sort())).toEqual([['b', 'c']])
  expect(ran.map(one => one.env.SP_FILE).sort()).toEqual([CODE, LINUX].sort())
  expect(files.size).toBe(2)
  expect(await ui.find({ type: 'Text', text: /Deleted 4 of 4 sessions/ })).toBeDefined()
  await ui.select({ key: 'section', value: 'any' })
  expect(await ui.find({ key: 'pick:a' })).toBeDefined()
  await ui.unmount()
})

test('bulk archive leaves out sessions from disk and reports what the app skipped', async ($, on) => {
  const { named } = app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'pick-all' })
  expect((await ui.find({ key: 'bulk:archive' }))?.text).toMatch(/Archive \(3\)/)
  await ui.press({ key: 'bulk:archive' })
  await ui.press({ key: 'confirm' })
  expect(named('archive_session')).toHaveLength(3)
  expect(await ui.find({ type: 'Text', text: /Archived 2 of 3 sessions/ })).toBeDefined()
  await ui.unmount()
})

test('a click returns before its work starts, and a second one starts nothing', async ($, on) => {
  const { clock, named } = app(on, {}, {}, true)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ask-archive:a' })
  await ui.press({ key: 'confirm' })
  expect(named('archive_session')).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: /^Archiving…$/ })).toBeDefined()
  expect(await ui.find({ key: 'ask-delete:c' })).toBeUndefined()
  await (clock as ReturnType<typeof mock.clock>).advance(1)
  expect(named('archive_session')).toHaveLength(1)
  expect(await ui.find({ key: 'ask-delete:c' })).toBeDefined()
  await ui.unmount()
})

test('Stop ends a bulk run after the sessions under way', async ($, on) => {
  app(on)
  let press = async () => {}
  let asked = 0
  on('model.complete', async () => {
    asked += 1
    await press()
    return {
      value: {
        isAnswered: true,
        text: '{"title":"T","summary":"S"}',
        usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        model: 'haiku',
      },
    }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'pick-all' })
  await ui.press({ key: 'bulk:summarize' })
  press = async () => {
    press = async () => {}
    await ui.press({ key: 'stop' })
  }
  await ui.press({ key: 'confirm' })
  expect(asked).toBe(4)
  expect(await ui.find({ type: 'Text', text: /Summarized 4 of 5 sessions/ })).toBeDefined()
  await ui.unmount()
})

test('quick actions wait for the pointer, each with its title as a tooltip', async ($, on) => {
  app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const titles = { a: ['Open beside', 'Summarize', 'Rename', 'Archive', 'Delete'], [CODE]: ['Copy resume command', 'Summarize', 'Rename', 'Delete'] }
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const [id, expected] of Object.entries(titles)) {
      const row = JSON.stringify(await ui.find({ key: `hover:${id}` }))
      for (const title of expected) expect(row).toContain(title)
    }
    const hidden = (await ui.findAll({ type: 'Box' })).filter(box => box.props.display === 'none' && box.props.position !== 'absolute')
    expect(hidden).toHaveLength(surface === 'mobile' ? 0 : 5)
    const tips = (await ui.findAll({ type: 'Box' })).filter(box => box.props.position === 'absolute')
    expect(tips.map(tip => tip.text)).toContain('Copy resume command')
    await ui.unmount()
  }
})

test('a transcript that changed since it was listed is not deleted', async ($, on) => {
  const { ran } = app(on, { grown: () => ({ text: '' }) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: `ask-delete:${CODE}` })
  await ui.press({ key: 'confirm' })
  expect(ran).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: /it may be in use/ })).toBeDefined()
  expect(await ui.find({ key: `pick:${CODE}` })).toBeDefined()
  await ui.unmount()
})

test('renaming a transcript adds a title line for its own session', async ($, on) => {
  const { ran } = app(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: `ask-rename:${LINUX}` })
  await ui.input({ key: 'rename', text: 'Нова "назва"' })
  expect(ran[0]?.env.SP_FILE).toBe(LINUX)
  expect(JSON.parse(ran[0]?.env.SP_LINE ?? '')).toEqual({ type: 'custom-title', customTitle: 'Нова "назва"', sessionId: '22222222-2222-2222-2222-222222222222' })
  await ui.unmount()
})

test('WSL that cannot be read is said, and the rest still shows', async ($, on) => {
  app(on, { wsl: () => ({ text: '', isError: true }) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /Could not read the WSL sessions: no distro/ })).toBeDefined()
  expect(await ui.find({ key: `pick:${CODE}` })).toBeDefined()
  await ui.unmount()
})

test('a refusal from the app is shown and the session stays', async ($, on) => {
  app(on, { set_session_title: () => ({ text: 'The user declined', isError: true }) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ask-rename:a' })
  await ui.input({ key: 'rename', text: 'New name' })
  expect(await ui.find({ type: 'Text', text: /Faster builds: The user declined/ })).toBeDefined()
  expect(await ui.find({ key: 'pick:a' })).toBeDefined()
  await ui.unmount()
})

test('the session the panel runs in is not listed', async ($, on) => {
  app(on, { own: () => ({ text: '' }) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: `pick:${CODE}` })).toBeUndefined()
  expect(await ui.find({ key: `pick:${LINUX}` })).toBeDefined()
  await ui.unmount()
})

test('one unreadable transcript is said, and the others still show', async ($, on) => {
  const { files } = app(on, { locked: () => ({ text: '' }) })
  const healthy = `${WIN}\\proj\\44444444-4444-4444-4444-444444444444.jsonl`
  files.set(healthy, START('cli', 'D:\\code\\shop'))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: `pick:${healthy}` })).toBeDefined()
  expect(await ui.find({ key: `pick:${CODE}` })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Could not read 1 of the Windows session files/ })).toBeDefined()
  await ui.unmount()
})

test('a refused delete is not called done when the file cannot be read again', async ($, on) => {
  const answers: Record<string, () => { text: string }> = {}
  const { files } = app(on, answers)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  files.set(CODE, `${files.get(CODE)}${START('claude-vscode', 'D:\\code\\shop', 'One more message')}`)
  answers['locked'] = () => ({ text: '' })
  await ui.press({ key: `ask-delete:${CODE}` })
  await ui.press({ key: 'confirm' })
  expect(files.has(CODE)).toBe(true)
  expect(await ui.find({ key: `pick:${CODE}` })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Deleted/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /it may be in use/ })).toBeDefined()
  await ui.unmount()
})

test('the resume command takes a folder name literally', async ($, on) => {
  const { files } = app(on)
  files.set(CODE, START('cli', "D:\\it's\\$app"))
  files.set(LINUX, START('cli', "/srv/it's/$(date)"))
  const copied: string[] = []
  on('ui.copy', (_, e) => {
    copied.push(e.text)
    return { value: { isCopied: true } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(OPEN)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: `resume:${CODE}` })
  await ui.press({ key: `resume:${LINUX}` })
  expect(copied).toEqual([
    "cd 'D:\\it''s\\$app'; claude --resume 11111111-1111-1111-1111-111111111111",
    "cd '/srv/it'\\''s/$(date)'; claude --resume 22222222-2222-2222-2222-222222222222",
  ])
  await ui.unmount()
})
