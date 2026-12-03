import { expect, test } from 'claude-code/testing'

import { countChecks, githubUrl, label, orderPorts, parseColour, parseCwds, parseListeners, parsePr, repoName, usageColour, vscodeUrl } from './register'

const BAND = { plugin: 'repo-bar', surface: 'terminal', component: 'AbovePrompt' } as const
const MODES = { plugin: 'repo-bar', surface: 'terminal', component: 'SessionMode' } as const
const band = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 10,
  bodyColumns: 120,
  scroll: { top: 0, bodyRows: 10, rows: 1 },
  view: {},
}
const PANE = {
  plugin: 'repo-bar',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'session',
  props: { title: 'Session', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const worktree = { root: '/r/.claude/worktrees/x', branch: 'x', isWorktree: true, github: 'https://github.com/o/r' }

const DEFAULTS: Record<string, unknown> = { repo: null, ports: [], limits: [], pr: null }
const seed = (values: Record<string, unknown>) => (_: unknown, e: { key: string }) => ({
  value: { value: { ...DEFAULTS, ...values }[e.key], version: 1 },
})

test('the pane holds the links, ports and subscription usage', async ($, on) => {
  on('state.get', seed({ repo: worktree, ports: [5173], limits: [{ label: '5h', percent: 38, resets: '21:10' }] }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Link', text: /code/ })).toBeDefined()
  expect((await ui.find({ type: 'Link', text: /GitHub/ }))?.props.href).toBe('https://github.com/o/r')
  expect((await ui.find({ type: 'Link', text: /:5173/ }))?.props.href).toBe('http://localhost:5173')
  expect(await ui.find({ type: 'Text', text: /38%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /resets 21:10/ })).toBeDefined()
  await ui.unmount()
})

test('outside a repo the pane still shows subscription usage', async ($, on) => {
  on('state.get', seed({ limits: [{ label: '7d', percent: 90, resets: '' }] }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /Not in a git repository/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /90%/ }))?.props.color).toBe('red')
  await ui.unmount()
})

test('the footer holds only the session label', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? 'Work' : '#1E2A5E' }))
  on('state.get', seed({ repo: worktree, ports: [5173] }))
  const ui = await $.ui.mount({ ...MODES, props: { modes: [] } })

  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  await ui.unmount()
})

test('the SESSION_LABEL badge sits beside the session modes', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? 'Work' : '#1E2A5E' }))
  on('state.get', seed({}))
  const ui = await $.ui.mount({ ...MODES, props: { modes: [] } })

  expect((await ui.find({ type: 'Text', text: / Work / }))?.props).toMatchObject({ color: '#1e2a5e', bold: true })
  await ui.unmount()
})

test('with no SESSION_LABEL there is no badge', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? undefined : '#1e2a5e' }))
  const ui = await $.ui.mount({ ...MODES, props: { modes: [] } })

  expect(await ui.find({ type: 'Text', text: /Work/ })).toBeUndefined()
  await ui.unmount()
})

test('a worktree session gets a remove button above the prompt', async ($, on) => {
  on('state.get', seed({ repo: worktree }))
  const prompts: string[] = []
  on('prompt.submit', (_, e) => (prompts.push(e.text), { drop: 'test' }))
  const ui = await $.ui.mount({ ...BAND, props: band })

  await ui.press({ key: 'remove-worktree' })
  expect(prompts).toEqual(['Remove the worktree'])
  await ui.unmount()
})

test('the main checkout has no remove button', async ($, on) => {
  on('state.get', seed({ repo: { ...worktree, isWorktree: false } }))
  const ui = await $.ui.mount({ ...BAND, props: band })

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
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

test('links and colours', () => {
  expect(githubUrl('git@github.com:Teamwork/app.git')).toBe('https://github.com/Teamwork/app')
  expect(githubUrl('https://gitlab.com/o/r')).toBeNull()
  expect(vscodeUrl('/a b')).toBe('vscode://file/a%20b')
  expect(parseColour('#1E2A5E')).toBe('#1e2a5e')
  expect(parseColour('indigo')).toBeUndefined()
  expect(parseColour('#123')).toBeUndefined()
  expect([usageColour(10), usageColour(60), usageColour(90)]).toEqual(['green', 'yellow', 'red'])
})

test('the pane shows the repo, branch, worktree and PR', async ($, on) => {
  const pr = {
    number: 7,
    title: 'Add a pane',
    url: 'https://github.com/o/r/pull/7',
    state: 'OPEN',
    review: 'CHANGES_REQUESTED',
    checks: { passed: 3, failed: 1, pending: 0 },
    comments: 2,
  }
  on('state.get', seed({ repo: worktree, pr }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /^r$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: / x$/ })).toBeDefined()
  expect((await ui.find({ type: 'Link', text: /#7 Add a pane/ }))?.props.href).toBe(pr.url)
  expect(await ui.find({ type: 'Text', text: /Changes requested/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✗ 1/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /● / })).toBeUndefined()
  await ui.unmount()
})

test('the pane says when the branch has no PR', async ($, on) => {
  on('state.get', seed({ repo: worktree }))
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: /No PR/ })).toBeDefined()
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
    statusCheckRollup: [
      { status: 'COMPLETED', conclusion: 'SUCCESS' },
      { status: 'IN_PROGRESS', conclusion: '' },
      { state: 'FAILURE' },
      { state: 'PENDING' },
    ],
  })
  expect(parsePr(output)).toEqual({
    number: 7,
    title: 't',
    url: 'u',
    state: 'DRAFT',
    review: '',
    checks: { passed: 1, failed: 1, pending: 2 },
    comments: 2,
  })
  expect(parsePr('not json')).toBeNull()
  expect(countChecks([])).toEqual({ passed: 0, failed: 0, pending: 0 })
})

test('names and labels', () => {
  expect(repoName(worktree)).toBe('r')
  expect(repoName({ ...worktree, github: null })).toBe('r')
  expect(label('REVIEW_REQUIRED')).toBe('Review required')
})
