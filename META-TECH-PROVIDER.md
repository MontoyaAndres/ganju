# Becoming a Meta Tech Provider

What the company must do so Ganju can connect a business's WhatsApp number
with Meta's own signup window (Embedded Signup), including numbers that stay
on the WhatsApp Business app (coexistence). Read on 2026-12-03 from Meta's
docs; Meta changes these pages often, so check them again before each step.

## Before starting

- The company must own the Meta app Ganju uses for WhatsApp. If the app sits
  under a personal account, create a business portfolio for the company and
  move the app there first.
- Have at hand: the company's legal name, address, phone, an email at the
  company's domain, and a website that shows the same name and address.

## 1. Business verification (about 2 to 5 business days)

1. Meta App Dashboard > the app > **Use cases** > pencil icon on the WhatsApp
   use case > **Tech Provider onboarding** in the left menu.
2. Step 1, **Verify your business**: legal name, address, phone, email,
   website, and a way to confirm you belong to it (usually a code by email
   to the company's domain or by phone).
3. If Meta can't find the business, it asks for documents. In Colombia:
   - certificado de existencia y representación legal (Cámara de Comercio);
   - RUT.

   The legal name must match the documents exactly.

## 2. App basic settings

App Dashboard > **App settings > Basic**:

- app icon;
- category;
- privacy policy URL (public);
- data deletion URL or instructions. Meta's WhatsApp pages don't ask for it,
  but apps that handle user data are usually asked for one.

## 3. App Review (only after the business is verified)

Same **Tech Provider onboarding** menu > Step 2, **App Review**:

1. Review the app settings.
2. Ask for **advanced access** to:
   - `whatsapp_business_messaging` (send messages for the businesses);
   - `whatsapp_business_management` (manage their WhatsApp accounts;
     without it, calls on accounts the company doesn't own fail with error
     200).
3. Upload two screen recordings:
   - **Video 1:** a message created and sent from Ganju arriving in
     WhatsApp (phone or Web). A reply from the Channels inbox on dev shows
     this.
   - **Video 2:** Ganju creating a message template (the channel's
     templates screen).

   Meta also accepts, instead, a recording of the API Setup cURL sending a
   test message and one of WhatsApp Manager creating a template.
4. Submit with **Begin App Review**.

Some guides mention a later "access verification" step (about 5 business
days); others say Meta dropped it in October 2025. Meta's own pages don't
mention it.

## 4. After approval

- Guides (not Meta's pages) say a new Tech Provider can onboard about 10
  businesses per rolling 7 days, rising (200 is often quoted) after
  verification and review.
- Confirmed Tech Providers get Meta's direct support channels.
- Each business onboarded still adds its own payment method in WhatsApp
  Manager before it's fully working.

## What happens after a business finishes the signup (for the code)

Server to server, from Meta's Tech Provider onboarding page:

1. Trade the code for a business token (`GET /oauth/access_token`).
2. Subscribe our app to the business's WhatsApp account
   (`POST /<WABA_ID>/subscribed_apps`).
3. Register the number with a 6-digit PIN
   (`POST /<PHONE_NUMBER_ID>/register`). Skipped for coexistence numbers.
4. The business adds a payment method.

Ganju already has a **Connect with Meta** button that does steps 1 and 2
(`whatsapp-signup` in the channel form). Step 3 isn't built.

## Coexistence (number stays on the WhatsApp Business app)

- The business needs WhatsApp Business app **2.24.17 or newer**.
- Only Tech Providers and Solution Partners can offer it.
- Subscribe the app to these webhooks: `account_update`, `history`,
  `smb_app_state_sync`, `smb_message_echoes`.
- After onboarding there are **24 hours** to sync the chat history;
  otherwise the business must be disconnected and go through it again.
  Contacts and history can each be synced once per onboarding.
- Limits: 20 messages per second; group chats aren't synced; disappearing
  messages, view-once, live location and broadcast lists stop working;
  calls, catalog and orders don't work through the API. Linked devices are
  unlinked and can be linked again (not WhatsApp for Windows or WearOS).
- Pricing: messages sent from the app stay free; messages through the API
  are billed at Cloud API prices.

## Open questions to ask Meta support

- **Onboarding a number in the company's own portfolio.** Our test on
  2026-11-30 failed with "Error validating verification code" (subcode
  36008). A developer asked the same on Meta's forum, Tech Provider
  included, with no answer. Customers' numbers live in their own
  portfolios, so it may not affect them, but ask Meta directly once the
  company is a confirmed Tech Provider.
- **Signup version.** Meta says Embedded Signup v2 and v3 stopped working on
  2026-10-15; v4 or v5 is needed. The version comes from the signup
  configuration in the Meta app (`META_WHATSAPP_SIGNUP_CONFIG_ID`); check it
  before trying the button again. On v5 coexistence is on by default.
- Whether coexistence is available in Colombia: no page lists countries.

## Sources

- [Meta: Become a Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers)
- [Meta: Onboarding customers as a Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider.md)
- [Meta: Onboard WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users.md)
- [Meta forum: onboarding your own portfolio](https://developers.facebook.com/community/threads/1403894925145722/)
- [Infobip: Tech Provider setup](https://www.infobip.com/docs/whatsapp/tech-provider-program/setup-and-integration)
- [Twilio: Tech Provider integration guide](https://www.twilio.com/docs/whatsapp/isv/tech-provider-program/integration-guide)
- [360dialog: Embedded Signup v2/v3 deadline](https://360dialog.com/blog/embedded-signup-versions-migration/)
