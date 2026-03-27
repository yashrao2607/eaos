from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from .config import MONGODB_URI, DB_NAME

_client: AsyncIOMotorClient = None
_db: AsyncIOMotorDatabase = None


async def connect_db() -> None:
    global _client, _db
    _client = AsyncIOMotorClient(MONGODB_URI)
    _db = _client[DB_NAME]
    await _setup_indexes()


async def disconnect_db() -> None:
    if _client:
        _client.close()


def get_db() -> AsyncIOMotorDatabase:
    return _db


async def _setup_indexes() -> None:
    await _db["contacts"].create_index("email", unique=True)
    await _db["emails"].create_index([("contact_id", 1), ("timestamp", -1)])
    await _db["campaigns"].create_index("status")
    await _db["memory_logs"].create_index([("contact_id", 1), ("timestamp", -1)])
    await _db["activity_logs"].create_index("timestamp")
