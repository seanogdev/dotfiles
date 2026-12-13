import { atom, read, update } from 'claude-code'
import type { Hook, Register, VcsChange, VcsDiffFile } from 'claude-code'

import type { Change, ChangeStatus, Checks, PanelId, Pr, Repo, Review, ReviewLists, ReviewScope, Session, SkillRun } from '../types'

type Api = Parameters<Hook<'session.start'>>[0]

const repo = atom({ plugin: 'session-pane', key: 'repo' } as const, null)
const ports = atom({ plugin: 'session-pane', key: 'ports' } as const, [])
const changes = atom({ plugin: 'session-pane', key: 'changes' } as const, [])
const skills = atom({ plugin: 'session-pane', key: 'skills' } as const, {})
const sessions = atom({ plugin: 'session-pane', key: 'sessions' } as const, [])
const pr = atom({ plugin: 'session-pane', key: 'pr' } as const, null, { shape: 'pr-2' })
const ending = atom({ plugin: 'session-pane', key: 'ending' } as const, false)
const reviews = atom({ plugin: 'session-pane', key: 'reviews' } as const, { me: null, teams: null } as ReviewLists, { shape: 'review-lists' })
const reviewScope = atom({ plugin: 'session-pane', key: 'reviewScope' } as const, 'me' as ReviewScope)
const collapsed = atom({ plugin: 'session-pane', key: 'collapsed' } as const, [] as PanelId[])

const PANE = 'session'
const REFRESH_MS = 60_000
const PR_FIELDS =
  'number,title,url,state,isDraft,reviewDecision,statusCheckRollup,comments,additions,deletions,changedFiles,mergeStateStatus'
const FAILED = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])

const MAX_FAILING = 3
const MAX_CHANGES = 6
const STATUS_COLOURS: Record<ChangeStatus, string> = { M: 'yellow', A: 'green', '?': 'green', D: 'red', R: 'cyan', U: 'red' }
const STATE_LETTERS: Record<VcsChange['state'], ChangeStatus> = { modified: 'M', added: 'A', deleted: 'D', untracked: '?', conflict: 'U' }
const LABEL_TEXT = '#d8e0ff'
const BAR_WIDTH = 24
const STATE_COLOURS: Record<string, string> = { OPEN: 'green', DRAFT: 'gray', MERGED: 'magenta', CLOSED: 'red' }
const REVIEWS: Record<string, { text: string; colour: string }> = {
  APPROVED: { text: '✓ Approved', colour: 'green' },
  CHANGES_REQUESTED: { text: '± Changes requested', colour: 'red' },
  REVIEW_REQUIRED: { text: '◌ Review required', colour: 'yellow' },
}
const MERGES: Record<string, { text: string; colour: string }> = {
  CLEAN: { text: 'Ready to merge', colour: 'green' },
  HAS_HOOKS: { text: 'Ready to merge', colour: 'green' },
  UNSTABLE: { text: 'Mergeable, checks failing', colour: 'yellow' },
  BLOCKED: { text: 'Blocked', colour: 'yellow' },
  BEHIND: { text: 'Behind the base branch', colour: 'yellow' },
  DIRTY: { text: 'Merge conflicts', colour: 'red' },
}
const IGNORED_COMMANDS = /^(claude|agent-browser|Google Chrome|Chromium|chrome-headless-shell)/i
const MAX_PORTS = 3
const SKILLS = [
  { command: 'ssimplify', label: '󰃢 Simplify', busy: '󰃢 Simplifying…', isShown: () => true },
  { command: 'sreview', label: '󰈞 Review', busy: '󰈞 Reviewing…', isShown: () => true },
  { command: 'sqa', label: '󰙨 QA', busy: '󰙨 Testing…', isShown: () => true },
  { command: 'sperf', label: '󱐋 Improve performance', busy: '󱐋 Improving performance…', isShown: () => true },
  { command: 'sship', label: '󰑮 Ship', busy: '󰑮 Shipping…', isShown: () => true },
  { command: 'sfix', label: '󰍪 Address feedback', busy: '󰍪 Addressing feedback…', isShown: () => true },
  {
    command: 'sconflict',
    label: '⇄ Resolve conflicts',
    busy: '⇄ Resolving conflicts…',
    isShown: (_: Repo, open: Pr | null) => !!open && open.state !== 'MERGED' && open.state !== 'CLOSED',
  },
  { command: 'stidy', label: '󰗼 End session', busy: '󰗼 Ending session…', isShown: () => true },
] as const
const DIFFTOOL_MS = 600_000
const END_LOG = '/tmp/session-pane-end.log'
const MAX_SESSIONS = 8
const SESSION_STATES: Record<string, { glyph: string; colour: string }> = {
  working: { glyph: '●', colour: 'yellow' },
  busy: { glyph: '●', colour: 'yellow' },
  done: { glyph: '✓', colour: 'green' },
  idle: { glyph: '✓', colour: 'green' },
}
const REVIEW_FILTERS: Record<ReviewScope, string> = { me: 'user-review-requested:@me', teams: 'review-requested:@me' }
const MUTED = new Set(['UNSUBSCRIBED', 'IGNORED'])
const MAX_REVIEWS = 30
const REVIEW_QUERY =
  `query($q: String!) { search(query: $q, type: ISSUE, first: ${MAX_REVIEWS}) { nodes { ... on PullRequest { number title url updatedAt isDraft viewerSubscription repository { nameWithOwner } author { login } } } } }`
const SUMMARY_CONCURRENCY = 4
const MAX_DIFF = 20_000
const SUMMARIES_KEY = 'review-bullets-3'
const COLLAPSED_KEY = 'collapsed'
const PANELS: readonly PanelId[] = ['sessions', 'pr', 'changes', 'skills', 'reviews']
const OLD_SUMMARIES_KEYS = ['review-bullets', 'review-bullets-2']
const SINCE_LABEL = 'Since your review'
const ABOUT_LABEL = 'Summary'
const SUMMARY_SYSTEM =
  'You summarise a GitHub pull request for a reviewer. Write plain lines of at most 10 words each, with no bullet, label or other markdown. If the input has a "Since your last review" section, write two lines: first what changed since that review ("No code changes" when the section is empty), then what the PR is about. Otherwise write one line: what the PR is about. No preamble.'
