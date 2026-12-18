# sessions-panel

A panel for Claude Code that lists all your sessions in one place and lets you manage them: filter, sort, rename, summarize, archive, restore and delete, one at a time or several at once.

Type `/sessions` to open it.

## What it lists

- **Claude app**: the sessions of the Claude desktop app's Code tab, read through the app's own session tools.
- **Windows**: sessions started from VS Code or a terminal, read from the transcripts in `%USERPROFILE%\.claude\projects`.
- **WSL**: sessions started inside WSL, read from `~/.claude/projects` in your default distro.

Each row shows the session's title, folder, where it was started, its sidebar section and the day it was last active. Filter by text (titles, folders and summaries), place, folder, section and Active / Archived / All, and sort by last active, oldest first or title.

## Row actions

Point at a row and its actions appear at its right, each with its name in a tooltip:

| Icon | Action | Shown for |
|---|---|---|
| ⧉ | Open beside (split view) | Claude app sessions |
| >_ | Copy resume command | VS Code, terminal and WSL sessions |
| ✦ | Summarize | all |
| ✓ | Use suggested title | sessions with a suggested title from their summary |
| ✎ | Rename | all |
| ⤓ | Archive | Claude app sessions |
| ↺ | Restore | archived sessions |
| 🗑 | Delete | all |

Rename, Archive and Delete ask first. Tick rows to summarize, rename to the suggested titles, archive, restore or delete them in bulk. **Select all** takes every session the filter matches, not only the 25 rows on screen.

## What it reads, runs and sends

- **Reads** transcript files in the folders above: the first and last 64 KB of each to list it, and up to 2 MB of one to summarize it.
- **Runs `wsl.exe`** on each refresh, to find the WSL folder.
- **Runs `powershell.exe`** to rename or delete a Windows or WSL session. Renaming appends a title line to the transcript, as Claude Code itself does, and keeps the file's date. Deleting sends the transcript, and the folder of the same name beside it, to the Recycle Bin when it is on for that drive. Otherwise, and always for WSL, they are deleted for good.
- **Uses the Claude app's own tools** to list, read, rename, archive, restore, delete and open its sessions. The app asks you once more before it deletes.
- **Sends to Claude Haiku** only when you press Summarize: the start and end of the session, about 16,000 characters at most, through your own Claude Code sign-in. It counts toward your Claude usage. The title and summary that come back are kept in Claude Code's plugin storage on your computer.
- **Copies** `cd "<folder>"; claude --resume <id>` to your clipboard when you ask for a resume command.

Nothing else leaves your computer: no other servers, no telemetry.

## Requirements

- The Claude desktop app on Windows. The plugin is built for it and tested only there: the Claude app sessions and Open beside need the app, and renaming and deleting transcripts need PowerShell.
- WSL is optional.

## Install

From a shell:

```sh
claude plugin install sessions-panel --marketplace Lexx2140/sessions-panel
```

Or at the prompt of a terminal session: `/plugin install sessions-panel --marketplace Lexx2140/sessions-panel`.

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Lexx2140/sessions-panel`, then **Add plugin**.

## Limits

- Only the default WSL distro and its default user are read.
- The session you open the panel in is not listed.
- The icons appear on hover, so they need a mouse. On a touch screen they always show.
- 25 rows are drawn at a time; **Show more** draws the next ones.

## License

MIT
