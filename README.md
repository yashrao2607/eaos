# EAOS

EAOS is an AI-assisted email operations workspace for:

- managing contacts
- reading previous mail history
- extracting thread context
- generating drafts and reply suggestions
- approving and sending email
- launching lightweight campaigns

## What it does

The app has 4 primary views:

1. `Overview`
   Track contacts, inbox activity, recent actions, and campaign performance.
2. `Contacts`
   Add or import contacts, view AI profiles, inspect recent mail history.
3. `Compose`
   Select a contact, review previous emails, ask AI to suggest a reply, then approve and send it.
4. `Campaigns`
   Create and launch AI-personalized campaigns by audience tag.

## Core reply workflow

1. Open `Compose`.
2. Select a contact.
3. In the `Conversation` panel, click one of the previous emails.
4. Click `Suggest reply`.
5. EAOS reads prior email context and generates:
   - thread summary
   - key reply points
   - suggested subject
   - suggested reply body
6. Review the draft in `Preview`.
7. Click `Approve & send`.

## Tech stack

- FastAPI
- MongoDB
- Gemini
- Gmail SMTP / IMAP
- React + Vite

## Prerequisites

- Python 3.11+
- Node.js 20+
- MongoDB running locally on `mongodb://localhost:27017`
- A Gmail account with an app password
- Gemini API key(s)

## Environment variables

Create a `.env` file in the project root:

```env
MONGODB_URI=mongodb://localhost:27017
DB_NAME=eaos
GEMINI_KEY_1=your_gemini_key
GEMINI_KEY_2=optional_second_key
GMAIL_USER=your_email@gmail.com
GMAIL_APP_PASSWORD=your_gmail_app_password
```

## Install

### Backend

```powershell
py -3 -m pip install -r requirements.txt
```

### Frontend

```powershell
cd frontend
npm install
```

## Run

### Recommended local run

Build the frontend, then run the backend:

```powershell
cd frontend
npm run build
cd ..
py -3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open:

```text
http://127.0.0.1:8000
```

### Frontend dev mode

If you want live frontend edits:

Terminal 1:

```powershell
py -3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Terminal 2:

```powershell
cd frontend
npm run dev
```

Then open:

```text
http://127.0.0.1:5173
```

## Main API routes

- `GET /api/dashboard/overview`
- `GET /api/contacts/`
- `GET /api/contacts/meta/tags`
- `POST /api/contacts/import/csv`
- `GET /api/emails/`
- `POST /api/emails/generate-draft`
- `POST /api/emails/{email_id}/reply`
- `POST /api/emails/send`
- `POST /api/emails/sync-inbox`
- `GET /api/campaigns/`
- `POST /api/campaigns/`
- `POST /api/campaigns/{campaign_id}/launch`

## Notes

- The app expects MongoDB to be running before FastAPI starts.
- Gmail send failures are surfaced in the UI.
- Inbox sync only stores messages from known contacts.
- Campaign launching is synchronous right now.

## Current local status

If the backend is running successfully, health should return:

```text
http://127.0.0.1:8000/health
```

Expected response:

```json
{"status":"ok","service":"EAOS"}
```
