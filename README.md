# Super Housie

A mobile-friendly online Tambola/Housie game. The static website is free to host on GitHub Pages; Supabase's free tier supplies email sign-in, PostgreSQL, and realtime updates.

## Features

- Separate player and administrator screens.
- Players enter their assigned name and ticket number; no room code is needed.
- Players can see a live countdown for each scheduled open room and which ticket numbers are available or sold out before logging in.
- Administrators choose each new room's ticket capacity (1–500) and scheduled start date/time.
- Administrators can change a room's scheduled time while it is waiting; the updated time refreshes on the player page.
- Players can see the scheduled local start time before joining; the admin still starts the game manually.
- Administrators create rooms, assign ticket numbers and names, and generate unique 1–90 tickets.
- Automatic number calling with a configurable interval; players see calls and winners update live.
- Automatic Early Five, Top Line, Middle Line, Bottom Line, and Full House winner selection. There is no claim button.
- Administrators can permanently delete completed game history; players cannot delete games or their history.
- Only `sureshsegho@gmail.com` and `mamapobo933@gmail.com` can administer games.

## Supabase setup

1. Create a free project at [supabase.com](https://supabase.com/).
2. In **SQL Editor**, run the complete contents of [`supabase-schema.sql`](./supabase-schema.sql). When updating an existing project, run the entire latest file again so database functions, ticket capacity, and scheduled start times are updated.
3. In **Authentication → URL Configuration**, set the site URL to your deployed website URL. Add your local URL (for example `http://localhost:8000`) to the redirect URL allowlist while developing.
4. In **Authentication → Providers → Email**, enable email/password sign-in. In **Authentication → Users**, create or update accounts for the two administrator addresses and set a password for each.
5. Copy the project URL and the **anon/public** key from **Project Settings → API** into [`public/config.js`](./public/config.js). The anon key is intended for browser use; never put a `service_role` key in this website.
6. Publish with GitHub Pages using the included Actions workflow, which installs dependencies and builds the site.

The database enforces the administrator email allowlist as well as the UI check. Public availability only returns room details, ticket capacity, scheduled start time, and assigned ticket numbers—not player names or ticket layouts. Players can inspect all ticket statuses without logging in; an assigned player selects a room and enters their admin-assigned name and ticket number. The room code is not entered in the login form. Availability refreshes automatically every 10 seconds, and countdowns update every second. Scheduled times display in each viewer's local timezone and are informational; the admin must still press Start.

## Local preview

After adding the Supabase URL and anon key to `public/config.js`, install dependencies and start Vite:

```sh
npm install
npm run dev
```

Open the local URL shown by Vite. Admin sign-in uses email and password.

To build a production copy:

```sh
npm run build
```

Deploy the contents of `dist/` for static hosting. GitHub Pages can build this project through an Actions workflow included with the repository.

Run the tests with `npm test`.

## Notes

- The administrator's browser must remain open while automatic calling is active. Calls are persisted in Supabase, so connected players receive them in real time and can reconnect to the current game.
- Each game room has its own sequential ticket numbers. Ticket layouts follow the standard 3-row, 9-column Tambola format (15 numbers, 5 per row).
- This project does not include payments, prizes, or user accounts beyond the two administrator emails.
