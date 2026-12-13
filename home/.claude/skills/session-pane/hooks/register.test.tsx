import { expect, test } from 'claude-code/testing'

import { actions, age, inBatches, checkBar, countChecks, endLabels, endLaterCommand, githubUrl, orderPorts, parseColour, parseCwds, parseListeners, parsePr, parseReviews, parseSessions, settle, summaryKey, summaryPrompt, bullets, toggled, detailsQuery, parseDetails, terminal, toChanges } from './register'

const PANE = {
  plugin: 'session-pane',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'session',
  props: { title: 'Session', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const worktree = { root: '/r/.claude/worktrees/x', branch: 'x', isDefault: false, isWorktree: true, github: 'https://github.com/o/r' }

const DEFAULTS: Record<string, unknown> = { repo: null, ports: [], changes: [], skills: {}, pr: null, sessions: [], ending: false, reviews: { shape: 'review-lists', value: { me: null, teams: null } }, reviewScope: 'me', collapsed: [] }
const noEnv = () => ({ value: undefined })
const store = (values: Record<string, unknown>) => {
  const held = new Map(Object.entries({ ...DEFAULTS, ...values }).map(([key, value]) => [key, { value, version: 1 }]))
  return {
    held,
    get: (_: unknown, e: { key: string }) => ({ value: held.get(e.key) }),
    set: (_: unknown, e: { key: string; value: unknown; ifVersion?: number }) => {
      const version = held.get(e.key)?.version ?? 0
      if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
      held.set(e.key, { value: e.value, version: version + 1 })
      return { value: { isSet: true, version: version + 1 } }
    },
  }
}
const self = { id: 'aaaa1111', name: 'me', cwd: worktree.root, state: 'working', isCurrent: true }
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const settled = async () => {
  for (let i = 0; i < 20; i++) await tick()
}
const seed = (values: Record<string, unknown>) => (_: unknown, e: { key: string }) => ({
  value: { value: { ...DEFAULTS, ...values }[e.key], version: 1 },
})

const GIT_OUTPUT: Record<string, string> = {
  '--show-toplevel': worktree.root,
  '--absolute-git-dir': `/r/.git/worktrees/x`,
  '--git-common-dir': '/r/.git',
  '--show-current': 'x',
  'get-url': 'git@github.com:o/r.git',
  'symbolic-ref': 'origin/main',
}
const machine = (gh: () => unknown) => (_: unknown, e: { argv: readonly string[] }) => {
  if (e.argv[0] === 'gh') return gh()
  const out = e.argv[0] === 'git' ? Object.entries(GIT_OUTPUT).find(([arg]) => e.argv.includes(arg))?.[1] ?? '' : e.argv[0] === 'claude' ? '[]' : ''
  return { value: { exitCode: 0, stdout: `${out}\n`, stderr: '' } }
}
const quietRepo = ($on: (event: string, hook: (...args: never[]) => unknown) => void) => {
  const seen = { diffs: 0 }
  $on('session.info', () => ({ value: { transcriptPath: '/t/s.jsonl' } }))
  $on('vcs.diff', () => (seen.diffs++, { base: 'HEAD', files: [{ path: 'a.ts', renamedFrom: null, added: 1, removed: 0, isBinary: false, isUntracked: false }] }))
  $on('vcs.status', () => ({ changes: [{ path: 'a.ts', state: 'modified' }], unpublished: 0 }))
  return seen
}

test('the pane holds the repo links and dev servers', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, ports: [5173, 8080] }))
  const ui = await $.ui.mount(PANE)

  expect((await ui.findAll({ type: 'Link', text: /localhost/ })).length).toBe(2)
  expect((await ui.find({ type: 'Link', text: /Code/ }))?.props.href).toBe('vscode://file/r/.claude/worktrees/x')
  expect((await ui.find({ type: 'Link', text: /Repo/ }))?.props.href).toBe('https://github.com/o/r')
  expect((await ui.find({ type: 'Link', text: /localhost:5173/ }))?.props.href).toBe('http://localhost:5173')
  await ui.unmount()
})

test('the split buttons open the repo beside Claude in the current terminal', async ($, on) => {
  on('env.get', (_, e) => ({ value: { TERM_PROGRAM: 'rex', REX_BIN_DIR: '/rex/bin', REX_BLOCK: 'block:1' }[e.name] }))
  on('state.get', seed({ repo: worktree }))
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => (runs.push(e.argv), { value: { exitCode: 0, stdout: '', stderr: '' } }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'vertical' })
  await tick()
  expect(runs.at(-1)).toEqual(['/rex/bin/rex', 'split', '-b', 'block:1', '--split=right', '-c', worktree.root])
  await ui.press({ key: 'horizontal' })
  await tick()
  expect(runs.at(-1)).toEqual(['/rex/bin/rex', 'split', '-b', 'block:1', '--split=below', '-c', worktree.root])
  await ui.press({ key: 'new-tab' })
  await tick()
  expect(runs.at(-1)).toEqual(['/rex/bin/rex', 'window', 'new', '-c', worktree.root])
  await ui.unmount()
})

test('only Rex gets a New tab button', async ($, on) => {
  on('env.get', (_, e) => ({ value: { TERM_PROGRAM: 'ghostty' }[e.name] }))
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Button', key: 'vertical' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'new-tab' })).toBeUndefined()
  await ui.unmount()
})

test('an unknown terminal keeps the split buttons and says why they cannot split', async ($, on) => {
  on('env.get', (_, e) => ({ value: { TERM_PROGRAM: 'Apple_Terminal' }[e.name] }))
  on('state.get', seed({ repo: worktree }))
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => (runs.push(e.argv), { value: { exitCode: 0, stdout: '', stderr: '' } }))
  const toasts: string[] = []
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'horizontal' })).toBeDefined()
  await ui.press({ key: 'vertical' })
  await tick()
  expect(runs).toEqual([])
  expect(toasts).toEqual(['Splits need Rex or Ghostty, not Apple_Terminal.'])
  await ui.unmount()
})

test('Ghostty opens through AppleScript with the root as an argument', () => {
  const ghostty = terminal('ghostty', '/a b')
  for (const argv of [ghostty!.vertical, ghostty!.horizontal]) {
    expect(argv[0]).toBe('osascript')
    expect(argv.at(-1)).toBe('/a b')
  }
  expect(terminal('rex', '/r')?.horizontal).toEqual(['rex', 'split', '--split=below', '-c', '/r'])
  expect(terminal('Apple_Terminal', '/r')).toBeNull()
})