const CARD_MIN = 36
const CARD_GAP = 2

export const cardWidth = (bodyColumns: number, cards: number) => {
  const across = Math.max(1, Math.min(cards, Math.floor((bodyColumns + CARD_GAP) / (CARD_MIN + CARD_GAP))))
  return Math.floor((bodyColumns - CARD_GAP * (across - 1)) / across)
}

export const parseColour = (value: string | undefined) =>
  /^#[0-9a-f]{6}$/i.test(value?.trim() ?? '') ? value!.trim().toLowerCase() : undefined

export const actions = (current: Repo, open: Pr | null) => SKILLS.filter(skill => skill.isShown(current, open))

export const githubUrl = (remote: string) => {
  const slug = /github\.com[:/](.+?)(?:\.git)?\/?$/.exec(remote.trim())?.[1]
  return slug ? `https://github.com/${slug}` : null
}

const difftool = (change: Change) =>
  change.status === '?'
    ? ['git', 'difftool', '--no-prompt', '--no-index', '--', '/dev/null', change.path]
    : ['git', 'difftool', '--no-prompt', 'HEAD', '--', change.path]

const vscodeUrl = (root: string) => `vscode://file${root.replaceAll(' ', '%20')}`

const ghostty = (...lines: string[]) => [
  'osascript',
  ...['on run argv', 'tell application "Ghostty"', 'set config to new surface configuration', 'set initial working directory of config to item 1 of argv', ...lines, 'activate', 'end tell', 'end run'].flatMap(
    line => ['-e', line],
  ),
]

const GHOSTTY_SPLIT = (direction: string) => `split focused terminal of selected tab of front window direction ${direction} with configuration config`

const quote = (word: string) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`)

const claude = (configDir: string | undefined, ...args: string[]) => [
  ...(configDir ? ['env', `CLAUDE_CONFIG_DIR=${configDir}`] : []),
  'claude',
  ...args,
]

export const attachCommand = (session: Session, configDir?: string) => claude(configDir, 'attach', session.id)

const isRex = (program: string | undefined, rexBin?: string) => program === 'rex' || (!program && !!rexBin)

export const terminal = (program: string | undefined, root: string, rexBin?: string, rexBlock?: string, configDir?: string) => {
  const rex = rexBin ? `${rexBin}/rex` : 'rex'
  const anchor = rexBlock ? ['-b', rexBlock] : []
  if (isRex(program, rexBin))
    return {
      vertical: [rex, 'split', ...anchor, '--split=right', '-c', root],
      horizontal: [rex, 'split', ...anchor, '--split=below', '-c', root],
    }
  if (program === 'ghostty')
    return {
      vertical: [...ghostty(GHOSTTY_SPLIT('right')), root],
      horizontal: [...ghostty(GHOSTTY_SPLIT('down')), root],
    }
  return null
}

export const hasBranchToClean = (current: Repo) => current.isWorktree || (!!current.branch && !current.isDefault)

export const endLabels = (current: Repo) =>
  current.isWorktree
    ? { label: '󰗼 Remove worktree & end', busy: '󰗼 Removing worktree…' }
    : hasBranchToClean(current)
      ? { label: '󰗼 Delete branch & end', busy: '󰗼 Deleting branch…' }
      : { label: '󰗼 End session', busy: '󰗼 Ending session…' }

export const endLaterCommand = (session: Session, configDir?: string) => {
  const line = (...args: string[]) => claude(configDir, ...args, session.id).map(quote).join(' ')
  const script = `exec </dev/null >>${END_LOG} 2>&1; trap '' HUP; cd /; sleep 2; ${line('stop')}; ${line('rm')}`
  return ['perl', '-MPOSIX', '-e', 'fork and exit; POSIX::setsid(); exec @ARGV', 'sh', '-c', script]
}

export const parseSessions = (output: string, currentId = ''): Session[] => {
  try {
    return (JSON.parse(output) as (Record<string, string | undefined> & { pid?: number })[])
      .filter(raw => raw.kind === 'background' && raw.sessionId)
      .map(raw => ({
        id: raw.id || (raw.sessionId ?? '').slice(0, 8),
        pid: raw.pid,
        name: raw.name || raw.id || '',
        cwd: raw.cwd ?? '',
        state: raw.state || raw.status || '',
        isCurrent: raw.sessionId === currentId,
      }))
  } catch {
    return []
  }
}

export const sessionState = (state: string) => SESSION_STATES[state] ?? { glyph: '◆', colour: 'magenta' }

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

type Check = { name?: string | null; context?: string | null; conclusion?: string | null; state?: string | null }

const outcome = (check: Check) => check.conclusion || check.state || ''

export const countChecks = (rollup: Check[]): Checks => {
  const outcomes = rollup.map(outcome)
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
      failing: (raw.statusCheckRollup ?? [])
        .filter((check: Check) => FAILED.has(outcome(check)))
        .map((check: Check) => check.name || check.context || '')
        .filter(Boolean),
      comments: raw.comments?.length ?? 0,
      additions: raw.additions ?? 0,
      deletions: raw.deletions ?? 0,
      files: raw.changedFiles ?? 0,
      merge: raw.state === 'OPEN' && !raw.isDraft ? (raw.mergeStateStatus ?? '') : '',
    }
  } catch {
    return null
  }
}

type RawReview = {
  number: number
  title: string
  url: string
  repository?: { nameWithOwner?: string }
  author?: { login?: string }
  updatedAt: string
  isDraft?: boolean
  viewerSubscription?: string
}

export const reviewSearch = (scope: ReviewScope) => `is:pr is:open archived:false ${REVIEW_FILTERS[scope]} sort:updated-desc`

export const parseReviews = (output: string, summaries: Record<string, string> = {}): Review[] => {
  try {
    const nodes = (JSON.parse(output) as { data?: { search?: { nodes?: RawReview[] } } }).data?.search?.nodes ?? []
    return nodes.filter(raw => raw.url && !MUTED.has(raw.viewerSubscription ?? '')).slice(0, MAX_REVIEWS).map(raw => {
      const review = {
        number: raw.number,
        title: raw.title,
        url: raw.url,
        repo: raw.repository?.nameWithOwner ?? '',
        author: raw.author?.login ?? '',
        updatedAt: raw.updatedAt,
        isDraft: !!raw.isDraft,
        summary: null,
      }
      return { ...review, summary: summaries[summaryKey(review)] ?? null }
    })
  } catch {
    return []
  }
}

export const inBatches = async <T,>(items: T[], size: number, work: (item: T) => Promise<void>) => {
  const queue = [...items]
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item)
  }))
}

export const summaryKey = (review: Pick<Review, 'url' | 'updatedAt'>) => `${review.url}@${review.updatedAt}`

export const age = (updatedAt: string, now: number) => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(updatedAt)) / 60_000))
  if (minutes < 60) return `${minutes}m`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / (60 * 24))}d`
}

