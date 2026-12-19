const SELF_COACHING_SHEET_ID = "1uUn7UGPGOwAoYng7osSKZWHaALkSku84agmYWNS_Dx8";
const SELF_COACHING_ORIGIN = "https://creativeintelligence.world";

function doPost(e) {
  let data;
  try {
    data = e.parameter && e.parameter.payload
      ? JSON.parse(e.parameter.payload)
      : JSON.parse(e.postData.contents);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: "Please submit the quiz form again."
    })).setMimeType(ContentService.MimeType.JSON);
  }

  if (data && data.source === "Reading Resource") {
    let response;
    try {
      response = processReadingSubmission(data);
    } catch (error) {
      console.error("Reading submission failed: " + error.message);
      response = {success: false, message: "We could not record your request. Please try again."};
    }
    return readingResponse(data.requestId, response);
  }

  if (data.source !== "Self-Coaching Quiz") {
    return handleArchetypePost(e);
  }

  let response;
  try {
    response = processSelfCoachingSubmission(data);
  } catch (error) {
    console.error("Self-coaching submission failed: " + error.message);
    response = {
      success: false,
      message: "We could not send your results. Please try again or contact us."
    };
  }
  return selfCoachingResponse(data.requestId, response);
}

function selfCoachingResponse(requestId, response) {
  const message = {
    type: "ci-self-coaching-result",
    requestId: /^[a-zA-Z0-9-]{20,64}$/.test(String(requestId || "")) ? requestId : "",
    success: response.success === true,
    message: response.message
  };
  const json = JSON.stringify(message).replace(/</g, "\\u003c");
  // Only a submission acknowledgement is embedded. Personal results go by email.
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><body><p>Your request has been processed. Return to the quiz to see its status.</p>' +
    '<script>window.top.postMessage(' + json + ', "' + SELF_COACHING_ORIGIN + '");</script></body></html>'
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function processSelfCoachingSubmission(data) {
  const email = String(data.email || "").trim().toLowerCase();
  const requestId = String(data.requestId || "");
  const age = Date.now() - Number(data.startedAt);
  const answers = data.answers;
  if (data.website || !Number.isFinite(age) || age < 2500 || age > 7200000) {
    return {success: false, message: "Please wait a moment and try again. If this page has been open for a while, retake the quiz."};
  }
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || email.length > 254 ||
      !/^[a-zA-Z0-9-]{20,64}$/.test(requestId)) {
    return {success: false, message: "Please enter a valid email address and submit again."};
  }
  if (!Array.isArray(answers) || answers.length !== 9 ||
      answers.some(value => !Number.isInteger(value) || value < 0 || value > 3) ||
      typeof data.marketingConsent !== "boolean") {
    return {success: false, message: "Please complete all nine quiz questions again."};
  }
  const scores = [0, 1, 2].map(index =>
    answers.slice(index * 3, index * 3 + 3).reduce((total, value) => total + value, 0));
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {success: false, message: "We are processing another request. Please try again in a moment."};
  }
  try {
    const sheet = SpreadsheetApp.openById(SELF_COACHING_SHEET_ID).getSheetByName("Sheet1");
    const headers = ["Self-awareness", "Self-trust", "Self-direction", "Future insights consent",
      "Consent date", "Request ID", "Email status", "Last email attempt"];
    const currentHeaders = sheet.getRange(1, 6, 1, headers.length).getValues()[0];
    if (currentHeaders.some((value, index) => value && value !== headers[index])) {
      throw new Error("Audience sheet columns F:M have unexpected headers.");
    }
    if (currentHeaders.some((value, index) => value !== headers[index])) {
      sheet.getRange(1, 6, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 6, 1, headers.length).setFontWeight("bold").setWrap(true);
    }
    let row = 0;
    if (sheet.getLastRow() > 1) {
      const match = sheet.getRange(2, 11, sheet.getLastRow() - 1, 1)
        .createTextFinder(requestId).matchEntireCell(true).findNext();
      row = match ? match.getRow() : 0;
    }
    if (row) {
      const saved = sheet.getRange(row, 1, 1, 13).getValues()[0];
      const savedEmail = String(saved[0]).replace(/^'/, "");
      if (savedEmail !== email || scores.some((score, index) => score !== saved[index + 5]) ||
          saved[8] !== data.marketingConsent) {
        return {success: false, message: "Please reload the quiz and submit your results again."};
      }
      if (saved[11] === "Sent") {
        return {success: true, message: "Your personalized results have been emailed. Please check your inbox and spam folder."};
      }
      if (saved[11] === "Sending") {
        return {success: false, message: "Your request is recorded and may already have been sent. Please check your inbox or contact us before sending again."};
      }
    }
    const cache = CacheService.getScriptCache();
    const emailHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email)
      .map(value => ("0" + ((value + 256) % 256).toString(16)).slice(-2)).join("");
    const key = "self-coaching-email-" + emailHash;
    const recentRequest = cache.get(key);
    if (!row && recentRequest && recentRequest !== requestId) {
      return {success: false, message: "Results were recently requested for this email. Please check your inbox or try again in 10 minutes."};
    }
    const now = new Date();
    if (!row) {
      // The first five columns retain the archetype handler's existing schema.
      const safeEmail = /^[=+\-@]/.test(email) ? "'" + email : email;
      sheet.appendRow([safeEmail, "", "", "Self-Coaching Quiz", now,
        scores[0], scores[1], scores[2], data.marketingConsent,
        data.marketingConsent ? now : "", requestId, "Sending", now]);
      row = sheet.getLastRow();
    } else {
      sheet.getRange(row, 12, 1, 2).setValues([["Sending", now]]);
    }
    cache.put(key, requestId, 600);
    SpreadsheetApp.flush();
    try {
      const report = buildSelfCoachingReport(scores);
      MailApp.sendEmail({
        to: email,
        name: "Creative Intelligence World",
        subject: "Your Self-Coaching Quiz Results",
        body: report.body,
        htmlBody: report.htmlBody
      });
    } catch (error) {
      sheet.getRange(row, 12).setValue("Failed");
      console.error("Self-coaching email failed: " + error.message);
      return {success: false, message: "Your results are recorded, but the email could not be sent. Please try again."};
    }
    sheet.getRange(row, 12).setValue("Sent");
    return {success: true, message: "Your personalized results have been emailed. Please check your inbox and spam folder."};
  } finally {
    lock.releaseLock();
  }
}

