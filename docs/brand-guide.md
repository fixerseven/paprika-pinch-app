# Pinch brand guide

Roadmap item C6. How Pinch looks, sounds and names things, so the app, the website, the help pages and anything Claude writes for Pinch read as one product. The tokens live in `src/app/globals.css`; this file explains them. Where this guide and the code disagree, the code is what ships: fix whichever one is wrong.

**Status.** Palette: Saffron, chosen by Nath on November 27, 2026, "for now". Wordmark and app icon: placeholders until the final logo (Nath picks; see "Final logo" below). Everything else here is in use today.

## 1. What Pinch is, in one line

> **Nothing posts without your yes.**

Pinch is where a person approves every social post before it goes out: once for the content, once more on the day. Agents, makers and teammates can prepare posts; only a person says yes. Every piece of copy should be traceable to that promise. If a feature or a sentence doesn't serve it, it probably doesn't belong.

Supporting lines (use one at a time, never stacked):

- "Two yeses, then it posts."
- "Your AI drafts. You decide."
- "One place to approve every post, for every page."

## 2. Name

- **Pinch**, capital P, in sentences. Never "PINCH", "PinchApp" or "Pinch.io".
- The wordmark is lowercase: **pinch**. Lowercase only inside the logo, not in body text.
- The paid hosted version is **Pinch Cloud**. The free, open-source edition is **Pinch Community**. Say "Pinch" when it doesn't matter which.
- Not "Pinch AI". Pinch isn't the AI; it's where people say yes to what AI and makers prepare.
- Trademark note (Dec 14 name check): the bare word "Pinch" is crowded abroad in software classes. The plan is to file a compound or logo mark at IPOPHL (for example "Pinch HQ" with the wordmark) after a lawyer's clearance. Until then, don't put ® next to it; ™ is optional.

## 3. Wordmark and icon (placeholders)

