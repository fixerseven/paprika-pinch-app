// Home. Copy lives here twice on purpose: `html` for people, `md` for agents. Keep them saying the same thing.
const faq = [
  [
    "Can my AI post without me?",
    "No. An AI connected to Pinch can draft posts, send them in, read the calendar and see what you sent back. Only a person can approve, and every approved post still needs your confirm on the day it goes out.",
  ],
  [
    "What does \"two yeses\" mean?",
    "You approve the content once, in Review. Then, on the day the post goes out, you confirm it with one more tap. Both yeses have to be on the same version, and Pinch checks both again right before it publishes.",
  ],
  [
    "What happens if someone edits a post after I approve it?",
    "It comes back to you. An approval counts only for the exact version you saw, so a changed caption or a new image goes back into Review.",
  ],
  [
    "Who sends posts into Pinch?",
    "Anyone you let in as a maker: your team, your agency, a freelancer, or an AI chat connected over MCP. Makers can send and revise posts. They can't approve anything.",
  ],
  [
    "Can I run many pages or clients?",
    "Yes. Each page has its own channels, posting times and rules. Posts can't cross from one page to another, and your inbox groups everything by page.",
  ],
  [
    "Which networks does Pinch publish to?",
    "Instagram and Facebook first, with more networks coming through publishing partners. Tell us which ones you need when you ask for early access.",
  ],
];

const html = (c) => `
<section class="hero">
  <div class="wrap">
    <div data-enter>
      <div>
        <h1>The approval desk for social posts<span class="grain" aria-hidden="true"></span></h1>
        <p class="lede">Your team, your agency or your AI drafts the posts. You see each one, approve it with a swipe, and confirm it on the day. Nothing goes out without both.</p>
        <div class="actions">
          <a class="btn btn-pri" href="${c.earlyAccess}">Get early access</a>
          <a class="btn btn-sec" href="/agents">Connect your AI</a>
        </div>
        <p class="fact">Works inside <span class="chips"><span class="chip">Claude</span><span class="chip">ChatGPT</span></span> over MCP</p>
      </div>
    </div>
    <div data-enter>
      <div class="phone" role="img" aria-label="Pinch on a phone: a Kape Club post for today at 9:00 with Send back and Approve buttons">
        <div class="screen" aria-hidden="true">
          <div class="bar">✕<div class="progress"><i class="on"></i><i class="on"></i><i class="on"></i><i></i><i></i><i></i><i></i></div>···</div>
          <div class="post-head">
            <div class="mono" style="background:#5b4636">KC</div>
            <div><b>Kape Club</b><span>Today, 09:00 · Instagram, Facebook</span></div>
            <span class="of">4 of 7</span>
          </div>
          <div class="post-img"><div class="word">Oat latte<small>back from Monday</small></div><div class="cup"></div></div>
          <p class="caption">The oat latte is back. Same beans, same barista, now with a little more foam. <span>more</span></p>
          <div class="decide"><span class="btn btn-sec">Send back</span><span class="btn btn-pri">Approve</span></div>
        </div>
      </div>
    </div>
  </div>
</section>

<section id="how">
  <div class="wrap">
    <div class="head">
      <h2>From draft to posted, with you at the two moments that count</h2>
      <p class="lede">Pinch keeps the busywork with your makers and gives you one clear decision at a time.</p>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="n">01</span>
        <h3>Posts come in</h3>
        <p>Makers send drafts with the caption, images, time and channels. A new version of a post replaces the old one and goes back to you.</p>
        <div class="frag" aria-hidden="true">
          <div class="row"><span class="t">Tue</span><span class="x">Kape Club · Oat latte</span><span class="s">from Ana</span></div>
          <div class="row"><span class="t">Wed</span><span class="x">Pamana Home · Rattan sale</span><span class="s">from Claude</span></div>
          <div class="row"><span class="t">Thu</span><span class="x">Daloy Swim · Kids' class</span><span class="s">from agency</span></div>
        </div>
      </li>
      <li class="step">
        <span class="n">02</span>
        <h3>You approve once</h3>
        <p>One post per screen. Swipe right to approve. Swipe left to send it back with a note about what to change.</p>
        <div class="frag swipe" aria-hidden="true"><span>← Send back</span><span class="yes">Approve →</span></div>
      </li>
      <li class="step">
        <span class="n">03</span>
        <h3>You confirm on the day</h3>
        <p>On the morning a post goes out, one more tap. Then Pinch publishes it to every channel and tells you when it's live.</p>
        <div class="frag" aria-hidden="true">
          <div class="row"><span class="t">09:00</span><span class="x">Kape Club</span><span class="s due">Confirm</span></div>
          <div class="row"><span class="t">12:00</span><span class="x">Pamana Home</span><span class="s ok">Posted</span></div>
        </div>
      </li>
    </ol>
  </div>
</section>

<section class="statement">
  <div class="wrap">
    <p class="big">Two yeses. Same version<span class="grain" aria-hidden="true"></span></p>
    <div class="cols">
      <div><h3>Your yes is specific</h3><p>An approval covers the exact caption and images you saw. Change a word and it comes back to you.</p></div>
      <div><h3>Checked at the last second</h3><p>Pinch checks both yeses again right before it publishes, so nothing slips through on a stale approval.</p></div>
      <div><h3>No approve-all button</h3><p>Every post gets its own look. Pinch makes that fast instead of making it optional.</p></div>
    </div>
  </div>
</section>

<section>
  <div class="wrap split">
    <div class="head">
      <h2>Drive it from the AI chat you already use</h2>
      <p class="lede">Add Pinch to Claude or ChatGPT with one URL. Your AI can plan the week, draft the posts and send them in for your review.</p>
      <ul class="ticks">
        <li><b>Draft and send.</b> Posts land in your Review pile, never on a live feed.</li>
        <li><b>Check the calendar.</b> Ask what's going out, what's empty, what you sent back.</li>
        <li><b>Revise from your notes.</b> Your send-back note goes straight to whoever drafted it.</li>
      </ul>
      <div class="actions"><a class="btn btn-sec" href="/agents">See how to connect</a></div>
    </div>
    <div class="chat" role="img" aria-label="A chat where the AI drafts three Kape Club posts and sends them to Pinch for review">
      <div class="msg me" aria-hidden="true">Draft three posts for Kape Club next week and send them to Pinch.</div>
      <div class="msg ai" aria-hidden="true">
        <span class="tool"><i></i>pinch · submit_post ×3</span>
        <div>Sent three posts to Kape Club's review pile:</div>
        <ul><li>Tue 09:00 · Oat latte is back</li><li>Thu 12:00 · Meet the roaster</li><li>Sat 09:00 · Weekend pastry box</li></ul>
        <div class="note">They'll wait for your yes in Pinch.</div>
      </div>
    </div>
  </div>
</section>

<section>
  <div class="wrap split">
    <div class="pages" role="img" aria-label="Pinch inbox listing five pages and what each one needs">
      <div class="pg" aria-hidden="true"><div class="mono" style="background:#5b4636">KC</div><div><b>Kape Club</b><span>6 posts to review</span></div><span class="s due">1 to confirm today</span></div>
      <div class="pg" aria-hidden="true"><div class="mono" style="background:#9a6a12">PH</div><div><b>Pamana Home</b><span>3 posts to review</span></div><span class="s">Next: Wed 12:00</span></div>
      <div class="pg" aria-hidden="true"><div class="mono" style="background:#17657a">DS</div><div><b>Daloy Swim</b><span>Nothing waiting</span></div><span class="s">Next: Thu 17:00</span></div>
      <div class="pg" aria-hidden="true"><div class="mono" style="background:#2c6e4f">HW</div><div><b>Hilom Wellness</b><span>2 sent back</span></div><span class="s">With Ana</span></div>
      <div class="pg" aria-hidden="true"><div class="mono" style="background:#b5532a">NW</div><div><b>Nest Workspaces</b><span>7 posts to review</span></div><span class="s">Next: Fri 08:00</span></div>
    </div>
    <div class="head">
      <h2>Three pages or thirty, never mixed up</h2>
      <p class="lede">Each page keeps its own channels, posting times and house rules. A post can't land on another page's account, and your inbox sorts everything by page.</p>
      <ul class="ticks">
        <li><b>One inbox</b> for every page you approve.</li>
        <li><b>Page rules</b> on screen while you review, like "no faces" or "prices in pesos".</li>
        <li><b>One calendar</b> that shows empty slots before they become missed days.</li>
      </ul>
    </div>
  </div>
</section>

<section>
  <div class="wrap faq">
    <div class="head"><h2>Questions people ask first</h2></div>
    <div>
${faq.map(([q, a]) => `      <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
    </div>
  </div>
