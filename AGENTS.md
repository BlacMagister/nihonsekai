# NihonSekai — mandatory production data protection

These standing instructions apply to all future updates, all developers/agents, and all files in this repository.

## Protected production resources (do not modify without explicit owner approval)
- Worker: `nihonsekai`; domain: `nihonsekai.my.id`.
- D1 database: existing `nihonsekai` bound as `DB`. Keep the production database ID in `wrangler.jsonc` unchanged. Never substitute a new, test, or placeholder database.
- All customer records in `users` (including paid access, email, name, status, score, session) and all learning records in `progress` remain intact across deployments.
- Admin identity `ADMIN_EMAILS` and Cloudflare runtime Secret `ADMIN_KEY` must remain as configured. Never hardcode, print, log, export, commit, delete, rotate, replace or reset the actual PIN. Do not change admin authorization or bypass its PIN check.
- Keep `keep_vars: true`, `secrets.required` including `ADMIN_KEY`, the pre-build safety check, and existing Durable Object bindings/migration history.
- Do not modify this policy, the production safety check, database schema, or protected configuration to bypass validation.

## Safe updates
- Ordinary UI, feature and bug-fix updates are code-only. Use the existing connected repository and Worker; never recreate the Worker/database, reset member access, run database initialization against production, or run destructive SQL/migrations/seeds on production.
- Deploy via the existing `npx wrangler deploy`; the configured pre-build script validates the protected configuration and schema. A failed validation means STOP and investigate; do not bypass it.
- Do not run any bulk DELETE, DROP, TRUNCATE, destructive ALTER, replacement import or global reset. Do not test using live customer records or admin credentials. Use synthetic data and local databases.
- Preserve all existing data, access, progress and PIN logic when making changes. Normal deliberate actions by the authorized administrator or existing user-driven session/progress operations are not deployment resets.
- If a future request truly requires a schema migration, admin credential or database change, first explain the impact and obtain owner approval for that exact change, confirm a recoverable backup, design a non-destructive migration, test with synthetic data and verify preservation. Do not ask the owner to re-register customers or reset their PIN as part of routine updates.
- Never commit production database dumps, customer lists, cookies, .env files or secrets to GitHub. Keep backups encrypted and outside this repository.
