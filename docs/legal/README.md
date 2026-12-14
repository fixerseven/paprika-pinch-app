# Legal pages (drafts)

Drafts for roadmap item C5. Meta App Review needs a privacy policy, terms and a data-deletion page at public URLs before a client-facing Meta app can go live, and the website (#11) links to them.

**Status: drafts, not published, not legal advice.** Nath approves the wording, and a Philippine lawyer should read them before they go live (Data Privacy Act of 2012, RA 10173, and the NPC's rules; GDPR only matters once EU clients sign up). Nothing here is on any site yet.

| File | Goes to | Needed for |
| --- | --- | --- |
| [privacy.md](privacy.md) | `/privacy` on the website | Meta App Review, Polar, the website footer |
| [terms.md](terms.md) | `/terms` | Polar checkout, Cloud sign-up |
| [data-deletion.md](data-deletion.md) | `/data-deletion` | Meta App Review ("Data deletion instructions URL") |

Placeholders to fill before publishing, all in `[square brackets]`:

- `[Operator]`: the legal name that runs Pinch Cloud and receives payouts (Nath as a sole proprietor, or Paprika's registered business). Also used for the NPC registration if required.
- `[Address]`: a business address in the Philippines.
- `[Effective date]`.
- Contact: `hello@pinchhq.com` once the domain and inbox exist (C3, C11). A data protection officer address (`privacy@`) can be an alias of the same inbox.

What the drafts assume, so they stay true:

- Pinch Cloud is the paid hosted version. Self-hosted Community copies are run by whoever installs them; the operator never sees that data.
- Nothing is posted without a human yes in Pinch, twice. The terms lean on this, so it must stay true in the product.
- Payments go through a merchant of record (Polar, Paddle fallback), so card details never reach Pinch.
- Website analytics are cookie-free (Cloudflare Web Analytics). The app sets only a sign-in cookie.
- Page logins from Meta are stored encrypted and deleted when a page is disconnected or the workspace is closed.

If any of these changes (for example a tracking pixel, a new processor, AI features that send captions to a model), update the privacy policy first.
