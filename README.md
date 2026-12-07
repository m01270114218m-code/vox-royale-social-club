# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS


## Cloudflare Pages

The web app is deployed from the `room-assets-performance-fixes-2026-12-07` branch. Static build output is generated with `npm run build` into `dist`.

Deployment trigger verification: README changes are included in the Pages build path.

Cloudflare Pages uses `SKIP_DEPENDENCY_INSTALL=1` and runs `bun install && bun run build`.


## Latest room and game fixes

- Room winner ticker keeps the winner avatar, display name, exact round payout, and game artwork inside the existing ticker.
- Roulette 77 wins use the selected game artwork in the ticker.
- Store previews show the current user's avatar under selected frames and entry effects; animated previews can be played from the preview.
- Farm Wheel uses x5 (80%), x10 (12%), x15 (6%), x25 (2%), and one server-scheduled random x45 jackpot per hour at most. Three identical consecutive outcomes are prevented for the same player.
- Farm Wheel result animation starts as soon as the server confirms settlement; leaderboard refresh runs in the background.

Cloudflare Pages builds this branch with `bun install && bun run build` into `dist`.

Production and preview builds set `SKIP_DEPENDENCY_INSTALL=1` and install dependencies in the configured Bun build command.

Rendering performance: avatar, name, VIP, level, and room settings components subscribe only to the cloud data slices they use; unchanged asset references are reused across profile-only refreshes to avoid unnecessary room-wide rerenders.

Bun lockfile overrides are synchronized with the project manifest so Cloudflare's frozen-lockfile install can complete.

Bun's exact Radix toggle dependency version is aligned with `package.json` in the lockfile.

Cloudflare Pages production build now uses npm with legacy peer dependency resolution; the stale Bun lockfile was removed because the project manifest had drifted.


Latest room fixes (2026-12-07T15:39:34.277Z):
- Roulette 77 room iframe now targets the active Vercel main-branch deployment URL so its VOX auth handshake can connect again.
- Admin asset previews now show GIF/video thumbnails and play entrance/frame videos in the preview instead of remaining on a blank paused frame.
- Farm Wheel server odds are x5 90%, x10 7%, x15 2.5%, x25 0.5%, with x45 reserved for one server-scheduled random jackpot per hour; repeated consecutive results are excluded.


Farm Wheel timing defaults are synchronized to 4 seconds preparation, 15 seconds betting, and 3 seconds spin; the admin settings show the same 15/3 values. The active Supabase settings row stores those timings and the weighted x5/x10/x15/x25 distribution.


Winner ticker identity fallback also resolves the signed-in profile when the winner is the current user, so the correct profile photo and display name remain visible.


Admin previews now use the shared media player for video previews, preserving the first-frame thumbnail in the asset grid and autoplaying the entrance/frame preview when opened.
<!-- Cloudflare Pages rebuild trigger: Farm Wheel JSX correction -->

<!-- Cloudflare Pages rebuild trigger: production Supabase environment variables configured -->

<!-- Cloudflare Pages rebuild trigger: sync current Supabase profile into Roulette 77 iframe -->

<!-- Cloudflare Pages rebuild trigger: use server winner profile snapshot in ticker -->
