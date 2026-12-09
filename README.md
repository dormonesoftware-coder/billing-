# मिठाई बिलिंग — Sweet shop billing (Next.js + Supabase)

Touch-friendly counter billing for a mithai/farsan shop. Marathi first. Handles plate, piece and पावशेर (250 g) pricing, cash/UPI/split payments, thermal receipts, WhatsApp bills, a day-end report, and keeps billing when the internet drops.

## Setup (once)
1. Create a project at supabase.com.
2. In the Supabase **SQL Editor**, paste and run `supabase/migrations/0001_init.sql` (creates the tables, security rules and the 30-item menu).
3. **Authentication → Users → Add user**: one login for the owner and one for each cashier (email + password).
4. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API)
   - `NEXT_PUBLIC_SHOP_NAME`, which is printed on bills
   - `NEXT_PUBLIC_UPI_ID` (e.g. `shop@okaxis`), used for the UPI QR with the exact amount
5. Run `npm install`, then `npm run dev` (or deploy to Vercel and set the same env vars).
6. On the counter tablet, open the site in Chrome, use **Add to Home screen**, and log in once.

## Deploy
The Vercel project is connected to this repository: every push to `main` deploys to production.
Its environment variables are the same four as `.env.example` (Project → Settings → Environment Variables).

## Printer
Any 80 mm thermal printer installed in the OS works through the browser print dialog. Set the margins to "None" once. For 58 mm rolls, change `width: 72mm` to `48mm` in `app/globals.css`. For silent auto-print, start Chrome with `--kiosk-printing`.

## Check the maths
`node lib/bill.ts` prints `ok`.

## Not built yet (add when needed)
USB weighing scale (Web Serial), GST invoice fields, stock/inventory, multiple counters.
