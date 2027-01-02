# Meta App Review: Messenger and Instagram

Text to paste into Meta's submission form and the shot list for each video.
App: Ganju (1853767852620209). WhatsApp is already approved and isn't part of
this submission.

## What to request

| Item | Type | Channel | Video |
|---|---|---|---|
| `pages_show_list` | Permission | Messenger | 1 |
| `pages_manage_metadata` | Permission | Messenger | 1 |
| `pages_messaging` | Permission | Messenger | 1 |
| Business Asset User Profile Access | Feature | Messenger, Instagram | 1 |
| `instagram_basic` | Permission | Instagram | 2 |
| `instagram_manage_messages` | Permission | Instagram | 2 |
| `instagram_manage_comments` | Permission | Instagram | 3 |

Don't request `business_management`, Human Agent, or any ads or publishing
permission: Ganju doesn't use them for these channels.

Meta's permissions page lists `pages_read_engagement` as a dependency of the
two `instagram_manage_*` permissions, and `pages_read_user_content` as one of
`instagram_basic`. Ganju calls neither, and connecting worked without them. If
the form insists on one, use the dependency text at the end.

## Before recording

1. Done: development runs on the Ganju app, with its redirect addresses and its
   Messenger and Instagram webhooks pointing there. After approval, point both
   webhooks back to `https://api.ganju.ai`.
2. Done: Business Asset User Profile Access is added to the app.
3. Use test accounts: a published Facebook Page, a Professional Instagram
   account in a business portfolio, and a separate customer account for each.
   Until approval, they need a role on the app.
4. On that Instagram account, turn on **Settings → Messages and story replies →
   Message controls → Connected tools → Allow access to messages** (phone app
   only), and publish one post.
5. Create a project called "Demo store" with these bot instructions:

   > You are the virtual assistant of Demo Store, a small clothing shop. In
   > your first message, say you are an automated assistant and that a person
   > can help if needed. Answer briefly and politely. We open Monday to
   > Saturday, 9 am to 6 pm. T-shirts cost $15 and hoodies cost $35. Shipping
   > takes 2 to 3 days.

6. Set Ganju, Facebook and Instagram to English.
7. Go through each script once without recording. Meta wants at least one
   successful call per permission in the 30 days before submitting, and it can
   take up to 2 days for the request button to turn on.

**Recording rules:** 1080p or better, browser window no wider than 1440,
no audio, use the mouse instead of the keyboard, large cursor, one continuous
take per video. Add the captions below as on-screen text. Cut or blur
passwords. Start each video logged out of Ganju, and show Meta's permission
screen in full, without skipping anything.

## Explanations to paste

### pages_show_list

> Ganju is a customer service platform for businesses. A business connects its
> Facebook Page so that its Ganju assistant can answer the messages customers
> send to the Page on Messenger.
>
> We use pages_show_list right after the business signs in with Facebook, to
> read the list of Pages the person manages (GET /me/accounts). If there are
> several, Ganju shows them and asks which one the assistant should answer for.
> Only the chosen Page is connected.
>
> Without this permission, the business could not choose its Page and would
> have to copy IDs and tokens by hand. We don't use the list for anything else.

### pages_manage_metadata

> Ganju needs to know when a customer writes to the connected Page. When the
> business finishes connecting, we use pages_manage_metadata to subscribe that
> Page to our webhook (POST /{page-id}/subscribed_apps) for three events:
> messages, messaging_postbacks and message_echoes.
>
> Messages and postbacks let the assistant answer the customer. Echoes tell us
> that a person on the business's team replied from the Page's inbox, so the
> assistant stops answering in that chat and the customer doesn't get two
> replies.
>
> Without this permission, no message would reach Ganju. We don't change any
> other Page setting.

### pages_messaging

