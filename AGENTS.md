# AGENTS.md — SLF Halaqah Tracker v2

## Project Overview
- **App:** ซะละฟี ฮลก อ่านหนังสือ — Study circle attendance registration, instant slip upload + Gemini Vision OCR, wrap-up checklist, finance ledger, Telegram pre-start reminders, and Google Sheets CRUD mirror.
- **Production URL:** `https://halaqah-tracker-azure.vercel.app` *(GitHub Pages `authymnn.github.io/Halaqah-Tracker/` auto-redirects here.)*
- **Hosting & Auto-Deploy:** **Vercel Hobby (`sin1`)**. Push to `main` auto-deploys production.
- **Storage & Auth:** Vercel Blob Private Store + Salted `scrypt` admin auth + Signed `HttpOnly` cookie (7d) + Google Sheets Mirror (`gas/Halaqah_Sheet_Mirror.gs`, `gas/PreStartReminder.gs`).
- **Timezone:** `Asia/Bangkok` (UTC+7).

## Key File Map
| Feature / Issue | Primary Files |
| :--- | :--- |
| **Registration, Instant Slip Upload & Gemini Vision OCR** | `src/components/InstantSlipUploader.tsx`, `src/lib/gemini-slip.ts`, `src/app/api/register/route.ts`, `src/app/api/upload/route.ts` |
| **Public UI, Stats Chart & Modals** | `src/components/HalaqahApp.tsx`, `BankCard.tsx`, `PublicModals.tsx`, `StatsChart.tsx`, `ImageLightbox.tsx` |
| **Admin Workspace (Sessions, Wrap-Up Checklist, Finance, Members)** | `src/components/AdminWorkspace.tsx`, `src/app/api/admin/*`, `src/app/api/sessions/[id]/route.ts` |
| **Telegram Reminders (10-Min Pre-Start & Daily 12:00 ICT)** | `src/lib/telegram.ts`, `src/app/api/cron/reminders/route.ts`, `gas/PreStartReminder.gs` |
| **Data Store & Google Sheet CRUD Mirror** | `src/lib/store.ts`, `src/lib/sheet-mirror.ts`, `gas/Halaqah_Sheet_Mirror.gs` |

## Rules & Verification Before Push
1. **Privacy:** Mask public attendee slip images on public views; keep private uploads served via authenticated/controlled routes.
2. **Preserve `index.html`:** Root `index.html` serves as the GitHub Pages redirect to `halaqah-tracker-azure.vercel.app`.
3. **Typography:** Use `IBM Plex Sans Thai` with clean, non-heavy weights and mobile-friendly scale.
4. **Always run `npm run build` before `git push origin main`.**
