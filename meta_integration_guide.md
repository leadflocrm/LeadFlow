# Facebook & Instagram ads: setup guide

Once this is done you can create ads, publish them, pause them, change budgets and see results from
**Marketing → Facebook & Instagram**. Leads from the ads arrive in the CRM on their own.

There are two jobs. The **app owner** does part 1 once. Each **company manager** does part 2 for their own account.

## Before you start

| You need | Where to get it |
|---|---|
| A Facebook Page you are an admin of | facebook.com/pages/create |
| A Meta Business portfolio that owns the Page | business.facebook.com |
| An ad account with a payment method | Business settings → Accounts → Ad accounts |
| An Instagram account linked to the Page (optional) | Page settings → Linked accounts |
| A public privacy policy page | The app has one at `https://<your-frontend>/privacy` |

## Part 1: the Meta app (app owner, once)

1. Go to **developers.facebook.com → My Apps → Create app**. Choose the business type and link your Business portfolio.
2. Add the products **Facebook Login**, **Webhooks** and **Marketing API**.
3. **App settings → Basic**: copy the App ID and App secret. Fill in the privacy policy URL and app domain.
4. **Facebook Login → Settings → Valid OAuth Redirect URIs**: add your callback address, exactly as it appears in
   `META_REDIRECT_URI`:
   `https://<your-frontend>/app/meta/callback`
5. **Webhooks → Page**:
   - Callback URL: `https://<your-api>/webhook/meta`
   - Verify token: the value of `META_WEBHOOK_VERIFY_TOKEN`
   - Subscribe to the **leadgen** field
6. Put the values in `backend/.env` (and in your host's environment settings), then restart the backend:

   ```
   META_APP_ID=
   META_APP_SECRET=
   META_WEBHOOK_VERIFY_TOKEN=any-long-random-text
   META_REDIRECT_URI=https://<your-frontend>/app/meta/callback
   ```

### Permissions

The app asks for these when someone connects Facebook:

| Permission | Why it is needed |
|---|---|
| `ads_management` | Create, pause and edit ads, upload images |
| `ads_read` | Spend and results |
| `pages_manage_ads` | Create lead forms |
| `pages_show_list`, `pages_read_engagement` | List your Pages and run ads as the Page |
| `pages_manage_metadata` | Receive leads from the Page instantly |
| `leads_retrieval` | Read the leads |
| `business_management` | Reach Pages and ad accounts owned by a Business portfolio |

**Using it only for your own business?** While the app is in development mode, anyone with a role on the app
(admin, developer, tester) can connect without review.

**Selling it to other companies?** Complete **Business verification**, then request **Advanced access** for every
permission above in **App Review**. Meta asks for a short screen recording of each one being used. Switch the app
to **Live** afterwards.

### Testing on your own computer

- Sign-in and creating ads work with `http://localhost:5173/app/meta/callback` while the app is in development mode.
- The webhook does not: Meta cannot reach `localhost`. Use the deployed API or a tunnel such as `cloudflared` or `ngrok`.
- If port 5173 is busy, the frontend starts on another port. Change `META_REDIRECT_URI` and `CORS_ORIGIN` to match.

## Part 2: connect a company (manager)

1. **Settings → Meta Connection → Connect Facebook**. Accept every permission.
2. Choose the **Page**.
3. Under **Ad spend**, choose the **ad account**.
4. Accept Meta's lead ads terms once for the Page: `https://www.facebook.com/ads/leadgen/tos`
5. Open **Marketing → Facebook & Instagram**. If something is missing, the page shows which step.

Anyone who connected before ad creation was added must reconnect once, to grant the two new permissions.

## Creating an ad

**Create ad** has five steps: goal, audience, budget, ad, review.

- **Save paused** creates the ad without spending anything. Turn it on later from the list.
- **Publish** sends it to Meta for review. It starts spending once approved.
- Property, job and finance ads must be declared on the first step. Meta does not let these be narrowed by age, gender or interests.
- Meta charges your ad account's payment method directly. Set an **account spending limit** in Meta's billing settings as a safety net.

Not covered yet: video, carousel and click-to-WhatsApp ads. Make those in Meta Ads Manager. They still appear in the list and reports.

## If something goes wrong

| Message or symptom | Fix |
|---|---|
| "Meta app is not configured on the server" | `META_APP_ID` or `META_REDIRECT_URI` is missing. Set it and restart. |
| "URL blocked" on Facebook | The redirect address in the Meta app differs from `META_REDIRECT_URI`. |
| Connection expired | Facebook sign-ins last about 60 days. Reconnect. |
| Error about lead ads terms | Accept them using the link in part 2, step 4. |
| "Needs attention" on a campaign | Usually no payment method or an unpaid balance. |
| Ad is live but leads do not arrive | Check the webhook subscription, and that the form is switched on in Meta Connection. |
| Everything from Meta fails at once | The API version was retired. Set `META_GRAPH_VERSION` to a current one (the default is v27.0, from November 2026). |
