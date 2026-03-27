import asyncio
from fastapi import APIRouter
from ..database import get_db
from bson import ObjectId

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


async def _stats():
    db = get_db()
    (
        contacts_total,
        emails_sent,
        emails_received,
        campaigns_total,
        campaigns_active,
    ) = await asyncio.gather(
        db["contacts"].count_documents({}),
        db["emails"].count_documents({"direction": "sent"}),
        db["emails"].count_documents({"direction": "received"}),
        db["campaigns"].count_documents({}),
        db["campaigns"].count_documents({"status": "running"}),
    )
    return {
        "contacts": contacts_total,
        "emails_sent": emails_sent,
        "emails_received": emails_received,
        "campaigns_total": campaigns_total,
        "campaigns_active": campaigns_active,
    }


async def _recent_activity(limit: int = 20):
    db = get_db()
    cursor = db["activity_logs"].find().sort("timestamp", -1).limit(limit)
    return [
        {
            "action": doc.get("action", ""),
            "recipient": doc.get("recipient", ""),
            "status": doc.get("status", ""),
            "timestamp": doc["timestamp"].isoformat() if doc.get("timestamp") else None,
        }
        async for doc in cursor
    ]


async def _campaign_analytics():
    db = get_db()
    pipeline = [
        {
            "$project": {
                "name": 1,
                "status": 1,
                "emails_sent": "$metrics.emails_sent",
                "replies": "$metrics.replies",
                "conversions": "$metrics.conversions",
                "reply_rate": {
                    "$cond": [
                        {"$gt": ["$metrics.emails_sent", 0]},
                        {
                            "$multiply": [
                                {
                                    "$divide": [
                                        "$metrics.replies",
                                        "$metrics.emails_sent",
                                    ]
                                },
                                100,
                            ]
                        },
                        0,
                    ]
                },
            }
        }
    ]
    result = await db["campaigns"].aggregate(pipeline).to_list(100)
    for r in result:
        r["_id"] = str(r["_id"])
    return result


async def _top_contacts(limit: int = 10):
    db = get_db()
    pipeline = [
        {"$sort": {"ai_profile.engagement_score": -1}},
        {"$limit": limit},
        {
            "$project": {
                "name": 1,
                "email": 1,
                "company": 1,
                "ai_profile.engagement_score": 1,
                "ai_profile.response_probability": 1,
            }
        },
    ]
    result = await db["contacts"].aggregate(pipeline).to_list(limit)
    for r in result:
        r["id"] = str(r.pop("_id"))
    return result


async def _memory_logs(limit: int = 20):
    db = get_db()
    cursor = db["memory_logs"].find().sort("timestamp", -1).limit(limit)
    return [
        {
            "id": str(doc["_id"]),
            "contact_id": str(doc["contact_id"]),
            "interaction_summary": doc.get("interaction_summary", ""),
            "sentiment": doc.get("sentiment", ""),
            "recommended_action": doc.get("recommended_action", ""),
            "timestamp": doc["timestamp"].isoformat() if doc.get("timestamp") else None,
        }
        async for doc in cursor
    ]


@router.get("/stats")
async def get_stats():
    return await _stats()


@router.get("/overview")
async def dashboard_overview():
    stats, activity, contacts, memory, analytics = await asyncio.gather(
        _stats(),
        _recent_activity(limit=8),
        _top_contacts(limit=6),
        _memory_logs(limit=6),
        _campaign_analytics(),
    )
    return {
        "stats": stats,
        "recent_activity": activity,
        "top_contacts": contacts,
        "memory_logs": memory,
        "campaign_analytics": analytics,
    }


@router.get("/recent-activity")
async def recent_activity(limit: int = 20):
    return await _recent_activity(limit)


@router.get("/campaign-analytics")
async def campaign_analytics():
    return await _campaign_analytics()


@router.get("/top-contacts")
async def top_contacts(limit: int = 10):
    return await _top_contacts(limit)


@router.get("/memory-logs")
async def memory_logs(contact_id: str = None, limit: int = 20):
    if contact_id:
        db = get_db()
        cursor = (
            db["memory_logs"]
            .find({"contact_id": ObjectId(contact_id)})
            .sort("timestamp", -1)
            .limit(limit)
        )
        return [
            {
                "id": str(doc["_id"]),
                "contact_id": str(doc["contact_id"]),
                "interaction_summary": doc.get("interaction_summary", ""),
                "sentiment": doc.get("sentiment", ""),
                "recommended_action": doc.get("recommended_action", ""),
                "timestamp": doc["timestamp"].isoformat() if doc.get("timestamp") else None,
            }
            async for doc in cursor
        ]
    return await _memory_logs(limit)
