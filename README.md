# puggyNote

puggyNote is a local-first study and note-taking app that runs on Windows as a lightweight Tauri desktop app (or in the browser with Next.js). Every folder, note, attachment, calendar task, and focus session stays on your machine in SQLite.

## What it does

- Organize notes inside nested folders with custom tab colors, tags, favorites, pins, search, and a recoverable Trash bin.
- Write in a single rich document editor stored as standard Markdown, with slash commands (`/`), tables, callout boxes, KaTeX math equations, syntax-highlighted code blocks, and `[[Note Title]]` wiki links with backlinks.
- Open a second reference note or an attached PDF side by side while writing, and attach images or files directly to any note.
- Turn `Q:` / `A:` or `Term :: Definition` lines inside a note into a self-quiz flashcard deck.
- Track classes, deadlines, and recurring tasks in the built-in calendar and link tasks directly to study notes.
- Run a Pomodoro focus timer with optional rain or warm desk ambience and a 7-day focus log saved in SQLite, accompanied by an animated pixel pug in the sidebar.
- Protect individual folders or notes with a local passcode, switch between four themes (Light, Warm Paper, Slate, and Dark), export `.md` files with Save As or folder sync, and restore from automatic ZIP backups.

## Tech stack

- Frontend: Next.js, React, TypeScript, Tailwind CSS, Tiptap, KaTeX, Highlight.js
- Desktop shell and API: Rust, Tauri v2, Axum, SQLite (`rusqlite` / `node:sqlite`)
