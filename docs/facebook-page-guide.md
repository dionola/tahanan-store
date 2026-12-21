# Connecting a Facebook Page (non-technical guide)

You need an admin Facebook Page and access to the Meta developer console. No code changes
are required.

## 1. Create the Meta app

1. Open <https://developers.facebook.com/apps> and choose **Create app**.
2. Pick **Business**.
3. Add the **Messenger** and **Instagram** products.
4. In **App settings → Basic**, copy the **App secret**.

## 2. Generate a verify token

Use any long random phrase, for example:

```bash
openssl rand -hex 16
```

Put it in the CMS environment as `META_VERIFY_TOKEN`.

## 3. Add the webhook

In **Messenger → Settings → Webhooks**:

- Callback URL: `https://<your-cms-domain>/api/webhooks/meta`
- Verify token: the value you generated
- Subscribe to: `messages`, `messaging_postbacks`

Click **Verify and save**. The CMS answers the challenge only when the token matches.

For Instagram, add the same callback in the Instagram product's webhook settings.

## 4. Connect the Page

1. In **Messenger → Settings → Access Tokens**, connect the Page and copy the Page access
   token.
2. Set `META_PAGE_ACCESS_TOKEN` in the CMS environment.
3. Set `META_APP_SECRET` too; every webhook is rejected without a valid signature.
4. Put the Page ID in **Admin → Store settings → Chatbot → Meta Page ID**.

## 5. Test

Send a DM to the Page. You should see:

- the message in **Admin → Support → Conversations**;
- an automated reply;
- a `handoff` status if the agent is not confident.

If nothing happens, check:

- the Page is subscribed to the app;
- `META_VERIFY_TOKEN` matches exactly;
- `META_APP_SECRET` and the Page token are set and the CMS was restarted;
- the webhook delivery log in the Meta console shows a 200 response.

## 6. Human takeover

Open the conversation in Admin and change **Status** to **Human takeover**. The webhook
stops replying automatically and only records inbound messages. Reply from the Page Inbox
in Meta, or switch the status back to **Open** to let the bot resume.

## Privacy

Use the Data Privacy Act consent link in the Page's privacy policy. Retain transcripts only
as long as needed; the conversation collection is staff-only.
