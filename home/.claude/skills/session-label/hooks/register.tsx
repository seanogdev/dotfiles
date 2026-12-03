import type { Register } from 'claude-code'

const badgeColour = '#d8e0ff'

export const parseColour = (value: string | undefined) =>
  /^#[0-9a-f]{6}$/i.test(value?.trim() ?? '') ? value!.trim().toLowerCase() : undefined

export const register: Register = on => {
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const colour = parseColour(await $.env.get('SESSION_COLOUR'))
    const label = (await $.env.get('SESSION_LABEL'))?.trim()
    if (e.surface !== 'terminal' || !colour || !label) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box>
        {e.props.modes.length > 0 && <Text dimColor>{`${e.props.modes.join(' & ')} `}</Text>}
        <Text bold color={colour} backgroundColor={badgeColour}>{` ${label} `}</Text>
      </Box>
    )
  })
}
