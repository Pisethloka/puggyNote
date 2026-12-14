# Security Policy

## Local-First Storage Model

puggyNote stores all notes, attachments, calendar tasks, focus sessions, and ZIP backups locally in SQLite and on-disk folders (`%LOCALAPPDATA%\puggyNote\data` on standalone Windows installs, or `./data` when running from source). The app does not send telemetry or sync data to external servers.

Optional folder and note passcodes use PBKDF2-SHA256 hashing locally in both Node.js and Rust (`src/lib/lock.ts` and `src-tauri/src/lock.rs`) to guard content visibility in the UI during screen sharing. Locked notes are not encrypted on disk with a separate container cipher, so protect your host OS account as well.

## Reporting a Vulnerability

If you discover a security bug (such as path traversal in exports/attachments, SQL injection, XSS in rendered Markdown/HTML, or ZIP Slip during backup restore):

1. Avoid posting exploit details in a public GitHub issue.
2. Open a private vulnerability report via the repository's **Security** tab (GitHub Security Advisories) if enabled, or contact the maintainer through the profile listed on GitHub.
3. Include steps to reproduce and the affected file paths so we can investigate and ship a fix quickly.