> We use pages_messaging to receive the messages customers send to the
> connected Page and to reply to them (POST /{page-id}/messages). Every
> conversation is started by the customer.
>
> The assistant answers with the information the business added to Ganju, such
> as opening hours, prices and products. The business sees the whole
> conversation in its Ganju dashboard and can take it over at any time: when a
> team member replies, the assistant stops answering in that chat until it is
> given back.
>
> Replies go out within Messenger's standard 24-hour window. Without this
> permission, the business could not answer its customers from Ganju.

### Business Asset User Profile Access

> When a customer writes to a business connected to Ganju, we read that
> customer's name to show it as the title of the conversation in the business's
> dashboard. This helps the team recognize who they are talking to when there
> are several open chats.
>
> We read the name only for people who have written to the business, and we
> show it only to that business's team. We don't use it for advertising or
> profiling, and we don't share it with other businesses.

### instagram_basic

> A business connects its Instagram professional account so that its Ganju
> assistant can answer its direct messages.
>
> We use instagram_basic to read the ID, username and name of the accounts the
> business shared during login. We show the username so the business can choose
> the right account and later see which one is connected. The ID tells us which
> account each incoming message belongs to.
>
> Without this permission, we could not identify the connected account. We
> don't read the account's posts, media or followers.

### instagram_manage_messages

> We use instagram_manage_messages to receive the direct messages customers
> send to the connected Instagram professional account and to reply to them
> (POST /{ig-user-id}/messages).
>
> The assistant answers with the information the business added to Ganju, such
> as opening hours, prices and products. The business sees the whole
> conversation in its Ganju dashboard and can take it over at any time: when a
> team member replies, the assistant stops answering in that chat until it is
> given back.
>
> Conversations are started by the customer, with a direct message or with a
> comment on one of the business's posts. Replies go out within Instagram's
> standard 24-hour window. Without this permission, the business could not
> answer its customers from Ganju.

### instagram_manage_comments

> Many businesses invite people to comment a word, such as MENU, to receive
> more information. With this option turned on, Ganju does that for the
> business.
>
> We use instagram_manage_comments to receive the comments people leave on the
> business's own posts and, when a comment matches the keywords the business
> chose, to post the public reply it wrote under that comment
> (POST /{comment-id}/replies). Ganju also sends that person one private message
> about it.
>
> The option is off by default. The business chooses the keywords, the private
> message, the public reply and a daily limit, and each person gets at most one
> private message per post. We don't delete or hide comments. Without this
> permission, the business could not answer the people who ask for information
> in its comments.

### Only if the form asks for a dependency

> We request this permission only because it is listed as a dependency of
> instagram_manage_messages and instagram_manage_comments, which are the
> permissions our app uses. Ganju does not call any endpoint that uses it on
> its own.

For `pages_read_user_content`, replace the two names with `instagram_basic`.

## Video 1: Messenger

For `pages_show_list`, `pages_manage_metadata`, `pages_messaging` and Business
Asset User Profile Access. Have Messenger open as the customer in a second
window. The customer must be someone who has never written to the Page.

| # | Do this | Caption |
|---|---|---|
| 1 | Open Ganju logged out and sign in | A business signs in to Ganju |
| 2 | Open "Demo store" → **Channels → Add channel**, and choose **Messenger** | The business adds Messenger as a channel |
| 3 | Select **Connect with Facebook** and sign in | The business signs in with Facebook |
| 4 | Show the Page selection and the permissions, slowly, and accept | The business chooses its Page and grants the permissions |
| 5 | Back in Ganju, choose the Page under **Which Page answers on Messenger?** (needs two or more Pages) | pages_show_list: Ganju lists the Pages this person manages |
| 6 | Show the **Active** channel with the Page's name | pages_manage_metadata: Ganju subscribed this Page to message events |
| 7 | As the customer, send the Page: "Hi, what time do you open?" | A customer writes to the Page on Messenger |
| 8 | Wait for the reply in Messenger | pages_messaging: the assistant replies in Messenger |
| 9 | In Ganju, open the conversation and point at the customer's name | Business Asset User Profile Access: the team sees who is writing |
| 10 | Type "Hi, this is Ana from the store. Can I help?" and select **Send** | A team member replies from Ganju |
| 11 | Show that message arriving in Messenger | The customer receives the reply in Messenger |