function buildSelfCoachingReport(scores) {
  const dimensions = ["Self-awareness", "Self-trust", "Self-direction"];
  const wording = [
    [
      "Your answers suggest that noticing feelings, needs and assumptions could use more attention. Pause and ask what you are feeling before deciding what to do.",
      "You are developing the habit of observing yourself. Look for situations where you notice your feelings clearly and situations where assumptions take over.",
      "You often notice your feelings and assumptions. Use that awareness to explore an interpretation you might otherwise overlook."
    ],
    [
      "Your answers suggest that reassurance from others may carry considerable weight. Try a small, reversible decision and write down your own reasoning first.",
      "You sometimes trust your judgment and sometimes look outward for reassurance. Notice what helps you make a decision that feels considered and your own.",
      "You often rely on your judgment. Continue testing it against experience and stay open to evidence that invites a different view."
    ],
    [
      "Turning an insight into action may be a useful place to begin. Choose one step small enough to take today.",
      "You are building a connection between reflection and action. Make your next step specific and give yourself a time to review what happened.",
      "You often turn insight into meaningful action. Keep asking what your experience is teaching you and how it could shape your next step."
    ]
  ];
  const exercises = [
    "Choose one situation that is on your mind. Write three short lines: What happened? What am I feeling? What am I assuming? Then name one other possible interpretation and one small action it suggests.",
    "Choose a small, reversible decision. Write your preferred choice and one reason for it before asking for advice. Take the step, then return tomorrow to note what you learned.",
    "Name one change you want to make. Choose a step you can complete in 10 minutes today. Write what you expect to happen, then review the result tomorrow and choose your next step."
  ];
  const focus = scores.indexOf(Math.min.apply(null, scores));
  const sections = dimensions.map((name, index) => {
    const band = scores[index] <= 3 ? 0 : scores[index] <= 6 ? 1 : 2;
    return {name: name, score: scores[index], text: wording[index][band]};
  });
  const intro = "Your answers offer a snapshot of how you support yourself today. Each capacity can develop through practice.";
  const note = "This is a reflective exercise, not a validated psychological assessment or a fixed label.";
  const link = "https://creativeintelligence.world/pricing.html#individual";
  const body = "YOUR SELF-COACHING PROFILE\n\n" + intro + "\n\n" +
    sections.map(section => section.name + ": " + section.score + " of 9\n" + section.text).join("\n\n") +
    "\n\nYOUR PRACTICAL EXERCISE\n" + dimensions[focus] + "\n" + exercises[focus] +
    "\n\n" + note + "\n\nExplore your next step: " + link +
    "\n\nCreative Intelligence World\nhttps://creativeintelligence.world";
  const htmlBody = '<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#183b3d;line-height:1.6">' +
    '<h1 style="font-family:Georgia,serif">Your self-coaching profile</h1><p>' + intro + '</p>' +
    sections.map(section => '<h2 style="font-family:Georgia,serif">' + section.name +
      '</h2><p><strong>' + section.score + ' of 9</strong></p><p>' + section.text + '</p>').join("") +
    '<h2 style="font-family:Georgia,serif">Your practical exercise</h2><h3>' + dimensions[focus] +
    '</h3><p>' + exercises[focus] + '</p><p style="font-size:14px">' + note + '</p>' +
    '<p><a href="' + link + '" style="color:#157f7a">Explore your next step</a></p>' +
    '<p>Creative Intelligence World<br><a href="https://creativeintelligence.world">creativeintelligence.world</a></p></div>';
  return {body: body, htmlBody: htmlBody};
}

