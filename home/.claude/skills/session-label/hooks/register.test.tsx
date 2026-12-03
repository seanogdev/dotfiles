import { expect, test } from 'claude-code/testing'

import { parseColour } from './register'

const MODES = { plugin: 'session-label', surface: 'terminal', component: 'SessionMode' } as const

test('the SESSION_LABEL badge sits beside the session modes', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? 'Work' : '#1E2A5E' }))
  const ui = await $.ui.mount({ ...MODES, props: { modes: ['focus'] } })

  expect((await ui.find({ type: 'Text', text: / Work / }))?.props).toMatchObject({ color: '#1e2a5e', bold: true })
  expect(await ui.find({ type: 'Text', text: /focus/ })).toBeDefined()
  await ui.unmount()
})

test('with no SESSION_LABEL the session modes are unchanged', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'SESSION_LABEL' ? undefined : '#1e2a5e' }))
  const ui = await $.ui.mount({ ...MODES, props: { modes: [] } })

  expect(await ui.find({ type: 'Text', text: /Work/ })).toBeUndefined()
  await ui.unmount()
})

test('only a six-digit hex colour counts', () => {
  expect(parseColour('#1E2A5E')).toBe('#1e2a5e')
  expect(parseColour('indigo')).toBeUndefined()
  expect(parseColour('#123')).toBeUndefined()
  expect(parseColour(undefined)).toBeUndefined()
})
