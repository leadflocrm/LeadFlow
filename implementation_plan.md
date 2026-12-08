# Lead Ingestion from All Sources

## Overview

This plan implements a unified **Lead Ingestion Pipeline** that pulls, receives, and normalises leads into the CRM from every major acquisition channel. Every lead — regardless of source — lands in the same MongoDB collection with a `source` tag and a `channel` category, keeping the dashboard and campaigns fully functional.

---

## Architecture

```
Facebook Ads ──┐
Google Sheets ─┤
Website Form  ─┼──▶  [ Ingestion Router ]  ──▶  Dedup Engine  ──▶  MongoDB Leads
CSV Upload    ─┤
WhatsApp      ─┤
Instagram     ─┘
Manual Entry   ──────────────────────────────▶  MongoDB Leads
```

---

## User Review Required

> [!IMPORTANT]
> **Facebook Lead Ads** requires a verified Facebook App and a public HTTPS webhook URL.  
> For local development we'll use [ngrok](https://ngrok.com/) as a tunnel, but production will need a deployed server or a service like Render/Railway.

> [!IMPORTANT]
> **Google Sheets** requires a Google Cloud Service Account with the Sheets API enabled.  
> The user will need to download a `credentials.json` file from Google Cloud Console and add it to the backend.

> [!WARNING]
> **Deduplication**: Leads with the same `email` from different sources will be **merged** (the existing record is updated, not duplicated). Please confirm this is the desired behaviour.

---

## Proposed Changes

### 1. Lead Model Update

#### [MODIFY] [Lead.js](file:///d:/user1/Desktop/mk/backend/models/Lead.js)
Add new fields to support multi-source metadata:
- `phone` (String) — many sources provide phone, not just email
- `channel` (String enum) — `facebook | google-sheets | csv | webhook | whatsapp | instagram | manual`
- `campaignId` (String) — the advertising campaign ID from source (Facebook campaign ID, etc.)
- `rawData` (Object) — raw payload from source for debugging/audit

---

### 2. Backend Ingestion Routes

All routes are added to `server.js` (or extracted into a `routes/ingestion.js` file for cleanliness).

#### Source A — Facebook Lead Ads
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/webhooks/facebook` | Facebook webhook verification challenge |
| POST | `/api/webhooks/facebook` | Receive new lead from Facebook Lead Ad |

- Install: `npm install axios`
- Facebook sends a `leadgen_id` → backend calls Graph API to fetch full lead data
- Requires: `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN`, `FB_VERIFY_TOKEN` in `.env`

#### Source B — Google Sheets Pull
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/integrations/google-sheets/pull` | Manually trigger a sheet pull |
| GET | `/api/integrations/google-sheets/status` | Check last sync |

- Install: `npm install googleapis`
- Reads rows from a configured Google Sheet (Sheet ID from Settings)
- Maps columns: Name, Email, Phone, Company → Lead fields
- Requires: `credentials.json` (Service Account) added to backend root

#### Source C — CSV/Excel Upload
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/integrations/csv/upload` | Upload a CSV or XLSX file, parse and insert leads |

- Install: `npm install csv-parse xlsx`
- `multer` already installed — just add the parsing logic
- Returns a summary: `{ inserted: 42, duplicates: 3, errors: 1 }`

#### Source D — Website / Landing Page Webhook
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/webhooks/form` | Generic inbound webhook for any website form |

- Accepts JSON: `{ name, email, phone, source, message }`
- Used by contact forms, landing pages, Typeform, etc.
- Returns `{ success: true }` — can be used as a Zapier/Make target

#### Source E — WhatsApp Lead Capture  
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/webhooks/whatsapp-lead` | When a user messages via WhatsApp, create/update a lead |

- Creates a lead automatically if a new number contacts via the WhatsApp session
- Ties into the existing WhatsApp settings config

#### Source F — Instagram Lead Ads (Meta)
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/webhooks/instagram` | Verification challenge |
| POST | `/api/webhooks/instagram` | Receive Instagram Lead Ad submission |

- Uses the same Meta Graph API flow as Facebook
- Same app credentials, different `object: page` vs `object: instagram`

---

### 3. Shared Deduplication Engine

#### [NEW] [ingestion.js](file:///d:/user1/Desktop/mk/backend/utils/ingestion.js)
```js
// Shared upsert logic used by ALL source handlers
export const upsertLead = async (leadData) => {
  const { email, phone, ...rest } = leadData;
  // Find by email first, then phone
  const existing = await Lead.findOne({ $or: [{ email }, { phone }] });
  if (existing) {
    // Merge new data into existing record
    Object.assign(existing, rest);
    return existing.save();
  }
  return Lead.create(leadData);
};
```

---

### 4. Settings — Integrations Tab

#### [MODIFY] [Settings.jsx](file:///d:/user1/Desktop/mk/frontend/src/components/settings/Settings.jsx)
Add a new **"Integrations"** tab with:
- **Facebook**: Field for Page Access Token, Verify Token, App Secret + webhook URL display
- **Google Sheets**: Sheet ID input, trigger manual pull button
- **CSV Upload**: Drag & drop file uploader with column mapping preview
- **Website Webhook**: Display the inbound webhook URL to copy

#### [MODIFY] [Setting.js](file:///d:/user1/Desktop/mk/backend/models/Setting.js)
Add new fields:
- `fbPageAccessToken`, `fbAppSecret`, `fbVerifyToken`
- `googleSheetId`, `googleSyncEnabled`, `googleLastSync`

---

### 5. Lead Management UI Update

#### [MODIFY] [LeadManage.jsx](file:///d:/user1/Desktop/mk/frontend/src/components/lead-manage/LeadManage.jsx)
- Add a **"Source" filter** chip bar (Facebook, CSV, Sheets, etc.)
- Add a **"Import"** dropdown button alongside "Add Lead"

---

## Open Questions

> [!IMPORTANT]
> 1. **Facebook App**: Do you have an existing Facebook Developer App and Business Manager, or do I need to include setup instructions?

> [!IMPORTANT]
> 2. **Google Sheets**: Can you provide a Google Cloud Service Account, or should I document the setup steps in the walkthrough?

> [!NOTE]
> 3. **Priority Order**: Which sources do you want implemented first?  
>    Suggested order: **CSV → Website Webhook → Facebook → Google Sheets → Instagram**

> [!NOTE]
> 4. **Phone as identifier**: Currently, leads require `email` as unique ID. Some sources (WhatsApp, Instagram DM) only have a phone number. Should we allow phone-only leads?

---

## Verification Plan

### Per Source
| Source | Test Method |
|--------|-------------|
| Facebook | Send test lead via Facebook Lead Ads Test Tool in Business Manager |
| Google Sheets | Trigger manual pull via Settings and verify leads appear in CRM |
| CSV | Upload a sample `leads.csv` file |
| Website Form | POST to `/api/webhooks/form` via Postman |
| WhatsApp | Send a message from a new WhatsApp number |

### Deduplication
- Upload the same CSV twice → second import should show `42 duplicates, 0 inserted`
- Submit Facebook Lead with same email as existing lead → verify record is updated, not duplicated

---

## Implementation Order

1. `Lead.js` model update (new fields)
2. `utils/ingestion.js` (shared dedup engine)
3. CSV Upload route + UI
4. Website Webhook route
5. Facebook Lead Ads webhook
6. Google Sheets pull
7. Instagram Lead Ads
8. WhatsApp lead capture
9. Settings Integrations tab
10. LeadManage source filter
