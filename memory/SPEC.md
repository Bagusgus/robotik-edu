# RoboEdu Kids — SPEC

Indonesian-language robotics education web app (kids 5-18) selling ebooks & video tutorials.

## Roles & access (Emergent-managed Clerk: Google + email/password)
- Guest (no login): landing `/`, catalog `/katalog`, product detail `/produk/:id` (content locked), buy → redirected to sign-in.
- siswa (default for every new sign-up): `/belajar` (library = purchased + free products), `/coding`, `/kelas`, buy via Stripe.
- guru (set by admin): `/guru` Studio — CRUD own products (ebook/video via URLs), access all content, 1 Mentor 4 Murid classes.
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

## Kelas "1 Mentor 4 Murid" (`/kelas`, `/kelas/:id`) — 1 guru (Mentor) + up to 4 siswa (Murid), admin monitors
(Formerly "Private Class / 1 Mentor 4 Murid 1:1"; every UI label renamed. Works for Coding Animation and Coding Robotik.)
- Roster: `students` [{user_id,name}] + `student_ids` (max `MAX_STUDENTS`=4); legacy `student_id`/`student_name` = first murid / joined names. `migrate_rooms()` (lifespan) adds rosters to old docs. Create: guru/admin send `student_ids` (1-4); siswa request = [self]. PUT /api/classes/{id}/students (mentor/admin) edits the roster (`Kelola Murid` dialog). Buying a class product adds the murid to an open room of that product with <4 murid, else opens a new room.
- Grades per murid: `class_sessions.grades.{student_id}` {scores,note}; PUT grade body has `student_id`; a murid only sees own grade. /teacher/students = one row per murid per class.
- **Own program per murid** (Coding Animation & Robotik): `classes.project` = mentor's program, `classes.projects.{student_id}` = each murid's program (GET /classes/{id} returns `projects` for the whole roster; older rooms were migrated with the old shared program as each murid's start; new murid start empty). Every studio WS message carries `ws` = program owner user_id; server `may_send` + `Rooms.to_workspace` route it: a murid edits only own `ws`; traffic goes to mentor/admin + owner (+ all murid while that program is shown). Frontend `bridgeFor(ws, role)` in ClassRoom.tsx gives each CodingStudio instance its own channel; each studio has its own `AnimStore` (lib/coding/animation.ts) so several studios live on one page.
- Mentor view: tabs "Layar Murid" (live read-only mini screens of all murid, `student-screens`) / "Program Saya". WS `view` {action: control|tutorial|showcase, on, user_id} (mentor only) → state {tutorial, showcase, showcase_name, control, control_name} broadcast to all, cleared when mentor leaves / meeting ends.
  - Take Control: mentor edits that murid's program (edits + save allowed for that ws); others see "Mentor sedang mengontrol program X"; "Lepas Kontrol".
  - Tutorial: every murid sees mentor's program read-only, banner "Anda sedang melihat program milik Mentor"; murid edits dropped server-side; on "Selesai Tutorial" murid studio remounts from the local cached copy (work intact).
  - Tampilkan ke Semua (showcase): the chosen murid's program on every screen, read-only, banner "Program ini milik X"; mentor may Run/Stop it (`allowRun`), stage streams to all; viewers can send keys/clicks (`anim_event`); the shown murid keeps own locked studio.
  - Kunci Semua Program = WS `lock` (persisted `locked`); murid see "Program sedang dikunci oleh Mentor".
- Save Program: murid → own program to own + mentor's Studio (prefixed with murid name); mentor → mentor's program to own Studio. Session snapshots store `project` + `projects`.
- Live room extras (WS, in-memory per class, reset when meeting ends): `talk` {mode open|broadcast|private, user_id, name} set by mentor only — broadcast = only mentor's mic is forwarded; private = mentor + 1 murid hear each other, others don't (enforced client-side via MediaMesh.setPolicy: per-peer audio replaceTrack + muted playback); others see "Mentor sedang berbicara private dengan X". `hand` (murid up/down) → ordered queue `hands`, mentor `hand_help` (marks "sedang ditangani") / `hand_done`; queue with positions shown to everyone. Mentor/admin roster panel shows each murid's online/mic, hand position and last activity (edit blocks, code, run, chat, hand).
- `classes`: id, title, note, teacher_id/name, student_id/name, scheduled_at, status requested|scheduled|active|ended|declined, created_by, started_at, ended_at, project{blocks_json, code, mode, board, editor}. `class_messages`: id, class_id, user_id, author_name, author_role(teacher|student), text, created_at.
- Create (POST /api/classes): guru picks student → scheduled; siswa picks teacher → requested (teacher accept/decline); admin picks both → scheduled. GET /api/directory?role=guru|siswa (siswa cannot list siswa). POST /classes/{id}/accept|decline (teacher/admin), /start (teacher only), /end (teacher/admin). GET /classes, /classes/{id}, /classes/{id}/messages (participants + admin).
- WebSocket `/api/ws/classes/{id}?token=<Clerk JWT>` (routers/classes.py, in-memory rooms, single worker): roles teacher/student/observer(admin). Relays: WebRTC signalling (`signal`, `voice_hello/bye`, STUN only, no TURN), `blockly_event`/`code`/`settings`/`sync_request`/`sync_state` (two-way co-editing), `command` run/stop/upload (teacher→student device), `console`/`stage` (student→others), `save` (autosave project every 8s), `chat` (persisted; only while status=active, observers read-only).
- Frontend: lib/classroom/room.ts (ClassSocket, VoiceMesh), pages/Classes.tsx, pages/ClassRoom.tsx (voice controls, floating chat popup, CodingStudio with `collab` bridge; studio read-only unless class active; admin = observer + listen-only voice).

## Revisi v4 (terminology: siswa → "Student", guru → "Teacher" in UI; role values stay `siswa`/`guru`)
- Guest nav: Beranda, Katalog, Coding Studio (`/coding` public; Arduino USB locked unless `me.can_use_hardware` = teacher/admin or student with ≥1 purchase; save/projects hidden for guests).
- Products type `class` (1 Mentor 4 Murid 1:1): price 0 → POST /api/products/{id}/enroll; paid → cart/checkout. `grant_product` (routers/classes.py) records purchase and auto-creates a `classes` doc (status scheduled, scheduled_at "") with the product owner as Teacher. PATCH /api/classes/{id}/schedule (teacher/admin). Start: teacher or admin.
- Ebook preview: `preview_pages` (≤10) set by teacher/admin; GET /api/products/{id}/preview.pdf (pypdf extracts only those pages; full file never sent). Detail page shows preview + locked cover.
- Cart (students): `carts` {user_id, product_ids}; GET/POST/DELETE /api/cart/{pid}; POST /api/payments/checkout {product_ids} → one Stripe session; tx.product_ids; fulfil grants all + empties cart.
- Admin "Lihat sebagai" (view_as on users doc): PATCH /api/me/view-as {role}; current_member returns role=view_as, real_role=admin. Admin-only endpoints use `require_real_admin`.
- Sign-in/up: "Masuk sebagai Student/Teacher" choice (localStorage `roboedu-intent`) → `/selamat-datang`; Teacher choice → POST /api/me/teacher-request (teacher_request=pending, shown as badge in Admin › Pengguna; approving = set role guru).
- Profile `/profil`: name, age, region (PUT /api/me/profile) + classes taken. Keranjang `/keranjang`.
- Ruang Belajar: Student = 1 Mentor 4 Murid Saya + materials; Teacher = active + scheduled classes; Admin = AdminClassStats (GET /api/admin/class-stats: students/teachers with totals + history).
- Studio Teacher: Teacher = upcoming schedule (+ "Tambah ke Google Calendar" link, schedule editor) + materials; Admin = teacher/student activity + all materials.
- Class room: WS `mute` {to} — teacher can mute student; admin (observer) can mute anyone; chat popup auto-opens with `?chat=1`.
- Seed: seed-9 (free class) & seed-10 (Rp300.000 class) owned by the first `guru` user; ebooks have preview_pages [1].

## Revisi v5
- **Coding Studio** `/coding`: chooser "Coding Animation" / "Coding Robot" (Robot locked for guests; students need a purchased product with facility robot/class → `me.can_use_robot`). Robot → choose Uno/Nano/Mega. English blocks, round PictoBlox-style category bubbles (`RoundCategory` in lib/coding/blocks.ts), green-flag hat, "Hide blocks" toggle + flyout auto-close.
  - Animation (`lib/coding/animation.ts`, `animBlocks.ts`, `components/coding/AnimStage.tsx`): blocks only, multi-sprite (10 emoji characters) + Stage target, multiple backdrops (7), synthesised animal sounds, events (flag, key, sprite clicked, backdrop switches, receive/broadcast/broadcast&wait), sensing (touching mouse/edge/sprite, touching color, key pressed, mouse down/x/y), `count i from 1 to 4 in steps of 1`. No console.
  - Robot: Arduino/Sensors (ultrasonic, line IR, LM35 temp, LDR light)/Actuators (DC motor EN/IN1/IN2 CW/CCW PWM, servo, LED %), keyboard hats via Serial (`S U D L R E H` chars sent while Serial Monitor connected), C++ text mode, Serial Monitor. Firmata/Live removed.
  - Project `blocks_json` = `{"v":2, anim: AnimProject, robot: workspaceJson}`; mode `animation|robot` (legacy live/upload mapped).
- **Room class (1 Mentor 4 Murid)**: fields meetings_total/meetings_done/duration_min/criteria/locked. Start (teacher/admin) → active; End = Teacher only, also auto at duration (`auto_end_loop`, 15 s). Each end writes `class_sessions` {no, scores, note, project}; status back to scheduled until all meetings done. PUT /classes/{id}/sessions/{no}/grade, PATCH /classes/{id}/settings, POST /classes/{id}/save-program (copies to both users' coding_projects with class_id), GET /teacher/students. WS: `lock` (teacher; student edits dropped server-side), `screen` (teacher share → student sees screen instead of studio, program disabled), `media_state`. Media: `MediaMesh` (lib/classroom/room.ts) – 3 fixed transceivers (mic/cam/screen) per pair, replaceTrack toggles, STUN + public openrelay TURN, Meet-style bottom bar (mic, camera, share screen, leave). Phone numbers blocked in class chat.
- **Teacher writing** `/guru/tulis[/:id]`: TipTap WordPress-like editor (headings, lists, quote, align, link, image upload ≤2 MB via POST /api/uploads → /api/uploads/{id}, YouTube link embed), abstract, facility A animation / B robot / C class (+meetings, duration, criteria). HTML sanitised server-side (nh3, lib/moderation.py).
- **Catalog**: ebook shows abstract + locked cover; full article after purchase (access.body_html). Public endpoints never return body_html.
- **Messages** `/pesan` + header bell: Admin ↔ Teacher/Student only (`direct_messages`); Student/Teacher messages containing phone numbers/WA links are rejected (400).
- **Teacher application**: Welcome page form (name, birth date, address, WhatsApp, education, experience, certificate link) → POST /me/teacher-request; shown in Admin › Pengguna.
- **Payments**: method `card` (Stripe test) or `ewallet` (Midtrans Snap: GoPay/OVO/DANA/QRIS; needs MIDTRANS_SERVER_KEY, optional MIDTRANS_IS_PRODUCTION; returns 503 until set). Notification URL: /api/payments/midtrans/notification. GET /payments/methods.
- **Events**: admin CRUD (soft delete) in Admin › Event, shown on Beranda; public form `/event/:id` (name, domicile, WhatsApp, email, event) → paid events go to payment; admin sees registrants.

## Revisi v6
- **Full classroom sync (single-runner)**: whoever presses Run executes the animation; it sends `run_state` and streams `stage` (throttled 50 ms, never echoed via `applying` flag) — the other side mirrors exactly, plays forwarded sounds (`anim_event.sound`), and forwards its keys/sprite clicks/Stop to the runner (`anim_event.ev`, `__stop`). Sprite drags, backdrop/sprite changes, blocks, target selection all sync both ways at all times. Relay types added server-side: `run_state`, `anim_event`.
- **Camera popup**: click a camera tile (own or remote with camera on) → large floating window (`camera-popup`), "Kembalikan ukuran" restores.
- **Max 3 room classes online at once** (`MAX_ONLINE` in routers/classes.py): start → 409 when 3 active; create/schedule → 409 when the slot overlaps 3 scheduled/active classes. GET /api/classes/availability?date=YYYY-MM-DD&tz=<getTimezoneOffset>&duration=&exclude= returns 30-min slots 07:00–20:30 with used/available; `SlotPicker` (components/ClassPlanning.tsx) used in class creation and schedule editor.
- **Per-meeting assessment indices**: `meeting_criteria: string[][]` on classes and class products, one list per meeting, each ≥2 (400 otherwise), editable in class creation, Teacher writing page (facility C), and class settings (`CriteriaPlanner`). Grading uses the indices of that meeting (`criteria_for`); sessions return `criteria`.

## Revisi v7 — in-app tabs
- `lib/tabs.tsx` TabsProvider (inside Layout): tabs = list of route paths in sessionStorage; tab strip under header (shown when ≥2 tabs), active tab follows in-tab navigation, close ×.
- Fixed "+" button bottom-left (`new-tab-button`, raised above the class media bar) → menu of pages per role (Beranda, Katalog, Modul Video, Ebook, Coding Studio, Ruang Belajar, 1 Mentor 4 Murid, Studio Teacher, Pesan, Keranjang, Profil) opened as a new in-app tab (same browser window).
- Coding Studio (`/coding`) and a live 1 Mentor 4 Murid room (`/kelas/:id`) are exclusive: only one tab ("owner") may hold either; `ExclusiveGuard` shows "… sedang aktif di tab lain" with a button to jump to it; the + menu shows the lock and refuses with a toast. A localStorage heartbeat extends the lock across browser windows. All other pages can be open in many tabs.

## Revisi v8 — Management Dashboard (Investor & Eksekutor)
- routers/management.py. Accounts (`mgmt_accounts`, soft delete) keyed by login email: kind investor|eksekutor, bank_name, account_holder (read-only for them), permissions ⊂ students, hardware, expenses, cashflow, payback, profit_share, phases; investors also share_percent (sum of active ≤ 100) and up to 10 capital_slots. `/me.mgmt_kind` set when the signed-in email matches an active account.
- Expenses (`mgmt_expenses`, soft delete): date, category (Iklan, Operasional Admin, Sewa Web, Pengembangan, Lainnya/custom), amount, note.
- Scheme (`settings.profit_scheme`): Stage 1 % of net profit repays total capital (pro rata to each investor's capital); later stages pay their % of net profit until end_date, split by share_percent. Revenue = all paid payment_transactions; events replayed chronologically.
- GET /api/management/dashboard (investor/eksekutor = redacted by permissions, never other investors' rows; real admin = everything; guru/others 403). Admin: /api/admin/management/{accounts,expenses,scheme,preview/{id}}.
- Hardware = new product type `hardware` with `stock`; paying records `hardware_sales` and decrements stock; repeat purchases allowed; out of stock blocked.
- UI: /dashboard (nav "Dashboard" for mgmt accounts + admin), Admin › Management (Ringkasan, Akun with preview-as, Pengeluaran, Skema).
- **Monthly PDF report** (Revisi v9): GET /api/management/report?month=YYYY-MM (reportlab) — same permission redaction as the dashboard (investor/eksekutor/admin; others 403): month cash flow, history to that month, month expenses by category, students per package, hardware, payback & profit share. Button "Unduh Laporan PDF" (month picker) on /dashboard and Admin › Management › Ringkasan; frontend uses `apiDownload` in lib/api.ts.
- **Public transparency page** `/transparansi` (footer link): GET /api/public/transparency returns students total, packages, active investors, payback %, current phase, monthly student growth — no Rupiah amounts. Off by default; Admin toggles via PUT /api/admin/management/public (switch in Management › Ringkasan).
