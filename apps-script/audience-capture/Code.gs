function handleArchetypePost(e) {
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName("Sheet1");

  const data = JSON.parse(e.postData.contents);

  const email = data.email || "";
  const primary = data.primary || "";
  const secondary = data.secondary || "";
  const source = data.source || "Website";
  const date = new Date();

  // Save to Google Sheet
  sheet.appendRow([
    email,
    primary,
    secondary,
    source,
    date
  ]);

  // Build result wording
  let resultText = primary;

  if (secondary) {
    resultText = `${primary} with a strong ${secondary} influence`;
  }

  // Send result email
  if (email) {
   const insights = {
  Dreamer:
    "You may naturally imagine possibilities and see what could be different. What idea, medium, or experience has been attracting your curiosity?",
  Observer:
    "You may naturally notice details and reflect on what is happening. What are you noticing that could reveal a different direction?",
  Alchemist:
    "You may naturally explore change through experimentation. What could you combine, reshape, or try differently?",
  Visionary:
    "You may naturally connect possibilities with purpose and direction. What would you like to develop, and why does it matter?"
};

const safePrimary = insights[primary] ? primary : "";
const safeSecondary = insights[secondary] ? secondary : "";

const patternLabel = safePrimary
  ? safePrimary + (
      safeSecondary && safeSecondary !== safePrimary
        ? ` with a strong ${safeSecondary} influence`
        : ""
    )
  : "A starting point for exploration";

const insight = insights[safePrimary] ||
  "Explore what matters to you through imagination, observation, experimentation, and direction.";

const challengeLink =
  "https://creativeintelligence.world/personal-challenge.html" +
  "?primary=" + encodeURIComponent(safePrimary) +
  "&secondary=" + encodeURIComponent(safeSecondary);

MailApp.sendEmail({
  to: email,
  name: "Creative Intelligence World",
  subject: "Your Creative Intelligence Perspective",
  body:
    `Your Creative Intelligence perspective: ${patternLabel}\n\n` +
    `${insight}\n\n` +
    "This is a starting perspective, not a fixed identity. " +
    "You can move between all four creative modes.\n\n" +
    "What would you like to change or explore?\n\n" +
    "Your Creative Intelligence Coach helps you examine possibilities, " +
    "explore different perspectives, and design an experiment you choose.\n\n" +
    `Explore My Next Possibility: ${challengeLink}`,
  htmlBody: `
    <div style="font-family:Arial,sans-serif;max-width:620px;
                margin:auto;color:#173f3e;line-height:1.6">
      <h2 style="font-family:Georgia,serif">
        Your Creative Intelligence Perspective
      </h2>

      <h3>${patternLabel}</h3>
      <p>${insight}</p>

      <p>
        This is a starting perspective, not a fixed identity.
        You can move between the Dreamer, Observer, Alchemist,
        and Visionary as you explore.
      </p>

      <hr style="border:0;border-top:1px solid #ddd;margin:28px 0">

      <h3 style="font-family:Georgia,serif">
        What would you like to change or explore?
      </h3>

      <p>
        Bring a question, challenge, or possibility that matters to you.
        Your Creative Intelligence Coach helps you explore different
        perspectives and design an experiment you choose.
      </p>

      <p style="margin-top:28px">
        <a href="${challengeLink}"
           style="display:inline-block;background:#157f7a;
                  color:white;text-decoration:none;padding:14px 22px;
                  border-radius:30px;font-weight:bold">
          Explore My Next Possibility
        </a>
      </p>

      <p style="margin-top:32px;font-size:14px;color:#687574">
        Imagine. Explore. Experiment. Reflect. Learn.
      </p>
    </div>
  `
});
  }

  return ContentService
    .createTextOutput(JSON.stringify({
      success: true
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function testEmail() {
  MailApp.sendEmail(
    "intinno@icloud.com",
    "Creative Intelligence Email Test",
    "If you received this, email sending is authorized."
  );
}
