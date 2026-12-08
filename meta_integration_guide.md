# Meta Lead Ads — Direct Real-Time Integration (SaaS Model)

## How It Works (Zero Manual Upload)

When someone fills a Facebook or Instagram Lead Ad form, Meta **instantly pushes** the lead data to your server via a **Webhook**. No file download, no manual export — fully automatic.

```
Customer fills Lead Ad form
        │
        ▼
  Meta's servers
        │ (instant POST within ~1 second)
        ▼
Your Backend Webhook  ──▶  Fetch full lead from Graph API  ──▶  Save to MongoDB
        │
        ▼
Lead appears in CRM dashboard immediately
```

---

## The 3-Layer Architecture for SaaS

Since you're selling subscriptions, **you have two roles**:

| Role | Who | What they do |
|------|-----|-------------|
| **App Owner** | You (LeadFlow) | Create one Facebook App once. Set up webhooks. |
| **Client** | Your subscriber | Connects their Facebook/Instagram Page via OAuth. |

You never touch the client's Facebook account. They just click "Connect Facebook" in your CRM, authorize the app, and that's it — their leads flow in automatically.

---

## Step-by-Step Flow

### 1. You Create a Facebook Developer App (Once)

- Go to [developers.facebook.com](https://developers.facebook.com)
- Create an App → Choose **"Business"** type
- Add the **"Facebook Login"** and **"Webhooks"** products
- Add the **"Leads Retrieval"** permission (`leads_retrieval`, `pages_read_engagement`)
- Set your **Webhook Callback URL**: `https://yourapp.com/api/webhooks/facebook`
- Set a **Verify Token** (any secret string you define, stored in your `.env`)
- Submit the app for **Meta App Review** to get `leads_retrieval` approved for production

> [!IMPORTANT]
> During development, use your own test Facebook Page. You don't need App Review approved to test with yourself.

### 2. Client Connects Their Page (OAuth — Per Subscriber)

Each client goes to **Settings → Integrations → Connect Facebook** in your CRM and clicks a button. This opens Meta's standard OAuth dialog:

```
Your CRM                       Meta OAuth Dialog
────────                       ─────────────────
"Connect Facebook" btn  ──▶    "LeadFlow wants access to:"
                               ✓ Read your Page's lead ads
                               ✓ Manage your Page
                               [Allow]  [Cancel]
                                  │
                                  ▼
                         Redirect back to CRM with code
                                  │
                                  ▼
                     Exchange code for Page Access Token
                                  │
                                  ▼
                      Store token in DB (encrypted, not hashed)
                      Subscribe webhook to their Page
```

**What you store per client in your DB:**
```json
{
  "fbPageId": "123456789",
  "fbPageAccessToken": "EAA...",  // long-lived, encrypted
  "fbPageName": "Client's Business Page",
  "webhookSubscribed": true
}
```

### 3. Webhook Receives Lead in Real-Time

When a lead comes in, Meta POSTs to your backend:

```json
{
  "object": "page",
  "entry": [{
    "id": "PAGE_ID",
    "changes": [{
      "value": {
        "form_id": "FORM_ID",
        "leadgen_id": "LEAD_ID",   ← This is what Meta sends
        "page_id": "PAGE_ID",
        "ad_id": "AD_ID"
      },
      "field": "leadgen"
    }]
  }]
}
```

### 4. Backend Fetches Full Lead Data

Using the `leadgen_id`, your backend calls the Graph API:

```
GET https://graph.facebook.com/v19.0/{leadgen_id}?access_token={PAGE_TOKEN}
```

Response:
```json
{
  "id": "LEAD_ID",
  "created_time": "2026-04-15T00:00:00+0000",
  "field_data": [
    { "name": "full_name",    "values": ["John Doe"] },
    { "name": "email",        "values": ["john@gmail.com"] },
    { "name": "phone_number", "values": ["+91 9876543210"] }
  ]
}
```

Your backend maps this → saves to MongoDB → lead appears in the CRM instantly.

---

## What the Client Experience Looks Like in Your CRM

```
Settings → Integrations
─────────────────────────────────────────────────
 Facebook & Instagram Lead Ads

 [● Connected]  Business Page: "ABC Realtors"
 Last lead synced: 2 minutes ago

       [Disconnect]    [Test Connection]
─────────────────────────────────────────────────
```

When **not connected**:
```
 [Connect Facebook Page]  →  Opens Meta OAuth popup
```

---

## What You Need to Build

### Backend
1. **OAuth flow** — `/api/integrations/facebook/auth` and `/api/integrations/facebook/callback`
2. **Token storage** — Save `fbPageId` + `fbPageAccessToken` (encrypted) per client in the DB
3. **Webhook subscription** — After OAuth, auto-call Meta API to subscribe the webhook to their page
4. **Webhook receiver** — `POST /api/webhooks/facebook` that parses the lead, calls Graph API, saves to DB

### Frontend
1. **Settings → Integrations tab** — "Connect Facebook" button that launches OAuth
2. **Connection status card** — shows page name, last sync time, disconnect option

---

## Meta Permissions You Need (App Review)

| Permission | Why |
|-----------|-----|
| `leads_retrieval` | Read lead data from Lead Ad forms |
| `pages_read_engagement` | See which pages the user manages |
| `pages_manage_metadata` | Subscribe webhooks to their page |

> [!NOTE]
> App Review takes 3–5 business days. You can develop and test with your own Facebook test pages immediately without review.

---

## Important for SaaS Multi-Tenancy

Each subscriber's **Page Access Token is unique** to their Facebook page. Your webhook endpoint receives ALL leads from ALL clients — you identify which client it belongs to via the `page_id` in the webhook payload.

```
Webhook receives lead from PAGE_ID "111"
  → Look up which client owns PAGE_ID "111"
  → Fetch lead using THEIR page access token
  → Tag lead with their client/account ID
  → Insert into DB
```

This means you need a `ClientAccount` or `User` model that stores the Facebook page tokens per subscriber.

---

## Summary: Minimum What You Need

```
.env additions:
FB_APP_ID=your_app_id
FB_APP_SECRET=your_app_secret
FB_VERIFY_TOKEN=any_random_string_you_define

npm installs:
npm install axios  (to call Graph API)
```

- No SDK required — just plain HTTPS calls to `graph.facebook.com`
- No file uploads ever — Meta pushes leads to you automatically
- Works for both **Facebook** and **Instagram** Lead Ads (same webhook, same app)
