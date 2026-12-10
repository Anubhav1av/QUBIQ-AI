import logging
from typing import Optional

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app.config.settings import settings

logger = logging.getLogger("ai-service.db")

_client: Optional[AsyncMongoClient] = None
_db: Optional[AsyncDatabase] = None


async def connect_db(uri: Optional[str] = None, db_name: Optional[str] = None) -> AsyncDatabase:
    global _client, _db
    target_uri = uri or settings.mongodb_uri
    target_db = db_name or settings.mongodb_db_name
    _client = AsyncMongoClient(target_uri, serverSelectionTimeoutMS=5000)
    _db = _client[target_db]
    await _db.command("ping")
    await ensure_indexes(_db)
    logger.info("Connected to MongoDB at %s (db=%s)", target_uri, target_db)
    return _db


async def close_db() -> None:
    global _client, _db
    if _client is not None:
        await _client.close()
        _client = None
        _db = None


def get_db() -> AsyncDatabase:
    if _db is None:
        raise RuntimeError("MongoDB database is not initialized.")
    return _db


async def ping_db() -> bool:
    if _db is None:
        return False
    try:
        await _db.command("ping")
        return True
    except Exception:
        return False


async def ensure_indexes(db: AsyncDatabase) -> None:
    await db["users"].create_index([("email", ASCENDING)], unique=True)
    await db["resumes"].create_index([("userId", ASCENDING), ("uploadedAt", DESCENDING)])
    await db["interviews"].create_index([("userId", ASCENDING), ("createdAt", DESCENDING)])
    await db["interviews"].create_index([("userId", ASCENDING), ("field", ASCENDING), ("difficulty", ASCENDING)])
    await db["questions"].create_index([("interviewId", ASCENDING), ("order", ASCENDING)], unique=True)
    await db["questions"].create_index([("questionFingerprint", ASCENDING)])
    await db["answers"].create_index([("interviewId", ASCENDING), ("questionId", ASCENDING)], unique=True)
    await db["codingsubmissions"].create_index([("interviewId", ASCENDING), ("questionId", ASCENDING), ("submittedAt", DESCENDING)])
    await db["evaluations"].create_index([("interviewId", ASCENDING), ("questionId", ASCENDING)], unique=True)
    await db["performancereports"].create_index([("interviewId", ASCENDING)], unique=True)
    await db["performancereports"].create_index([("userId", ASCENDING), ("generatedAt", DESCENDING)])
    await db["questionhistories"].create_index([("userId", ASCENDING), ("questionFingerprint", ASCENDING)])
    await db["questionhistories"].create_index([("userId", ASCENDING), ("askedAt", DESCENDING)])
