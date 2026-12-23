import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, ensure_indexes
from lib.auth import move_retired_roles
from clerk_auth import clerk_router
from routers import products, users, payments, coding, classes, messages, uploads, events, management
from lib import arduino


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(ensure_indexes())  # background: a big index build must not block boot
    app.state.arduino_task = asyncio.create_task(arduino.ensure_toolchain())  # first-boot download in background
    app.state.class_task = asyncio.create_task(classes.auto_end_loop())  # ends meetings when their duration is reached
    await move_retired_roles()
    await classes.migrate_rooms()  # 1:1 classes -> "1 Mentor 4 Murid" rosters
    yield
    app.state.class_task.cancel()
    app.state.arduino_task.cancel()
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan)

api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "RoboEdu Kids API"}


api_router.include_router(products.router)
api_router.include_router(users.router)
api_router.include_router(classes.router)
api_router.include_router(payments.router)
api_router.include_router(coding.router)
api_router.include_router(messages.router)
api_router.include_router(uploads.router)
api_router.include_router(events.router)
api_router.include_router(management.router)

app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Include the router in the main app — keep last
app.include_router(api_router)
