import itertools
import json
import re
from typing import Optional
import google.generativeai as genai
from ..config import GEMINI_KEYS

# Round-robin iterator across API keys
_key_cycle = itertools.cycle(GEMINI_KEYS) if GEMINI_KEYS else None
MODEL_NAME = "gemini-2.5-flash"


def _get_model() -> genai.GenerativeModel:
    if not _key_cycle:
        raise RuntimeError("No Gemini API keys configured")
    key = next(_key_cycle)
    genai.configure(api_key=key)
    return genai.GenerativeModel(MODEL_NAME)


def _safe_json(text: str) -> dict:
    """Extract JSON from Gemini response (handles markdown fences)."""
    text = text.strip()
    # Remove markdown code fences if present
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {}


async def analyze_email(subject: str, body: str) -> dict:
    """Analyze an email and return ai_analysis fields."""
    model = _get_model()
    prompt = f"""Analyze this email and return a JSON object with these fields:
- summary (string, 1-2 sentences)
- intent (string: Opportunity | Question | Complaint | Spam | Follow-up | Demo Request | Other)
- tone (string: Positive | Neutral | Negative | Urgent)
- priority (integer 1-10, 10 = most urgent)

Email subject: {subject}
Email body: {body}

Return only valid JSON, no markdown."""
    response = model.generate_content(prompt)
    result = _safe_json(response.text)
    return {
        "summary": result.get("summary", ""),
        "intent": result.get("intent", "Other"),
        "tone": result.get("tone", "Neutral"),
        "priority": int(result.get("priority", 5)),
    }


async def generate_reply(contact_name: str, original_subject: str, original_body: str, context: str = "") -> str:
    """Generate a professional reply to an email."""
    model = _get_model()
    prompt = f"""Write a professional, concise email reply.

Contact name: {contact_name}
Original subject: {original_subject}
Original email: {original_body}
{"Additional context: " + context if context else ""}

Write only the email body text, no subject line, no headers."""
    response = model.generate_content(prompt)
    return response.text.strip()


async def generate_email_draft(
    contact_name: str,
    company: str,
    subject: str,
    context: str = "",
    instructions: str = "",
    tags: Optional[list[str]] = None,
    profile_summary: str = "",
    history_summary: str = "",
) -> str:
    """Generate a net-new outreach email or a contextual follow-up draft."""
    model = _get_model()
    prompt = f"""Write a concise, high-quality email draft.

Rules:
- Output only the email body, no subject line or headers.
- Keep it under 180 words.
- Sound specific, modern, and human, not generic sales spam.
- If context/history suggests this is a reply or follow-up, honor that.
- End with a clear but low-friction call to action.

Contact name: {contact_name}
Company: {company}
Subject: {subject}
Known tags: {", ".join(tags or [])}
AI profile summary: {profile_summary or "None"}
Recent interaction summary: {history_summary or "None"}
User context: {context or "None"}
Extra instructions: {instructions or "None"}
"""
    response = model.generate_content(prompt)
    return response.text.strip()


async def suggest_reply_with_context(
    contact_name: str,
    company: str,
    original_subject: str,
    original_body: str,
    history_summary: str = "",
    notes: str = "",
) -> dict:
    """Summarize recent thread context and suggest a reply in structured JSON."""
    model = _get_model()
    prompt = f"""You are an expert executive communications assistant.

Review the latest inbound email plus recent thread context and return a JSON object with:
- thread_summary (string, max 2 sentences)
- key_points (array of 2-4 short bullet-like strings)
- suggested_subject (string)
- suggested_reply (string, the full email body only, no headers)

Rules:
- Make the reply concise, professional, and natural.
- Reference the actual context when relevant.
- If the message asks a question, answer it directly before proposing next steps.
- Keep the reply under 160 words unless the context clearly requires more.
- Return only valid JSON.

Contact name: {contact_name}
Company: {company}
Latest subject: {original_subject}
Latest email body: {original_body}
Recent thread summary: {history_summary or "None"}
Operator notes: {notes or "None"}
"""
    response = model.generate_content(prompt)
    result = _safe_json(response.text)
    fallback_subject = original_subject if original_subject.lower().startswith("re:") else f"Re: {original_subject}"
    fallback_reply = await generate_reply(
        contact_name=contact_name,
        original_subject=original_subject,
        original_body=original_body,
        context=history_summary or notes,
    )
    return {
        "thread_summary": result.get("thread_summary", ""),
        "key_points": result.get("key_points", [])[:4] if isinstance(result.get("key_points", []), list) else [],
        "suggested_subject": result.get("suggested_subject", fallback_subject),
        "suggested_reply": result.get("suggested_reply", fallback_reply),
    }


async def profile_contact(name: str, emails_summary: str) -> dict:
    """Generate AI profile fields for a contact based on their email history."""
    model = _get_model()
    prompt = f"""Based on this contact's email history, return a JSON object with:
- summary (string: 1-2 sentence profile of this person)
- engagement_score (float 0-100: how engaged are they?)
- response_probability (float 0-1: likelihood they'll respond to outreach)
- interest_tags (array of strings: topics they care about, max 5)

Contact name: {name}
Email history summary: {emails_summary}

Return only valid JSON, no markdown."""
    response = model.generate_content(prompt)
    result = _safe_json(response.text)
    return {
        "summary": result.get("summary", ""),
        "engagement_score": float(result.get("engagement_score", 50)),
        "response_probability": float(result.get("response_probability", 0.5)),
        "interest_tags": result.get("interest_tags", []),
    }


async def generate_campaign_email(template: str, contact_name: str, company: str, tags: list) -> str:
    """Personalize a campaign email template for a specific contact."""
    model = _get_model()
    prompt = f"""Personalize this email template for the contact below.
Replace placeholders like {{name}}, {{company}} and make it feel personal and relevant.

Template: {template}

Contact name: {contact_name}
Company: {company}
Interest tags: {', '.join(tags)}

Return only the personalized email body."""
    response = model.generate_content(prompt)
    return response.text.strip()
