import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from lib import arduino
from lib.auth import current_member
from lib.db import db
from models.schemas import now_iso

router = APIRouter()

Board = Literal["uno", "nano", "nano_old", "mega"]
Mode = Literal["live", "upload", "animation", "robot"]
Editor = Literal["block", "text"]


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    board: Board = "uno"
    mode: Mode = "animation"
    editor: Editor = "block"
    blocks_json: str = Field(default="", max_length=500_000)
    code: str = Field(default="", max_length=100_000)


class Project(ProjectIn):
    class_id: str = ""
    id: str
    owner_id: str
    created_at: str
    updated_at: str


class ProjectSummary(BaseModel):
    id: str
    name: str
    class_id: str = ""
    board: Board
    mode: Mode
    editor: Editor
    updated_at: str


class CompileIn(BaseModel):
    code: str = Field(min_length=1, max_length=100_000)
    board: Board


class FirmataIn(BaseModel):
    board: Board


class CompileOut(BaseModel):
    ok: bool
    hex: str = ""
    log: str = ""


class ToolchainStatus(BaseModel):
    ready: bool
    installing: bool
    error: str = ""


@router.get("/projects", response_model=list[ProjectSummary])
async def list_projects(member: dict = Depends(current_member)):
    return await db.coding_projects.find(
        {"owner_id": member["user_id"]}, {"_id": 0, "blocks_json": 0, "code": 0}
    ).sort("updated_at", -1).to_list(200)


@router.post("/projects", response_model=Project, status_code=201)
async def create_project(body: ProjectIn, member: dict = Depends(current_member)):
    doc = {**body.model_dump(), "id": str(uuid.uuid4()), "owner_id": member["user_id"],
           "created_at": now_iso(), "updated_at": now_iso()}
    await db.coding_projects.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str, member: dict = Depends(current_member)):
    doc = await db.coding_projects.find_one({"id": project_id, "owner_id": member["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Proyek tidak ditemukan")
    return doc


@router.put("/projects/{project_id}", response_model=Project)
async def update_project(project_id: str, body: ProjectIn, member: dict = Depends(current_member)):
    doc = await db.coding_projects.find_one_and_update(
        {"id": project_id, "owner_id": member["user_id"]},
        {"$set": {**body.model_dump(), "updated_at": now_iso()}},
        projection={"_id": 0}, return_document=True,
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Proyek tidak ditemukan")
    return doc


@router.delete("/projects/{project_id}", status_code=204)
async def delete_project(project_id: str, member: dict = Depends(current_member)):
    if (await db.coding_projects.delete_one({"id": project_id, "owner_id": member["user_id"]})).deleted_count == 0:
        raise HTTPException(status_code=404, detail="Proyek tidak ditemukan")


@router.get("/arduino/status", response_model=ToolchainStatus)
async def toolchain_status(_: dict = Depends(current_member)):
    return arduino.status()


@router.post("/arduino/compile", response_model=CompileOut)
async def compile_code(body: CompileIn, _: dict = Depends(current_member)):
    bad = arduino.unsafe_include(body.code)
    if bad:
        raise HTTPException(status_code=400, detail=f"Include tidak diizinkan: {bad}. Gunakan #include <NamaLibrary.h>")
    ok, hx, log = await arduino.compile_sketch(body.code, body.board)
    return CompileOut(ok=ok, hex=hx, log=log)


@router.post("/arduino/firmata", response_model=CompileOut)
async def compile_firmata(body: FirmataIn, _: dict = Depends(current_member)):
    ok, hx, log = await arduino.firmata_hex(body.board)
    return CompileOut(ok=ok, hex=hx, log=log)