const switching = (fail: Partial<Record<'inspect' | 'process' | 'detach', true>> = {}) => {
  const runs: (readonly string[])[] = []
  const toasts: string[] = []
  const answer = (argv: readonly string[]) => {
    if (argv.includes('inspect')) return fail.inspect ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: JSON.stringify({ block: { block_id: 'block:9' } }) }
    if (argv.includes('com.superlogical.terminal.process'))
      return { exitCode: 0, stdout: JSON.stringify({ foreground: fail.process ? { pid: 500, name: 'claude' } : { pid: 26666, name: 'claude' } }) }
    if (argv[0] === 'bash') return { exitCode: fail.detach ? 1 : 0, stdout: '' }
    return { exitCode: 0, stdout: '' }
  }
  return { runs, toasts, answer }
}
const me = { id: 'aaaa1111', pid: 500, name: 'me', cwd: '/a', state: 'working', isCurrent: true }
const target = { id: 'fee22539', pid: 600, name: 'pr feedback', cwd: '/p/lightspeed', state: 'working' }

test('a session switches in place: this one detaches to the background and the block attaches the other', async ($, on) => {
  on('env.get', (_, e) => ({ value: { REX_BIN_DIR: '/rex/bin', CLAUDE_CONFIG_DIR: '/h/.claude-work' }[e.name] }))
  on('state.get', seed({ repo: worktree, sessions: [me, target] }))
  const { runs, answer } = switching()
  on('process.run', (_, e) => (runs.push(e.argv), { value: { ...answer(e.argv), stderr: '' } }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /Sessions 2/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'switch:aaaa1111' })).toBeUndefined()
  await ui.press({ key: 'switch:fee22539' })
  for (let i = 0; i < 5; i++) await tick()
  expect(runs).toContainEqual(['env', '-u', 'REX_BLOCK', '/rex/bin/rex', 'block', 'inspect', '--json'])
  expect(runs.find(argv => argv[0] === 'bash')?.at(-1)).toBe('26666')
  expect(runs.slice(-2)).toEqual([
    ['/rex/bin/rex', 'send', '-b', 'block:9', 'env CLAUDE_CONFIG_DIR=/h/.claude-work claude attach fee22539'],
    ['/rex/bin/rex', 'send-key', '-b', 'block:9', 'enter'],
  ])
  expect(runs.some(argv => argv.includes('split'))).toBe(false)
  await ui.unmount()
})

test('a background session splits the focused Rex block, not the one its daemon started in', async ($, on) => {
  on('env.get', (_, e) => ({ value: { REX_BIN_DIR: '/rex/bin', REX_BLOCK: 'block:1' }[e.name] }))
  on('state.get', seed({ repo: worktree, sessions: [me] }))
  const { runs, answer } = switching()
  on('process.run', (_, e) => (runs.push(e.argv), { value: { ...answer(e.argv), stderr: '' } }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'vertical' })
  for (let i = 0; i < 5; i++) await tick()
  expect(runs.at(-1)).toEqual(['/rex/bin/rex', 'split', '-b', 'block:9', '--split=right', '-c', worktree.root])
  await ui.press({ key: 'horizontal' })
  for (let i = 0; i < 5; i++) await tick()
  expect(runs.at(-1)).toEqual(['/rex/bin/rex', 'split', '-b', 'block:9', '--split=below', '-c', worktree.root])
  await ui.unmount()
})

test('a background session does not split a focused block that is not a Claude client', async ($, on) => {
  on('env.get', (_, e) => ({ value: { REX_BIN_DIR: '/rex/bin' }[e.name] }))
  on('state.get', seed({ repo: worktree, sessions: [me] }))
  const { runs, toasts, answer } = switching({ process: true })
  on('process.run', (_, e) => (runs.push(e.argv), { value: { ...answer(e.argv), stderr: '' } }))
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'vertical' })
  for (let i = 0; i < 5; i++) await tick()
  expect(runs.some(argv => argv.includes('split'))).toBe(false)
  expect(toasts).toEqual(["Couldn't split: the focused Rex block is not a Claude client."])
  await ui.unmount()
})

for (const [why, state, fail, message] of [
  ['this session is not in the background', { sessions: [target] }, {}, /not a background session/],
  ['Rex is missing', { sessions: [me, target] }, { inspect: true }, /needs Rex/],
  ['the focused block is the session itself', { sessions: [me, target] }, { process: true }, /not a Claude client/],
  ['the client does not close', { sessions: [me, target] }, { detach: true }, /did not detach/],
] as const)
  test(`switching fails and attaches nothing when ${why}`, async ($, on) => {
    on('env.get', noEnv)
    on('state.get', seed({ repo: worktree, ...state }))
    const { runs, toasts, answer } = switching(fail)
    on('process.run', (_, e) => (runs.push(e.argv), { value: { ...answer(e.argv), stderr: '' } }))
    on('ui.toast', (_, e) => (toasts.push(e.text), { value: {} }))
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'switch:fee22539' })
    for (let i = 0; i < 5; i++) await tick()
    expect(toasts.at(-1)).toMatch(message)
    expect(runs.some(argv => argv.includes('send') || argv.includes('send-key'))).toBe(false)
    await ui.unmount()
  })

test('claude agents output keeps only the background sessions', () => {
  const output = JSON.stringify([
    { kind: 'interactive', sessionId: 'aaaa', name: 'me', cwd: '/a', status: 'busy' },
    { kind: 'background', id: 'fee22539', pid: 600, sessionId: 'fee22539-1', name: 'pr feedback', cwd: '/b', status: 'busy', state: 'working' },
    { kind: 'background', sessionId: '7b865daa-1', name: 'issue', cwd: '/c', status: 'idle' },
  ])
  expect(parseSessions(output, '7b865daa-1')).toEqual([
    { id: 'fee22539', pid: 600, name: 'pr feedback', cwd: '/b', state: 'working', isCurrent: false },
    { id: '7b865daa', name: 'issue', cwd: '/c', state: 'idle', isCurrent: true },
  ])
  expect(parseSessions('not json')).toEqual([])
})

test('a session ends with claude stop, its worktree is removed, then claude rm, and it leaves the list', async ($, on) => {
  const other = { id: 'fee22539', name: 'pr feedback', cwd: '/b', state: 'done' }
  const state = store({ repo: worktree, sessions: [other] })
  on('env.get', (_, e) => ({ value: { CLAUDE_CONFIG_DIR: '/h/.claude-work' }[e.name] }))
  on('state.get', state.get)
  on('state.set', state.set)
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => {
    runs.push(e.argv)
    const stdout = e.argv.includes('--absolute-git-dir') ? '/r/.git/worktrees/x\n' : e.argv.includes('--git-common-dir') ? '/r/.git\n' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'end:fee22539' })
  await tick()
  expect(runs.filter(argv => !argv.includes('rev-parse'))).toEqual([
    ['env', 'CLAUDE_CONFIG_DIR=/h/.claude-work', 'claude', 'stop', 'fee22539'],
    ['git', '--git-dir=/r/.git', 'worktree', 'remove', '/b'],
    ['env', 'CLAUDE_CONFIG_DIR=/h/.claude-work', 'claude', 'rm', 'fee22539'],
  ])
  expect(state.held.get('sessions')?.value).toEqual([])
  await ui.unmount()
})