## Video 2: Instagram messages

For `instagram_basic` and `instagram_manage_messages`. Have Instagram open as
the customer in a second window.

| # | Do this | Caption |
|---|---|---|
| 1 | Open Ganju logged out and sign in | A business signs in to Ganju |
| 2 | Open "Demo store" → **Channels → Add channel**, and choose **Instagram** | The business adds Instagram as a channel |
| 3 | Select **Connect with Instagram** and sign in | The business signs in with Meta |
| 4 | Show the portfolio, the Instagram account and the permissions, slowly, and accept | The business chooses its Instagram account and grants the permissions |
| 5 | Show the **Active** channel with the `@username` | instagram_basic: Ganju reads the account's ID, name and username |
| 6 | As the customer, send a direct message: "Hi, how much is a hoodie?" | A customer sends a direct message |
| 7 | Wait for the reply in Instagram | instagram_manage_messages: the assistant replies in Instagram |
| 8 | In Ganju, open the conversation | The business sees the conversation in Ganju |
| 9 | Type "Hi, this is Ana from the store. Can I help?" and select **Send** | A team member replies from Ganju |
| 10 | Show that message arriving in Instagram | The customer receives the reply in Instagram |

## Video 3: Instagram comments

For `instagram_manage_comments`. Use the same account as video 2.

| # | Do this | Caption |
|---|---|---|
| 1 | Open Ganju logged out and sign in | A business signs in to Ganju |
| 2 | **Connect with Instagram** again through **Add channel**, showing the permissions | The business grants access to its comments |
| 3 | Open the Instagram channel's **Overview** → **Comments on your posts** | This option is off by default |
| 4 | Turn on **Send a private message to people who comment** and choose **Only comments with a keyword** | The business chooses which comments get an answer |
| 5 | Keywords: `MENU`. Private message: "Hi! T-shirts are $15 and hoodies are $35. Which one would you like?" Public reply: "We sent you a message!" Select **Turn on** | The business writes the private message and the public reply |
| 6 | As the customer, comment "MENU" on the post | A customer comments on the business's post |
| 7 | Show the public reply under the comment | instagram_manage_comments: Ganju replies to the comment |
| 8 | Open the customer's direct messages and show the private message | The customer also gets the information in private |
| 9 | In Ganju, show the conversation with the comment it came from | The business sees which comment started the chat |

## Instructions for the reviewer

The review ended on 2027-01-01 and the password sign-in was removed. For a new
review, bring it back from commit 1503e8a.

Paste the password only into Meta's form.

> Ganju is a web app where businesses create an assistant that answers their
> customers on messaging channels.
>
> 1. Open https://development-app.vocesqueabrazan.com/login?review=1 and sign in with the email and
>    password provided in this form.
> 2. Open the project "Demo store" and select Channels.
> 3. To test connecting, select Add channel, choose Messenger or Instagram, and
>    select Connect with Facebook or Connect with Instagram. You need a Page you
>    manage, or a professional Instagram account that belongs to a business
>    portfolio.
> 4. To test messages, write to our test Page https://www.facebook.com/1469202946279040
>    or our test Instagram account https://www.instagram.com/ganju1123/. Ask "What time do you open?". The assistant
>    replies in a few seconds and the conversation appears in Channels.
> 5. To test comments, comment GANJUTEST on this post:
>    https://www.instagram.com/p/DhLEC5DpHf0/. You get a public
>    reply and a private message.
>
> To take over a chat, open it in Ganju, write a message and select Send. The
> assistant stops answering in that chat until you select "Give back to the
> bot".

## Meta's pages

- [Submission guide](https://developers.facebook.com/docs/app-review/submission-guide)
- [Screen recordings](https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings)
- [Permissions](https://developers.facebook.com/docs/permissions)
- [Features](https://developers.facebook.com/docs/features-reference)
