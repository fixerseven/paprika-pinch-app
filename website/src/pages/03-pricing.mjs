// Pricing. Prices confirmed by Nath on 2026-12-14 (docs/open-source-plan.md is the record).
const plans = [
  { name: "Solo", price: "$29", per: "/mo", channels: "Up to 3 channels", brands: "1 brand, 2 people", on: false },
  { name: "Studio", price: "$59", per: "/mo", channels: "Up to 8 channels", brands: "3 brands, 5 people", on: true },
  { name: "Agency", price: "$99", per: "/mo", channels: "Up to 15 channels", brands: "Unlimited brands and people", on: false },
];

const qa = [
  ["What counts as a channel?", "One connected account on one network, like a page's Instagram or its Facebook Page. A page posting to both uses two channels."],
  ["What if I need more channels?", "Add channels to any plan for $6 a month each, or move up a plan."],
  ["Do AI connections cost extra?", "No. AI chats connected over MCP are included on every plan, and so are unlimited posts."],
  ["Can I try it first?", "Yes. Every plan has a 14-day trial with no card. Paying yearly gets you two months free."],
  ["Which currency?", "US dollars, charged through our payment partner, which handles sales tax and VAT."],
];

const html = (c) => `
<section class="page-hero">
  <div class="wrap" data-enter>
    <div>
      <h1>Pay for the channels you publish to<span class="grain" aria-hidden="true"></span></h1>
      <p class="lede">Unlimited posts and AI chats on every plan. Extra channels are $6 a month each. 14 days free, no card.</p>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="cards">
${plans.map((p) => `      <div class="card${p.on ? " on" : ""}">
        <h3>${p.name}</h3>
        <p class="price">${p.price}<small>${p.per}</small></p>
        <p>${p.channels}. ${p.brands}.</p>
        <div class="actions" style="margin-top:24px"><a class="btn ${p.on ? "btn-pri" : "btn-sec"}" href="${c.earlyAccess}">Get early access</a></div>
      </div>`).join("\n")}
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

Pay for the channels you publish to. Unlimited posts and AI chats on every plan. Extra channels are $6 a month each. 14 days free, no card. [Get early access](${c.earlyAccess}).

## Plans

${plans.map((p) => `- **${p.name}: ${p.price} a month.** ${p.channels}. ${p.brands}.`).join("\n")}
- **Extra channel: $6 a month** on any plan.

## Questions

${qa.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}
`;

export default {
  order: 3,
  path: "/pricing",
  title: "Pricing · Pinch",
  llmsTitle: "Pricing",
  description:
    "Pinch plans: Solo $29, Studio $59, Agency $99 a month, by connected channels. Extra channels $6. 14-day free trial, no card.",
  llms: "plans and prices (Solo $29, Studio $59, Agency $99, extra channel $6), trial, what counts as a channel",
  html,
  md,
};