function readingResponse(requestId, response) {
  const message = {
    type: "ci-reading-result",
    requestId: /^[a-zA-Z0-9-]{20,64}$/.test(String(requestId || "")) ? requestId : "",
    success: response.success === true,
    message: response.message
  };
  const json = JSON.stringify(message).replace(/</g, "\\u003c");
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><body><p>Return to the reading page.</p>' +
    '<script>window.top.postMessage(' + json + ', "' + SELF_COACHING_ORIGIN + '");</script></body></html>'
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function processReadingSubmission(data) {
  const sources = {coaching: "Reading — The Art of Coaching", intuition: "Reading — The Intuition Barrier"};
  if (!Object.prototype.hasOwnProperty.call(sources, data.book)) {
    return {success: false, message: "Please choose a reading again."};
  }
  const email = String(data.email || "").trim().toLowerCase();
  const requestId = String(data.requestId || "");
  const age = Date.now() - Number(data.startedAt);
  if (data.website || !Number.isFinite(age) || age < 2500 || age > 7200000) {
    return {success: false, message: "Please wait a moment and try again, or reload the page."};
  }
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || email.length > 254 ||
      !/^[a-zA-Z0-9-]{20,64}$/.test(requestId) || typeof data.marketingConsent !== "boolean") {
    return {success: false, message: "Please enter a valid email address and submit again."};
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {success: false, message: "Please try again in a moment."};
  }
  try {
    const sheet = SpreadsheetApp.openById(SELF_COACHING_SHEET_ID).getSheetByName("Sheet1");
    const headers = ["Self-awareness", "Self-trust", "Self-direction", "Future insights consent",
      "Consent date", "Request ID", "Email status", "Last email attempt"];
    const currentHeaders = sheet.getRange(1, 6, 1, headers.length).getValues()[0];
    if (currentHeaders.some((value, index) => value && value !== headers[index])) {
      throw new Error("Audience sheet columns F:M have unexpected headers.");
    }
    if (currentHeaders.some((value, index) => value !== headers[index])) {
      sheet.getRange(1, 6, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 6, 1, headers.length).setFontWeight("bold").setWrap(true);
    }
    if (sheet.getLastRow() > 1) {
      const match = sheet.getRange(2, 11, sheet.getLastRow() - 1, 1)
        .createTextFinder(requestId).matchEntireCell(true).findNext();
      if (match) {
        const saved = sheet.getRange(match.getRow(), 1, 1, 13).getValues()[0];
        return String(saved[0]).replace(/^'/, "") === email &&
          saved[3] === sources[data.book] && saved[8] === data.marketingConsent
          ? {success: true, message: "Your reading is ready."}
          : {success: false, message: "Please reload and try again."};
      }
    }
    const cache = CacheService.getScriptCache();
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email + "|" + data.book + "|" + data.marketingConsent)
      .map(value => ("0" + ((value + 256) % 256).toString(16)).slice(-2)).join("");
    const key = "reading-" + hash;
    // A repeat visit with the same preferences can proceed without another row.
    if (cache.get(key)) return {success: true, message: "Your reading is ready."};
    const now = new Date();
    const safeEmail = /^[=+\-@]/.test(email) ? "'" + email : email;
    sheet.appendRow([safeEmail, "", "", sources[data.book], now,
      "", "", "", data.marketingConsent, data.marketingConsent ? now : "",
      requestId, "Not requested", ""]);
    SpreadsheetApp.flush();
    cache.put(key, requestId, 600);
    return {success: true, message: "Your reading is ready."};
  } finally {
    lock.releaseLock();
  }
}
