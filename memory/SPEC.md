# RoboEdu Kids — SPEC

Indonesian-language robotics education web app (kids 5-18) selling ebooks & video tutorials.

## Roles & access (Emergent-managed Clerk: Google + email/password)
- Guest (no login): landing `/`, catalog `/katalog`, product detail `/produk/:id` (content locked), buy → redirected to sign-in.
- siswa (default for every new sign-up): `/belajar` (library = purchased + free products), `/coding`, `/kelas`, buy via Stripe.
- guru (set by admin): `/guru` Studio — CRUD own products (ebook/video via URLs), access all content, private classes.
- admin (`ADMIN_EMAIL` in backend/.env = baguskurniawan361@gmail.com, auto-admin on first verified sign-in): `/admin` tabs Ringkasan(stats), Pengguna & Peran (change role incl. promote to admin; last admin cannot be demoted → 409), Semua Materi (CRUD all), Transaksi.
- Roles stored in `db.users` keyed by Clerk user_id; `lib/auth.py` (ROLES admin>guru>siswa, require_role).

## Data model (Mongo)
- products: id, title, description, type(ebook|video), age_group(5-8|9-13|14-18), price(IDR float, 0=free), cover_url, content_url (never in public endpoints), owner_id, teacher_name, published, created_at(ISO str)
- purchases: user_id, product_id (unique pair), session_id
- payment_transactions: session_id, user_id, user_email, product_id, product_title, amount, currency=idr, status, payment_status(pending|paid|expired)
- (Forum REMOVED — old forum_messages collection left untouched, no routes.)
- users: user_id, email, name, role, env, created_at

## API (/api)
GET /products, /products/{id}, /products/{id}/access (auth), /products/mine (guru/admin), POST/PUT/DELETE /products (guru own / admin all), GET /me, /me/library, GET /users, PATCH /users/{id}/role, GET /admin/stats, /admin/transactions, POST /payments/checkout, GET /payments/status/{sid}, POST /webhook/stripe, GET /clerk/config.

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

## Kelas Privat (`/kelas`, `/kelas/:id`) — 1 guru + 1 siswa, admin monitors
- `classes`: id, title, note, teacher_id/name, student_id/name, scheduled_at, status requested|scheduled|active|ended|declined, created_by, started_at, ended_at, project{blocks_json, code, mode, board, editor}. `class_messages`: id, class_id, user_id, author_name, author_role(teacher|student), text, created_at.
- Create (POST /api/classes): guru picks student → scheduled; siswa picks teacher → requested (teacher accept/decline); admin picks both → scheduled. GET /api/directory?role=guru|siswa (siswa cannot list siswa). POST /classes/{id}/accept|decline (teacher/admin), /start (teacher only), /end (teacher/admin). GET /classes, /classes/{id}, /classes/{id}/messages (participants + admin).
- WebSocket `/api/ws/classes/{id}?token=<Clerk JWT>` (routers/classes.py, in-memory rooms, single worker): roles teacher/student/observer(admin). Relays: WebRTC signalling (`signal`, `voice_hello/bye`, STUN only, no TURN), `blockly_event`/`code`/`settings`/`sync_request`/`sync_state` (two-way co-editing), `command` run/stop/upload (teacher→student device), `console`/`stage` (student→others), `save` (autosave project every 8s), `chat` (persisted; only while status=active, observers read-only).
- Frontend: lib/classroom/room.ts (ClassSocket, VoiceMesh), pages/Classes.tsx, pages/ClassRoom.tsx (voice controls, floating chat popup, CodingStudio with `collab` bridge; studio read-only unless class active; admin = observer + listen-only voice).

## Revisi v4 (terminology: siswa → "Student", guru → "Teacher" in UI; role values stay `siswa`/`guru`)
- Guest nav: Beranda, Katalog, Coding Studio (`/coding` public; Arduino USB locked unless `me.can_use_hardware` = teacher/admin or student with ≥1 purchase; save/projects hidden for guests).
- Products type `class` (Kelas Privat 1:1): price 0 → POST /api/products/{id}/enroll; paid → cart/checkout. `grant_product` (routers/classes.py) records purchase and auto-creates a `classes` doc (status scheduled, scheduled_at "") with the product owner as Teacher. PATCH /api/classes/{id}/schedule (teacher/admin). Start: teacher or admin.
- Ebook preview: `preview_pages` (≤10) set by teacher/admin; GET /api/products/{id}/preview.pdf (pypdf extracts only those pages; full file never sent). Detail page shows preview + locked cover.
- Cart (students): `carts` {user_id, product_ids}; GET/POST/DELETE /api/cart/{pid}; POST /api/payments/checkout {product_ids} → one Stripe session; tx.product_ids; fulfil grants all + empties cart.
- Admin "Lihat sebagai" (view_as on users doc): PATCH /api/me/view-as {role}; current_member returns role=view_as, real_role=admin. Admin-only endpoints use `require_real_admin`.
- Sign-in/up: "Masuk sebagai Student/Teacher" choice (localStorage `roboedu-intent`) → `/selamat-datang`; Teacher choice → POST /api/me/teacher-request (teacher_request=pending, shown as badge in Admin › Pengguna; approving = set role guru).
- Profile `/profil`: name, age, region (PUT /api/me/profile) + classes taken. Keranjang `/keranjang`.
- Ruang Belajar: Student = Kelas Privat Saya + materials; Teacher = active + scheduled classes; Admin = AdminClassStats (GET /api/admin/class-stats: students/teachers with totals + history).
- Studio Teacher: Teacher = upcoming schedule (+ "Tambah ke Google Calendar" link, schedule editor) + materials; Admin = teacher/student activity + all materials.
- Class room: WS `mute` {to} — teacher can mute student; admin (observer) can mute anyone; chat popup auto-opens with `?chat=1`.
- Seed: seed-9 (free class) & seed-10 (Rp300.000 class) owned by the first `guru` user; ebooks have preview_pages [1].
