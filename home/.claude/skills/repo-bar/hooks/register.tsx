import { atom, read, update } from 'claude-code'
import type { Hook, Register, SessionRateLimit } from 'claude-code'

import type { Checks, Limit, Pr, Repo } from '../types'

type Api = Parameters<Hook<'session.start'>>[0]

const repo = atom({ plugin: 'repo-bar', key: 'repo' } as const, null)
const ports = atom({ plugin: 'repo-bar', key: 'ports' } as const, [])
const limits = atom({ plugin: 'repo-bar', key: 'limits' } as const, [])
const pr = atom({ plugin: 'repo-bar', key: 'pr' } as const, null)

const PANE = 'session'
const PR_FIELDS = 'number,title,url,state,isDraft,reviewDecision,statusCheckRollup,comments'
const FAILED = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])

const WINDOWS: Record<string, { label: string; format: string }> = {
  five_hour: { label: '5h', format: '+%H:%M' },
  seven_day: { label: '7d', format: '+%d/%m' },
}
const IGNORED_COMMANDS = /^(agent-browser|Google Chrome for Testing)/
const MAX_PORTS = 3
const BADGE_BACKGROUND = '#d8e0ff'

export const githubUrl = (remote: string) => {
  const slug = /github\.com[:/](.+?)(?:\.git)?\/?$/.exec(remote.trim())?.[1]
  return slug ? `https://github.com/${slug}` : null
}

export const vscodeUrl = (root: string) => `vscode://file${root.replaceAll(' ', '%20')}`

export const parseColour = (value: string | undefined) =>
  /^#[0-9a-f]{6}$/i.test(value?.trim() ?? '') ? value!.trim().toLowerCase() : undefined

export const usageColour = (percent: number) => (percent < 50 ? 'green' : percent < 80 ? 'yellow' : 'red')

export const parseListeners = (output: string) => {
  const listeners: { pid: string; port: number }[] = []
  let pid = ''
  let isIgnored = false
  for (const line of output.split('\n')) {
    const value = line.slice(1)
    if (line.startsWith('p')) pid = value
    else if (line.startsWith('c')) isIgnored = IGNORED_COMMANDS.test(value)
    else if (line.startsWith('n') && !isIgnored) {
      const port = Number(value.split(':').at(-1))
      if (Number.isInteger(port) && !listeners.some(l => l.pid === pid && l.port === port)) listeners.push({ pid, port })
    }
  }
  return listeners
}

export const parseCwds = (output: string, root: string) => {
  const pids = new Set<string>()
  let pid = ''
  for (const line of output.split('\n')) {
    const value = line.slice(1)
    if (line.startsWith('p')) pid = value
    else if (line.startsWith('n') && (value === root || value.startsWith(`${root}/`))) pids.add(pid)
  }
  return pids
}

export const orderPorts = (found: number[]) => {
  const unique = [...new Set(found)].sort((a, b) => a - b)
  const isDev = (port: number) => port >= 3000 && port <= 9999
  return [...unique.filter(isDev), ...unique.filter(port => !isDev(port))].slice(0, MAX_PORTS)
}

type Check = { status?: string | null; conclusion?: string | null; state?: string | null }

export const countChecks = (rollup: Check[]): Checks => {
  const outcomes = rollup.map(check => check.conclusion || check.state || '')
  return {
    passed: outcomes.filter(outcome => PASSED.has(outcome)).length,
    failed: outcomes.filter(outcome => FAILED.has(outcome)).length,
    pending: outcomes.filter(outcome => !PASSED.has(outcome) && !FAILED.has(outcome)).length,
  }
}

export const parsePr = (output: string): Pr | null => {
  try {
    const raw = JSON.parse(output)
    return {
      number: raw.number,
      title: raw.title,
      url: raw.url,
      state: raw.isDraft && raw.state === 'OPEN' ? 'DRAFT' : raw.state,
      review: raw.reviewDecision ?? '',
      checks: countChecks(raw.statusCheckRollup ?? []),
      comments: raw.comments?.length ?? 0,
    }
  } catch {
    return null
  }
}

export const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ')

export const stateColour = (state: string) =>
  ({ OPEN: 'green', DRAFT: 'gray', MERGED: 'magenta', CLOSED: 'red' })[state] ?? 'white'

export const repoName = (current: Repo) =>
  current.github?.split('/').at(-1) ?? current.root.split('/.claude/worktrees/')[0]!.split('/').at(-1)!

async function readRepo($: Api): Promise<Repo | null> {
  const git = async (...args: string[]) => {
    const { exitCode, stdout } = await $.process.run(['git', '--no-optional-locks', ...args])
    return exitCode === 0 ? stdout.trim() : ''
  }

  const root = await git('rev-parse', '--show-toplevel')
  if (!root) return null

  const [gitDir, commonDir, branch, remote] = await Promise.all([
    git('rev-parse', '--absolute-git-dir'),
    git('rev-parse', '--path-format=absolute', '--git-common-dir'),
    git('branch', '--show-current'),
    git('remote', 'get-url', 'origin'),
  ])

  return { root, branch, isWorktree: gitDir !== commonDir, github: githubUrl(remote) }
}

