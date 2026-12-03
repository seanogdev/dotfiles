import { atom, read, update } from 'claude-code'
import type { Hook, Register, SessionRateLimit } from 'claude-code'

import type { Limit, Repo } from '../types'

type Api = Parameters<Hook<'session.start'>>[0]

const repo = atom({ plugin: 'repo-bar', key: 'repo' } as const, null)
const ports = atom({ plugin: 'repo-bar', key: 'ports' } as const, [])
const limits = atom({ plugin: 'repo-bar', key: 'limits' } as const, [])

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

async function refresh($: Api) {
  const current = await readRepo($)
  const found = current ? await readPorts($, current.root) : []
  await update($, repo, () => current)
  await update($, ports, () => found)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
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
    const [modes, current, open, used, colour, label] = await Promise.all([
      next(e),
      read($, repo),
      read($, ports),
      read($, limits),
      $.env.get('SESSION_COLOUR'),
      $.env.get('SESSION_LABEL'),
    ])
    const badge = parseColour(colour) && label?.trim()
    if (!current && used.length === 0 && !badge) return modes

    const { Box, Link, Text } = $.ui.resolve(e)
    return (
      <Box gap={2}>
        <Box gap={2}>
          {current && <Link href={vscodeUrl(current.root)} label="󰨞 code" />}
          {current?.github && <Link href={current.github} label="󰊤 GitHub" />}
          {open.length > 0 && (
            <Box gap={1}>
              <Text color="green">󰖟</Text>
              {open.map(port => (
                <Link key={String(port)} href={`http://localhost:${port}`} label={`:${port}`} />
              ))}
            </Box>
          )}
          {used.map(limit => (
            <Box key={limit.label} gap={1}>
              <Text dimColor>{limit.label}</Text>
              <Text bold color={usageColour(limit.percent)}>{`${limit.percent}%`}</Text>
              {limit.resets && <Text dimColor>{limit.resets}</Text>}
            </Box>
          ))}
        </Box>
        {modes}
        {badge && (
          <Text bold color={parseColour(colour)} backgroundColor={BADGE_BACKGROUND}>{` ${label!.trim()} `}</Text>
        )}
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
}