type Commit = { committedDate?: string; messageHeadline?: string }
type Details = {
  body?: string | null
  headRefOid?: string
  baseRefOid?: string
  viewerLatestReview?: { state?: string; submittedAt?: string; commit?: { oid?: string } } | null
  commits?: { nodes?: { commit?: Commit }[] }
}

const DETAILS_FIELDS =
  'body headRefOid baseRefOid viewerLatestReview { state submittedAt commit { oid } } commits(last: 30) { nodes { commit { committedDate messageHeadline } } }'

export const detailsQuery = (urls: string[]) =>
  `query { ${urls.map((url, i) => `p${i}: resource(url: ${JSON.stringify(url)}) { ... on PullRequest { ${DETAILS_FIELDS} } }`).join(' ')} }`

export const parseDetails = (output: string, count: number): (Details | null)[] => {
  const data = (() => {
    try {
      return (JSON.parse(output) as { data?: Record<string, Details | null> }).data ?? {}
    } catch {
      return {}
    }
  })()
  return Array.from({ length: count }, (_, i) => data[`p${i}`] ?? null)
}

export const submittedReview = (details: Details) =>
  details.viewerLatestReview?.state === 'PENDING' ? null : (details.viewerLatestReview ?? null)

const truncated = (text: string) => (text.length > MAX_DIFF ? ' (truncated)' : '')

export const summaryPrompt = ({ title, body, commits, diff, since }: { title: string; body: string; commits: Commit[]; diff: string | null; since: string | null }) =>
  [
    `Title: ${title}`,
    ...(since === null ? [] : [`Since your last review${truncated(since)}:\n${since.slice(0, MAX_DIFF) || '(no code changes)'}`]),
    `Description:\n${body.trim() || '(none)'}`,
    `Commits:\n${commits.map(commit => `- ${commit.messageHeadline ?? ''}`).join('\n') || '(none)'}`,
    ...(diff === null ? [] : [`Diff${truncated(diff)}:\n${diff.slice(0, MAX_DIFF)}`]),
  ].join('\n\n')

export const bullets = (text: string, isReviewed: boolean) => {
  const labels = isReviewed ? [SINCE_LABEL, ABOUT_LABEL] : [ABOUT_LABEL]
  return text
    .split('\n')
    .map(line => line.replace(/^\s*(?:[•*-]\s*)?/, '').trim())
    .filter(Boolean)
    .slice(0, labels.length)
    .map((line, i) => `• ${labels[i]}: ${line}`)
    .join('\n')
}

export const summaryLines = (summary: string) =>
  summary.split('\n').map(line => {
    const label = [SINCE_LABEL, ABOUT_LABEL].find(name => line.startsWith(`• ${name}: `))
    return label ? { label, text: line.slice(label.length + 4) } : { label: null, text: line }
  })

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ')

export const stateColour = (state: string) => STATE_COLOURS[state] ?? 'white'

export const checkBar = (checks: Checks, width = BAR_WIDTH) => {
  const total = checks.passed + checks.failed + checks.pending
  if (total === 0) return []
  const cells = (count: number) => (count > 0 ? Math.max(1, Math.round((count / total) * width)) : 0)
  const failed = cells(checks.failed)
  const pending = cells(checks.pending)
  return [
    { colour: 'green', cells: Math.max(0, width - failed - pending) },
    { colour: 'red', cells: failed },
    { colour: 'yellow', cells: pending },
  ].filter(part => part.cells > 0)
}

export const toChanges = (files: readonly VcsDiffFile[], states: readonly VcsChange[]): Change[] => {
  const byPath = new Map(states.map(change => [change.path, change.state]))
  return files.map(file => ({
    path: file.path,
    status: file.isUntracked ? '?' : file.renamedFrom ? 'R' : STATE_LETTERS[byPath.get(file.path) ?? 'modified'],
    added: file.added,
    removed: file.removed,
  }))
}

export const statusColour = (status: ChangeStatus) => STATUS_COLOURS[status]

