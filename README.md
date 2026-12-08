# VOX ROYALE

A voice-first social room application built with TanStack Start, TypeScript, React, and Tailwind CSS.

## Development

Requirements: Node.js and npm.

```sh
git clone <this-repository-url>
cd <repository-name>
npm install
npm run dev
```

## Build

```sh
npm run build
```

The production build output is generated in `dist`.

## Cloudflare Pages

The web app is deployed from the `room-assets-performance-fixes-2026-12-07` branch. Cloudflare Pages builds the project into `dist`.

## Current room and game behavior

- Roulette 77 win announcements use the winner's latest profile photo and display name, the server-confirmed payout, and the original Lucky 77 game artwork inside the existing ticker.
- Farm Wheel betting is settled by the authenticated Supabase RPC; the browser never chooses a winning result.
- Farm Wheel timing: 4 seconds preparation, 15 seconds betting, 3 seconds settlement/spin, then 5 seconds result display.
- Farm Wheel normal odds: x5 = 90%, x10 = 7%, x15 = 2.5%, x25 = 0.5%; x45 is a cryptographically random server jackpot scheduled at most once per hour.
- Consecutive identical normal results are excluded for the same player.
- Farm Wheel wallet balance and transaction history are updated atomically with round settlement.
- Asset previews are opened only when requested. Video previews play with their original audio and motion without browser player controls; frame and entrance previews use the signed-in user's current avatar and profile name.
- Room profile, avatar, VIP, level, and balance updates use targeted state subscriptions to reduce unnecessary rerenders.

<!-- Cloudflare Pages rebuild trigger: Farm Wheel settlement, live profile sync, Lucky 77 ticker art, and on-demand full-motion asset previews using current display names without player controls or play overlays -->

<!-- Pages rebuild trigger: global route recovery update -->

<!-- Production Supabase environment variables configured and all source paths watched -->
