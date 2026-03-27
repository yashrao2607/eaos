from fastapi import APIRouter, HTTPException
from bson import ObjectId
from datetime import datetime
from ..database import get_db
from ..models.email_doc import (
    EmailCreate,
    EmailDraftOut,
    EmailDraftRequest,
    EmailOut,
    ReplySuggestionOut,
    ReplySuggestionRequest,
)
from ..services.gemini_service import analyze_email, generate_email_draft, suggest_reply_with_context
from ..services.gmail_service import send_email, fetch_inbox

router = APIRouter(prefix="/api/emails", tags=["emails"])


async def _safe_analyze_email(subject: str, body: str) -> dict:
    try:
        return await analyze_email(subject, body)
    except Exception:
        return {
            "summary": "",
            "intent": "Other",
            "tone": "Neutral",
            "priority": 5,
        }


@router.get("/", response_model=list[EmailOut])
async def list_emails(contact_id: str = None, limit: int = 50):
    db = get_db()
    query = {}
    if contact_id:
        query["contact_id"] = ObjectId(contact_id)
    cursor = db["emails"].find(query).sort("timestamp", -1).limit(limit)
    return [EmailOut.from_mongo(doc) async for doc in cursor]


@router.post("/send", response_model=EmailOut, status_code=201)
async def send_and_store(data: EmailCreate):
    db = get_db()
    contact = await db["contacts"].find_one({"_id": ObjectId(data.contact_id)})
    if not contact:
        raise HTTPException(404, "Contact not found")
    # Send via Gmail
    ok = send_email(
        to=contact.get("email", ""),
        subject=data.subject,
        body=data.body,
    )
    await db["activity_logs"].insert_one({
        "action": "email_sent",
        "recipient": contact.get("email", ""),
        "status": "success" if ok else "smtp_failed",
        "timestamp": datetime.utcnow(),
    })
    if not ok:
        raise HTTPException(502, "Email send failed. Check Gmail configuration.")

    # Analyze with Gemini
    analysis = await _safe_analyze_email(data.subject, data.body)
    doc = {
        "contact_id": ObjectId(data.contact_id),
        "direction": "sent",
        "subject": data.subject,
        "body": data.body,
        "ai_analysis": analysis,
        "timestamp": datetime.utcnow(),
        "campaign_id": ObjectId(data.campaign_id) if data.campaign_id else None,
    }
    result = await db["emails"].insert_one(doc)
    doc["_id"] = result.inserted_id
    # Update contact last_contacted
    await db["contacts"].update_one(
        {"_id": ObjectId(data.contact_id)},
        {"$set": {"metadata.last_contacted": datetime.utcnow()}, "$inc": {"metadata.follow_up_count": 1}}
    )
    return EmailOut.from_mongo(doc)


@router.post("/generate-draft", response_model=EmailDraftOut)
async def generate_draft(data: EmailDraftRequest):
    db = get_db()
    contact = await db["contacts"].find_one({"_id": ObjectId(data.contact_id)})
    if not contact:
        raise HTTPException(404, "Contact not found")

    recent_emails = await db["emails"].find({"contact_id": ObjectId(data.contact_id)}).sort("timestamp", -1).limit(3).to_list(3)
    history_summary = " | ".join(
        f"[{email.get('direction', '?')}] {email.get('subject', '')}: {email.get('ai_analysis', {}).get('summary', '')}"
        for email in recent_emails
    )
    profile_summary = (contact.get("ai_profile") or {}).get("summary", "")

    try:
        body = await generate_email_draft(
            contact_name=contact["name"],
            company=contact.get("company", ""),
            subject=data.subject,
            context=data.context,
            instructions=data.instructions,
            tags=contact.get("tags", []),
            profile_summary=profile_summary,
            history_summary=history_summary,
        )
    except Exception as exc:
        raise HTTPException(502, f"Draft generation failed: {exc}") from exc

    return EmailDraftOut(body=body)


@router.post("/analyze/{email_id}")
async def analyze_stored_email(email_id: str):
    db = get_db()
    doc = await db["emails"].find_one({"_id": ObjectId(email_id)})
    if not doc:
        raise HTTPException(404, "Email not found")
    analysis = await analyze_email(doc["subject"], doc["body"])
    await db["emails"].update_one({"_id": ObjectId(email_id)}, {"$set": {"ai_analysis": analysis}})
    return {"email_id": email_id, "ai_analysis": analysis}


@router.post("/{email_id}/reply", response_model=ReplySuggestionOut)
async def ai_reply(email_id: str, data: ReplySuggestionRequest | None = None):
    db = get_db()
    doc = await db["emails"].find_one({"_id": ObjectId(email_id)})
    if not doc:
        raise HTTPException(404, "Email not found")
    contact = await db["contacts"].find_one({"_id": doc["contact_id"]})
    history_docs = await db["emails"].find({"contact_id": doc["contact_id"]}).sort("timestamp", -1).limit(6).to_list(6)
    history_summary = " | ".join(
        f"[{email.get('direction', '?')}] {email.get('subject', '')}: {email.get('ai_analysis', {}).get('summary', '') or email.get('body', '')[:140]}"
        for email in history_docs
    )
    try:
        reply = await suggest_reply_with_context(
            contact_name=contact["name"] if contact else "there",
            company=contact.get("company", "") if contact else "",
            original_subject=doc["subject"],
            original_body=doc["body"],
            history_summary=history_summary,
            notes=(data.notes if data else ""),
        )
    except Exception as exc:
        raise HTTPException(502, f"Reply suggestion failed: {exc}") from exc
    return ReplySuggestionOut(**reply)


@router.post("/sync-inbox")
async def sync_inbox():
    """Fetch Gmail inbox and store new emails in MongoDB."""
    db = get_db()
    inbox = fetch_inbox(limit=30)
    stored = 0
    for msg in inbox:
        from_email = msg["from"]
        # Extract email address
        if "<" in from_email:
            from_email = from_email.split("<")[1].rstrip(">")
        contact = await db["contacts"].find_one({"email": from_email})
        if not contact:
            continue  # only process known contacts
        # Check not already stored
        existing = await db["emails"].find_one({
            "contact_id": contact["_id"],
            "subject": msg["subject"],
        })
        if existing:
            continue
        analysis = await _safe_analyze_email(msg["subject"], msg["body"])
        doc = {
            "contact_id": contact["_id"],
            "direction": "received",
            "subject": msg["subject"],
            "body": msg["body"],
            "ai_analysis": analysis,
            "timestamp": datetime.utcnow(),
            "campaign_id": None,
        }
        await db["emails"].insert_one(doc)
        # Save to memory_logs
        await db["memory_logs"].insert_one({
            "contact_id": contact["_id"],
            "interaction_summary": analysis.get("summary", msg["subject"]),
            "sentiment": analysis.get("tone", "neutral").lower(),
            "recommended_action": f"Intent: {analysis.get('intent','?')}. Priority: {analysis.get('priority',5)}/10",
            "timestamp": datetime.utcnow(),
        })
        stored += 1
    await db["activity_logs"].insert_one({
        "action": "inbox_sync",
        "recipient": "gmail",
        "status": "success",
        "timestamp": datetime.utcnow(),
    })
    return {"synced": stored, "total_checked": len(inbox)}
