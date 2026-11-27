import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage, UiOpenResult } from 'claude-code'

import type { Pin } from '../types'

// Every pin is its own pane, so the engine draws one tab per pin: one shown,
// the rest a ctrl+x tab away. Closing a tab (ctrl+x x) unpins it.
// Pane ids are 1 to 64 of letters, digits, _ or -: 'pin-' + a UUID is 40.
const PANE_PREFIX = 'pin-'
const TITLE_MAX = 24

// Bump the shape tag when Pin's fields change: a reload keeps $.state, and
// the tag makes the new code drop an old value instead of misreading it.
const pins = atom({ plugin: 'vsplit', key: 'pins' } as const, [], { shape: 'pins-1' })

const paneId = (pin: Pin): string => `${PANE_PREFIX}${pin.id}`

// The nth-last assistant message with text: 1 is the latest reply.
export function nthLastReply(messages: readonly SessionMessage[], n: number): string {
  const replies: string[] = messages
    .filter((message: SessionMessage): boolean => message.role === 'assistant' && message.text.trim() !== '')
    .map((message: SessionMessage): string => message.text.trim())

  return replies.at(-n) ?? ''
}

// The first heading, else the first line with a letter in it.
export function titleFrom(body: string): string {
  const lines: string[] = body.split('\n').map((line: string): string => line.trim())
  const heading: string | undefined = lines.find((line: string): boolean => /^#{1,6}\s+\S/.test(line))
  const first: string | undefined = lines.find((line: string): boolean => /\p{L}/u.test(line))
  const clean: string = (heading ?? first ?? '')
    .replace(/^#+\s*|\*\*|__|`/g, '')
    .replace(/[:.]\s*$/, '')
    .trim()
  if (clean === '') return 'Pin'

  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1)}…` : clean
}

function show($: EngineInterface, pin: Pin): Promise<UiOpenResult> {
  return $.ui.open({ id: paneId(pin), title: pin.title })
}

async function unpin($: EngineInterface, ids: ReadonlySet<string>): Promise<void> {
  await update($, pins, (list: readonly Pin[]): Pin[] => list.filter((pin: Pin): boolean => !ids.has(pin.id)))
}

export const USAGE = 'Usage: /vsplit [n] pins the nth-last reply; /vsplit close [all] unpins.'

export type VsplitAction = { kind: 'pin'; n: number } | { kind: 'close'; isAll: boolean } | { kind: 'usage' }

// '' → pin 1, '3' → pin 3, 'close' → close the shown pin, 'close all' → close every pin.
export function parseArgs(args: string): VsplitAction {
  const words: string[] = args.trim().toLowerCase().split(/\s+/).filter((word: string): boolean => word !== '')
  const [first, second, ...rest] = words
  if (first === undefined) return { kind: 'pin', n: 1 }
  if (/^\d+$/.test(first) && second === undefined) return { kind: 'pin', n: Math.max(1, Number(first)) }
  if (first === 'close' && rest.length === 0) {
    if (second === undefined) return { kind: 'close', isAll: false }
    if (second === 'all') return { kind: 'close', isAll: true }
  }

  return { kind: 'usage' }
}

async function pinReply($: EngineInterface, n: number): Promise<string> {
  const body: string = nthLastReply(await $.session.messages(), n)
  if (body === '') return n === 1 ? 'No reply to pin yet.' : `There is no reply #${n} from the end.`

  const existing: Pin | undefined = (await read($, pins)).find((pin: Pin): boolean => pin.body === body)
  const pin: Pin = existing ?? { id: crypto.randomUUID(), title: titleFrom(body), body }
  if (existing === undefined) await update($, pins, (list: readonly Pin[]): Pin[] => [...list, pin])

  const opened: UiOpenResult = await show($, pin)
  const verb: string = existing === undefined ? 'Pinned' : 'Already pinned, showing'
  const hint: string = opened.isPlaced ? '' : ' (the pane waits for a wider terminal)'

  return `${verb} "${pin.title}"${hint}.`
}

async function closePins($: EngineInterface, isAll: boolean): Promise<string> {
  const list: Pin[] = await read($, pins)
  if (list.length === 0) return 'Nothing is pinned.'

  let targets: Pin[]
  if (isAll) {
    targets = list
  } else {
    const shown: string | undefined = (await $.ui.panes()).find(
      (pane): boolean => pane.isShown && pane.id.startsWith(PANE_PREFIX),
    )?.id
    targets = list.filter((pin: Pin): boolean => paneId(pin) === shown)
    if (targets.length === 0) return 'No pin is shown. Use /vsplit close all, or ctrl+x x on a pin tab.'
  }

  await unpin($, new Set(targets.map((pin: Pin): string => pin.id)))
  for (const pin of targets) await $.ui.close({ id: paneId(pin) })

  return targets.length === 1 ? `Unpinned "${targets[0]?.title}".` : `Unpinned ${targets.length} pins.`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'vsplit',
      description: "Pin Claude's last reply (or the nth-last) to a side pane; close unpins",
      argumentHint: '[n] | close [all]',
      immediate: true,
    })
    // A reload keeps $.state: put back a tab for every pin it holds.
    for (const pin of await read($, pins)) void show($, pin)

    return next(e)
  })

  on('command.run', { command: 'vsplit' }, async ($, e) => {
    const action: VsplitAction = parseArgs(e.args)
    switch (action.kind) {
      case 'pin':
        return { text: await pinReply($, action.n) }
      case 'close':
        return { text: await closePins($, action.isAll) }
      case 'usage':
        return { text: USAGE }
    }
  })

  // The person closing a pin's tab unpins it. A plugin's own close (above)
  // already did, and an unload (a reload) must keep the pins.
  on('ui.close', async ($, e, next) => {
    if (e.origin.kind === 'person' && e.id.startsWith(PANE_PREFIX)) {
      await unpin($, new Set([e.id.slice(PANE_PREFIX.length)]))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane' }, async ($, e) => {
    const { Box, Text, Markdown } = $.ui.resolve(e)
    const pin: Pin | undefined = (await read($, pins)).find((one: Pin): boolean => paneId(one) === e.requestId)
    if (pin === undefined) return <Text dimColor>This pin is gone. ctrl+x x closes the tab.</Text>

    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>pinned · {pin.title}</Text>
        <Markdown text={pin.body} />
      </Box>
    )
  })
}
