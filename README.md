# Diet, Sleep and Health Log

A personal service for recording diet, sleep and health by date and seeing how they change. There is one user (me); in production every API route sits behind the shared owner-only sign-in.

## What and why

Health advice is easy to read and hard to check against my own life. This app keeps one record per day (meals, sleep, water, mood, caffeine, medicines, symptoms) plus the occasional clinic visit and lab result, and then shows how they relate: how I sleep after a night of drinking or a lot of caffeine, how a lab value moves over time, how a goal is going. Medical details are sensitive, so nothing is shown to anyone else and reminders never repeat what was entered.

## Screenshots

Screenshots arrive with the screenshot work in [project-standards#1304](https://github.com/sirloinbh/project-standards/issues/1304).

## Demo

The app runs at `health-log.<root domain>` behind the shared owner-only sign-in, so there is no public demo. To try it, follow [Run](#run).

## Features

- **Daily record**: meals with calories and nutrients, daily checks (diet, water, sleep, smoking, alcohol, sugar), mood, energy and stress scores, caffeine, body measurements, and the day's workouts read from workout-memo.
- **Quick entry**: add what you ate in a couple of taps, with suggestions as you type.
- **Food numbers**: a typed food takes its calories and nutrients from a store of foods, each with a source; a food that is not in it is estimated with an AI model and marked as an estimate.
- **Clinic and medicines**: clinic visits, medicines with start and end dates, symptoms, and in-app reminders for the next visit and the last day of a medicine.
- **Lab results**: values with reference ranges and a trend per test.
- **Goals and dashboard**: daily and weekly goals (for example, sober days), and a report by week, month or 12 weeks.
- **Export** of every record, and read tools for shared-ai.

## Architecture

```text
 React app (daily record, quick entry, clinic, labs, dashboard)
          |
          v
 Express 5 API ---> PostgreSQL
     |   |
     |   +--> shared-auth (owner-only sign-in)
     +------> shared-ai (read tools)
     +------> workout-memo (the day's workouts)
     +------> Claude API (food estimates)
```

- `frontend/`: React 19, Vite, TanStack Query and Tailwind, with the shared design system.
- `backend/`: Express 5 API with Zod validation; the model key stays on the server.
- `database/`: plain SQL migrations. This repository is the only deploy repository (project-standards ADR-0022).
- Sign-in comes from [shared-auth](https://github.com/sirloinbh/shared-auth); the AWS infrastructure lives in [shared-aws-infrastructure](https://github.com/sirloinbh/shared-aws-infrastructure).

## Technical highlights

- **Not checked is not bad.** A daily check that was never filled in is stored as NULL and never read as a bad day or a bad night, so reports compare only what was recorded.
- **Nutrition you can verify.** Values are per serving, each with a source type and a checked date, an unknown value is NULL rather than 0, and an estimate is never labeled official ([docs/food-data.md](docs/food-data.md)).
- **Layered access.** The server opens only to named IPs and every API path except the health check needs the shared sign-in ([docs/access-protection.md](docs/access-protection.md)).

## Run

On your own PC, without the sign-in. The packages come from GitHub Packages, so `NODE_AUTH_TOKEN` must hold a GitHub token that can read them.

```powershell
Copy-Item .env.example .env   # change the password (twice) and uncomment AUTH_DISABLED=1
npm ci
docker compose up -d db
npm run db:migrate
npm run dev
```

Open http://localhost:5203 .

As containers, the way the server runs it, with the sign-in. This needs a running [shared-auth](https://github.com/sirloinbh/shared-auth), `OWNER_USER_ID` in `.env` (the comment there says where to find it) and `NODE_AUTH_TOKEN` for the image build.

```powershell
docker network create shared-auth   # once; skip a network that already exists
docker network create shared-ai
docker compose up -d db
npm run db:migrate                  # the images do not run migrations
docker compose up --build -d
```

Open http://localhost:8103 . Data is stored in the `health-log-data` volume; `docker compose down -v` deletes it. Food estimates need `ANTHROPIC_API_KEY` in `.env` and are unavailable without it. Node versions, the command table, ports and the repo layout are in [CONTRIBUTING.md](CONTRIBUTING.md).
