# Signeasy eSignature Demo

> A minimal single-page app demonstrating a complete eSignature workflow -- upload, send, sign, track, and download -- powered by the [Signeasy API](https://docs.signeasy.com/).

**Live Demo:** [https://signeasy-esignature-demo.onrender.com](https://signeasy-esignature-demo.onrender.com)

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)
![Signeasy API](https://img.shields.io/badge/Signeasy%20API-v3-blue)
![License](https://img.shields.io/badge/License-ISC-yellow)
![Deploy](https://img.shields.io/badge/Hosted%20on-Render-46E3B7?logo=render&logoColor=white)

---

## Table of Contents

- [Overview](#overview)
- [Live Demo](#live-demo)
- [How It Works](#how-it-works)
- [Getting Started](#getting-started)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [API Endpoints](#api-endpoints)
- [Design Decisions](#design-decisions)
- [Assumptions](#assumptions)
- [Known Limitations & Future Scope](#known-limitations--future-scope)
- [References](#references)

---

## Overview

This project is a demo application built to integrate with the **Signeasy eSignature API**. It implements the core eSignature lifecycle:

1. **Upload** a document (PDF, DOC, DOCX, PNG, JPG)
2. **Send** it to a signer by providing their name and email
3. **Sign** via a generated signing link (embedded signing)
4. **Track** the signature status in real time with auto-polling
5. **Download** the signed document with an audit trail certificate

The frontend is vanilla HTML/CSS/JS with no build tools. The backend is a lightweight Node.js/Express server that acts as a secure proxy to the Signeasy API, keeping all credentials server-side.

---

## Live Demo

The app is deployed and publicly accessible at:

**[https://signeasy-esignature-demo.onrender.com](https://signeasy-esignature-demo.onrender.com)**

> **Note:** The app is hosted on Render's free tier. The first request may take ~30 seconds to wake up if the service has been idle.

---

## How It Works

```
                        +-----------------------+
                        |      Browser (SPA)    |
                        |  HTML / CSS / JS      |
                        +-----------+-----------+
                                    |
                          fetch() to /api/*
                                    |
                        +-----------v-----------+
                        |   Express.js Server   |
                        |   - OAuth2 token mgmt |
                        |   - API proxy         |
                        +-----------+-----------+
                                    |
                          HTTPS + Bearer Token
                                    |
                        +-----------v-----------+
                        |  Signeasy API (v3)    |
                        |  api.signeasy.com     |
                        +-----------------------+
```

**Why a backend proxy?**  
The Client ID and Client Secret never leave the server. The Express backend obtains and caches OAuth tokens automatically, and forwards API calls on behalf of the browser.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) v18 or higher
- A [Signeasy Developer](https://developer.signeasy.com) account

### 1. Clone the repo

```bash
git clone https://github.com/MJ1608/signeasy-esignature-demo.git
cd signeasy-esignature-demo
```

### 2. Install dependencies

```bash
npm install
```

### 3. Set up credentials

```bash
cp .env.example .env
```

Open `.env` and fill in your Signeasy credentials:

```env
CLIENT_ID=your_client_id
CLIENT_SECRET=your_client_secret
PORT=3000
```

You can get these by creating an application on the [Signeasy Developer Portal](https://developer.signeasy.com). Alternatively, if you have a sandbox access token, you can use:

```env
ACCESS_TOKEN=your_sandbox_token
```

> **Important:** `.env` is listed in `.gitignore` and will **never** be committed to the repository.

### 4. Start the server

```bash
npm start
```

Open **http://localhost:3000** in your browser.

For development with auto-reload:

```bash
npm run dev
```

---

## Usage

### Step 1 -- Upload

- Open the app at [https://signeasy-esignature-demo.onrender.com](https://signeasy-esignature-demo.onrender.com) (or `http://localhost:3000` if running locally)
- Drag and drop a file into the upload area, or click to browse
- Supported: **PDF, DOC, DOCX, PNG, JPG** (max 25 MB)
- Click **Upload Document**

### Step 2 -- Send for Signature

- Enter the signer's **first name** and **email address** (required fields)
- Optionally provide a last name and a custom message
- Click **Send for Signature**
- The app creates an envelope and immediately generates a **signing link**

### Step 3 -- Sign

- A blue **"Open Signing Page"** link appears in the status panel
- Click the link (or share it with the signer) to open the Signeasy signing page
- A signature field and date field are pre-placed at the bottom of page 1
- Draw or type a signature, then click **Finish Signing**

### Step 4 -- Track & Download

- The status panel auto-refreshes every 10 seconds
- Once the signer finishes, the status changes from `incomplete` to `complete`
- The **Download Signed Document** button becomes active
- Click it to download the signed PDF (includes an audit trail certificate)

### Bonus -- Envelope Lookup

Use the **Look Up Existing Envelope** section at the bottom of the page to check the status of any previously created envelope by entering its ID.

---

## Project Structure

```
.
├── server.js                # Express server (API proxy, OAuth, all backend logic)
├── public/
│   ├── index.html           # SPA markup (3-step wizard UI)
│   ├── style.css            # Responsive styles
│   └── app.js               # Frontend logic (upload, send, poll, download)
├── .env.example             # Template for environment variables
├── .gitignore               # Ignores node_modules/, .env, .DS_Store, etc.
├── render.yaml              # Render.com deployment configuration
├── package.json             # Project metadata and dependencies
└── README.md
```

---

## API Endpoints

The Express server exposes the following proxy routes:

| Method | Route                       | Purpose                                | Signeasy API Used                                |
|--------|-----------------------------|----------------------------------------|--------------------------------------------------|
| `POST` | `/api/upload`               | Upload a document                      | `POST /v3/original/`                             |
| `POST` | `/api/send`                 | Create envelope + get signing URL      | `POST /v3/rs/envelope/` + `POST /v3/rs/embedded/{id}/signing/url` |
| `GET`  | `/api/status/:envelopeId`   | Check envelope & signer status         | `GET /v3/rs/envelope/{id}`                       |
| `POST` | `/api/signing-url/:envId`   | Re-generate a signing URL              | `POST /v3/rs/embedded/{id}/signing/url`          |
| `GET`  | `/api/signed-id/:envId`     | Resolve signed file ID from envelope   | `GET /v3/rs/envelope/signed/pending/{id}`        |
| `GET`  | `/api/download/:signedId`   | Download signed PDF + audit trail      | `GET /v3/signed/{id}/download`                   |

---

## Design Decisions

| Decision | Why |
|----------|-----|
| **Embedded signing over email-based** | The app uses the Client Credentials OAuth flow (single account). In this mode Signeasy does not reliably deliver signer emails, so we use embedded signing to generate a direct URL instead. |
| **Auto-placed signature fields** | Signeasy requires at least one signature field on the document. A signature and date field are pre-placed at the bottom of page 1 via `fields_payload` so the signer can immediately sign without manual field setup. |
| **Backend proxy** | Credentials stay server-side. The browser never sees the Client ID, Client Secret, or access token. |
| **Polling (10s)** | Simpler than setting up webhooks for a demo. The frontend polls `GET /api/status/:id` every 10 seconds to detect when signing is complete. |
| **No database** | All state lives in the browser session. Keeps the demo simple and dependency-free. |
| **Vanilla frontend** | No React, no build step. Keeps the focus squarely on the API integration. |

---

## Assumptions

- **Single signer per document** -- per the assignment requirements.
- **Signature field placement is automatic** -- placed at the bottom of page 1; no manual drag-and-drop positioning.
- **Single Signeasy account** -- the app operates under the developer's own account using Client Credentials flow, not a multi-tenant setup.
- **No persistent storage** -- envelope history is not saved across sessions.

---

## Known Limitations & Future Scope

| Area | Current State | Future Improvement |
|------|---------------|--------------------|
| **Status updates** | Polling every 10s | Webhook integration (`rs.signed`, `rs.completed`) for real-time push |
| **Field placement** | Fixed position on page 1 | Drag-and-drop field positioning UI |
| **Signers** | Single signer only | Support multiple signers with ordered/unordered workflows |
| **Signing experience** | Opens in a new tab | Embed Signeasy's signing UI in an iframe within the app |
| **Auth** | No user auth | Add login/session management for multi-user support |
| **Storage** | In-memory (browser) | Persist envelope history in a database |
| **Production** | Deployed on Render (free tier) | Custom domain, rate limiting, input validation, CI/CD |

---

## References

- [Signeasy API Documentation](https://docs.signeasy.com/)
- [Create Original Document](https://docs.signeasy.com/reference/create-an-original-document) -- upload endpoint
- [Create Envelope](https://docs.signeasy.com/reference/create-an-envelope-rs-originals-templates) -- send for signature
- [Fetch Envelope Details](https://docs.signeasy.com/reference/fetch-envelope-rs-details) -- status tracking
- [Embedded Signing URL](https://docs.signeasy.com/reference/fetch-signing-url) -- generate signing link
- [Download Signed Document](https://docs.signeasy.com/reference/download-documents-and-audit-trail) -- download with audit trail
- [Client Credentials Flow](https://docs.signeasy.com/docs/client-credentials-flow) -- OAuth2 authentication