test('a session claude rm refuses stays listed and says why', async ($, on) => {
  const other = { id: 'fee22539', name: 'pr feedback', cwd: '/b', state: 'done' }
  const state = store({ repo: worktree, sessions: [other] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('process.run', (_, e) => ({ value: { exitCode: e.argv[1] === 'rm' ? 1 : 0, stdout: '', stderr: 'worktree has unpushed commits\n' } }))
  const toasts: string[] = []
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'end:fee22539' })
  await tick()
  expect(toasts).toEqual(["Stopped pr feedback but couldn't remove it: worktree has unpushed commits"])
  expect(state.held.get('sessions')?.value).toEqual([other])
  await ui.unmount()
})

test('a dirty worktree is not removed and the session stays listed', async ($, on) => {
  const other = { id: 'fee22539', name: 'pr feedback', cwd: '/b', state: 'done' }
  const state = store({ repo: worktree, sessions: [other] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => {
    runs.push(e.argv)
    if (e.argv.includes('worktree')) return { value: { exitCode: 128, stdout: '', stderr: "fatal: '/b' contains modified or untracked files\n" } }
    const stdout = e.argv.includes('--absolute-git-dir') ? '/r/.git/worktrees/x' : e.argv.includes('--git-common-dir') ? '/r/.git' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  const toasts: string[] = []
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'end:fee22539' })
  await tick()
  expect(toasts).toEqual(["Stopped pr feedback but couldn't remove it: fatal: '/b' contains modified or untracked files"])
  expect(runs.some(argv => argv.includes('rm'))).toBe(false)
  expect(state.held.get('sessions')?.value).toEqual([other])
  await ui.unmount()
})

test('the current session has no end button', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, sessions: [{ id: 'aaaa1111', name: 'me', cwd: '/a', state: 'working', isCurrent: true }] }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'end:aaaa1111' })).toBeUndefined()
  await ui.unmount()
})

test('outside a repo the pane says so', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({}))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /Not in a git repository/ })).toBeDefined()
  await ui.unmount()
})

test('the SESSION_LABEL band heads the pane', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? 'Work' : '#1E2A5E' }))
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text', text: /^WORK$/ }))?.props).toMatchObject({ backgroundColor: '#1e2a5e', bold: true })
  await ui.unmount()
})

test('with no SESSION_LABEL the pane has no band', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? undefined : '#1e2a5e' }))
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /WORK/ })).toBeUndefined()
  await ui.unmount()
})

test('a skill button runs its command once while it is queued', async ($, on) => {
  const state = store({ repo: worktree })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  const commands: string[] = []
  on('command.run', (_, e) => (commands.push(e.command), new Promise(() => {})))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'sship' })
  await tick()
  expect(commands).toEqual(['sship'])
  expect(state.held.get('skills')?.value).toEqual({ sship: 'queued' })
  await ui.press({ key: 'sship' })
  await tick()
  expect(commands).toEqual(['sship'])
  await ui.unmount()
})

test('a skill started from its button stays running while its turn runs', async ($, on) => {
  const state = store({ repo: worktree })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('command.run', () => ({ text: '' }))
  on('session.info', () => ({ value: { state: { status: 'busy' } } }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'sship' })
  await tick()
  expect(state.held.get('skills')?.value).toEqual({ sship: 'running' })
  await ui.unmount()
})

test('a skill whose run ended with the session idle is settled at once', async ($, on) => {
  const state = store({ repo: worktree })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('command.run', () => ({ text: '' }))
  on('session.info', () => ({ value: { state: { status: 'idle' } } }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'sship' })
  await tick()
  expect(state.held.get('skills')?.value).toEqual({})
  await ui.unmount()
})

const helper = { id: 'agent-1', name: 'helper', description: 'Fix the tests', type: 'general-purpose' }
const VIEWING_HELPER = { ...PANE, props: { ...PANE.props, view: { agentId: helper.id } } }

test('a skill button sends its skill to the agent in view, not the main conversation', async ($, on) => {
  const state = store({ repo: worktree, skills: { sship: 'running' } })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('agent.list', () => ({ value: [helper] }))
  const commands: string[] = []
  on('command.run', (_, e) => (commands.push(e.command), { text: '' }))
  const sent: { to: string; text: string }[] = []
  on('session.send', (_, e) => (sent.push({ to: e.to, text: e.text }), { isDelivered: true }))
  const toasts: string[] = []
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: {} }))
  const ui = await $.ui.mount(VIEWING_HELPER)

  expect(await ui.find({ type: 'Text', text: '→ helper' })).toBeDefined()
  await ui.press({ key: 'sship' })
  await settled()
  expect(commands).toEqual([])
  expect(sent).toHaveLength(1)
  expect(sent[0].text).toContain('/sship')
  expect(toasts).toEqual(['Sent /sship to helper'])
  expect(state.held.get('skills')?.value).toEqual({ sship: 'running' })
  await ui.unmount()
})

test('a skill the agent in view could not be sent says why', async ($, on) => {
  const state = store({ repo: worktree })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('agent.list', () => ({ value: [helper] }))
  on('session.send', () => ({ isDelivered: false, reason: 'no such agent' }))
  const toasts: string[] = []
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: {} }))
  const ui = await $.ui.mount(VIEWING_HELPER)

  await ui.press({ key: 'sreview' })
  await settled()
  expect(toasts).toEqual(["Couldn't send /sreview to helper: no such agent"])
  await ui.unmount()
})

