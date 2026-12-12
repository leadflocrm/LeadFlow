# TODO: next session

Last worked on: 12 December 2026. Creating and managing Facebook/Instagram ads is built, and the dashboard is redesigned.
It has only been tested against a simulated Meta. **No real ad has been created yet.** The code is on the `meta-ads-manager` branch, not yet merged into `main`.

## 1. Connect Meta (you)

Full steps: [meta_integration_guide.md](meta_integration_guide.md)

- [ ] Have a Facebook Page, a Meta Business account and an ad account with a payment method
- [ ] Create a business app at developers.facebook.com with Facebook Login, Webhooks and Marketing API
- [ ] Add the redirect address: `http://localhost:5174/app/meta/callback` (use 5173 if that port is free)
- [ ] Fill in `META_APP_ID` and `META_APP_SECRET` in `backend/.env`
- [ ] If using port 5174, change `META_REDIRECT_URI` and `CORS_ORIGIN` in `backend/.env` to 5174 as well
- [ ] Restart the backend, then connect in Settings → Meta Connection and choose the Page and ad account
- [ ] Accept Meta's lead ads terms for the Page: https://www.facebook.com/ads/leadgen/tos
- [ ] Set an account spending limit in Meta's billing settings

## 2. First real test (together)

- [ ] Create a lead form from the app
- [ ] Create a lead ad with **Save paused**, then check it in Meta Ads Manager
- [ ] Create a website ad with **Save paused** and check it too
- [ ] Try a property (housing) ad, since Meta's rules for those are stricter
- [ ] Change a budget, then turn a campaign on and off
- [ ] Check that the numbers on the ads page match Meta Ads Manager
- [ ] Fix anything Meta rejects (code: `backend/services/adsManager.js`)

## 3. Go live

- [ ] Merge the `meta-ads-manager` branch into `main`
- [ ] Add the Meta values to the live backend, using the live site's redirect address
- [ ] Point the Meta webhook at `https://<your-api>/webhook/meta` and subscribe to `leadgen`
- [ ] Send a test lead and confirm it reaches the CRM
- [ ] If your website uses the lead form code, copy it again from Settings → Lead Capture (it now links leads to their campaign)
- [ ] Only if other companies will connect: Meta business verification and app review

## 4. Improvements

- [ ] Recent leads on the phone dashboard is cramped: names and values run into each other
- [ ] Give the Analytics page the same new charts as the dashboard
- [ ] Video, carousel and click-to-WhatsApp ads (not supported yet)

## Starting the app

```
cd backend  && npm run dev     # http://localhost:5050
cd frontend && npm run dev     # 5173, or 5174 if 5173 is busy
```

To see the screens with sample data and no login, set `VITE_UI_PREVIEW=1` before starting the frontend.
