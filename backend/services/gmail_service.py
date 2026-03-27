import smtplib
import imaplib
import email as email_lib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.header import decode_header
from datetime import datetime
from typing import List, Optional
from ..config import GMAIL_USER, GMAIL_APP_PASSWORD

SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = 587
IMAP_HOST = "imap.gmail.com"
IMAP_PORT = 993


def send_email(to: str, subject: str, body: str, html: bool = False) -> bool:
    """Send an email via Gmail SMTP. Returns True on success."""
    try:
        msg = MIMEMultipart("alternative")
        msg["From"] = GMAIL_USER
        msg["To"] = to
        msg["Subject"] = subject
        part = MIMEText(body, "html" if html else "plain")
        msg.attach(part)

        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.ehlo()
            server.starttls()
            server.login(GMAIL_USER, GMAIL_APP_PASSWORD)
            server.sendmail(GMAIL_USER, to, msg.as_string())
        return True
    except Exception as e:
        print(f"[Gmail] Send error: {e}")
        return False


def fetch_inbox(limit: int = 20) -> List[dict]:
    """Fetch recent emails from Gmail inbox."""
    emails = []
    try:
        mail = imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT)
        mail.login(GMAIL_USER, GMAIL_APP_PASSWORD)
        mail.select("INBOX")

        _, msg_ids = mail.search(None, "ALL")
        ids = msg_ids[0].split()
        ids = ids[-limit:]  # most recent N

        for msg_id in reversed(ids):
            _, msg_data = mail.fetch(msg_id, "(RFC822)")
            raw = msg_data[0][1]
            msg = email_lib.message_from_bytes(raw)

            subject, enc = decode_header(msg["Subject"])[0]
            if isinstance(subject, bytes):
                subject = subject.decode(enc or "utf-8", errors="replace")

            from_addr = msg.get("From", "")
            date_str = msg.get("Date", "")

            body = ""
            if msg.is_multipart():
                for part in msg.walk():
                    if part.get_content_type() == "text/plain":
                        payload = part.get_payload(decode=True)
                        if payload:
                            body = payload.decode("utf-8", errors="replace")
                            break
            else:
                payload = msg.get_payload(decode=True)
                if payload:
                    body = payload.decode("utf-8", errors="replace")

            emails.append({
                "from": from_addr,
                "subject": subject,
                "body": body[:2000],  # cap for AI processing
                "date": date_str,
                "message_id": msg.get("Message-ID", ""),
            })

        mail.logout()
    except Exception as e:
        print(f"[Gmail] Fetch error: {e}")
    return emails
