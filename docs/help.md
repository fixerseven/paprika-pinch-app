# Pinch help

Roadmap item C11, first draft. Short answers for the people who use Pinch every day. Written for the app as it is today; when Pinch Cloud adds workspaces and sign-up, add those pages here. This is the source for the help page on the website (`/help`), so keep it in the brand guide's voice (`docs/brand-guide.md`).

## How a post goes out

Every post needs two yeses from an approver:

1. **Approve** the content in Review. This is a yes for that exact version: if a maker changes it, it comes back to Review.
2. **Confirm** it on the day it goes out. From the morning of its day, the inbox shows "Confirm N for today".

Then Pinch sends it at its time. Without both, it doesn't go out. If its time passes without a confirm, Pinch doesn't post it late; it tells you instead.

## Review posts

Open the inbox and press **Review N posts**. You see one post at a time, soonest first.

- **Approve**: swipe right, or press Approve (or → on a keyboard).
- **Send back**: swipe left, or press Send back (←), and write what to change. The maker sees your note.
- **Later** (`l`) and **Drop** are in the ··· menu. Drop takes the post out of the plan; it doesn't delete the maker's files.
- **Undo** (`u`) works for 10 seconds after any of these.

"Details" shows the channels, the version and quieter notes. Flags that need a look (check a fact, a Reel with no sound, a missing file) always show on the card.

## Confirm today's posts

On the day, the inbox says **Confirm N for today**, and opens Today. Press **Confirm for 12:00 today** on each post. You can only confirm on the post's own day, and only the version you approved.

If Telegram is set up, a message at about 08:00 tells you how many posts are waiting for their confirm.

## Stop a post

On the post's page, press **Stop, don't post** (or Undo right after confirming). The post moves to On hold and Pinch takes it back before it goes out. Once a post is live on a network, Pinch can't remove it: delete it on the network itself.

## When a post didn't go out

The inbox shows a red line with the reason, for example "A40 didn't go out: Instagram said the image is too wide". Fix the cause (a new version from the maker, or a reconnected channel), then press **Try again** on the post. Only the channels that didn't get it are sent again.

If the red line says Pinch didn't hear back from a network, check the page on that network first: the post may already be there. Pinch never sends it again on its own in that case, so it can't post twice.

## Channels

**Inbox → Channels** lists each page's channels and what posts for them.

- **Connect Facebook and Instagram**: sign in with Facebook and allow the pages. Pinch connects only pages whose names match a channel, and never puts one page's account on another page's channel.
- **Disconnect**: removes Pinch's login for that channel. Nothing posts there through Pinch until you connect it again. You can't disconnect while a post is on its way out on that channel.

Connecting doesn't change where anything posts: that's set per channel when a page is switched over.

## Makers and agents

People and AI agents who prepare posts are makers. They can send new posts and new versions, and see what was sent back with your note. They can't approve, confirm or drop anything.

- Through Claude: add Pinch as a connector (below), then ask Claude to draft a post for a page. It lands in your Review.
- Through the maker API: see the README's "Maker API" section for developers.

## Use Pinch from Claude

In Claude: **Settings → Connectors → Add custom connector**, and enter your Pinch address followed by `/mcp`. Sign in with your Pinch passcode and press Allow. Then you can ask things like "What's waiting for my review?" or "Show me next week's Nest posts". Claude can approve or send back a post only when you tell it to, about a version you've seen. Claude can never confirm a post: that stays in the Pinch app.

To end a connection, remove the connector in Claude, or ask your Pinch admin to revoke it.

## Sign-in

Pinch asks for the passcode. You stay signed in for 30 days on that device. After five wrong tries, that device waits five minutes.

## Something else

Write to hello@pinchhq.com (once the address exists) with what you saw, the post's id (for example A40) and the time. Screenshots help; please crop out anything private.
