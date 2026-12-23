# Event Scheduler

## Working together

- Discuss open product and architecture decisions with the maintainer before implementing them. Explain the user impact and recommend a default.
- Use focused feature branches and draft GitHub PRs. For dependent changes, stack each PR on its parent branch and describe the review order. Leave merging to the maintainer.
- Include tests for behavior changes using Vitest and React Testing Library where applicable. Run the suite once with `npm test -- --run`. Report what you checked and any gaps in the PR.

## First release

- Build the create, share, respond, edit, and group heatmap flows in Next.js and TypeScript. Use Uber Base Web and Styletron with a light blue theme.
- Design for phones first. Make sharing easy from a phone and ensure selection and heatmap details work by touch, mouse, and keyboard. Keep desktop layouts responsive.
- Require a date range, daily time window, and event time zone. Use 30-minute slots. Every slot starts unavailable and can be marked available.
- When the author edits dates or hours, discard only the selections outside the revised schedule. On a time zone change, preserve the selected instants and convert their displayed times. Cover date boundaries and daylight saving transitions in tests.
- Show participant names, individual availability, and group overlap to everyone with the event link.

## Ownership and storage

- Keep scheduling account-free. Participants enter a display name. Use private UUIDs in IndexedDB to recognize the event author and returning respondents. Losing browser storage or switching devices loses edit access.
- Enforce ownership on the server. Only the author can change event settings and each participant can edit only their own response. Keep edit credentials out of shared links and public responses. A matching name grants no access.
- Persist events and responses in PostgreSQL through Prisma. Keep development and production data separate. Use the existing Vercel deployment and keep infrastructure costs low.
- Never reset an existing database or remove its volume. The README suggests a reset and `npm run build` applies migrations. Check the database target before running commands that can change data or schema.

## Follow-up work

- Plan for early PWA support. Keep shared links usable without installation.
- Add optional, read-only Google Calendar import after the first release. Keep calendar details private and let participants review availability before sharing it.
