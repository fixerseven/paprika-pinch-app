---
name: pinch-drafting
description: Use when drafting social posts for a person who reviews them in Pinch, or revising posts they sent back. Explains how to plan against the calendar, what a good submit_post call contains, and how versions and send-back notes work.
---

# Draft posts for Pinch

The person reviews one post per screen and decides in seconds. Make each post easy to say yes to. Load the pinch-connect skill first for the connection and tool list.

## Plan

1. `list_brands`: pick the page, note its usual slots, channels, timezone and id pattern (`postIdPattern`).
2. `list_posts` for the coming days: fill empty usual slots before adding extra posts. Don't double-book a slot.
3. `list_sent_back`: finish revisions before new drafts.

## Submit

Call `submit_post` once per post with:

- `brand`: the page slug from `list_brands`.
- `external_id`: a short id that matches the page's pattern (the tool says if it doesn't). Reuse it to send a new version.
- `date` and `time`: a usual slot unless the person asked otherwise.
- `title`: a few words the person will recognise in a list.
- `caption`: the full caption, final wording. No placeholders like TBD or [PRICE]; Pinch flags them.
- `media`: files already in that page's folder, with `part` set to `feed`, `story` or `reel`.
- `checks`: anything the person must verify (a date, a price, a name).
- `note` on a revision: one line on what changed.

`submit_post` never approves or schedules. Tell the person how many posts you sent and for which slots, then stop.

## Revise

A send-back note says what to change. Change that, keep the rest, and submit with the same `external_id` and a `note`. The new version replaces the old one in Review. A post already scheduled or posted can't be revised; the tool returns an error.

## Don't

- Don't approve your own drafts or ask the person to "approve all".
- Don't move a post to another page.
- Don't break the page's house rules. Ask the person for them if you don't know them.
