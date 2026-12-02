# VOX ROYALE asset map

This folder contains the app's bundled fallback assets. Uploaded/admin-managed assets live in Supabase Storage and are indexed by `app_assets`.

| Folder / file | App placement |
| --- | --- |
| `avatars/a1.webp`–`a8.webp` | Numbered default profile-avatar presets 1–8 |
| `covers/` | Room-cover presets (cafe, desert, eagle, honey, paris, wolf) |
| `entries/` | Entry-effect fallback artwork |
| `frames/` | Profile-avatar frame fallback artwork |
| `gifts/` | Static gift fallback artwork |
| `gifts/*.mp4.asset.json` | Metadata references for video gift effects; video bytes are served from the asset store |
| `emoji/` | Room-chat reaction stickers |
| `roles/levels/` | Numbered user-level badges |
| `roles/vip/` | Numbered VIP badges |
| `roles/` | Owner, admin, member and fan role badges |
| `store/` | Store item previews, including bubbles and vehicle/seat effects |
| `icons/` | Profile, wallet, host, recharge, task and badge icons |
| `ui/` | Shared interface artwork: coin, gem, room, seat, mail, wealth and charm |
| `media/ice_palace_login.mp4.asset.json` | Metadata reference for the login-screen background video |
| `media/login-poster.jpg` | Login-video poster / fallback |
| `mascot.jpg` | Generic safe image fallback when a remote image cannot be decoded |
| `ice-bg.jpg`, `room-bg.jpg` | Shared ice and room background fallbacks |
| `bell.png`, `gift.png`, `megaphone.png` | Shared notification, gift and announcement artwork |

Asset sidecar files ending in `.asset.json` describe the corresponding asset in the external asset store; they are metadata references, not the media bytes. Keep each sidecar beside its matching asset category.
