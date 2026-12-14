# Contributing to puggyNote

Contributions, bug fixes, and ideas are welcome. puggyNote pairs a Next.js + React frontend (`src/`) with a Rust Tauri v2 desktop backend and SQLite storage (`src-tauri/`).

## Local Setup

Prerequisites:
- Node.js 22 or newer (uses the built-in `node:sqlite` module)
- Rust stable toolchain (required only when building or testing `src-tauri/`)

Install JavaScript dependencies and run the web app:

```bash
npm install
npm run dev
```

To test the desktop UI bundle and Rust backend:

```bash
npm run build:desktop-ui
cd src-tauri
cargo test
```

## Parity Guidelines

Both Next.js (`src/lib/db.ts` + `src/app/api/`) and Rust (`src-tauri/src/db.rs` + `src-tauri/src/server.rs`) implement the same SQLite schema and REST API endpoints. If you change a database table or API route, update both backends and add tests in `src-tauri/`.

## Before Opening a Pull Request

Run these checks locally and confirm they exit cleanly:

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run build:desktop-ui
cd src-tauri && cargo test
```

Keep pull requests focused on one change at a time, and never commit personal `data/` files, `exports/`, or compiled binaries.
