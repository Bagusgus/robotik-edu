"""Create/refresh Clerk test users + roles in db; prints JSON tokens & sign-in tickets (dev instance only)."""
import os, json, sys, urllib.request, urllib.error, asyncio
sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
from lib.db import db
SK = os.environ["CLERK_SECRET_KEY"]
H = {"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"}
def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method, headers=H)
    return json.load(urllib.request.urlopen(req))
USERS = [("admin.test+clerk_test@example.com","Admin","Tes","admin"),("guru.test+clerk_test@example.com","Guru","Farhan","guru"),("siswa.test+clerk_test@example.com","Siswa","Budi","siswa"),("siswa2.test+clerk_test@example.com","Siswa","Ani","siswa"),("investor.test+clerk_test@example.com","Investor","Satu","siswa"),("eksekutor.test+clerk_test@example.com","Eksekutor","Satu","siswa")]
async def main():
    out = {}
    for email, fn, ln, role in USERS:
        found = bapi("/users?email_address=" + urllib.parse.quote(email), method="GET")
        u = found[0] if found else bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True, "first_name": fn, "last_name": ln})
        await db.users.update_one({"user_id": u["id"]}, {"$set": {"user_id": u["id"], "email": email, "name": f"{fn} {ln}", "role": role, "env": "preview"}, "$setOnInsert": {"created_at": "2026-01-01T00:00:00+00:00"}}, upsert=True)
        s = bapi("/sessions", {"user_id": u["id"]})
        tok = bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"]
        ticket = bapi("/sign_in_tokens", {"user_id": u["id"], "expires_in_seconds": 3600})["token"]
        out[email.split(".test")[0] if email.startswith(("investor", "eksekutor", "siswa2")) else role] = {"user_id": u["id"], "token": tok, "ticket": ticket}
    json.dump(out, open("/tmp/clerk_tokens.json", "w"))
    print({k: v["user_id"] for k, v in out.items()})
import urllib.parse
asyncio.run(main())