test('End session ends the session even while an agent is in view', async ($, on) => {
  const state = store({ repo: worktree, sessions: [self] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('agent.list', () => ({ value: [helper] }))
  const commands: string[] = []
  on('command.run', (_, e) => (commands.push(e.command), { text: '' }))
  const sent: string[] = []
  on('session.send', (_, e) => (sent.push(e.text), { isDelivered: true }))
  on('session.info', () => ({ value: { state: { status: 'busy' } } }))
  const ui = await $.ui.mount(VIEWING_HELPER)

  await ui.press({ key: 'stidy' })
  await tick()
  expect(commands).toEqual(['stidy'])
  expect(sent).toEqual([])
  await ui.unmount()
})

test('a skill the engine refused is no longer queued', async ($, on) => {
  const state = store({ repo: worktree, sessions: [self] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  on('command.run', () => {
    throw new Error('refused')
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'stidy' })
  await tick()
  expect(state.held.get('skills')?.value).toEqual({})
  expect(state.held.get('ending')?.value).toBe(false)
  await ui.unmount()
})

test('End session in a worktree cleans the branch first and marks the session ending', async ($, on) => {
  const state = store({ repo: worktree, sessions: [self] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  const commands: string[] = []
  on('command.run', (_, e) => (commands.push(e.command), { text: '' }))
  on('session.info', () => ({ value: { state: { status: 'busy' } } }))
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Button', key: 'stidy' }))?.props.label).toBe('󰗼 Remove worktree & end')
  await ui.press({ key: 'stidy' })
  await tick()
  expect(commands).toEqual(['stidy'])
  expect(state.held.get('ending')?.value).toBe(true)
  await ui.unmount()
})

test('End session on the default branch ends at once', async ($, on) => {
  const state = store({ repo: { ...worktree, isWorktree: false, isDefault: true }, sessions: [self] })
  on('env.get', noEnv)
  on('state.get', state.get)
  on('state.set', state.set)
  const commands: string[] = []
  on('command.run', (_, e) => (commands.push(e.command), { text: '' }))
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => (runs.push(e.argv), { value: { exitCode: 0, stdout: '', stderr: '' } }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'stidy' })
  await tick()
  expect(commands).toEqual([])
  expect(runs).toEqual([endLaterCommand(self)])
  await ui.unmount()
})

test('End session says what it removes first', () => {
  expect(endLabels(worktree).label).toBe('󰗼 Remove worktree & end')
  expect(endLabels({ ...worktree, isWorktree: false }).label).toBe('󰗼 Delete branch & end')
  expect(endLabels({ ...worktree, isWorktree: false, isDefault: true }).label).toBe('󰗼 End session')
})

test('a session that is not a background one has no End session', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'stidy' })).toBeUndefined()
  await ui.unmount()
})

test('the session ends from a shell in its own process session, so stopping it does not kill the shell', () => {
  const argv = endLaterCommand(self, "/h/it's")
  expect(argv.slice(0, 6)).toEqual(['perl', '-MPOSIX', '-e', 'fork and exit; POSIX::setsid(); exec @ARGV', 'sh', '-c'])
  expect(argv[6]).toBe(
    "exec </dev/null >>/tmp/session-pane-end.log 2>&1; trap '' HUP; cd /; sleep 2; env 'CLAUDE_CONFIG_DIR=/h/it'\\''s' claude stop aaaa1111; env 'CLAUDE_CONFIG_DIR=/h/it'\\''s' claude rm aaaa1111",
  )
})

test('the skills shown follow the branch and the PR', () => {
  const keys = (repo: typeof worktree, state?: string) =>
    actions(repo, state ? ({ state } as never) : null).map(action => action.command)
  expect(keys({ ...worktree, isWorktree: false, isDefault: true })).toEqual(['ssimplify', 'sreview', 'sqa', 'sperf', 'sship', 'sfix', 'stidy'])
  expect(keys(worktree, 'OPEN')).toEqual(['ssimplify', 'sreview', 'sqa', 'sperf', 'sship', 'sfix', 'sconflict', 'stidy'])
  expect(keys(worktree, 'MERGED')).toEqual(['ssimplify', 'sreview', 'sqa', 'sperf', 'sship', 'sfix', 'stidy'])
})

test('only a six-digit hex colour counts', () => {
  expect(parseColour('#1E2A5E')).toBe('#1e2a5e')
  expect(parseColour('indigo')).toBeUndefined()
  expect(parseColour(undefined)).toBeUndefined()
})

test('Claude sessions and agent browsers are not dev servers', () => {
  const output = ['p1', 'cclaude', 'n127.0.0.1:57019', 'p2', 'cChromium', 'n*:9222', 'p3', 'cchrome-headless-shell', 'n*:9223', 'p4', 'cvite', 'n*:5173'].join('\n')
  expect(parseListeners(output)).toEqual([{ pid: '4', port: 5173 }])
})

test('lsof listeners skip the browser tools and repeats', () => {
  const output = ['p1', 'cvite', 'n*:5173', 'n[::1]:5173', 'p2', 'cagent-browser', 'n*:9222', 'p3', 'cnode', 'n127.0.0.1:53'].join('\n')
  expect(parseListeners(output)).toEqual([
    { pid: '1', port: 5173 },
    { pid: '3', port: 53 },
  ])
})

test('only processes running inside the repo count', () => {
  const output = ['p1', 'fcwd', 'n/r', 'p2', 'fcwd', 'n/r/web', 'p3', 'fcwd', 'n/rx'].join('\n')
  expect([...parseCwds(output, '/r')]).toEqual(['1', '2'])
})

test('dev ports come first, three at most', () => {
  expect(orderPorts([53772, 53, 5173, 8080, 5173])).toEqual([5173, 8080, 53])
})

test('a GitHub remote becomes its web address', () => {
  expect(githubUrl('git@github.com:o/r.git')).toBe('https://github.com/o/r')
  expect(githubUrl('https://gitlab.com/o/r')).toBeNull()
})

test('the pane shows the PR status and opens it on GitHub', async ($, on) => {
  const pr = {
    number: 7,
    title: 'Add a pane',
    url: 'https://github.com/o/r/pull/7',
    state: 'OPEN',
    review: 'CHANGES_REQUESTED',
    checks: { passed: 3, failed: 1, pending: 0 },
    failing: ['lint'],
    comments: 2,
    additions: 40,
    deletions: 5,
    files: 3,
    merge: 'BLOCKED',
  }
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, pr: { shape: 'pr-2', value: pr } }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /^󰙅 x$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: / Open / })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Add a pane/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Changes requested/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✗ lint/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Blocked/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /● / })).toBeUndefined()
  expect((await ui.find({ type: 'Link', text: /PR ↗/ }))?.props.href).toBe(pr.url)
  await ui.unmount()
})

test('gh pr view output becomes a PR summary', () => {
  const output = JSON.stringify({
    number: 7,
    title: 't',
    url: 'u',
    state: 'OPEN',
    isDraft: true,
    reviewDecision: '',
    comments: [{}, {}],
    additions: 10,
    deletions: 2,
    changedFiles: 4,
    mergeStateStatus: 'CLEAN',
    statusCheckRollup: [
      { name: 'build', conclusion: 'SUCCESS' },
      { name: 'test', conclusion: '' },
      { context: 'ci/lint', state: 'FAILURE' },
      { context: 'ci/deploy', state: 'PENDING' },
    ],
  })
  expect(parsePr(output)).toEqual({
    number: 7,
    title: 't',
    url: 'u',
    state: 'DRAFT',
    review: '',
    checks: { passed: 1, failed: 1, pending: 2 },
    failing: ['ci/lint'],
    comments: 2,
    additions: 10,
    deletions: 2,
    files: 4,
    merge: '',
  })
  expect(parsePr('not json')).toBeNull()
  expect(countChecks([])).toEqual({ passed: 0, failed: 0, pending: 0 })
})

