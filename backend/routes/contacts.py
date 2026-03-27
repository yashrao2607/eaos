from fastapi import APIRouter, HTTPException, UploadFile, File
from bson import ObjectId
import csv
import io
from datetime import datetime
from ..database import get_db
from ..models.contact import ContactCreate, ContactUpdate, ContactOut
from ..services.gemini_service import profile_contact

router = APIRouter(prefix="/api/contacts", tags=["contacts"])


@router.get("/", response_model=list[ContactOut])
async def list_contacts(skip: int = 0, limit: int = 50, tag: str = None):
    db = get_db()
    query = {}
    if tag:
        query["tags"] = tag
    cursor = db["contacts"].find(query).skip(skip).limit(limit).sort("metadata.created_at", -1)
    return [ContactOut.from_mongo(doc) async for doc in cursor]


@router.post("/", response_model=ContactOut, status_code=201)
async def create_contact(data: ContactCreate):
    db = get_db()
    existing = await db["contacts"].find_one({"email": data.email})
    if existing:
        raise HTTPException(400, f"Contact with email {data.email} already exists")
    doc = {
        **data.model_dump(),
        "ai_profile": {"summary": "", "engagement_score": 0, "response_probability": 0.5, "interest_tags": []},
        "metadata": {"created_at": datetime.utcnow(), "last_contacted": None, "follow_up_count": 0},
    }
    result = await db["contacts"].insert_one(doc)
    doc["_id"] = result.inserted_id
    return ContactOut.from_mongo(doc)


@router.get("/meta/tags")
async def tag_summary(limit: int = 20):
    db = get_db()
    pipeline = [
        {"$match": {"tags": {"$exists": True, "$ne": []}}},
        {"$unwind": "$tags"},
        {"$group": {"_id": "$tags", "count": {"$sum": 1}}},
        {"$sort": {"count": -1, "_id": 1}},
        {"$limit": limit},
    ]
    result = await db["contacts"].aggregate(pipeline).to_list(limit)
    return [{"tag": doc["_id"], "count": doc["count"]} for doc in result]


@router.get("/{contact_id}", response_model=ContactOut)
async def get_contact(contact_id: str):
    db = get_db()
    doc = await db["contacts"].find_one({"_id": ObjectId(contact_id)})
    if not doc:
        raise HTTPException(404, "Contact not found")
    return ContactOut.from_mongo(doc)


@router.put("/{contact_id}", response_model=ContactOut)
async def update_contact(contact_id: str, data: ContactUpdate):
    db = get_db()
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(400, "No update data provided")
    await db["contacts"].update_one({"_id": ObjectId(contact_id)}, {"$set": update_data})
    doc = await db["contacts"].find_one({"_id": ObjectId(contact_id)})
    return ContactOut.from_mongo(doc)


@router.delete("/{contact_id}")
async def delete_contact(contact_id: str):
    db = get_db()
    result = await db["contacts"].delete_one({"_id": ObjectId(contact_id)})
    if result.deleted_count == 0:
        raise HTTPException(404, "Contact not found")
    return {"message": "Deleted"}


@router.post("/{contact_id}/profile-ai", response_model=ContactOut)
async def refresh_ai_profile(contact_id: str):
    db = get_db()
    contact = await db["contacts"].find_one({"_id": ObjectId(contact_id)})
    if not contact:
        raise HTTPException(404, "Contact not found")
    # Build summary from emails
    emails = await db["emails"].find({"contact_id": ObjectId(contact_id)}).to_list(20)
    summary = " | ".join(
        f"[{e.get('direction','?')}] {e.get('subject','')} — {e.get('ai_analysis', {}).get('summary','')}"
        for e in emails
    ) or "No email history yet"
    profile = await profile_contact(contact["name"], summary)
    await db["contacts"].update_one(
        {"_id": ObjectId(contact_id)},
        {"$set": {"ai_profile": profile}}
    )
    doc = await db["contacts"].find_one({"_id": ObjectId(contact_id)})
    return ContactOut.from_mongo(doc)


@router.post("/import/csv")
async def import_csv(file: UploadFile = File(...)):
    db = get_db()
    content = await file.read()
    reader = csv.DictReader(io.StringIO(content.decode("utf-8")))
    imported, skipped = 0, 0
    for row in reader:
        email = row.get("email", "").strip()
        if not email:
            skipped += 1
            continue
        doc = {
            "name": row.get("name", email).strip(),
            "email": email,
            "company": row.get("company", "").strip(),
            "tags": [t.strip() for t in row.get("tags", "").split(",") if t.strip()],
            "ai_profile": {"summary": "", "engagement_score": 0, "response_probability": 0.5, "interest_tags": []},
            "metadata": {"created_at": datetime.utcnow(), "last_contacted": None, "follow_up_count": 0},
        }
        try:
            await db["contacts"].insert_one(doc)
            imported += 1
        except Exception:
            skipped += 1
    return {"imported": imported, "skipped": skipped}
