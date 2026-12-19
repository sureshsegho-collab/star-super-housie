# Super Housie

A mobile-friendly online Tambola/Housie game. The static website is free to host on GitHub Pages; Supabase's free tier supplies email sign-in, PostgreSQL, and realtime updates.

## Features

- Separate player and administrator screens.
- Players enter a room code, their name, and their assigned ticket number.
- Administrators create rooms, assign ticket numbers and names, and generate unique 1–90 tickets.
- Automatic number calling with a configurable interval; players see calls and winners update live.
- Automatic Early Five, Top Line, Middle Line, Bottom Line, and Full House winner selection. There is no claim button.
- Only `sureshsegho@gmail.com` and `mamapobo933@gmail.com` can administer games.

## Supabase setup

1. Create a free project at [supabase.com](https://supabase.com/).
2. In **SQL Editor**, run the complete contents of [`supabase-schema.sql`](./supabase-schema.sql).
3. In **Authentication → URL Configuration**, set the site URL to your deployed website URL. Add your local URL (for example `http://localhost:8000`) to the redirect URL allowlist while developing.
4. In **Authentication → Providers → Email**, enable email sign-in. The two administrator addresses must be able to receive the sign-in link.
5. Copy the project URL and the **anon/public** key from **Project Settings → API** into [`public/config.js`](./public/config.js). The anon key is intended for browser use; never put a `service_role` key in this website.
6. Serve the repository root with any static web server, or publish it with GitHub Pages. No build step or npm dependencies are required.

The database enforces the administrator email allowlist as well as the UI check. Player ticket lookups return only the ticket matching the submitted room, name, and number. Keep the Supabase project on its free tier and review its usage limits before hosting a large event.

## Local preview

After adding the Supabase URL and anon key to `config.js`, install dependencies and start Vite:

```sh
npm install
npm run dev
```

Open the local URL shown by Vite. Admin sign-in uses a passwordless email link.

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
