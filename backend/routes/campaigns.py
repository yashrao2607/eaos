from fastapi import APIRouter, HTTPException
from bson import ObjectId
from datetime import datetime
from ..database import get_db
from ..models.campaign import CampaignCreate, CampaignOut
from ..services.gemini_service import generate_campaign_email
from ..services.gmail_service import send_email

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


@router.get("/", response_model=list[CampaignOut])
async def list_campaigns():
    db = get_db()
    cursor = db["campaigns"].find().sort("created_at", -1)
    return [CampaignOut.from_mongo(doc) async for doc in cursor]


@router.post("/", response_model=CampaignOut, status_code=201)
async def create_campaign(data: CampaignCreate):
    db = get_db()
    doc = {
        **data.model_dump(),
        "status": "draft",
        "metrics": {"emails_sent": 0, "replies": 0, "conversions": 0},
        "created_at": datetime.utcnow(),
    }
    result = await db["campaigns"].insert_one(doc)
    doc["_id"] = result.inserted_id
    return CampaignOut.from_mongo(doc)


@router.post("/{campaign_id}/launch")
async def launch_campaign(campaign_id: str):
    db = get_db()
    campaign = await db["campaigns"].find_one({"_id": ObjectId(campaign_id)})
    if not campaign:
        raise HTTPException(404, "Campaign not found")
    if campaign["status"] == "running":
        raise HTTPException(400, "Campaign already running")

    await db["campaigns"].update_one(
        {"_id": ObjectId(campaign_id)},
        {"$set": {"status": "running"}}
    )

    # Get contacts matching tags
    query = {"tags": {"$in": campaign.get("contact_tags", [])}} if campaign.get("contact_tags") else {}
    contacts = await db["contacts"].find(query).to_list(500)

    sent_count = 0
    for contact in contacts:
        # Personalize with Gemini
        body = await generate_campaign_email(
            template=campaign["body_template"],
            contact_name=contact["name"],
            company=contact.get("company", ""),
            tags=contact.get("tags", []),
        )
        subject = campaign["subject_template"].replace("{name}", contact["name"])
        ok = send_email(
            to=contact["email"],
            subject=subject,
            body=body,
        )
        if ok:
            sent_count += 1
            # Store email
            await db["emails"].insert_one({
                "contact_id": contact["_id"],
                "direction": "sent",
                "subject": subject,
                "body": body,
                "ai_analysis": {"summary": "Campaign email", "intent": "Outreach", "tone": "Neutral", "priority": 5},
                "timestamp": datetime.utcnow(),
                "campaign_id": ObjectId(campaign_id),
            })
            await db["contacts"].update_one(
                {"_id": contact["_id"]},
                {"$set": {"metadata.last_contacted": datetime.utcnow()}, "$inc": {"metadata.follow_up_count": 1}}
            )
        await db["activity_logs"].insert_one({
            "action": "campaign_email_sent",
            "recipient": contact["email"],
            "status": "success" if ok else "failed",
            "timestamp": datetime.utcnow(),
        })

    await db["campaigns"].update_one(
        {"_id": ObjectId(campaign_id)},
        {"$set": {"status": "completed", "metrics.emails_sent": sent_count}}
    )
    return {"campaign_id": campaign_id, "emails_sent": sent_count}


@router.get("/{campaign_id}", response_model=CampaignOut)
async def get_campaign(campaign_id: str):
    db = get_db()
    doc = await db["campaigns"].find_one({"_id": ObjectId(campaign_id)})
    if not doc:
        raise HTTPException(404, "Campaign not found")
    return CampaignOut.from_mongo(doc)


@router.delete("/{campaign_id}")
async def delete_campaign(campaign_id: str):
    db = get_db()
    result = await db["campaigns"].delete_one({"_id": ObjectId(campaign_id)})
    if result.deleted_count == 0:
        raise HTTPException(404, "Campaign not found")
    return {"message": "Deleted"}
