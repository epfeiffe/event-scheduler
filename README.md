# Event Scheduler

## Iterative PR review

In Codex, ask `Use $scheduler-review to implement [ordered tasks], post a GitHub thread per finding, and leave the drafts for me.` The coding agent works through the queue with a fresh reviewer each round. Only the maintainer approves the result and merges.

Say `Pause the review loop` or `Resume the review loop`. After an interruption, resume in this repository on the same machine. The [skill](.agents/skills/scheduler-review/SKILL.md) defines the workflow. Its queue, round limit (four by default) and progress stay local in `$(git rev-parse --git-common-dir)/scheduler-review.json`. Change the queue or limit while paused. There is no recurring schedule. The final check uses Node 24+, authenticated `gh` and local Git history.

## Local quality checks

CI uses Node.js 24. Run the same checks without starting PostgreSQL. The install step generates Prisma Client and the API tests mock the database client.

```bash
npm ci
npm run lint
npm run typecheck
npm run coverage
```

Vitest requires 95% line coverage across application code in `src/` and the PR review gate, including files that tests never import. GitHub Actions also requires 90% coverage of executable lines added or modified since the PR branched from its target. PRs without changed executable lines still run the full suite.

To reproduce the diff check locally after running coverage, use [pipx](https://pipx.pypa.io/) with Python 3.11 or newer. Substitute the parent branch for `origin/main` on a stacked PR.

```bash
pipx run --spec diff-cover==12.0.0 diff-cover coverage/lcov.info --compare-branch=origin/main --fail-under=90
```

## Getting Started

Configure `.env` and Docker as described below. Confirm that `DATABASE_URL` points to your local development database before applying the checked-in migrations. The migration creates new tables and preserves existing rows in the original ID-only `Event` table.

```bash
docker compose up -d
npx prisma migrate deploy
```

Then run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Event API

Create a group event at `/` and share its public `/e/{id}` link. Use the original browser to edit settings. The separate `/availability` editor still shares plain text and keeps selections only until reload.

On an event page, enter your name, mark half-hour slots and choose **Save availability**. An empty selection means unavailable throughout. Open **Group** to inspect the number of people available for each slot, select a slot for names, or filter by one participant. The heatmap uses saved responses. Reload to see new responses from others. Switching the display time zone only changes the view.

- `POST /api/events` creates an event. Send a JSON body like the one below with a private, randomly generated UUID v4 in the `X-Scheduler-Device` header. The response contains the public event ID and sets a secure HTTP-only cookie. The browser keeps the private UUID in IndexedDB. Never put it in a URL.

```json
{
  "title": "Dinner",
  "timeZone": "America/New_York",
  "schedule": {
    "dates": ["2027-01-03", "2027-01-05"],
    "start": "17:30",
    "end": "21:00"
  }
}
```

- `GET /api/events/{id}` returns the event, its revision, half-open windows, and all names and selections. Times are Unix milliseconds. A cookie or device header identifies the author's `isAuthor` flag and the participant's `mine` flag. Anyone with the event ID can read the public data.
- `PUT /api/events/{id}/response` accepts `{ "name": "Sam", "revision": 1, "slots": [] }`. Include only selected 30-minute start instants. An empty array clears availability. Each device owns one response per event and different participants can share a name.
- `PATCH /api/events/{id}` requires the author's credential and current `revision`. Send only the fields that changed. A time zone edit without a new `schedule` preserves all instants. Sending a full replacement schedule interprets those dates and hours in the resulting zone and removes out-of-range selections. Reload after a `409` before retrying.

PostgreSQL stores the start, end, selected half hours and expiration as Unix epoch milliseconds in `BIGINT` fields. The IANA zone determines which local dates and times those numbers represent. The API converts Prisma's bigints to JSON numbers.

Windows span at most 31 calendar dates including gaps. The exclusive end can be `24:00`. A spring clock change skips missing half hours and invalidates missing boundaries. A fall change spans both copies of a repeated hour. Events and responses become inaccessible after 90 full calendar days following the last event date. The API enforces that cutoff even if cleanup has not run.

### Expired records

Vercel schedules `GET /api/cron/expire-events` daily during the 08:00 UTC hour. Before deploying, verify the production database target and set a random `CRON_SECRET` in the Vercel **Production** environment only. Vercel sends it as a bearer token. Leave it out of client code and URLs. Without the secret or database, and outside production, the endpoint returns 503.

Each authorized invocation deletes up to 500 expired events. PostgreSQL also deletes their windows and responses. The legacy Event table is untouched. Check Vercel logs for errors. A full batch can leave a backlog for the next day. Repeated invocations only process records that have reached their cutoff.

## Project Dependencies

To work with this project, you will need the following tools setup:

### Prisma

To enable the Prisma ORM, create a `.env` file in the project root directory with the following content:

```
POSTGRES_USER={your username here}
POSTGRES_PASSWORD={your password here}
POSTGRES_DB=event-scheduler-db
DATABASE_URL="postgresql://{your username here}:{your password here}@localhost:5432/event-scheduler-db?schema=public"
```

Replace `{your username here}` and `{your password here}` with a username and password you are comfortable with using for your postgres DB hosted in a Docker instance.

### Docker
```
sudo apt install docker.io
```

To use docker compose to easily start the container using the docker-compose.yml, you can install docker-compose:

```bash
sudo apt install docker-compose # install
docker-compose up -d # start the container
```

This package won't work on some devices. In that case, you may need to install the Docker Compose CLI plugin v2 instead:

```bash
mkdir -p ~/.docker/cli-plugins # create directory
curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o ~/.docker/cli-plugins/docker-compose # download the latest binary
chmod +x ~/.docker/cli-plugins/docker-compose # make the binary executable
docker compose version  # verify installation
sudo usermod -aG docker $USER # (optional) give current user permission to access Docker daemon socket
newgrp docker # (optional) apply permissions whithout having to logout and log back in
groups # (optional) check user permissions, confirm docker is listed
docker compose up -d # start the container
```

#### Additional Docker Commands

```bash
docker compose up -d # start the container, can also use docker-compose up -d
docker container ls # list running containers
docker ps -a # list all containers
docker stop $CONTAINER_NAME # stop a running container
docker rm $CONTAINER_NAME # remove a container
docker volume ls # list container volumes
```

Docker volumes preserve local database data between container sessions. If authentication fails, check the credentials used to initialize the existing volume.

#### Additional Database Commands
```bash
npx prisma migrate dev --name init # generates new schema migrations, only run if making changes to schema.prisma
docker exec -it local-postgres psql -U $POSTGRES_USER -d postgres # connect to the database
```

Once connected to the database, you can run:

```bash
\c $POSTGRES_DB # connect to the new database
CREATE DATABASE $POSTGRES_USER # create a new database if necessary
\dt # list all tables in current schema
\l # list all databases
\? # help with postgres commands
\h # help with SQL commands
```

After editing the Prisma schema, regenerate the server's client:

```bash
npx prisma generate
```

### VS Code Extensions

These are optional, but will improve the development experience:

1. Prisma - https://marketplace.visualstudio.com/items?itemName=Prisma.prisma
2. Container Tools - https://marketplace.visualstudio.com/items?itemName=ms-azuretools.vscode-containers
3. Vitest - https://marketplace.visualstudio.com/items?itemName=vitest.explorer

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

- Production uses `DATABASE_URL`. With `VERCEL_ENV=production`, `npm run build` applies pending migrations before compiling. Check that the target is the production database before merging.
- Previews use only `PREVIEW_DATABASE_URL`. Point it at a separate preview database. After checking that target, apply migrations there explicitly with `DATABASE_URL="$PREVIEW_DATABASE_URL" npx prisma migrate deploy`. An unconfigured preview still builds and serves the UI. Storage requests return HTTP 503.
- Local builds skip migrations. Use the development setup above.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
