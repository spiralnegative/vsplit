export type Pin = {
  id: string
  // Tab label: the reply's first heading or first line, shortened.
  title: string
  // The reply, as markdown.
  body: string
}

declare module 'claude-code' {
  interface PluginState {
    vsplit: { pins: Shaped<Pin[]> }
  }
}