test('the checks bar keeps every outcome visible', () => {
  expect(checkBar({ passed: 0, failed: 0, pending: 0 })).toEqual([])
  expect(checkBar({ passed: 99, failed: 1, pending: 0 }, 10)).toEqual([
    { colour: 'green', cells: 9 },
    { colour: 'red', cells: 1 },
  ])
})

test('a PR stored before the status fields is declined', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, pr: { number: 7, title: 'Old', url: 'u', state: 'OPEN' } }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /No PR/ })).toBeDefined()
  await ui.unmount()
})

test('/session-pane hides a shown pane and shows a hidden one', async ($, on) => {
  on('process.run', machine(() => ({ value: { exitCode: 1, stdout: '', stderr: '' } })))
  quietRepo(on as never)
  let isShown = true
  const closed: string[] = []
  on('ui.panes', () => ({ value: isShown ? [{ id: 'session', isShown: true }] : [] }))
  on('ui.close', (_, e) => (closed.push(e.id), { value: undefined }))
  const opened: unknown[] = []
  on('ui.open', (_, e) => (opened.push(e), { value: { isPlaced: true } }))
  on('env.get', noEnv)

  expect(await $.command.run({ command: 'session-pane', args: '' })).toMatchObject({ text: 'Session pane closed.' })
  isShown = false
  expect(await $.command.run({ command: 'session-pane', args: '' })).toMatchObject({ text: 'Session pane opened.' })
  expect(closed).toEqual(['session'])
  expect(opened).toEqual([{ id: 'session', title: 'Session', backgroundColor: 'black' }])
  await settled()
})

test('the pane is titled with SESSION_LABEL', async ($, on) => {
  on('process.run', machine(() => ({ value: { exitCode: 1, stdout: '', stderr: '' } })))
  quietRepo(on as never)
  const opened: { title?: string }[] = []
  on('ui.panes', () => ({ value: [] }))
  on('ui.open', (_, e) => (opened.push(e), { value: { isPlaced: true } }))
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? ' Work ' : undefined }))

  await $.command.run({ command: 'session-pane', args: '' })
  expect(opened[0]?.title).toBe('Work')
  await settled()
})

test('the pane lists uncommitted changes with their line counts', async ($, on) => {
  on('env.get', noEnv)
  const edited = Array.from({ length: 8 }, (_, i) => ({ path: `src/f${i}.ts`, status: 'M', added: 2, removed: 1 }))
  on('state.get', seed({ repo: worktree, changes: edited }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /8 uncommitted/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^\+16$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'src/f5.ts' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'src/f6.ts' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /\+2 more/ })).toBeDefined()
  await ui.unmount()
})

test('the change totals open the repo in VS Code', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, changes: [{ path: 'a.ts', status: 'M', added: 1, removed: 0 }] }))
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Link', text: /\+1 −0/ }))?.props.href).toBe('vscode://file/r/.claude/worktrees/x')
  await ui.unmount()
})

test('a file opens its diff in the configured diff tool', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, changes: [{ path: 'src/a.ts', status: 'M', added: 1, removed: 0 }] }))
  const runs: { argv: readonly string[]; cwd?: string }[] = []
  on('process.run', (_, e) => {
    runs.push({ argv: e.argv, cwd: e.init?.cwd })
    return { value: { exitCode: 0, stdout: e.argv[1] === 'config' ? 'vscode\n' : '', stderr: '' } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'diff:src/a.ts' })
  await tick()
  expect(runs.at(-1)).toEqual({ argv: ['git', 'difftool', '--no-prompt', 'HEAD', '--', 'src/a.ts'], cwd: worktree.root })
  await ui.unmount()
})

test('a file with no diff tool set asks for one', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, changes: [{ path: 'src/a.ts', status: 'M', added: 1, removed: 0 }] }))
  const toasts: string[] = []
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }))
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'diff:src/a.ts' })
  await tick()
  expect(toasts).toEqual(["Set git's diff.tool to open a file's diff."])
  await ui.unmount()
})

test('a clean tree has no changes card', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /uncommitted/ })).toBeUndefined()
  await ui.unmount()
})

test('the engine diff and status become changes', () => {
  const file = (path: string, extra: object = {}) => ({ path, renamedFrom: null, added: 1, removed: 2, isBinary: false, isUntracked: false, ...extra })
  const files = [
    file('a b.ts'),
    file('src/new.ts', { renamedFrom: 'src/old.ts' }),
    file('notes.md', { isUntracked: true, added: 4, removed: 0 }),
    file('gone.ts', { added: 0 }),
    file('both.ts'),
  ]
  const states = [
    { path: 'a b.ts', state: 'modified' },
    { path: 'gone.ts', state: 'deleted' },
    { path: 'both.ts', state: 'conflict' },
  ] as const
  expect(toChanges(files, states).map(change => `${change.status} ${change.path} +${change.added}`)).toEqual([
    'M a b.ts +1',
    'R src/new.ts +1',
    '? notes.md +4',
    'D gone.ts +0',
    'U both.ts +1',
  ])
})

test('a queued or running skill shows its progress in place of its button', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, skills: { sship: 'running', stidy: 'queued' }, sessions: [self] }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'sship' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Shipping…/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'stidy' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Removing worktree…/ })).toBeDefined()
  await ui.unmount()
})

test('running a skill marks it running', async ($, on) => {
  const writes: unknown[] = []
  on('state.get', seed({}))
  on('state.set', (_, e) => (writes.push([e.key, e.value]), { value: { version: 2 } }))
  on('command.run', () => ({ text: '' }))

  await $.command.run({ command: 'sfix', args: '' })
  expect(writes).toContainEqual(['skills', { sfix: 'running' }])
})

test('a turn ends the skills that ran, leaving queued ones and a ship still watching', () => {
  const runs = { sship: 'running', sfix: 'running', stidy: 'queued' } as const
  expect(settle(runs, false)).toEqual({ stidy: 'queued' })
  expect(settle(runs, true)).toEqual({ sship: 'running', stidy: 'queued' })
})