</section>

<section class="close">
  <div class="wrap">
    <h2>Put your first page in Pinch</h2>
    <p class="lede">We're onboarding a small group of teams and agencies by hand. Tell us about your pages and we'll set you up.</p>
    <div class="actions"><a class="btn btn-pri" href="${c.earlyAccess}">Get early access</a></div>
  </div>
</section>
`;

const md = (c) => `
# Pinch: the approval desk for social posts

${c.site.summary}

[Get early access](${c.earlyAccess}) · [Connect your AI](${c.site.url}/agents.md)

## How it works

1. **Posts come in.** Makers (your team, your agency, a freelancer or an AI chat) send drafts with the caption, images, time and channels. A new version of a post replaces the old one and goes back to you.
2. **You approve once.** One post per screen. Swipe right to approve, or swipe left to send it back with a note about what to change.
3. **You confirm on the day.** On the morning a post goes out, one more tap. Then Pinch publishes it to every channel and tells you when it's live.

## Two yeses, same version

- **Your yes is specific.** An approval covers the exact caption and images you saw. Change a word and it comes back to you.
- **Checked at the last second.** Pinch checks both yeses again right before it publishes.
- **No approve-all button.** Every post gets its own look; Pinch makes that fast.

## Drive it from the AI chat you already use

Add Pinch to Claude or ChatGPT with one URL ({{MCP_URL}}). Your AI can plan the week, draft posts and send them in for review.

- **Draft and send.** Posts land in your Review pile, never on a live feed.
- **Check the calendar.** Ask what's going out, what's empty, what you sent back.
- **Revise from your notes.** Your send-back note goes to whoever drafted the post.

Details: [Connect to Pinch over MCP](${c.site.url}/agents.md).

## Three pages or thirty, never mixed up

Each page keeps its own channels, posting times and house rules. A post can't land on another page's account, and the inbox sorts everything by page.

- One inbox for every page you approve.
- Page rules on screen while you review.
- One calendar that shows empty slots before they become missed days.

## Questions

${faq.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}

## Get started

Pinch is in early access. We're onboarding a small group of teams and agencies by hand: [ask for early access](${c.earlyAccess}).
`;

export default {
  order: 1,
  path: "/",
  title: "Pinch · The approval desk for social posts",
  llmsTitle: "Home",
  description:
    "Pinch is approval-first social publishing. Your team, agency or AI drafts the posts; you approve each one and confirm it on the day. Works in Claude and ChatGPT over MCP.",
  llms: "what Pinch is, how the two yeses work, AI drafting over MCP, many pages, FAQ",
  html,
  md,
  jsonld: () => [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ],
};
