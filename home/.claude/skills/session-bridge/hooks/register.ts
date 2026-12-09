import type { Hook, Register } from 'claude-code'

type Api = Parameters<Hook<'session.start'>>[0]

const POLL_MS = 1000
const COMMAND = /^[\w:.-]+$/

let running: string[] = []
let turnAt = 0
let error: { command: string; reason: string; at: number } | null = null

async function base($: Api) {
  const [terminal, home] = await Promise.all([$.env.get('HC_TERMINAL_ID'), $.env.get('HOME')])
  return terminal && home ? `${home}/.local/state/session-bridge/${terminal}` : null
}

async function publish($: Api) {
  const path = await base($)
  if (!path) return
  const { transcriptPath } = await $.session.info()
  const sessionId = transcriptPath.split('/').at(-1)?.replace(/\.jsonl$/, '') ?? ''
  await $.fs.write(`${path}.json`, JSON.stringify({ sessionId, cwd: await $.session.cwd(), running, turnAt, error }))
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isRequest = (value: unknown): value is { command: string } =>
  typeof value === 'object' && value !== null && 'command' in value && typeof value.command === 'string' && COMMAND.test(value.command)

async function takeRequest($: Api, path: string) {
  const request = `${path}.request.json`
  if (!(await $.fs.exists(request))) return
  const claimed = `${path}.request.claimed.json`
  try {
    await $.fs.rename(request, claimed)
  } catch {
    return
  }
  const value = parse(await $.fs.read(claimed))
  await $.fs.remove(claimed)
  if (!isRequest(value)) return
  const { command } = value
  running = [...new Set([...running, command])]
  await publish($)
  $.command.run({ command, args: '' }).catch(async (reason: unknown) => {
    running = running.filter(other => other !== command)
    error = { command, reason: String((reason as Error)?.message ?? reason), at: await $.clock.now() }
    await publish($)
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const path = await base($)
    if (!path) return result
    running = []
    await publish($)
    $.clock.every(POLL_MS, () => void takeRequest($, path))
    return result
  })

  on('command.run', async ($, e, next) => {
    running = [...new Set([...running, e.command])]
    await publish($)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    running = []
    turnAt = await $.clock.now()
    await publish($)
    return result
  })

  on('session.end', async ($, e, next) => {
    const path = await base($)
    if (path) await $.fs.remove(`${path}.json`).catch(() => undefined)
    return next(e)
  })
}
