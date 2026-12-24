# Event Scheduler

## Working together

- Discuss open product and architecture decisions with the maintainer before implementing them. Explain the user impact and recommend a default.
- Use focused feature branches and draft GitHub PRs. For dependent changes, stack each PR on its parent branch and describe the review order. Leave merging to the maintainer.
- Add Vitest unit tests for behavior changes and use React Testing Library for UI interactions. Aim for 95–100% line coverage. Maintain at least 95% overall and 90% of added or modified executable lines in each PR, measured against its target branch.
- Before finishing each change, run `npm run lint`, `npm run typecheck`, and `npm run coverage`. The coverage command runs the unit suite once with `npm test -- --run --coverage`. Report results and any gaps in the PR.

## First release

- Build the create, share, respond, edit, and group heatmap flows in Next.js and TypeScript. Use Uber Base Web and Styletron with a light blue theme.
- Design for phones first. Make sharing easy from a phone and ensure selection and heatmap details work by touch, mouse, and keyboard. Keep desktop layouts responsive.
- Require a title, dates within a span of at most 31 calendar days, a daily time window, and an event time zone. Support nonconsecutive dates. Use 30-minute slots that default to unavailable.
- Save availability explicitly and indicate unsaved changes. Refresh other participants' responses on manual reload. Do not poll.
- When the author edits dates or hours, discard only the selections outside the revised schedule. For a time zone change alone, convert the entire event window and all responses together, preserving every instant. Test date boundaries and daylight saving transitions.
- Show participant names, individual availability, and group overlap to everyone with the event link.

## Ownership and storage

- Keep scheduling account-free. Allow duplicate display names. Use private UUIDs in IndexedDB along with secure HTTP-only cookies to recognize returning browsers. Losing site data or switching devices loses edit access.
- Enforce ownership on the server. Only the author can change event settings and each participant can edit only their own response. Keep edit credentials out of shared links and public responses. A matching name grants no access.
- Persist events and responses in PostgreSQL through Prisma. Keep development and production data separate. Use the existing Vercel deployment and keep infrastructure costs low.
- Expire events and their responses 90 days after the final event date.
- Never reset an existing database or remove its volume. Check the database target before running commands that can change data or schema. `npm run build` applies migrations only when `VERCEL_ENV=production`. Previews need a separate `PREVIEW_DATABASE_URL` and explicit migrations.

## Follow-up work

- Plan for early PWA support. Keep shared links usable without installation.
- Defer recurring weekly schedules, automatic saving, and live updates. Discuss debounced saves and server-sent events before adding them.
- Add optional, read-only Google Calendar import after the first release. Keep calendar details private and let participants review availability before sharing it.