const awaiting = {
  number: 42,
  title: 'Add retries to the uploader',
  url: 'https://github.com/o/api/pull/42',
  repo: 'o/api',
  author: 'sam',
  updatedAt: '2026-12-07T10:00:00Z',
  isDraft: false,
  summary: 'Retries failed uploads three times. It stops lost files on flaky networks.',
}
const lists = (me: unknown[] | null, teams: unknown[] | null = null) => ({ shape: 'review-lists', value: { me, teams } })
const listed = (held: { held: Map<string, { value: unknown }> }) => (held.held.get('reviews')?.value as { value: Record<string, { summary: string | null; number: number }[] | null> }).value
const searched = (nodes: unknown[]) => JSON.stringify({ data: { search: { nodes } } })
const isSearch = (argv: readonly string[]) => argv.some(arg => arg.startsWith('q='))
const searchOutput = searched([
  { number: 42, title: awaiting.title, url: awaiting.url, repository: { nameWithOwner: 'o/api' }, author: { login: 'sam' }, updatedAt: awaiting.updatedAt, isDraft: false, viewerSubscription: 'SUBSCRIBED' },
])

test('PRs awaiting review list with their summaries', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, reviews: lists([awaiting]) }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Link', label: 'api#42' })).toBeTruthy()
  expect(await ui.find({ text: /Retries failed uploads/ })).toBeTruthy()
  expect(await ui.find({ text: /@sam/ })).toBeTruthy()
})

test('a panel collapses to its header, and the choice is saved for the next session', async ($, on) => {
  const held = store({ repo: worktree })
  const saved: unknown[] = []
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  on('store.set', (_, e) => (saved.push(e.value), { value: { isSet: true, version: 1 } }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'sship' })).toBeTruthy()
  await ui.press({ key: 'fold:skills' })
  await ui.unmount()
  const folded = await $.ui.mount(PANE)
  expect(await folded.find({ type: 'Button', key: 'sship' })).toBeUndefined()
  expect(await folded.find({ text: /^Skills$/ })).toBeTruthy()
  expect(await folded.find({ type: 'Button', label: 'Expand skills' })).toBeTruthy()
  expect(saved.at(-1)).toEqual(['skills'])

  await folded.press({ key: 'fold:skills' })
  await folded.unmount()
  const unfolded = await $.ui.mount(PANE)
  expect(await unfolded.find({ type: 'Button', key: 'sship' })).toBeTruthy()
  expect(saved.at(-1)).toEqual([])
})

test('a collapsed branch section keeps the branch and PR state in its heading', async ($, on) => {
  const pr = { number: 7, title: 'Add a pane', url: 'https://github.com/o/r/pull/7', state: 'OPEN', review: '', checks: { passed: 1, failed: 0, pending: 0 }, failing: [], comments: 0, additions: 1, deletions: 0, files: 1, merge: '' }
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, pr: { shape: 'pr-2', value: pr }, collapsed: ['pr'] }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /^x$/ })).toBeTruthy()
  expect(await ui.find({ text: / Open / })).toBeTruthy()
  expect(await ui.find({ text: /^#7$/ })).toBeTruthy()
  expect(await ui.find({ text: /Add a pane/ })).toBeUndefined()
})

test('a collapsed terminal section hides the split buttons', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, collapsed: ['terminal'] }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /No PR for this branch/ })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'vertical' })).toBeUndefined()
})

test('toggling a panel adds or removes only that panel', () => {
  expect(toggled(['pr'], 'skills')).toEqual(['pr', 'skills'])
  expect(toggled(['pr', 'skills'], 'pr')).toEqual(['skills'])
})

test('the whole pane scrolls as one', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, reviews: lists([awaiting]) }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.drawn()).toMatchObject({ type: 'Box', props: { overflowY: 'scroll' } })
})

test('each summary line shows its label', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ repo: worktree, reviews: lists([{ ...awaiting, summary: '• Since your review: Caps retries\n• Summary: Retries uploads' }]) }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /^Since your review: $/ })).toBeTruthy()
  expect(await ui.find({ text: /^Caps retries$/ })).toBeTruthy()
  expect(await ui.find({ text: /^Summary: $/ })).toBeTruthy()
})

test('a PR not yet summarised says so', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ reviews: lists([{ ...awaiting, summary: null }]) }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ text: /Summarising…/ })).toBeTruthy()
})

const sharedStore = (on: Parameters<Parameters<typeof test>[1]>[1], initial: Record<string, unknown> = {}) => {
  const held = new Map(Object.entries(initial).map(([key, value]) => [key, { value, version: 1 }]))
  on('store.get', (_, e) => {
    const entry = held.get(e.key) ?? { value: undefined, version: 0 }
    return e.isVersioned ? entry : { value: entry.value }
  })
  on('store.set', (_, e) => {
    const version = held.get(e.key)?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    held.set(e.key, { value: e.value, version: version + 1 })
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version + 1 } }
  })
  return held
}

const details = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    data: {
      p0: {
        body: 'Uploads drop on bad wifi.',
        headRefOid: 'head',
        baseRefOid: 'base',
        viewerLatestReview: null,
        commits: { nodes: [{ commit: { committedDate: '2026-12-07T09:00:00Z', messageHeadline: 'Retry uploads' } }, { commit: { committedDate: '2026-12-07T11:00:00Z', messageHeadline: 'Cap retries at three' } }] },
        ...extra,
      },
    },
  })

const summarising = (on: Parameters<Parameters<typeof test>[1]>[1], detailsOutput: string, answer: string) => {
  const runs: string[][] = []
  const asked: { model?: string; prompt: string; effort?: string }[] = []
  on('process.run', (_, e) => {
    runs.push(e.argv)
    const stdout = isSearch(e.argv) ? searchOutput : e.argv[2] === 'graphql' ? detailsOutput : '+retry()'
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  on('model.complete', (_, e) => {
    asked.push({ model: e.model, prompt: e.prompt, effort: e.effort })
    return { value: { isAnswered: true, text: answer, usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, model: 'haiku' } }
  })
  return { runs, asked }
}

test('Refresh searches for review requests and summarises new PRs with Haiku in one bullet', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting]) })
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  const { runs, asked } = summarising(on, details(), ' Adds upload retries. ')
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(runs[0]).toContain('q=is:pr is:open archived:false user-review-requested:@me sort:updated-desc')
  expect(runs.filter(argv => argv[2] === 'graphql' && !isSearch(argv))).toHaveLength(1)
  expect(runs.find(argv => argv.some(arg => arg.includes('/compare/')))).toContain('repos/o/api/compare/base...head')
  expect(asked[0]?.model).toBe('haiku')
  expect(asked[0]?.effort).toBe('low')
  expect(asked[0]?.prompt).toContain('Uploads drop on bad wifi.')
  expect(asked[0]?.prompt).toContain('+retry()')
  expect(asked[0]?.prompt).not.toContain('Since your last review')
  expect(listed(held).me?.[0]?.summary).toBe('• Summary: Adds upload retries.')
})

