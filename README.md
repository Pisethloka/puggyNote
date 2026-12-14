# puggyNote

puggyNote is a local-first study and note-taking app that runs on Windows as a lightweight Tauri desktop app (or in the browser with Next.js). Every folder, note, attachment, calendar task, and focus session stays on your machine in SQLite.

<p align="center">
  <img src="docs/screenshots/workspace.jpg" alt="puggyNote workspace folders, focus timer, and pixel pug meadow" width="49%" />
  <img src="docs/screenshots/editor.jpg" alt="puggyNote rich Markdown document editor" width="49%" />
</p>

## Download (Windows)

Choose either the standard Windows installer or the single-file portable executable from the [Releases page](https://github.com/Pisethloka/puggyNote/releases/latest):

- **Windows Installer (recommended):** [Download puggyNote_1.0.0_x64-setup.exe](https://github.com/Pisethloka/puggyNote/releases/latest/download/puggyNote_1.0.0_x64-setup.exe) (creates Start Menu and Desktop shortcuts automatically)
- **Portable Executable (no install):** [Download puggyNote.exe](https://github.com/Pisethloka/puggyNote/releases/latest/download/puggyNote.exe)

### Quick start

1. Run either the installer or `puggyNote.exe` on Windows 10 or Windows 11 (requires Microsoft Edge WebView2, preinstalled on modern Windows).
2. If Windows SmartScreen warns about an unsigned app, click **More info** and then **Run anyway**.
3. Your notes, attachments, and backups stay local under `%LOCALAPPDATA%\puggyNote\data` (with automatic fallback if you already have `%LOCALAPPDATA%\PersonalNotes\data` from an earlier build). When run from source, data is saved in the local `data/` directory.

## What it does

- Organize notes inside nested folders with custom tab colors, cover stamps, tags, favorites, pins, search, and a recoverable Trash bin.
- Write in a single rich document editor stored as standard Markdown, with slash commands (`/`), tables, callout boxes, KaTeX math equations, syntax-highlighted code blocks, and `[[Note Title]]` wiki links with backlinks.
- Open a second reference note or an attached PDF side by side while writing, and attach images or files directly to any note.
- Turn `Q:` / `A:` or `Term :: Definition` lines inside a note into a self-quiz flashcard deck.
- Track classes, deadlines, and recurring tasks in the built-in calendar and link tasks directly to study notes.
- Run a Pomodoro focus timer with optional rain or warm desk ambience and a 7-day focus log saved in SQLite, accompanied by an animated pixel pug in the sidebar.
- Protect individual folders or notes with a local passcode, switch between four themes (Light, Warm Paper, Slate, and Dark), export `.md` files with Save As or folder sync, and restore from automatic ZIP backups.

## Tech stack

- Frontend: Next.js, React, TypeScript, Tailwind CSS, Tiptap, KaTeX, Highlight.js
- Desktop shell and API: Rust, Tauri v2, Axum, SQLite (`rusqlite` / `node:sqlite`)

## Run from source

Prerequisites: Node.js 22+ (with built-in `node:sqlite`) and Rust (for the desktop binary).

```bash
# Web app (Next.js)
npm install
npm run dev

# Windows desktop executable (Tauri v2)
npm run build:desktop-ui
cd src-tauri && cargo build --release
```

## Contributing & Security

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for local verification steps before opening a pull request, or use the [GitHub issue templates](.github/ISSUE_TEMPLATE) to report bugs or request features.
- Read [SECURITY.md](SECURITY.md) for local storage details and vulnerability reporting.
- Release notes live in [CHANGELOG.md](CHANGELOG.md).

## License

Licensed under the [MIT License](LICENSE).
