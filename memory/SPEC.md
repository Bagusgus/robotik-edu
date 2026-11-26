# RoboEdu Kids — SPEC

Indonesian-language robotics education web app (kids 5-18) selling ebooks & video tutorials.

## Roles & access (Emergent-managed Clerk: Google + email/password)
- Guest (no login): landing `/`, catalog `/katalog`, product detail `/produk/:id` (content locked), buy → redirected to sign-in.
- siswa (default for every new sign-up): `/belajar` (library = purchased + free products), `/forum`, buy via Stripe.
- guru (set by admin): `/guru` Studio — CRUD own products (ebook/video via URLs), access all content, forum (can delete messages).
- admin (`ADMIN_EMAIL` in backend/.env = baguskurniawan361@gmail.com, auto-admin on first verified sign-in): `/admin` tabs Ringkasan(stats), Pengguna & Peran (change role incl. promote to admin; last admin cannot be demoted → 409), Semua Materi (CRUD all), Transaksi.
- Roles stored in `db.users` keyed by Clerk user_id; `lib/auth.py` (ROLES admin>guru>siswa, require_role).

## Data model (Mongo)
- products: id, title, description, type(ebook|video), age_group(5-8|9-13|14-18), price(IDR float, 0=free), cover_url, content_url (never in public endpoints), owner_id, teacher_name, published, created_at(ISO str)
- purchases: user_id, product_id (unique pair), session_id
- payment_transactions: session_id, user_id, user_email, product_id, product_title, amount, currency=idr, status, payment_status(pending|paid|expired)
- forum_messages: id, user_id, author_name, author_role, text, created_at — single shared room, polled every 4s
- users: user_id, email, name, role, env, created_at

## API (/api)
GET /products, /products/{id}, /products/{id}/access (auth), /products/mine (guru/admin), POST/PUT/DELETE /products (guru own / admin all), GET /me, /me/library, GET/POST/DELETE /forum/messages, GET /users, PATCH /users/{id}/role, GET /admin/stats, /admin/transactions, POST /payments/checkout, GET /payments/status/{sid}, POST /webhook/stripe, GET /clerk/config.

## Payments
Stripe Checkout via emergentintegrations, shared test key `STRIPE_API_KEY=sk_test_emergent` (Indonesia not supported for claimable sandbox). Price server-side, currency IDR. Success → `/pembayaran/sukses?session_id=...` polls status, grants purchase. `stripe.ca_bundle_path = certifi.where()` is required in routers/payments.py.

## Seed (`python backend/seed.py`, idempotent)
8 products seed-1..seed-8 by "Kak Farhan" (owner seed-teacher). Free: seed-1 (ebook 5-8), seed-7 (ebook 9-13). Paid e.g. seed-3 Rp75.000, seed-4 Rp120.000. Welcome forum message seed-welcome.

## Coding Studio (`/coding`, all logged-in roles) — PictoBlox-style
- Blockly (zelos renderer, Indonesian) + text editor (CodeMirror). Boards: Uno, Nano, Nano (old bootloader), Mega 2560 (`src/lib/coding/boards.ts`).
- **Mode Live**: hat "ketika 🚩 diklik"; blocks → JS (`toLiveJs`) run in browser (`runtime.ts`) against Firmata over Web Serial @57600 (`firmata.ts`) + Scratch-like stage sprite (move/turn/goto/say). Without a board, pin commands are skipped (simulation). "Pasang Firmware Live" compiles StandardFirmata on the server and flashes it.
- **Mode Upload**: hat "ketika Arduino menyala"; blocks → Arduino C++ (`toArduino`, statements before "selamanya" → setup, forever body → loop). POST /api/arduino/compile (arduino-cli, server) → Intel HEX → flashed from browser via STK500v1 (Uno/Nano) or STK500v2 (Mega) (`uploader.ts`). Then Serial Monitor @9600 in the console.
- Text mode: C++ (upload) or JS with digitalWrite/analogWrite/servoWrite/digitalRead/analogRead/wait/move/turn/goTo/say/print (live).
- Toolchain: `backend/lib/arduino.py` auto-downloads arduino-cli (x86_64/ARM64) + arduino:avr + Servo/Firmata into ARDUINO_HOME (~/.roboedu-arduino) at startup; GET /api/arduino/status. Only `#include <Name.h>` allowed (400 otherwise).
- Projects: `coding_projects` (id, owner_id, name, board, mode, editor, blocks_json, code, timestamps) — GET/POST /api/projects, GET/PUT/DELETE /api/projects/{id}, owner-scoped.
- Web Serial requires desktop Chrome/Edge; real-hardware flashing has NOT been verified in CI (no device).