async function readPorts($: Api, root: string): Promise<number[]> {
  const listening = await $.process.run(['lsof', '+c', '0', '-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn'])
  const listeners = parseListeners(listening.stdout)
  if (listeners.length === 0) return []

  const pids = [...new Set(listeners.map(l => l.pid))].join(',')
  const cwds = await $.process.run(['lsof', '-a', '-d', 'cwd', '-p', pids, '-Fpn'])
  const inRepo = parseCwds(cwds.stdout, root)
  return orderPorts(listeners.filter(l => inRepo.has(l.pid)).map(l => l.port))
}

async function readLimits($: Api, rateLimits: SessionRateLimit[]): Promise<Limit[]> {
  const known = rateLimits.filter(limit => WINDOWS[limit.kind])
  return Promise.all(
    known.map(async limit => {
      const window = WINDOWS[limit.kind]!
      const epoch = limit.resetsAt ? String(Math.floor(Date.parse(limit.resetsAt) / 1000)) : ''
      const date = epoch ? await $.process.run(['date', '-r', epoch, window.format]) : undefined
      return { label: window.label, percent: Math.round(limit.percentUsed), resets: date?.stdout.trim() ?? '' }
    }),
  )
}

async function readPr($: Api, current: Repo): Promise<Pr | null> {
  if (!current.github || !current.branch) return null
  const { exitCode, stdout } = await $.process.run(['gh', 'pr', 'view', '--json', PR_FIELDS], {
    cwd: current.root,
    timeoutMs: 15000,
  })
  return exitCode === 0 ? parsePr(stdout) : null
}

async function refresh($: Api) {
  const current = await readRepo($)
  const [found, open] = current ? await Promise.all([readPorts($, current.root), readPr($, current)]) : [[], null]
  await update($, repo, () => current)
  await update($, ports, () => found)
  await update($, pr, () => open)
}

async function openPane($: Api) {
  const session = (await $.env.get('SESSION_LABEL'))?.trim()
  return $.ui.open({ id: PANE, title: session ? `${session} session` : 'Session' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'session-pane', description: 'Show the repo, branch and PR of this session in a pane' })
    void openPane($)
    await refresh($)
    return result
  })

  on('command.run', { command: 'session-pane' }, async $ => {
    await openPane($)
    return { text: 'Session pane opened.' }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      const found = await readLimits($, e.rateLimits)
      await update($, limits, () => found)
    }
    return next(e)
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const [modes, colour, name] = await Promise.all([next(e), $.env.get('SESSION_COLOUR'), $.env.get('SESSION_LABEL')])
    const badge = parseColour(colour)
    if (!badge || !name?.trim()) return modes

    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box gap={2}>
        {modes}
        <Text bold color={badge} backgroundColor={BADGE_BACKGROUND}>{` ${name.trim()} `}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const current = await read($, repo)
    if (e.props.hasSurvey || !current?.isWorktree) return next(e)

    const { Button } = $.ui.resolve(e)
    return (
      <Button
        key="remove-worktree"
        label={e.props.isWorking ? 'Remove worktree after this turn' : 'Remove worktree'}
        onPress={() => void $.prompt.submit({ text: 'Remove the worktree' })}
      />
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const [current, open, listening, used] = await Promise.all([read($, repo), read($, pr), read($, ports), read($, limits)])

    const usage = used.length > 0 && (
      <Box flexDirection="column">
        {used.map(limit => (
          <Box key={limit.label} gap={1}>
            <Text dimColor>{limit.label}</Text>
            <Text bold color={usageColour(limit.percent)}>{`${limit.percent}%`}</Text>
            {limit.resets && <Text dimColor>{`resets ${limit.resets}`}</Text>}
          </Box>
        ))}
      </Box>
    )

    if (!current)
      return (
        <Box flexDirection="column" gap={1}>
          <Text dimColor>Not in a git repository.</Text>
          {usage}
        </Box>
      )

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>{repoName(current)}</Text>
          <Text color="cyan">{` ${current.branch || 'detached'}`}</Text>
          {current.isWorktree && <Text dimColor>{`󰙅 ${current.root.split('/').at(-1)}`}</Text>}
          <Box gap={2}>
            <Link href={vscodeUrl(current.root)} label="󰨞 code" />
            {current.github && <Link href={current.github} label="󰊤 GitHub" />}
          </Box>
          {listening.length > 0 && (
            <Box gap={1}>
              <Text color="green">󰖟</Text>
              {listening.map(port => (
                <Link key={String(port)} href={`http://localhost:${port}`} label={`:${port}`} />
              ))}
            </Box>
          )}
        </Box>
        {open ? (
          <Box flexDirection="column">
            <Link href={open.url} label={`#${open.number} ${open.title}`} />
            <Text color={stateColour(open.state)}>{label(open.state)}</Text>
            {open.review && <Text dimColor>{label(open.review)}</Text>}
            <Box gap={1}>
              {open.checks.passed > 0 && <Text color="green">{`✓ ${open.checks.passed}`}</Text>}
              {open.checks.failed > 0 && <Text color="red">{`✗ ${open.checks.failed}`}</Text>}
              {open.checks.pending > 0 && <Text color="yellow">{`● ${open.checks.pending}`}</Text>}
              {open.comments > 0 && <Text dimColor>{`󰍪 ${open.comments}`}</Text>}
            </Box>
          </Box>
        ) : (
          <Text dimColor>No PR for this branch.</Text>
        )}
        {usage}
        <Button key="refresh" label="Refresh" onPress={() => void refresh($)} />
      </Box>
    )
  })
}
