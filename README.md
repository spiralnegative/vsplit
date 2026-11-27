# vsplit

A Claude Code mod that lets you pin a Claude reply to a side pane so it stays put while the chat scrolls on, like `:vsplit` in Vim.

Each pin gets its own tab in a pane docked beside the transcript. Scroll the main chat freely; the pinned reply stays where you can see it.

<img width="2148" height="1250" alt="Screenshot 2026-11-27 at 15 07 36" src="https://github.com/user-attachments/assets/43945925-6f70-4e81-bd05-00198d80a555" />

## Usage

| Do this | To |
| --- | --- |
| `/vsplit` | Pin Claude's last reply |
| `/vsplit 2` | Pin the reply before that (any n, counting back) |
| `ctrl+x tab` | Switch between pin tabs, or focus the pane (arrows scroll, Esc returns to the prompt) |
| `ctrl+x x` | Close the shown tab, which unpins it |
| `/vsplit close` | Unpin the pin on screen |
| `/vsplit close all` | Unpin everything |

Pinning a reply that is already pinned switches to its tab.

The pane docks on the right in the fullscreen layout (`"tui": "fullscreen"` in settings) with a terminal at least 110 columns wide. Elsewhere it sits above the prompt.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install vsplit --marketplace spiralnegative/vsplit
```

Answer `y` to add the marketplace, then pick a scope (user is the usual one).

From a shell:

```
claude plugin install vsplit --marketplace spiralnegative/vsplit
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `spiralnegative/vsplit`, then Add plugin.

## Limits

- Pins live for the session: a reload keeps them, a new session or `/resume` starts empty.
- "Last reply" is the last text block. When a reply was split by tool calls, `/vsplit` takes its final chunk.

## Developing

```
claude --plugin-dir /path/to/vsplit   # load from disk; saves hot-reload
claude plugin validate .
claude plugin test .
tsc -p .                              # after the first load lays .claude-plugin/types/
```

## License

MIT