test('a PR I reviewed leads with what changed since that review', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting]) })
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  const reviewed = details({ viewerLatestReview: { state: 'COMMENTED', submittedAt: '2026-12-07T10:00:00Z', commit: { oid: 'seen' } } })
  const { runs, asked } = summarising(on, reviewed, 'Caps retries at three\nRetries failed uploads\nExtra line')
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(runs.find(argv => argv.some(arg => arg.includes('/compare/')))).toContain('repos/o/api/compare/seen...head')
  expect(asked[0]?.prompt).toContain('Since your last review:\n+retry()')
  expect(asked[0]?.prompt).not.toContain('Diff:')
  expect(listed(held).me?.[0]?.summary).toBe('• Since your review: Caps retries at three\n• Summary: Retries failed uploads')
})

test('with no new commits since my review, the prompt says so without a diff request', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting]) })
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  const reviewed = details({ viewerLatestReview: { state: 'APPROVED', submittedAt: '2026-12-07T12:00:00Z', commit: { oid: 'head' } } })
  const { runs, asked } = summarising(on, reviewed, '• No code changes since your review\n• Retries failed uploads')
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(runs.some(argv => argv.some(arg => arg.includes('/compare/')))).toBe(false)
  expect(asked[0]?.prompt).toContain('Since your last review:\n(no code changes)')
})

test('when the reviewed commit is gone, the commits after the review stand in for the diff', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting]) })
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  const reviewed = details({ viewerLatestReview: { state: 'COMMENTED', submittedAt: '2026-12-07T10:00:00Z', commit: { oid: 'force-pushed' } } })
  const asked: string[] = []
  on('process.run', (_, e) => {
    const isCompare = e.argv.some(arg => arg.includes('/compare/'))
    const stdout = isSearch(e.argv) ? searchOutput : e.argv[2] === 'graphql' ? reviewed : ''
    return { value: { exitCode: isCompare ? 1 : 0, stdout, stderr: '' } }
  })
  on('model.complete', (_, e) => {
    asked.push(e.prompt)
    return { value: { isAnswered: true, text: '• Caps retries', usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, model: 'haiku' } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(asked[0]).toContain('Since your last review:\n- Cap retries at three')
  expect(asked[0]).not.toContain('- Retry uploads\n\nDescription')
})

test('one GraphQL query fetches the details of every PR, matched back by alias', () => {
  const query = detailsQuery(['https://github.com/o/a/pull/1', 'https://github.com/o/b/pull/2'])
  expect(query).toContain('p0: resource(url: "https://github.com/o/a/pull/1")')
  expect(query).toContain('p1: resource(url: "https://github.com/o/b/pull/2")')
  expect(parseDetails(JSON.stringify({ data: { p1: { body: 'b' } } }), 2)).toEqual([null, { body: 'b' }])
  expect(parseDetails('not json', 2)).toEqual([null, null])
})

test('a reply keeps one labelled line per section', () => {
  expect(bullets(' Caps retries \n\n• Retries uploads\n- Third', true)).toBe('• Since your review: Caps retries\n• Summary: Retries uploads')
  expect(bullets('Retries uploads\nExtra', false)).toBe('• Summary: Retries uploads')
})

test('a summary another session stored is reused without asking Haiku', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([{ ...awaiting, summary: null }]) })
  let asked = 0
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  const shared = sharedStore(on)
  on('process.run', (_, e) => {
    if (isSearch(e.argv)) shared.set('review-bullets-3', { value: { [summaryKey(awaiting)]: '• From another session' }, version: 1 })
    return { value: { exitCode: 0, stdout: searchOutput, stderr: '' } }
  })
  on('model.complete', () => {
    asked++
    return { value: { isAnswered: false } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(asked).toBe(0)
  expect(listed(held).me?.[0]?.summary).toBe('• From another session')
})

test('a reply with nothing to show is not asked again until the PR changes, but an API error is', async ($, on) => {
  const pr = (number: number, title: string) =>
    ({ number, title, url: `https://github.com/o/api/pull/${number}`, repository: { nameWithOwner: 'o/api' }, author: { login: 'sam' }, updatedAt: awaiting.updatedAt, isDraft: false, viewerSubscription: 'SUBSCRIBED' })
  const { p0 } = JSON.parse(details()).data
  const held = store({ repo: worktree, reviews: lists([]) })
  const asked: string[] = []
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  on('process.run', (_, e) => {
    const stdout = isSearch(e.argv) ? searched([pr(91, 'Empty reply'), pr(92, 'Overloaded')]) : e.argv[2] === 'graphql' ? JSON.stringify({ data: { p0, p1: p0 } }) : '+retry()'
    return { value: { exitCode: 0, stdout, stderr: '' } }
  })
  const usage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  on('model.complete', (_, e) => {
    const title = e.prompt.startsWith('Title: Empty reply') ? 'Empty reply' : 'Overloaded'
    asked.push(title)
    return { value: title === 'Empty reply' ? { isAnswered: false, reason: 'empty-reply', usage } : { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()
  await ui.press({ key: 'refresh-reviews' })
  for (let i = 0; i < 10; i++) await tick()

  expect(asked.filter(title => title === 'Empty reply')).toHaveLength(1)
  expect(asked.filter(title => title === 'Overloaded')).toHaveLength(2)
})

const teamSearch = searched([
  { number: 7, title: 'Rename the billing flag', url: 'https://github.com/o/api/pull/7', repository: { nameWithOwner: 'o/api' }, author: { login: 'kim' }, updatedAt: awaiting.updatedAt, isDraft: false, viewerSubscription: 'SUBSCRIBED' },
])

test('a tab loads on its first visit and is not fetched again when switching back', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting]) })
  const searches: string[][] = []
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on, { 'review-bullets-3': { [`https://github.com/o/api/pull/7@${awaiting.updatedAt}`]: '• Renames a flag' } })
  on('process.run', (_, e) => {
    if (isSearch(e.argv)) searches.push(e.argv)
    return { value: { exitCode: 0, stdout: teamSearch, stderr: '' } }
  })
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', label: 'Me 1' })).toBeTruthy()
  expect(await ui.find({ type: 'Button', label: 'Me + teams' })).toBeTruthy()

  await ui.press({ key: 'review-tab-teams' })
  for (let i = 0; i < 10; i++) await tick()
  expect(searches).toHaveLength(1)
  expect(searches[0]).toContain('q=is:pr is:open archived:false review-requested:@me sort:updated-desc')
  await ui.unmount()
  const redrawn = await $.ui.mount(PANE)
  expect(await redrawn.find({ text: /Rename the billing flag/ })).toBeTruthy()
  expect(await redrawn.find({ type: 'Button', label: 'Me + teams 1' })).toBeTruthy()
  expect(listed(held).me?.[0]?.number).toBe(42)

  await redrawn.press({ key: 'review-tab-me' })
  await redrawn.press({ key: 'review-tab-teams' })
  for (let i = 0; i < 10; i++) await tick()
  expect(searches).toHaveLength(1)
})