- **Wordmark:** lowercase "pinch", Manrope ExtraBold (800), letter-spacing −0.05em, with a dotless ı whose dot is a single saffron "grain". The grain is the only colour in the logo. Outlined SVG in `src/app/ui/Wordmark.tsx`, so no web font is loaded.
- **App icon:** a cream "p" on an ink rounded square, with the saffron grain floating clear of the p, top right (Nath's call). Files: `public/icon.svg`, `src/app/apple-icon.png`.
- **Clear space:** at least the height of the "p" bowl on every side. Minimum size: 64 px wide for the wordmark, 16 px for the icon (drop the grain below 24 px if it blurs).
- **Don'ts:** no gradients, shadows, outlines or rotations; don't recolour the letters (ink on light, cream on dark only); don't move the grain onto another letter; don't put the wordmark on a photo.
- Keep it swappable: the three files above are the only places the logo lives.

**Final logo (open).** Brief for whoever draws it: keep the idea of a single grain or pinch of colour, keep it lowercase and calm, make it work as a 16 px favicon and a one-colour stamp, and avoid anything that reads as a hand, fingers or a crab claw. Nath picks from three directions.

## 4. Colour

One accent, used sparingly. Most of the screen is paper and ink.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` paper | `#FFFDF7` | `#17150F` | Background |
| `--ink` | `#141414` | `#F5F1E6` | Text, the filled primary button in light mode |
| `--ink-2` | `#62656B` | `#A3A6AC` | Secondary text |
| `--ink-3` | `#74777D` | `#8A8D93` | Quiet text (AA contrast on paper) |
| `--line` | `#EEE9DC` | `#29261D` | Dividers |
| `--soft` | `#F7F2E4` | `#211E16` | Quiet surfaces |
| `--acc` saffron | `#FFC21A` | `#FFC21A` | The grain, progress, the filled primary button in dark mode |
| `--acc-soft` | `#FFF1C2` | `#3A2F0A` | Gentle highlight |
| `--due` amber | `#B4500A` | `#FF9A3C` | **Today only**: "goes out today", "Review today" |
| `--bad` red | `#C5283D` | `#FF6B7A` | **Real failures only**: a post that didn't go out, a broken channel |

Rules:

- **One filled button per screen** (Approve, Confirm). Everything else is plain.
- **Amber means today.** Not "warning", not "important".
- **Red means broken.** Dropping a post is ink, not red. Nothing red unless something actually failed.
- No green. Posted and normal states are plain grey; success doesn't need a colour.
- Brands and pages show as two-letter monograms or small dots, never in their own brand colours across the screen. Pinch stays neutral so every client's posts look like themselves.

## 5. Type

- **App:** the system font (`-apple-system`, then Inter, Segoe UI, Roboto), 16 px base, line height 1.5, tabular numbers for times and counts.
- **Wordmark:** Manrope 800, outlined; not used for headings.
- **Website:** same system stack; headings in the same family, heavier, never more than two sizes per section.
- Sentence case everywhere: buttons, headings, menu items. No ALL CAPS labels.

## 6. Voice

Pinch talks like a calm colleague who has checked everything: short, plain, specific, never excited.

**Do**

- Say what happened and what to do next, in that order: "A40 didn't go out: Instagram said the image is too wide. Swap the image, then try again."
- Use numbers and times: "3 posts go out today." "Confirm for 12:00 today."
- Use "you" for the person and "Pinch" for the app. Say "we" only on the website and in legal pages.
- Prefer verbs a person would say out loud: approve, send back, confirm, stop, connect.
- Admit limits plainly: "Facebook stories are manual." "Pinch can't stop a post that's already live."

**Don't**

- No hype: never "seamless", "supercharge", "revolutionary", "AI-powered", "magic", "effortless", "game-changer".
- No exclamation marks in the app. One at most on the website, and only if it's earned.
- No blame: not "You forgot to confirm"; say "A40 is waiting for your confirm; its time has passed."
- No jargon in the app: not "job", "provider", "integration", "webhook", "token". Say "channel", "page", "login", "Pinch's own engine" (only where the person picks it).
- No emoji in the app's own words. Posts can have whatever emoji their brand uses.

## 7. Words we use

| Say | Not | Notes |
| --- | --- | --- |
| **yes** / **approve** | accept, OK, sign off | "Your yes" is the brand idea; "Approve" is the button |
| **confirm** | publish, schedule, go live | The day-of second yes. "Confirm for 12:00 today" |
| **send back** | reject, decline, revise | With a note for the maker |
| **drop** | delete, reject | Removes the post from the plan; ink, not red |
| **later** | snooze, skip | Out of the way for now |
| **stop** / "Stop, don't post" | cancel, unschedule | Takes a confirmed post back before it goes out |
| **page** | brand, account, client | What a person manages: "Andar", "Nest Workspaces" |
| **channel** | integration, profile, provider | One network for one page: "Andar on Instagram" |
| **post** | content, asset, item | The thing being approved |
| **maker** | creator, contributor | Anyone (person or agent) who prepares posts |
| **approver** | admin, owner, reviewer | The person who gives the yeses |
| **goes out** | publishes, deploys | "Goes out at 19:00" |
| **on hold** | paused, blocked | |

## 8. Interface rules that are part of the brand

- **Never put anything on top of the post itself.** Labels, badges and swipe feedback go in the frame around it (the tray behind the card, a 3 px ring on its edge), never over the image or caption. The post must look exactly as it will on the network.
- **One thing at a time.** Review shows one post per screen. The inbox shows only what needs the person, then one quiet line each for the rest.
- **Exceptions, not reassurance.** Show a line only when something needs a look. No "all good" chips.
- **Undo, not "Are you sure?".** Decisions apply at once and can be undone for 10 seconds. Confirmation dialogs only for things that can't be undone.
- **Swipe right approves; swipe left sends back** (with a note), so a slip never drops a post.

## 9. Imagery (website and social)

- Show the product: real screens of Pinch with demo pages, never real client posts or names (no Andar or Nest on the public site).
- Photos, when used: real workplaces and phones in hands, natural light, no stock-photo handshakes, no robots or glowing brains for "AI".
- No faces of Nath or Ac in Andar material (project rule), and no client's people without their written OK.
- Screenshots on paper (`#FFFDF7`) with a thin `--line` border; no device mock-ups with heavy shadows.

## 10. Checklist before anything ships

- [ ] Could this sentence be shorter? Does it say what to do next?
- [ ] Only one filled button on the screen?
- [ ] Amber only for today, red only for broken?
- [ ] Words from the table in section 7?
- [ ] Nothing drawn over the post?
- [ ] No hype words, no exclamation marks in the app?
