/* ==========================================================
   EDIT ME: every setting you might change lives here.
   No build step. Save the file and reload the page.
   ========================================================== */
window.SITE_CONFIG = {
  // Name shown in the header, tab title, and emails. Placeholder until the brand is picked.
  SITE_NAME: "Offer Room Check",

  // Help-request form (the only place anyone types an email).
  // Option A (recommended): post straight into a Google Form so people never leave the page.
  //   1. Create a Google Form in your anonymous Google account with these short-answer questions:
  //      Email, Offer summary, Decision deadline, Anything else
  //   2. Get the "formResponse" URL and the entry IDs (README, "Wire the form").
  //   3. Paste them below. Leave FORM_ACTION_URL empty to turn the embedded form off.
  FORM_ACTION_URL: "https://docs.google.com/forms/d/e/1FAIpQLSfc5si9xCgt0-I-jTmFjKJf3CQCyUAYSn0df5sdQcjkMTnSJg/formResponse", // e.g. "https://docs.google.com/forms/d/e/XXXXXXXX/formResponse"
  FORM_FIELDS: {
    email: "entry.1330911960",
    summary: "entry.199649692",
    deadline: "entry.1679038280",
    notes: "entry.808993128"
  },
  // Option B: a plain link to any form (Google Form, Tally, etc.). Used when FORM_ACTION_URL is empty.
  REQUEST_FORM_URL: "https://docs.google.com/forms/d/e/1FAIpQLSfc5si9xCgt0-I-jTmFjKJf3CQCyUAYSn0df5sdQcjkMTnSJg/viewform", // e.g. "https://forms.gle/XXXXXXXX"

  // What people are told after they send the form.
  REPLY_TIME: "within 24 hours",

  // Pricing shown on the page.
  FEE_PERCENT: 10,
  FEE_CAP: 1500,

  // Privacy-friendly analytics (optional, both free). Leave empty for none.
  // GoatCounter: create a free site at goatcounter.com, then put "https://YOURCODE.goatcounter.com/count"
  GOATCOUNTER_URL: "",
  // Cloudflare Web Analytics: paste the token from the Cloudflare dashboard.
  CLOUDFLARE_BEACON_TOKEN: ""
};
