# sessions-panel

**All your Claude Code sessions in one panel.** Find the one you need, see what it was about, give it a proper title, and clean up the rest, whether it started in the Claude app, VS Code, a terminal or WSL.

![The Sessions panel: a filter, five sessions, and action icons on the row under the pointer](docs/preview.png)

<sub>Illustration with made-up sessions.</sub>

## What you can do

- **See everything together.** Sessions from the Claude desktop app, VS Code and the terminal, on Windows and in WSL.
- **Find the right one.** Filter by title, folder, section or summary, and sort by last active, oldest, title or size.
- **See what takes up space.** VS Code, terminal and WSL sessions show their size on disk, with the output of their subagents and tools.
- **Remember what it was about.** Claude Haiku writes a short summary and suggests a better title.
- **Act in one click.** Point at a row for its actions: open, resume, summarize, rename, archive, delete.
- **Clean up in bulk.** Tick several sessions, or select all that match the filter, and handle them together.

## Install

You need the **Claude desktop app on Windows**. WSL is optional.

```sh
claude plugin install sessions-panel --marketplace Lexx2140/sessions-panel
```

Or in the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Lexx2140/sessions-panel`, then **Add plugin**.

Then start a new session and type `/sessions`.

## Row actions

Point at a row to see its icons. Each one shows its name in a tooltip.

| Icon | Action | Works on |
|:---:|---|---|
| ⧉ | Open beside, in split view | Claude app sessions |
| `>_` | Copy the command that resumes it | VS Code, terminal and WSL sessions |
| ✦ | Summarize | all |
| ✓ | Use the suggested title | sessions whose summary suggests a new one |
| ✎ | Rename | all |
| ⤓ | Archive | Claude app sessions |
| ↺ | Restore | archived sessions |
| 🗑 | Delete | all |

Archive and Delete ask before they do anything, and so does every bulk action.

> [!WARNING]
> Deleting can be permanent.
>
> - **Windows sessions** go to the Recycle Bin only if it is on for that drive.
> - **WSL and Claude app sessions** are always deleted for good.
> - **A Claude app session** takes its worktree and branch with it. If it has no folder, files stored with it can be lost too. Its finished side sessions are archived.
> - **VS Code and terminal sessions** should be closed before you delete them.
>
> Archiving also cleans up a worktree, so files that Git ignores there can be lost.

## The same list as its own app

[`app/index.html`](app/index.html) shows the VS Code, terminal and WSL sessions in a window of its own, with a tray icon and the shortcut Ctrl+Shift+F9. It leaves out the Claude app's sessions.

It is a Claude artifact that needs access to your files. Claude allows that only for an artifact of your own or of your organization, so make your own copy:

1. Download this repository and open its folder in the Claude desktop app's **Code** tab.
2. Ask Claude: *Publish `app/index.html` unchanged as a private artifact, then declare the capabilities `desktop: {}`, `sample: {}` and `ui: {"claims": "all"}`.*
3. Open the artifact in the desktop app and press **Install as app**, then **Allow access** in the new window.

**Allow access** lets the app read, rename and delete session files. The warnings above about deleting VS Code, terminal and WSL sessions apply here too. Session text leaves your computer only when you press **Summarize**, and its font loads from Google Fonts.

## Privacy

This is about the plugin. Nothing leaves your computer unless you press **Summarize**. There is no telemetry and no other server.

| What | When | Details |
|---|---|---|
| Reads session transcripts | when the panel loads or refreshes | The first and last 64 KB of each file in `%USERPROFILE%\.claude\projects`, and in `~/.claude/projects` in WSL, and the sizes of the files there. |
| Sends text to Claude Haiku | when you summarize | The start and end of that session, about 16,000 characters at most, through your own Claude Code sign-in. It counts toward your Claude usage. The result is kept on your computer. |
| Runs `wsl.exe` | when the panel loads or refreshes | Finds the WSL sessions folder and adds up the file sizes in it. |
| Runs `powershell.exe` | when you rename or delete a Windows or WSL session | Renaming adds a title line to the transcript, as Claude Code does. Deleting removes the transcript and the folder of the same name beside it. |
| Uses the Claude app's session tools | for Claude app sessions | Lists, reads, renames, archives, restores, deletes and opens them. The app asks you once more before it deletes. |
| Writes to the clipboard | when you copy a resume command | `cd '<folder>'; claude --resume <id>` |

## Good to know

- Tested only in the Claude desktop app on Windows.
- In WSL, only the default distro and its default user are read.
- The session you open the panel in is not listed.
- Claude app sessions show no size, because the app does not give it.
- The icons appear on hover, so they need a mouse. On a touch screen they always show.

## Update or remove

```sh
claude plugin marketplace update sessions-panel
claude plugin update sessions-panel@sessions-panel
claude plugin uninstall sessions-panel@sessions-panel
```

## License

[MIT](LICENSE)
