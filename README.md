# मिठाई बिलिंग — Sweet shop billing (Next.js + Supabase)

Touch-friendly counter billing for a mithai/farsan shop. Marathi first. Handles plate, piece and पावशेर (250 g) pricing, cash/UPI/split payments, thermal receipts, WhatsApp bills, a day-end report, and keeps billing when the internet drops.

## Setup (once)
1. Create a project at supabase.com.
2. In the Supabase **SQL Editor**, paste and run each file in `supabase/migrations/` in order: `0001_init.sql` (tables, security rules, the 30-item menu), then `0002_gst.sql`, `0003_item_sales.sql`, `0004_edit_bill.sql`, `0005_sales_report.sql`, `0006_delete_item.sql`, `0007_gst_switch.sql`, `0008_order_type.sql`, `0009_gst_on_top.sql` and `0010_gst_included.sql`.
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

## GST
Run `supabase/migrations/0002_gst.sql` after `0001_init.sql`. Then open **Menu → Shop details & GST**: fill in the address, FSSAI number and GSTIN, and pick the scheme.
- No GSTIN: bills are a plain *Cash Memo*.
- GSTIN + Regular: *Tax Invoice*. Menu prices include GST (₹20 stays ₹20). With the GST switch on, the bill and the report show the GST inside the prices as taxable value, CGST and SGST by rate (`0010_gst_included.sql`; bills from `0009` had GST added on top and still read correctly).
- GSTIN + Composition: *Bill of Supply*, no tax shown.
Set each item's GST % on the Menu page (default 5%). Confirm rates with your CA.

## Editing a bill
**History → ✏️ Edit** opens the bill on the billing screen. Change the items and take payment again: the corrected bill gets a new number and the old one is cancelled ("Edited -> #new") in the same step, so the cash record never silently changes.

## Report: any day, month, year or date range
The Report page has **Day · Month · Year · From–To** buttons, with ‹ › arrows to step back and forward. Month and year views list sales day-wise or month-wise; tap a row to open that day or month. The top 10 most sold items (ranked by ₹, since plates, pieces and grams can't be compared) follow the chosen dates.
The sums are made on the server by the `sales_report` function in `0005_sales_report.sql`, so a whole year loads as one small answer; unsent bills on the device are added in.

## PDF bill
**PDF bill** on the finished-bill screen and in History makes a designed A5 PDF: shared (WhatsApp, Drive…) on phones, downloaded on computers.

## Printer
Any 80 mm thermal printer installed in the OS works through the browser print dialog. Set the margins to "None" once. For 58 mm rolls, change `width: 72mm` to `48mm` in `app/globals.css`. For silent auto-print, start Chrome with `--kiosk-printing`.

## Check the maths
`node lib/bill.ts` prints `ok`.

## Not built yet (add when needed)
USB weighing scale (Web Serial), GST invoice fields, stock/inventory, multiple counters.
