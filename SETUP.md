# Auto-poster for @30_second_dsa

Every evening at about 7 PM India time, Telegram sends you tomorrow's Reel. It is posted the next day at about 7 PM **only if you tapped Approve**. It runs on GitHub, so the laptop can be off. GitHub is asked to check every half hour, but it often runs late or skips. A run that starts after 4 PM stays awake until 7 PM so posting is on time.

## Keys (GitHub > repository > Settings > Secrets and variables > Actions)
| Type | Name | What it is |
|---|---|---|
| Secret | `TG_TOKEN` | the token from BotFather |
| Secret | `TG_CHAT` | your own Telegram ID (run the workflow once with `hello`; the bot sends it to you) |
| Secret | `IG_TOKEN` | the Instagram key from the Meta app |
| Secret | `SECRET_WRITER` | fine-grained GitHub token, this repository only, "Secrets: read and write". Lets the Instagram key renew itself |
| Variable | `POSTING_ON` | `yes` allows posting. Anything else blocks it |

Never put a key in a file here, or in a chat.

## Meta app
developers.facebook.com/apps > Create App > use case "Other" > type "Business" > name and email > Instagram > Set up. Then Instagram > API setup > add the account > Generate token.
Permissions: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_comments`, `instagram_business_manage_insights`

## On Telegram
- Approve or Reject. After Reject, reply with the reason.
- `/stop` stops posting, `/go` starts it again, `/status` shows the numbers.
- GitHub can start late, so the bot may answer slowly. From 4 PM to 7 PM it usually stays awake and answers within minutes.

## Every new batch
    node add-batch.mjs "../BATCH-2-READY"
    node poster.mjs preview
Then push to GitHub. The repository must be public, because Instagram collects the videos from it.

Tests: `node --test`
