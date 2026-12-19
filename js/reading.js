(() => {
  const books = {
    coaching: { title: "How to Become a Coach", format: "Free manual · 8 chapters", description: "How to Coach Yourself and Others", image: "/images/paintings/emergence-original.jpg", url: "/ideas/the-art-of-coaching.html" },
    intuition: { title: "The Intuition Barrier", format: "Free essay · 10-minute read", description: "Why We Struggle to Hear What We Already Know", image: "/images/paintings/seascape-with-rocky-shore.jpg", url: "/ideas/the-intuition-barrier.html" }
  };
  const id = name => document.getElementById(name);
  const book = new URLSearchParams(location.search).get("book");
  if (!Object.hasOwn(books, book)) { id("choose-reading").hidden = false; return; }
  const chosen = books[book];
  id("book-title").textContent = chosen.title;
  id("book-format").textContent = chosen.format;
  id("book-description").textContent = chosen.description;
  id("book-art").src = chosen.image;
  const form = id("reading-form");
  form.hidden = false;
  const startedAt = Date.now();
  let requestId = "", signature = "", pending = false, timer;
  function status(message, disabled) {
    id("reading-status").textContent = message;
    id("reading-submit").disabled = disabled;
    id("reading-email").disabled = disabled;
    id("reading-consent").disabled = disabled;
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    const email = id("reading-email").value.trim().toLowerCase();
    const marketingConsent = id("reading-consent").checked;
    const nextSignature = JSON.stringify({email, marketingConsent, book});
    if (nextSignature !== signature) { requestId = crypto.randomUUID(); signature = nextSignature; }
    id("reading-payload").value = JSON.stringify({ source:"Reading Resource", book, email, marketingConsent, requestId, startedAt, website:id("reading-website").value });
    pending = true;
    status("Opening your reading…", true);
    HTMLFormElement.prototype.submit.call(form);
    timer = setTimeout(() => {
      pending = false;
      status("We could not confirm your request. Please try again.", false);
    }, 45000);
  });
  window.addEventListener("message", event => {
    let origin;
    try { origin = new URL(event.origin); } catch { return; }
    const trusted = origin.protocol === "https:" && (origin.hostname === "script.google.com" || origin.hostname === "script.googleusercontent.com" || origin.hostname.endsWith("-script.googleusercontent.com"));
    const response = event.data;
    if (!trusted || !pending || !response || response.type !== "ci-reading-result" || response.requestId !== requestId) return;
    clearTimeout(timer);
    pending = false;
    if (response.success === true) { status("Your reading is ready.", true); location.assign(chosen.url); }
    else status(response.message || "Please try again.", false);
  });
})();
