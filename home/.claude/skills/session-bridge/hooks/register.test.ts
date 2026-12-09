import { expect, mock, test } from 'claude-code/testing'

type On = Parameters<Parameters<typeof test>[1]>[1]

const DIR = '/h/.local/state/session-bridge'
const FILE = `${DIR}/t7.json`
const START = { cwd: '/r', surface: 'terminal', isInteractive: true } as const

const engine = (on: On, env: Record<string, string>, files: Record<string, string>, ran: string[] = []) => {
  on('env.get', (_, e) => ({ value: env[e.name] }))
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.rename', (_, e) => {
    files[e.to] = files[e.from] ?? ''
    delete files[e.from]
    return { value: undefined }
  })
  on('fs.read', (_, e) => ({ value: files[e.path] ?? '' }))
  on('fs.remove', (_, e) => {
    delete files[e.path]
    return { value: undefined }
  })
  on('session.info', () => ({ value: { transcriptPath: '/p/abc-123.jsonl' } }))
  on('session.cwd', () => ({ value: '/r' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', (_, e) => {
    ran.push(e.command)
    return { text: '' }
  })
  on('turn.complete', () => ({ text: '' }))
  return mock.clock(on)
}

const state = (files: Record<string, string>) => JSON.parse(files[FILE] ?? '{}')

test('a command shows as running until its turn ends', async ($, on) => {
  const files: Record<string, string> = {}
  const clock = engine(on, { HC_TERMINAL_ID: 't7', HOME: '/h' }, files)

  await $.session.start(START)
  await $.command.run({ command: 'ship', args: '' })
  expect(state(files)).toMatchObject({ sessionId: 'abc-123', running: ['ship'] })

  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, reason: 'answer' })
  expect(state(files)).toMatchObject({ running: [], turnAt: clock.now() })
})

test('a request from Herdr is claimed, shown as running and run', async ($, on) => {
  const files: Record<string, string> = { [`${DIR}/t7.request.json`]: '{"command":"ship"}' }
  const ran: string[] = []
  const clock = engine(on, { HC_TERMINAL_ID: 't7', HOME: '/h' }, files, ran)

  await $.session.start(START)
  await clock.advance(1000)
  expect(ran).toEqual(['ship'])
  expect(state(files)).toMatchObject({ running: ['ship'] })
  expect(Object.keys(files)).toEqual([FILE])
})

test('outside Herdr nothing is written', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, { HOME: '/h' }, files)

  await $.session.start(START)
  await $.command.run({ command: 'ship', args: '' })
  expect(files).toEqual({})
})
