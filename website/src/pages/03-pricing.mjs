// Pricing. PLACEHOLDER: the model (per connected channel) follows the "Plan Pinch for clients" thread;
// no prices are printed until that plan settles.
const qa = [
  ["What counts as a channel?", "One connected account on one network, like a page's Instagram or its Facebook Page. A page posting to both uses two channels."],
  ["Do people or AI connections cost extra?", "No. Approvers, makers and AI chats connected over MCP are included. You pay for the channels you publish to, not for who helps."],
  ["Can I try it before paying?", "Yes. Teams in early access use Pinch free while we set them up and set prices together."],
];

const html = (c) => `
<section class="page-hero">
  <div class="wrap" data-enter>
    <div>
      <h1>Pay for the channels you publish to<span class="grain" aria-hidden="true"></span></h1>
      <p class="lede">Everyone who drafts, reviews or approves is included, AI chats too. Pinch is in early access, so prices are still being set with our first teams.</p>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="cards">
      <div class="card on">
        <h3>Early access</h3>
        <p class="price">Free</p>
        <p>For the teams and agencies we're onboarding now. We set up your pages with you and agree prices before any bill.</p>
        <div class="actions" style="margin-top:24px"><a class="btn btn-pri" href="${c.earlyAccess}">Get early access</a></div>
      </div>
      <div class="card">
        <h3>Per channel</h3>
        <p class="price">Soon</p>
        <p>One price per connected channel each month. Unlimited posts, approvers, makers and AI connections.</p>
      </div>
      <div class="card">
        <h3>Agencies</h3>
        <p class="price">Talk to us</p>
        <p>Many client pages on one bill, with each client kept separate and able to approve their own posts.</p>
      </div>
    </div>
  </div>
</section>

<section>
  <div class="wrap faq">
    <div class="head"><h2>Pricing questions</h2></div>
    <div>
${qa.map(([q, a]) => `      <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
    </div>
  </div>
</section>
`;

const md = (c) => `
# Pinch pricing

Pay for the channels you publish to. Everyone who drafts, reviews or approves is included, AI chats too. Pinch is in early access, so prices are still being set with the first teams.

## Plans

- **Early access: free.** For the teams and agencies being onboarded now. Pages are set up together and prices agreed before any bill. [Get early access](${c.earlyAccess}).
- **Per channel: price coming soon.** One price per connected channel each month. Unlimited posts, approvers, makers and AI connections.
- **Agencies: talk to us.** Many client pages on one bill, each client kept separate and able to approve their own posts.

## Questions

${qa.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}
`;

export default {
  order: 3,
  path: "/pricing",
  title: "Pricing · Pinch",
  llmsTitle: "Pricing",
  description:
    "Pinch is priced per connected channel, with every approver, maker and AI connection included. Free during early access.",
  llms: "pricing model (per connected channel, early access free), what counts as a channel",
  html,
  md,
};
