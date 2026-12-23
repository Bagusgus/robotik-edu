"""Idempotent seed: demo catalog by a seeded teacher + a welcome forum message."""
import asyncio

from lib.db import db, ensure_indexes

IMG = {
    "workshop": "https://images.unsplash.com/photo-1737228813532-9cd720824ba7?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200",
    "kit": "https://images.unsplash.com/photo-1589254065909-b7086229d08c?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200",
    "mascot": "https://images.unsplash.com/photo-1684369175833-4b445ad6bfb5?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200",
    "coder": "https://images.unsplash.com/photo-1597933471507-1ca5765185d8?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200",
    "rc": "https://images.unsplash.com/photo-1527612820672-5b56351f7346?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200",
}
PDF = "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
OWNER = "seed-teacher"
TEACHER = "Kak Farhan"

PRODUCTS = [
    ("seed-1", "Robot Pertamaku: Kenalan dengan Motor & Sensor", "ebook", "5-8", 0, "mascot",
     "Ebook bergambar penuh warna untuk anak usia dini. Mengenal bagian-bagian robot, motor, roda, dan sensor lewat cerita petualangan Robo si robot kecil."),
    ("seed-2", "Merakit Robot Mobil Sederhana", "video", "5-8", 49000, "kit",
     "Seri video langkah demi langkah merakit robot mobil dari kit sederhana. Cocok dipandu orang tua, durasi pendek dan menyenangkan."),
    ("seed-3", "Coding Blok untuk Robot: Scratch & mBlock", "ebook", "9-13", 75000, "coder",
     "Panduan belajar pemrograman visual berbasis blok untuk menggerakkan robot. Dilengkapi 12 proyek mini dan lembar tantangan."),
    ("seed-4", "Robot Line Follower dari Nol", "video", "9-13", 120000, "rc",
     "Belajar membuat robot pengikut garis: rangkaian sensor IR, logika kendali, hingga uji coba di lintasan. Termasuk file proyek."),
    ("seed-5", "Arduino untuk Pemula Robotik", "ebook", "14-18", 99000, "workshop",
     "Dasar elektronika, pemrograman Arduino C++, membaca sensor, dan mengendalikan servo. Fondasi kuat menuju kompetisi robotik."),
    ("seed-6", "IoT & AI Robot: ESP32 + Kamera", "video", "14-18", 175000, "mascot",
     "Kelas video lanjutan membangun robot terhubung internet dengan ESP32, kendali via aplikasi, dan deteksi objek sederhana."),
    ("seed-7", "Lembar Aktivitas Robotik Mingguan", "ebook", "9-13", 0, "kit",
     "Kumpulan lembar kerja gratis: teka-teki logika, mewarnai rangkaian, dan eksperimen sains di rumah."),
    ("seed-8", "Persiapan Lomba Robotik Nasional", "video", "14-18", 250000, "workshop",
     "Strategi, desain mekanik, tuning PID, dan manajemen tim untuk menghadapi kompetisi robotik tingkat nasional."),
    ("seed-9", "1 Mentor 4 Murid Coba Gratis: Robot Pertama", "class", "5-8", 0, "mascot",
     "Sesi gratis 45 menit, 1 Mentor bersama maksimal 4 Murid: kenalan dengan Coding Studio dan menyalakan LED pertama."),
    ("seed-10", "1 Mentor 4 Murid: Arduino (4 sesi)", "class", "9-13", 300000, "coder",
     "Belajar langsung dalam kelas 1 Mentor 4 Murid lewat suara dan Coding Studio bersama: sensor, servo, dan proyek robot mini."),
]


async def main():
    await ensure_indexes()
    guru = await db.users.find_one({"role": "guru"}, {"_id": 0})  # demo class products belong to a real Teacher
    for i, (pid, title, typ, age, price, img, desc) in enumerate(PRODUCTS):
        await db.products.update_one(
            {"id": pid},
            {"$set": {
                "id": pid, "title": title, "type": typ, "age_group": age, "price": float(price),
                "cover_url": IMG[img], "content_url": PDF if typ == "ebook" else VIDEO if typ == "video" else "",
                "preview_pages": [1] if typ == "ebook" else [],
                "description": desc, "published": True,
                "owner_id": guru["user_id"] if typ == "class" and guru else OWNER,
                "teacher_name": (guru.get("name") or TEACHER) if typ == "class" and guru else TEACHER,
                "created_at": f"2026-01-{10 + i:02d}T08:00:00+00:00",
            }},
            upsert=True,
        )
    await db.forum_messages.update_one(
        {"id": "seed-welcome"},
        {"$setOnInsert": {
            "id": "seed-welcome", "user_id": OWNER, "author_name": TEACHER, "author_role": "guru",
            "text": "Halo semua! Selamat datang di Forum Konsultasi RoboEdu. Silakan tanya apa saja soal robot, coding, atau tugas proyekmu ya!",
            "created_at": "2026-01-10T08:00:00+00:00",
        }},
        upsert=True,
    )
    print("seeded", len(PRODUCTS), "products")


if __name__ == "__main__":
    asyncio.run(main())
