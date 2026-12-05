# POS KHK — Project Rules

## Local Environment
- Port `3000` is occupied by AdGuard. Always run the dev server on port `3005` (`npm run dev -- -p 3005`).
- Local QA login uses `ADMIN_PASSWORD` from `.env.local`; never hardcode or echo secrets in responses.

## Architecture & UI Invariants (v2 Frost)
- Keep all authenticated screens inside `app/(app)/` with persistent `app/(app)/layout.tsx` so the tablet rail and mobile tabbar never reload during route transitions.
- Never use daisyUI `.modal-box` or `.modal`; use `.modal-wrap` + `.dialog-panel` via `components/ui/Modal.tsx`.
- Never place block elements (`div`, `p`, `h1`–`h6`) inside `<button>`; use `<span>` to prevent React hydration mismatches.
- For Next.js 16 Turbopack + `next/font/google`, omit explicit `weight` arrays on variable fonts (`Bricolage_Grotesque`, `Figtree`) to avoid query-parsing errors.
- Keep UI copy in natural Indonesian without decorative emojis.

## Sorting Rules
- `/products`: Pin expired and near-expiry (`<= 7 days`) products at the top ordered by earliest `expired_date`, then sort remaining products ascending `A–Z` (`localeCompare(..., "id")`).
- `/transactions` (Kasir): Always sort products ascending `A–Z` (`localeCompare(..., "id")`).

## Data, Timezone & Security
- Compute all day/month boundaries and expiry checks in WIB (`Asia/Jakarta`, `+07:00`) using helpers in `utils/date.ts`.
- Deduct product stock atomically (`updateMany` with `stock: { gte: qty }`) inside `prisma.$transaction`.
- Preserve `buyer_name` whenever `buyer_type !== "walk_in"` OR `payment_status === "pending"`.
- Keep `GET /api/qris-notify` protected with `requireAuth()` (only `POST` uses `QRIS_NOTIFY_SECRET`).
- Keep production auth fail-closed (`lib/auth.ts`, `lib/session.ts` must not fall back to default secrets in `NODE_ENV === "production"`).
- Never register `public/sw.js` in non-production (`ServiceWorkerRegister.tsx` must unregister SW in dev); keep `script`/`style` network-first in `public/sw.js`.

## Verification & Token Efficiency
- Use `npx tsc --noEmit` during fast iterations; run `npm run build` once at the end before commit/merge.
- Run static code audit before browser QA so code bugs are fixed before expensive browser runs.
- Skip dynamic QRIS payment and physical RawBT thermal printing during automated QA; the owner tests those on physical devices.
