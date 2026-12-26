# Auto-poster for @30_second_dsa

Every evening at about 7 PM India time, Telegram sends you tomorrow's Reel. It is posted the next day at about 7 PM **only if you tapped Approve**. It runs on GitHub, so the laptop can be off. GitHub is asked to check every 10 minutes, but it often runs late or skips. A run that starts after 2 PM stays awake until 7 PM so posting is on time.

## Keys (GitHub > repository > Settings > Secrets and variables > Actions)
| Type | Name | What it is |
|---|---|---|
| Secret | `TG_TOKEN` | the token from BotFather |
| Secret | `TG_CHAT` | your own Telegram ID (run the workflow once with `hello`; the bot sends it to you) |
| Secret | `IG_TOKEN` | the Instagram key from the Meta app |
| Variable | `POSTING_ON` | `yes` allows posting. Anything else blocks it |

Never put a key in a file here, or in a chat.

## Meta app
developers.facebook.com/apps > Create App > use case "Manage messaging & content on Instagram" > connect a business portfolio. Then Use cases > Customize > API setup with Unified login. App review is not needed for your own account.
Permissions: `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, and `instagram_manage_insights` for the Sunday report.
The poster refuses to use any account except @30_second_dsa, and warns you on Telegram a week before the key ends.

## On Telegram
- Approve or Reject. After Reject, reply with the reason.
- `/stop` stops posting, `/go` starts it again, `/status` shows the numbers.
- Tap a button once. If the poster is awake it answers within seconds. If not, Telegram keeps your tap and it is confirmed at the next check.

## Every new batch
    node add-batch.mjs "../BATCH-2-READY"
    node poster.mjs preview
Then push to GitHub. The repository must be public, because Instagram collects the videos from it.

Tests: `node --test`
