const questions = [
  "Do you give yourself the same attention you give others?",
  "Can you recognize when your assumptions are limiting you?",
  "Can you observe your feelings without judging yourself?",
  "Do you trust your intuition when facing uncertainty?",
  "Can you make important decisions without seeking reassurance?",
  "Can you recognize your own strengths without needing others to validate them?",
  "When you feel stuck, can you ask yourself questions that open new perspectives?",
  "Can you turn personal insights into meaningful action?",
  "Do you recognize and appreciate your own progress?"
];
const dimensions = ["Self-awareness", "Self-trust", "Self-direction"];
const exercises = [
  "Choose one situation that is on your mind. Write three short lines: What happened? What am I feeling? What am I assuming? Then name one other possible interpretation and one small action it suggests.",
  "Choose a small, reversible decision. Write your preferred choice and one reason for it before asking for advice. Take the step, then return tomorrow to note what you learned.",
  "Name one change you want to make. Choose a step you can complete in 10 minutes today. Write what you expect to happen, then review the result tomorrow and choose your next step."
];
const element = id => document.getElementById(id);
let step = 0;
const answers = Array(9).fill(null);
let reportStartedAt = 0;
let requestId = "";
let submittedSignature = "";
let pending = false;
let responseTimer;

function show(section) {
  ["intro", "quiz", "results"].forEach(id => {
    element(id).hidden = id !== section;
  });
}

function renderQuestion() {
  show("quiz");
  element("count").textContent = "Question " + (step + 1) + " of 9";
  element("progress").style.width = (step + 1) / 9 * 100 + "%";
  element("question").textContent = questions[step];
  element("options").replaceChildren();
  ["Rarely", "Sometimes", "Often", "Almost always"].forEach((label, index) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.setAttribute("aria-pressed", String(answers[step] === index));
    button.onclick = () => {
      answers[step] = index;
      step++;
      if (step === 9) {
        showResults();
      } else {
        renderQuestion();
      }
    };
    element("options").append(button);
  });
  element("question").focus();
}

function resetReport() {
  clearTimeout(responseTimer);
  pending = false;
  requestId = "";
  submittedSignature = "";
  reportStartedAt = Date.now();
  element("emailReportForm").reset();
  element("emailReportStatus").textContent = "";
  element("sendReport").disabled = false;
  element("sendReport").textContent = "Email my results";
}

function showResults() {
  show("results");
  const scores = dimensions.map((_, index) =>
    answers.slice(index * 3, index * 3 + 3).reduce((total, value) => total + value, 0));
  element("scores").replaceChildren();
  element("tips").replaceChildren();
  dimensions.forEach((name, index) => {
    const paragraph = document.createElement("p");
    const label = document.createElement("strong");
    label.textContent = name;
    paragraph.append(label, " — " + scores[index] + " of 9");
    const track = document.createElement("div");
    track.className = "track";
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.width = scores[index] / 9 * 100 + "%";
    track.append(bar);
    element("scores").append(paragraph, track);
    if (scores[index] === Math.min(...scores)) {
      const heading = document.createElement("h3");
      heading.textContent = name;
      const tip = document.createElement("p");
      tip.textContent = exercises[index];
      element("tips").append(heading, tip);
    }
  });
  resetReport();
  element("resultTitle").focus();
}

element("start").onclick = () => {
  step = 0;
  renderQuestion();
};
element("back").onclick = () => {
  if (step === 0) {
    show("intro");
    element("start").focus();
  } else {
    step--;
    renderQuestion();
  }
};
element("restart").onclick = () => {
  resetReport();
  answers.fill(null);
  step = 0;
  renderQuestion();
};
element("save").onclick = () => window.print();

element("emailReportForm").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (pending || !form.reportValidity()) return;
  if (answers.some(value => value === null)) return;
  if (element("reportWebsite").value) return;

  const email = element("reportEmail").value.trim().toLowerCase();
  const marketingConsent = element("insightsConsent").checked;
  const signature = JSON.stringify({email, answers, marketingConsent});
  if (signature !== submittedSignature) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    requestId = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
    submittedSignature = signature;
  }
  element("reportPayload").value = JSON.stringify({
    source: "Self-Coaching Quiz",
    email,
    answers,
    marketingConsent,
    requestId,
    startedAt: reportStartedAt,
    website: element("reportWebsite").value
  });
  pending = true;
  element("sendReport").disabled = true;
  element("emailReportStatus").textContent = "Sending your personalized results…";
  // A native form avoids CORS preflight. Only the server acknowledgement marks success.
  HTMLFormElement.prototype.submit.call(form);
  responseTimer = setTimeout(() => {
    pending = false;
    element("sendReport").disabled = false;
    element("emailReportStatus").textContent =
      "We could not confirm delivery yet. Check your inbox, or try again to check the same request.";
  }, 45000);
});

window.addEventListener("message", event => {
  let origin;
  try {
    origin = new URL(event.origin);
  } catch (error) {
    return;
  }
  const trustedOrigin = origin.protocol === "https:" &&
    (origin.hostname === "script.google.com" || origin.hostname === "script.googleusercontent.com" ||
      origin.hostname.endsWith("-script.googleusercontent.com"));
  const response = event.data;
  if (!trustedOrigin || !response || response.type !== "ci-self-coaching-result" ||
      !requestId || response.requestId !== requestId) return;
  clearTimeout(responseTimer);
  pending = false;
  element("emailReportStatus").textContent = response.message;
  element("sendReport").disabled = response.success === true;
  element("sendReport").textContent = response.success ? "Results sent" : "Email my results";
});

["reportEmail", "insightsConsent"].forEach(id => {
  element(id).addEventListener("input", () => {
    if (!pending) {
      element("sendReport").disabled = false;
      element("sendReport").textContent = "Email my results";
      element("emailReportStatus").textContent = "";
    }
  });
});
