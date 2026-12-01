# Mynd Workspace

The Mynd Labs productivity suite: one Mynd ID account across mail, calendar, contacts, tasks, booking links, drive, notes and sheets.

## Layout

- `apps/worker.js` - the Mynd Apps worker behind https://apps.mynd.web.id (Cloudflare Worker + D1): calendar, contacts, tasks, booking links, drive, notes, sheets.
- `mail/` - Mynd Mail, the suite's mail app. Live at https://mynd-mail-v2.pages.dev.

## Attribution

- Calendar, contacts, tasks, booking and the suite's design language: design and feature set ported from [Mailflare](https://github.com/hieunc229/mailflare) (AGPL-3.0).
- Mail: built on [Redakt](https://trylle.com/stylessh/redakt) (MIT, Alan Daniel and Redakt contributors); see `mail/LICENSE`.

## License

AGPL-3.0 (see `LICENSE`), except where a subdirectory carries its own license (`mail/LICENSE`).
