# SLF Halaqah Tracker v2 (ซะละฟี ฮลก อ่านหนังสือ)

🌐 **Live Web App:** https://halaqah-tracker-azure.vercel.app

Rebuilt with **Next.js 15 + TypeScript + Tailwind CSS v4 + Vercel Blob** for fast, stable mobile/desktop operations, instant slip upload, and full Admin CRUD — migrated directly from Google Sheets (`HLQ - ซะละฟี ฮลก อ่านหนังสือ`).

## Key Improvements over GAS + iframe v1
- **Instant Slip Upload ("แนบแล้วอัพเลย")**: Client-side image compression + immediate upload to Vercel Blob on select/drop/paste, plus 1-step Quick Slip Confirm and in-app Lightbox viewer.
- **Stable ID-based Data & Atomic State**: Eliminates row-shift bugs during concurrent registrations/check-ins.
- **Server-Side Admin Auth**: Salted `scrypt` password hashing + signed `HttpOnly` cookie (7-day session).
- **Full Admin CRUD**: Edit/delete any past or current session, walk-in check-in, inline slip attach per attendee, full finance ledger CRUD, member & admin management, bank QR upload, Telegram test & daily reminder trigger, CSV/JSON export, and optional Google Sheet mirror (`gas/Halaqah_Sheet_Mirror.gs`).

## Environment Variables (Vercel)
- `BLOB_READ_WRITE_TOKEN` — auto-configured when attaching a private Vercel Blob store
- `SESSION_SECRET` — random secret for signing admin session cookies
- `ADMIN_BOOTSTRAP_PASSWORDS` — initial admin passwords (`H001:...,H009:...`) used once to hash into Blob on first login
- `TELEGRAM_BOT_TOKEN` — Telegram bot token
- `TELEGRAM_CHAT_ID` — Telegram group chat ID
- `NEXT_PUBLIC_APP_URL` — production URL used inside Telegram notifications
- `CRON_SECRET` — (optional) bearer secret for `/api/cron/reminders`
