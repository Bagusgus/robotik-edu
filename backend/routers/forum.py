from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_member
from lib.db import db
from models.schemas import ForumMessage, ForumMessageIn

router = APIRouter()


@router.get("/forum/messages", response_model=list[ForumMessage])
async def list_messages(_: dict = Depends(current_member)):
    docs = await db.forum_messages.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return list(reversed(docs))


@router.post("/forum/messages", response_model=ForumMessage, status_code=201)
async def post_message(body: ForumMessageIn, member: dict = Depends(current_member)):
    msg = ForumMessage(
        user_id=member["user_id"],
        author_name=member.get("name") or "Pengguna",
        author_role=member["role"],
        text=body.text.strip(),
    )
    await db.forum_messages.insert_one(msg.model_dump())
    return msg


@router.delete("/forum/messages/{message_id}", status_code=204)
async def delete_message(message_id: str, member: dict = Depends(current_member)):
    scope = {} if member["role"] in ("admin", "guru") else {"user_id": member["user_id"]}
    if (await db.forum_messages.delete_one({"id": message_id, **scope})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Pesan tidak ditemukan")