test('Refresh reloads only the tab on screen', async ($, on) => {
  const held = store({ repo: worktree, reviews: lists([awaiting], []), reviewScope: 'teams' })
  const searches: string[][] = []
  on('env.get', noEnv)
  on('state.get', held.get)
  on('state.set', held.set)
  sharedStore(on)
  on('process.run', (_, e) => {
    if (isSearch(e.argv)) searches.push(e.argv)
    return { value: { exitCode: 1, stdout: '', stderr: '' } }
  })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'refresh-reviews' })
  expect(searches).toHaveLength(1)
  expect(searches[0]).toContain('q=is:pr is:open archived:false review-requested:@me sort:updated-desc')
})

test('an empty tab says so', async ($, on) => {
  on('env.get', noEnv)
  on('state.get', seed({ reviews: lists([], null) }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /Nothing waiting on you here/ })).toBeTruthy()
})

test('a PR whose notifications I turned off is not listed', () => {
  const muted = searched([
    { number: 1, title: 'Muted', url: 'https://github.com/o/api/pull/1', updatedAt: awaiting.updatedAt, viewerSubscription: 'UNSUBSCRIBED' },
    { number: 2, title: 'Ignored', url: 'https://github.com/o/api/pull/2', updatedAt: awaiting.updatedAt, viewerSubscription: 'IGNORED' },
    { number: 3, title: 'Wanted', url: 'https://github.com/o/api/pull/3', updatedAt: awaiting.updatedAt, viewerSubscription: 'SUBSCRIBED' },
  ])
  expect(parseReviews(muted).map(review => review.number)).toEqual([3])
})

test('a stored summary is reused while the PR is unchanged', () => {
  const [review] = parseReviews(searchOutput, { [summaryKey(awaiting)]: 'Cached.' })
  expect(review?.summary).toBe('Cached.')
  expect(parseReviews(searchOutput, {})[0]?.summary).toBe(null)
  expect(parseReviews('not json')).toEqual([])
})

test('ages read in minutes, hours, then days', () => {
  const at = Date.parse('2026-12-07T10:00:00Z')
  expect(age('2026-12-07T09:55:00Z', at)).toBe('5m')
  expect(age('2026-12-07T07:00:00Z', at)).toBe('3h')
  expect(age('2026-12-04T10:00:00Z', at)).toBe('3d')
})

test('a long diff is cut and marked truncated', () => {
  const prompt = summaryPrompt({ title: 'T', body: '', commits: [], diff: 'x'.repeat(30_000), since: null })
  expect(prompt).toContain('Diff (truncated)')
  expect(prompt).toContain('(none)')
  expect(prompt.length).toBeLessThan(21_000)
})

test('summaries run a few at a time and all finish', async () => {
  let running = 0
  let peak = 0
  const done: number[] = []
  await inBatches([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async n => {
    peak = Math.max(peak, ++running)
    await tick()
    running--
    done.push(n)
  })
  expect(peak).toBe(4)
  expect(done.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
})

const opening = ($on: (event: string, hook: (...args: never[]) => unknown) => void) => {
  $on('env.get', noEnv)
  $on('ui.panes', () => ({ value: [] }))
  $on('ui.open', () => ({ value: { isPlaced: true } }))
}

test('a refresh that finds nothing new writes nothing, so the pane does not redraw', async ($, on) => {
  const held = store({ repo: worktree, changes: [{ path: 'a.ts', status: 'M', added: 1, removed: 0 }] })
  const writes: string[] = []
  on('state.get', held.get)
  on('state.set', (_, e) => (writes.push(e.key), held.set(_, e)))
  on('process.run', machine(() => ({ value: { exitCode: 1, stdout: '', stderr: '' } })))
  const seen = quietRepo(on as never)
  opening(on as never)

  await $.command.run({ command: 'session-pane', args: '' })
  await settled()
  expect(seen.diffs).toBe(1)
  expect(writes).toEqual([])
})

test('the uncommitted changes land without waiting for GitHub', async ($, on) => {
  const held = store({ repo: worktree })
  on('state.get', held.get)
  on('state.set', held.set)
  let answerGitHub = () => {}
  on('process.run', machine(() => new Promise(resolve => (answerGitHub = () => resolve({ value: { exitCode: 1, stdout: '', stderr: '' } })))))
  quietRepo(on as never)
  opening(on as never)

  await $.command.run({ command: 'session-pane', args: '' })
  await settled()
  expect(held.held.get('changes')?.value).toEqual([{ path: 'a.ts', status: 'M', added: 1, removed: 0 }])
  answerGitHub()
  await settled()
})

test('a new branch clears the last branch\'s PR before GitHub answers', async ($, on) => {
  const held = store({ repo: { ...worktree, branch: 'old' }, pr: { shape: 'pr-2', value: { number: 7, title: 'Old', url: 'u', state: 'OPEN' } } })
  on('state.get', held.get)
  on('state.set', held.set)
  let answerGitHub = () => {}
  on('process.run', machine(() => new Promise(resolve => (answerGitHub = () => resolve({ value: { exitCode: 1, stdout: '', stderr: '' } })))))
  quietRepo(on as never)
  opening(on as never)

  await $.command.run({ command: 'session-pane', args: '' })
  await settled()
  expect(held.held.get('repo')?.value).toMatchObject({ branch: 'x' })
  expect(held.held.get('pr')?.value).toEqual({ shape: 'pr-2', value: null })
  answerGitHub()
  await settled()
})

test('a turn while the pane is hidden refreshes it once it is drawn', async ($, on) => {
  const held = store({ repo: worktree })
  on('state.get', held.get)
  on('state.set', held.set)
  on('process.run', machine(() => ({ value: { exitCode: 1, stdout: '', stderr: '' } })))
  const seen = quietRepo(on as never)
  opening(on as never)
  on('turn.complete', () => ({ text: '' }))
  on('clock.after', () => ({ value: undefined }))

  await $.turn.complete({ answer: '', durationMs: 0, isAborted: false, turnId: 't', reason: 'answer' })
  await settled()
  expect(seen.diffs).toBe(0)

  const ui = await $.ui.mount(PANE)
  await settled()
  expect(seen.diffs).toBe(1)
  expect(held.held.get('changes')?.value).toEqual([{ path: 'a.ts', status: 'M', added: 1, removed: 0 }])
  await ui.unmount()
})