async function readRepo($: Api): Promise<Repo | null> {
  const git = async (...args: string[]) => {
    const { exitCode, stdout } = await $.process.run(['git', '--no-optional-locks', ...args])
    return exitCode === 0 ? stdout.trim() : ''
  }

  const root = await git('rev-parse', '--show-toplevel')
  if (!root) return null

  const [gitDir, commonDir, branch, remote, head] = await Promise.all([
    git('rev-parse', '--absolute-git-dir'),
    git('rev-parse', '--path-format=absolute', '--git-common-dir'),
    git('branch', '--show-current'),
    git('remote', 'get-url', 'origin'),
    git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD'),
  ])

  return { root, branch, isDefault: branch === head.replace(/^origin\//, ''), isWorktree: gitDir !== commonDir, github: githubUrl(remote) }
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

async function readPr($: Api, current: Repo): Promise<Pr | null> {
  if (!current.github || !current.branch) return null
  const { exitCode, stdout } = await $.process.run(['gh', 'pr', 'view', '--json', PR_FIELDS], {
    cwd: current.root,
    timeoutMs: 15000,
  })
  return exitCode === 0 ? parsePr(stdout) : null
}

async function readDetails($: Api, pending: Review[]) {
  if (pending.length === 0) return []
  const { stdout } = await $.process.run(['gh', 'api', 'graphql', '-f', `query=${detailsQuery(pending.map(review => review.url))}`], { timeoutMs: 30000 })
  return parseDetails(stdout, pending.length)
}

async function compare($: Api, repo: string, from: string, to: string) {
  if (from === to) return ''
  const { exitCode, stdout } = await $.process.run(['gh', 'api', '-H', 'Accept: application/vnd.github.diff', `repos/${repo}/compare/${from}...${to}`], {
    timeoutMs: 30000,
  })
  return exitCode === 0 ? stdout : null
}

async function summarise($: Api, review: Review, details: Details) {
  const mine = submittedReview(details)
  const from = mine ? mine.commit?.oid : details.baseRefOid
  const diff = from && details.headRefOid ? await compare($, review.repo, from, details.headRefOid) : null
  const commits = details.commits?.nodes?.flatMap(node => (node.commit ? [node.commit] : [])) ?? []
  const since = !mine
    ? null
    : (diff ??
      commits
        .filter(commit => (commit.committedDate ?? '') > (mine.submittedAt ?? ''))
        .map(commit => `- ${commit.messageHeadline ?? ''}`)
        .join('\n'))
  const reply = await $.model.complete({
    model: 'haiku',
    effort: 'low',
    system: SUMMARY_SYSTEM,
    prompt: summaryPrompt({ title: review.title, body: details.body ?? '', commits, diff: mine ? null : (diff ?? ''), since }),
    maxTokens: 200,
    timeoutMs: 60000,
  })
  const outcome = reply.isAnswered ? 'answered' : reply.reason
  $.ui.log(`review summary ${outcome}: ${reply.usage.input_tokens} in, ${reply.usage.output_tokens} out, ${review.url}`, { to: 'debug' })
  const summary = reply.isAnswered ? bullets(reply.text, !!mine) : ''
  // An API error or abort bills nothing, so only those are worth asking again before the PR changes.
  if (!summary && !RETRIED.has(outcome)) unusable.add(summaryKey(review))
  return summary || null
}

const RETRIED = new Set(['api-error', 'aborted'])
const unusable = new Set<string>()
const loadingScopes = new Set<ReviewScope>()

const readSummaries = async ($: Api) => ((await $.store.get(SUMMARIES_KEY)) ?? {}) as Record<string, string>

async function saveSummary($: Api, key: string, summary: string, current: Set<string>) {
  for (;;) {
    const held = await $.store.get(SUMMARIES_KEY, { isVersioned: true })
    const kept = Object.entries((held.value ?? {}) as Record<string, string>).filter(([other]) => current.has(other))
    const { isSet } = await $.store.set(SUMMARIES_KEY, { ...Object.fromEntries(kept), [key]: summary }, { ifVersion: held.version })
    if (isSet) return
  }
}

async function refreshReviews($: Api, scope?: ReviewScope) {
  const loading = scope ?? (await read($, reviewScope))
  if (loadingScopes.has(loading)) return
  loadingScopes.add(loading)
  try {
    const { exitCode, stdout } = await $.process.run(
      ['gh', 'api', 'graphql', '-f', `q=${reviewSearch(loading)}`, '-f', `query=${REVIEW_QUERY}`],
      { timeoutMs: 20000 },
    )
    if (exitCode !== 0) return
    const found = parseReviews(stdout, await readSummaries($))
    await update($, reviews, lists => ({ ...lists, [loading]: found }))
    const lists = await read($, reviews)
    const current = new Set([...(lists.me ?? []), ...(lists.teams ?? [])].map(summaryKey))
    const pending = found.filter(review => !review.summary && !unusable.has(summaryKey(review)))
    const details = await readDetails($, pending)
    await inBatches(
      pending.map((review, i) => ({ review, details: details[i] })),
      SUMMARY_CONCURRENCY,
      async ({ review, details }) => {
        const summary = (await readSummaries($))[summaryKey(review)] ?? (details && (await summarise($, review, details)))
        if (!summary) return
        await saveSummary($, summaryKey(review), summary, current)
        await update($, reviews, lists => ({
          me: lists.me?.map(other => (other.url === review.url ? { ...other, summary } : other)) ?? null,
          teams: lists.teams?.map(other => (other.url === review.url ? { ...other, summary } : other)) ?? null,
        }))
      },
    )
  } finally {
    loadingScopes.delete(loading)
  }
}

async function readSessions($: Api): Promise<Session[]> {
  const [{ exitCode, stdout }, info] = await Promise.all([
    $.process.run(['claude', 'agents', '--json'], { timeoutMs: 15000 }),
    $.session.info(),
  ])
  const currentId = info.transcriptPath.split('/').at(-1)?.replace(/\.jsonl$/, '')
  return exitCode === 0 ? parseSessions(stdout, currentId) : []
}

const failure = (result: { exitCode: number; stdout: string; stderr: string }) =>
  result.exitCode === 0 ? null : (result.stderr || result.stdout).trim() || `exit ${result.exitCode}`

async function removeWorktree($: Api, cwd: string) {
  const git = (...args: string[]) => $.process.run(['git', '-C', cwd, ...args], { timeoutMs: 15000 })
  const [gitDir, commonDir] = await Promise.all([
    git('rev-parse', '--absolute-git-dir'),
    git('rev-parse', '--path-format=absolute', '--git-common-dir'),
  ])
  if (gitDir.exitCode !== 0 || gitDir.stdout.trim() === commonDir.stdout.trim()) return null
  return failure(await $.process.run(['git', `--git-dir=${commonDir.stdout.trim()}`, 'worktree', 'remove', cwd], { timeoutMs: 30000 }))
}

async function endSession($: Api, session: Session, configDir?: string) {
  await $.process.run(claude(configDir, 'stop', session.id), { timeoutMs: 15000 })
  const reason = (await removeWorktree($, session.cwd)) ?? failure(await $.process.run(claude(configDir, 'rm', session.id), { timeoutMs: 30000 }))
  if (reason) return $.ui.toast(`Stopped ${session.name} but couldn't remove it: ${reason}`)
  await update($, sessions, list => list.filter(other => other.id !== session.id))
}

async function readChanges($: Api, root: string): Promise<Change[]> {
  const [diff, status] = await Promise.all([
    $.vcs.diff({ path: root, vcs: 'git', base: 'head', isStatOnly: true }),
    $.vcs.status({ path: root }),
  ])
  return diff.files ? toChanges(diff.files, status.changes ?? []) : []
}

async function openDiff($: Api, root: string, change: Change) {
  const tool = await $.process.run(['git', 'config', 'diff.tool'], { cwd: root })
  if (!tool.stdout.trim()) return $.ui.toast("Set git's diff.tool to open a file's diff.")
  await $.process.run(difftool(change), { cwd: root, timeoutMs: DIFFTOOL_MS }).catch(() => undefined)
}

async function openTerminal($: Api, argv: string[]) {
  const { exitCode, stderr } = await $.process.run(argv, { timeoutMs: 10000 })
  if (exitCode !== 0) await $.ui.toast(`Couldn't open a terminal: ${stderr.trim() || `exit ${exitCode}`}`)
}

const DETACH =
  'kill -TERM "$1" || exit 1; for _ in $(seq 1 50); do kill -0 "$1" 2>/dev/null || exit 0; sleep 0.1; done; exit 1'

const parsed = <T,>(output: string): T | null => {
  try {
    return JSON.parse(output) as T
  } catch {
    return null
  }
}

export const attachedClient = (output: string, sessionPid: number) => {
  const foreground = parsed<{ foreground?: { pid?: number; name?: string } }>(output)?.foreground
  return foreground?.name === 'claude' && foreground.pid && foreground.pid !== sessionPid ? foreground.pid : null
}

async function focusedRexBlock($: Api, rex: string, sessionPid: number) {
  const run = (...argv: string[]) => $.process.run(argv, { timeoutMs: 10000 })
  const block = parsed<{ block?: { block_id?: string } }>((await run('env', '-u', 'REX_BLOCK', rex, 'block', 'inspect', '--json')).stdout)?.block?.block_id
  if (!block) return null
  return { block, client: attachedClient((await run(rex, 'do', '-b', block, 'com.superlogical.terminal.process')).stdout, sessionPid) }
}

async function switchSession($: Api, target: Session, self: Session | undefined, rex: string, configDir?: string) {
  const fail = (why: string) => $.ui.toast(`Can't switch to ${target.name}: ${why}`)
  if (!self?.pid) return fail('this session is not a background session, so it cannot be backgrounded.')
  const run = (...argv: string[]) => $.process.run(argv, { timeoutMs: 10000 })
  const focused = await focusedRexBlock($, rex, self.pid)
  if (!focused) return fail('switching needs Rex.')
  const { block, client } = focused
  if (!client) return fail('the focused Rex block is not a Claude client.')
  if ((await run('bash', '-c', DETACH, 'detach', String(client))).exitCode !== 0) return fail('this session did not detach.')
  await run(rex, 'send', '-b', block, attachCommand(target, configDir).map(quote).join(' '))
  await run(rex, 'send-key', '-b', block, 'enter')
}

export const toggled = (panels: readonly PanelId[], panel: PanelId) =>
  panels.includes(panel) ? panels.filter(other => other !== panel) : [...panels, panel]

async function togglePanel($: Api, panel: PanelId) {
  const next = toggled(await read($, collapsed), panel)
  await update($, collapsed, () => next)
  await $.store.set(COLLAPSED_KEY, next)
}

async function restoreCollapsed($: Api) {
  const saved = await $.store.get(COLLAPSED_KEY)
  if (Array.isArray(saved)) await update($, collapsed, () => PANELS.filter(panel => saved.includes(panel)))
}

async function openSplit($: Api, argv: string[] | undefined, program: string | undefined, background?: Session) {
  if (!argv) return void (await $.ui.toast(`Splits need Rex or Ghostty, not ${program || 'an unknown terminal'}.`))
  if (!background) return openTerminal($, argv)
  const [rex = 'rex', command = 'split', ...rest] = argv
  const focused = await focusedRexBlock($, rex, background.pid ?? 0)
  if (!focused?.client) return void (await $.ui.toast("Couldn't split: the focused Rex block is not a Claude client."))
  await openTerminal($, [rex, command, '-b', focused.block, ...rest])
}

async function isShipWatching($: Api, root: string) {
  const watching = await $.process.run(['pgrep', '-f', 'ship\\.ts watch'])
  const pids = watching.stdout.split('\n').filter(Boolean).join(',')
  if (!pids) return false
  const cwds = await $.process.run(['lsof', '-a', '-d', 'cwd', '-p', pids, '-Fpn'])
  return parseCwds(cwds.stdout, root).size > 0
}

export const settle = (runs: Record<string, SkillRun>, isShipWatching: boolean) =>
  Object.fromEntries(
    Object.entries(runs).filter(([command, run]) => run === 'queued' || (command === 'sship' && isShipWatching)),
  )

async function settleSkills($: Api) {
  const runs = await read($, skills)
  if (!Object.values(runs).includes('running')) return
  const current = await read($, repo)
  const isWatching = runs.sship === 'running' && current ? await isShipWatching($, current.root) : false
  await update($, skills, runs => settle(runs, isWatching))
}

const mark = (runs: Record<string, SkillRun>, command: string, run: SkillRun): Record<string, SkillRun> => ({ ...runs, [command]: run })

async function runSkill($: Api, command: string) {
  let isFree = false
  await update($, skills, runs => ((isFree = !runs[command]), isFree ? mark(runs, command, 'queued') : runs))
  if (!isFree) return false
  const isRun = await $.command.run({ command, args: '' }).then(
    () => true,
    () => false,
  )
  await update($, skills, runs => {
    const { [command]: run, ...rest } = runs
    if (run !== 'queued') return runs
    return isRun ? mark(runs, command, 'running') : rest
  })
  if (isRun && (await $.session.info()).state?.status !== 'busy') await settleSkills($)
  return isRun
}

const agentSkillPrompt = (command: string) => `Run the /${command} skill now: call the Skill tool with skill "${command}".`

async function sendSkill($: Api, agentId: string, agentName: string, command: string) {
  const sent = await $.session.send({ to: { agentId }, text: agentSkillPrompt(command) })
  await $.ui.toast(sent.isDelivered ? `Sent /${command} to ${agentName}` : `Couldn't send /${command} to ${agentName}: ${sent.reason}`)
}

async function endLater($: Api, self: Session) {
  await update($, ending, () => false)
  const configDir = await $.env.get('CLAUDE_CONFIG_DIR')
  await $.process.run(endLaterCommand(self, configDir), { timeoutMs: 10000 })
}

async function endCurrentSession($: Api, self: Session, current: Repo) {
  if (!hasBranchToClean(current)) return endLater($, self)
  await update($, ending, () => true)
  if (!(await runSkill($, 'stidy'))) await update($, ending, () => false)
}

async function put<T>(held: Promise<T>, value: T, write: (value: T) => Promise<unknown>) {
  if (JSON.stringify(await held) !== JSON.stringify(value)) await write(value)
}

async function refreshSessions($: Api) {
  const list = await readSessions($)
  await put(read($, sessions), list, list => update($, sessions, () => list))
}

let isBehind = false

async function refresh($: Api) {
  isBehind = false
  const running = refreshSessions($)
  const [previous, current] = await Promise.all([read($, repo), readRepo($)])
  const putPr = (open: Pr | null) => put(read($, pr), open, open => update($, pr, () => open))
  if (previous?.root !== current?.root || previous?.branch !== current?.branch) await putPr(null)
  await put(Promise.resolve(previous), current, current => update($, repo, () => current))
  const putPorts = (found: number[]) => put(read($, ports), found, found => update($, ports, () => found))
  const putChanges = (edited: Change[]) => put(read($, changes), edited, edited => update($, changes, () => edited))
  await Promise.all([
    running,
    current ? readPorts($, current.root).then(putPorts) : putPorts([]),
    current ? readChanges($, current.root).then(putChanges) : putChanges([]),
    current ? readPr($, current).then(putPr) : null,
  ])
}

async function isPaneShown($: Api) {
  return (await $.ui.panes()).some(pane => pane.id === PANE && pane.isShown)
}

async function refreshShown($: Api) {
  if (await isPaneShown($)) await refresh($)
}

async function refreshReviewsShown($: Api) {
  if (await isPaneShown($)) await refreshReviews($)
}

async function openPane($: Api) {
  const session = (await $.env.get('SESSION_LABEL'))?.trim()
  return $.ui.open({ id: PANE, title: session || 'Session', backgroundColor: 'black' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'session-pane', description: 'Show or hide the session pane' })
    for (const key of OLD_SUMMARIES_KEYS) void $.store.delete(key)
    await restoreCollapsed($)
    void openPane($)
    $.clock.every(REFRESH_MS, () => void refreshShown($))
    $.clock.every(REFRESH_MS, () => void refreshReviewsShown($))
    void refreshReviews($)
    await refresh($)
    return result
  })

  on('command.run', { command: 'session-pane' }, async $ => {
    if (await isPaneShown($)) {
      await $.ui.close({ id: PANE })
      return { text: 'Session pane closed.' }
    }
    await openPane($)
    void refresh($)
    return { text: 'Session pane opened.' }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (await isPaneShown($)) await refresh($)
    else {
      isBehind = true
      if (await read($, ending)) await refreshSessions($)
    }
    await settleSkills($)
    const self = (await read($, sessions)).find(session => session.isCurrent)
    if (self && (await read($, ending))) await endLater($, self)
    return result
  })

  for (const { command } of SKILLS)
    on('command.run', { command }, async ($, e, next) => {
      await update($, skills, runs => mark(runs, command, 'running'))
      return next(e)
    })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    if (isBehind) {
      isBehind = false
      $.clock.after(1, () => void refresh($))
    }
    const viewed = e.props.view.agentId
    const [current, listening, edited, runs, open, colour, name, program, rexBin, rexBlock, background, configDir, lists, scope, folded, agents] = await Promise.all([
      read($, repo),
      read($, ports),
      read($, changes),
      read($, skills),
      read($, pr),
      $.env.get('SESSION_COLOUR'),
      $.env.get('SESSION_LABEL'),
      $.env.get('TERM_PROGRAM'),
      $.env.get('REX_BIN_DIR'),
      $.env.get('REX_BLOCK'),
      read($, sessions),
      $.env.get('CLAUDE_CONFIG_DIR'),
      read($, reviews),
      read($, reviewScope),
      read($, collapsed),
      viewed ? $.agent.list() : [],
    ])
    const viewedAgent = agents.find(agent => agent.id === viewed)
    const viewedName = viewedAgent ? viewedAgent.name || viewedAgent.description || viewedAgent.type : 'agent'
    // End session acts on the whole session, so it never goes to the viewed agent.
    const toAgent = (command: string) => (command === 'stidy' ? undefined : viewed)
    const isOpen = (panel: PanelId) => !folded.includes(panel)
    const fold = (panel: PanelId, name: string) => (
      <Button key={`fold:${panel}`} plain label={`${isOpen(panel) ? 'Collapse' : 'Expand'} ${name}`} onPress={() => void togglePanel($, panel)}>
        <Text dimColor>{isOpen(panel) ? '▾' : '▸'}</Text>
      </Button>
    )
    const badge = parseColour(colour)
    const session = badge && name?.trim() && (
      <Box width="100%" justifyContent="center" backgroundColor={badge}>
        <Text bold size="title" color={LABEL_TEXT} backgroundColor={badge}>
          {name.trim().toUpperCase()}
        </Text>
      </Box>
    )

    const self = background.find(session => session.isCurrent)
    const rexBackground = isRex(program, rexBin) ? self : undefined
    const shell = terminal(program, current?.root ?? '', rexBin, rexBackground ? undefined : rexBlock, configDir)
    const others = background.length > 0 && (
      <Box flexDirection="column" borderStyle="round" borderColor="blue" paddingX={1}>
        <Box gap={1}>
          {fold('sessions', 'sessions')}
          <Text bold color="blue">{`󰚩 Sessions ${background.length}`}</Text>
        </Box>
        {isOpen('sessions') && background.slice(0, MAX_SESSIONS).map(other => {
          const state = sessionState(other.state)
          return (
            <Box key={other.id} gap={1}>
              <Text color={state.colour}>{state.glyph}</Text>
              <Box flexShrink={1}>
                {other.isCurrent ? (
                  <Text bold wrap="truncate-end">{other.name}</Text>
                ) : (
                  <Button key={`switch:${other.id}`} plain label={other.name} onPress={() => void switchSession($, other, self, rexBin ? `${rexBin}/rex` : 'rex', configDir)}>
                    <Text wrap="truncate-end">{other.name}</Text>
                  </Button>
                )}
              </Box>
              <Text dimColor wrap="truncate-start">{other.cwd.split('/').at(-1)}</Text>
              {!other.isCurrent && (
                <Button key={`end:${other.id}`} plain label="✕" onPress={() => void endSession($, other, configDir)}>
                  <Text color="red">✕</Text>
                </Button>
              )}
            </Box>
          )
        })}
        {isOpen('sessions') && background.length > MAX_SESSIONS && <Text dimColor>{`+${background.length - MAX_SESSIONS} more`}</Text>}
      </Box>
    )

    const now = Date.now()
    const shown = lists[scope]
    const selectScope = (value: ReviewScope) => {
      void update($, reviewScope, () => value)
      if (!lists[value]) void refreshReviews($, value)
    }
    const tab = (value: ReviewScope, text: string) => {
      const label = lists[value] ? `${text} ${lists[value].length}` : text
      return (
        <Button key={`review-tab-${value}`} plain label={label} onPress={() => selectScope(value)}>
          <Text bold={scope === value} color={scope === value ? 'cyan' : undefined} dimColor={scope !== value}>{label}</Text>
        </Button>
      )
    }
    const awaitingReview = !(lists.me?.length === 0 && lists.teams?.length === 0) && (
      <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={1}>
        <Box justifyContent="space-between" gap={1}>
          <Box gap={2}>
            <Box gap={1}>
              {fold('reviews', 'awaiting review')}
              <Text bold color="cyan">󰈈 Awaiting review</Text>
            </Box>
            {tab('me', 'Me')}
            {tab('teams', 'Me + teams')}
          </Box>
          <Button key="refresh-reviews" plain label="↻ Refresh" onPress={() => void refreshReviews($)} />
        </Box>
        {isOpen('reviews') && (
          <Box flexDirection="column">
            {!shown && <Text dimColor>Loading…</Text>}
            {shown?.length === 0 && <Text dimColor>Nothing waiting on you here.</Text>}
            {shown?.map(review => (
              <Box key={review.url} flexDirection="column">
                <Text bold dimColor={review.isDraft} wrap="truncate-end">{review.title}</Text>
                <Box gap={1}>
                  <Link href={review.url} label={`${review.repo.split('/').at(-1)}#${review.number}`} />
                  <Text color="blue" wrap="truncate-end">{`@${review.author}`}</Text>
                  <Text dimColor>{age(review.updatedAt, now)}</Text>
                </Box>
                <Box paddingLeft={2} flexDirection="column">
                  {review.summary === null ? (
                    <Text dimColor>Summarising…</Text>
                  ) : (
                    summaryLines(review.summary).map(line => (
                      <Text key={line.label ?? line.text} wrap="wrap">
                        {line.label && <Text bold color={line.label === SINCE_LABEL ? 'yellow' : 'cyan'}>{`${line.label}: `}</Text>}
                        <Text dimColor>{line.text}</Text>
                      </Text>
                    ))
                  )}
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    )

    if (!current)
      return (
        <Box overflowY="scroll" flexDirection="column" rowGap={1}>
          {session}
          {others}
          {awaitingReview}
          <Text dimColor>Not in a git repository.</Text>
        </Box>
      )

    const review = open && REVIEWS[open.review]
    const merge = open && MERGES[open.merge]
    const width = cardWidth(e.props.bodyColumns, edited.length > 0 ? 3 : 2)
    const inner = Math.max(1, width - 4)
    const counts = open ? [open.checks.passed, open.checks.failed, open.checks.pending].filter((n, i) => i === 0 || n > 0) : []
    const bar = open ? checkBar(open.checks, Math.max(6, inner - counts.reduce((sum, n) => sum + String(n).length + 2, 0))) : []

    return (
      <Box overflowY="scroll" flexDirection="column" rowGap={1}>
        {session}
        {others}
        <Box flexWrap="wrap" columnGap={CARD_GAP} rowGap={1}>
          <Box width={width} flexDirection="column" borderStyle="round" borderColor={open ? stateColour(open.state) : 'cyan'} paddingX={1}>
            <Box justifyContent="space-between" gap={1}>
              <Box gap={1}>
                {fold('pr', 'pull request')}
                {open && <Text bold color="black" backgroundColor={stateColour(open.state)}>{` ${label(open.state)} `}</Text>}
                {open && <Text bold>{`#${open.number}`}</Text>}
                {!open && <Text dimColor>No PR for this branch.</Text>}
              </Box>
              {review && <Text color={review.colour}>{review.text}</Text>}
            </Box>
            {isOpen('pr') && (
              <Box flexDirection="column">
                {open && (
                  <Box flexDirection="column">
                    <Text bold>{open.title}</Text>
                    {bar.length > 0 && (
                      <Box gap={1}>
                        <Box flexShrink={0}>
                          {bar.map(part => (
                            <Text key={part.colour} color={part.colour}>
                              {'━'.repeat(part.cells)}
                            </Text>
                          ))}
                        </Box>
                        <Text color="green">{`✓${open.checks.passed}`}</Text>
                        {open.checks.failed > 0 && <Text color="red">{`✗${open.checks.failed}`}</Text>}
                        {open.checks.pending > 0 && <Text color="yellow">{`●${open.checks.pending}`}</Text>}
                      </Box>
                    )}
                    {open.failing.slice(0, MAX_FAILING).map(name => (
                      <Text key={name} color="red" dimColor wrap="truncate-end">{`  ✗ ${name}`}</Text>
                    ))}
                    <Box gap={1}>
                      <Text color="green">{`+${open.additions}`}</Text>
                      <Text color="red">{`−${open.deletions}`}</Text>
                      <Text dimColor>{`· ${open.files} files`}</Text>
                      {open.comments > 0 && <Text dimColor>{`· 󰍪 ${open.comments}`}</Text>}
                    </Box>
                    {merge && <Text color={merge.colour}>{`⇄ ${merge.text}`}</Text>}
                  </Box>
                )}
                <Text dimColor>{'─'.repeat(inner)}</Text>
                {(current.isWorktree || listening.length > 0) && (
                  <Box columnGap={1} flexWrap="wrap">
                    {current.isWorktree && <Text color="magenta">{`󰙅 ${current.root.split('/').at(-1)}`}</Text>}
                    {current.isWorktree && listening.length > 0 && <Text dimColor>·</Text>}
                    {listening.length > 0 && <Text color="green">󰖟</Text>}
                    {listening.map(port => (
                      <Link key={String(port)} href={`http://localhost:${port}`} label={`localhost:${port}`} />
                    ))}
                  </Box>
                )}
                <Box columnGap={2} flexWrap="wrap">
                  {open && <Link href={open.url} label="󰊤 PR ↗" />}
                  <Link href={vscodeUrl(current.root)} label="󰨞 Code" />
                  {current.github && <Link href={current.github} label="󰊤 Repo" />}
                </Box>
                <Box columnGap={2} flexWrap="wrap">
                  <Button key="vertical" plain label="󰯌 Split V" onPress={() => void openSplit($, shell?.vertical, program, rexBackground)} />
                  <Button key="horizontal" plain label="󰯋 Split H" onPress={() => void openSplit($, shell?.horizontal, program, rexBackground)} />
                </Box>
              </Box>
            )}
          </Box>
          {edited.length > 0 && (
            <Box width={width} flexDirection="column" borderStyle="round" borderColor="yellow" paddingX={1}>
              <Box gap={2}>
                {fold('changes', 'uncommitted changes')}
                <Text bold color="yellow">{`󰊢 ${edited.length} uncommitted`}</Text>
                <Link href={vscodeUrl(current.root)}>
                  <Text color="green">{`+${edited.reduce((sum, change) => sum + change.added, 0)}`}</Text>{' '}
                  <Text color="red">{`−${edited.reduce((sum, change) => sum + change.removed, 0)}`}</Text>
                </Link>
              </Box>
              {isOpen('changes') && edited.slice(0, MAX_CHANGES).map(change => (
                <Box key={change.path} gap={1}>
                  <Text bold color={statusColour(change.status)}>{change.status}</Text>
                  <Box flexGrow={1} flexShrink={1}>
                    <Button key={`diff:${change.path}`} label={change.path} onPress={() => void openDiff($, current.root, change)}>
                      <Text wrap="truncate-start">{change.path}</Text>
                    </Button>
                  </Box>
                  {change.added > 0 && <Text color="green">{`+${change.added}`}</Text>}
                  {change.removed > 0 && <Text color="red">{`−${change.removed}`}</Text>}
                </Box>
              ))}
              {isOpen('changes') && edited.length > MAX_CHANGES && <Text dimColor>{`+${edited.length - MAX_CHANGES} more`}</Text>}
            </Box>
          )}
          <Box width={width} flexDirection="column" borderStyle="round" borderColor="magenta" paddingX={1}>
            <Box gap={1}>
              {fold('skills', 'skills')}
              <Text bold color="magenta">Skills</Text>
              {viewed && <Text color="magenta" wrap="truncate-end">{`→ ${viewedName}`}</Text>}
            </Box>
            {isOpen('skills') && (
              <Box flexDirection="column">
                {actions(current, open)
                  .filter(action => action.command !== 'stidy' || self)
                  .map(action => ({ ...action, ...(action.command === 'stidy' ? endLabels(current) : {}) }))
                  .map(action =>
                  runs[action.command] && !toAgent(action.command) ? (
                    <Text key={action.command} dimColor wrap="truncate-end">
                      {action.busy}
                    </Text>
                  ) : (
                    <Button
                      key={action.command}
                      plain
                      label={action.label}
                      onPress={() => {
                        const agentId = toAgent(action.command)
                        if (agentId) void sendSkill($, agentId, viewedName, action.command)
                        else if (action.command === 'stidy' && self) void endCurrentSession($, self, current)
                        else void runSkill($, action.command)
                      }}
                    >
                      <Text wrap="truncate-end">{action.label}</Text>
                    </Button>
                  ),
                )}
              </Box>
            )}
          </Box>
        </Box>
        {awaitingReview}
      </Box>
    )
  })
}
