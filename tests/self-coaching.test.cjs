const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const root = path.join(__dirname, "..");
const rows = [["Email", "Primary Pattern", "Secondary Influence", "Source", "Date"]];
const sent = [];
const cache = new Map();
let failMail = false;
let canLock = true;
const sheet = {
  appendRow(row) { rows.push(row); },
  getLastRow() { return rows.length; },
  getRange(row, column, height = 1, width = 1) {
    return {
      getValues() {
        return Array.from({length: height}, (_, offset) =>
          Array.from({length: width}, (_, index) => rows[row - 1 + offset]?.[column - 1 + index] ?? ""));
      },
      setValues(values) {
        values.forEach((valuesRow, offset) => {
          rows[row - 1 + offset] ??= [];
          valuesRow.forEach((value, index) => { rows[row - 1 + offset][column - 1 + index] = value; });
        });
        return this;
      },
      setValue(value) { return this.setValues([[value]]); },
      setFontWeight() { return this; },
      setWrap() { return this; },
      createTextFinder(id) {
        return {
          matchEntireCell() { return this; },
          findNext() {
            const index = rows.findIndex((values, index) => index >= row - 1 && values[column - 1] === id);
            return index < 0 ? null : {getRow: () => index + 1};
          }
        };
      }
    };
  }
};
const output = value => ({value, setMimeType() { return this; }, setXFrameOptionsMode() { return this; }});
const context = vm.createContext({
  console: {error() {}},
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ({getSheetByName: () => sheet}),
    openById: () => ({getSheetByName: () => sheet}),
    flush() {}
  },
  LockService: {getScriptLock: () => ({tryLock: () => canLock, releaseLock() {}})},
  CacheService: {getScriptCache: () => ({get: key => cache.get(key), put: (key, value) => cache.set(key, value)})},
  Utilities: {DigestAlgorithm: {SHA_256: "sha256"}, computeDigest: (_, value) => [...crypto.createHash("sha256").update(value).digest()]},
  MailApp: {sendEmail(message) { if (failMail) throw Error("mail unavailable"); sent.push(message); }},
  ContentService: {MimeType: {JSON: "json"}, createTextOutput: output},
  HtmlService: {XFrameOptionsMode: {ALLOWALL: "allow"}, createHtmlOutput: output}
});
for (const name of ["Code.gs", "SelfCoaching.gs"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "apps-script/audience-capture", name), "utf8"), context);
}
const payload = (overrides = {}) => ({
  source: "Self-Coaching Quiz",
  email: "quiz-test@example.com",
  requestId: crypto.randomUUID(),
  answers: [0, 1, 2, 1, 2, 3, 3, 3, 3],
  marketingConsent: false,
  startedAt: Date.now() - 4000,
  website: "",
  ...overrides
});
const data = payload();
assert.equal(context.processSelfCoachingSubmission(data).success, true);
assert.equal(rows.length, 2);
assert.deepEqual(Array.from(rows[1].slice(5, 9)), [3, 6, 9, false]);
assert.equal(rows[1][9], "");
assert.equal(rows[1][3], "Self-Coaching Quiz");
assert.equal(rows[1][11], "Sent");
assert.match(sent[0].body, /Self-awareness: 3 of 9/);
assert.match(sent[0].body, /Self-trust: 6 of 9/);
assert.match(sent[0].body, /Self-direction: 9 of 9/);
assert.match(sent[0].body, /YOUR PRACTICAL EXERCISE/);
assert.equal(context.processSelfCoachingSubmission(data).success, true);
assert.equal(sent.length, 1, "retry sends no duplicate email");
assert.equal(rows.length, 2, "retry appends no duplicate row");
assert.equal(context.processSelfCoachingSubmission(payload()).success, false, "rate limit");
assert.equal(context.processSelfCoachingSubmission({...data, answers: Array(9).fill(3)}).success, false);
const optedIn = payload({email: "consent@example.com", marketingConsent: true});
assert.equal(context.processSelfCoachingSubmission(optedIn).success, true);
assert.equal(rows[2][8], true);
assert.equal(typeof rows[2][9].getTime, "function", "consent timestamp");
for (const invalid of [
  {email: "bad"}, {website: "spam"}, {startedAt: Date.now()}, {startedAt: 0},
  {answers: [1]}, {answers: Array(9).fill(4)}, {answers: Array(9).fill(1.5)},
  {marketingConsent: "true"}, {requestId: "bad"}
]) {
  assert.equal(context.processSelfCoachingSubmission(payload(invalid)).success, false);
}
canLock = false;
assert.equal(context.processSelfCoachingSubmission(payload()).success, false);
canLock = true;
failMail = true;
const failed = payload({email: "retry@example.com"});
assert.equal(context.processSelfCoachingSubmission(failed).success, false);
const failedRowCount = rows.length;
assert.equal(rows.at(-1)[11], "Failed");
failMail = false;
assert.equal(context.processSelfCoachingSubmission(failed).success, true);
assert.equal(rows.length, failedRowCount, "email retry reuses the recorded submission");
assert.equal(rows.at(-1)[11], "Sent");
const previousEmailCount = sent.length;
const response = context.doPost({parameter: {}, postData: {contents: JSON.stringify({
  email: "archetype@example.com", primary: "Observer", secondary: "Alchemist", source: "Website Quiz"
})}});
assert.deepEqual(JSON.parse(response.value), {success: true});
assert.equal(sent.length, previousEmailCount + 1);
assert.equal(sent.at(-1).subject, "Your Creative Intelligence Perspective");
assert.match(sent.at(-1).body, /Observer with a strong Alchemist influence/);
assert.equal(rows.at(-1)[3], "Website Quiz");
assert.equal(rows.at(-1).length, 5, "legacy row schema is preserved");
const ack = context.doPost({parameter: {payload: JSON.stringify(data)}});
assert.match(ack.value, /window.top.postMessage/);
assert.match(ack.value, /https:\/\/creativeintelligence.world/);
assert.ok(!ack.value.includes(data.email), "ack contains no email");
assert.match(context.buildSelfCoachingReport([9, 0, 9]).body, /Write your preferred choice/);
assert.match(context.buildSelfCoachingReport([9, 9, 0]).body, /10 minutes today/);
console.log("Passed server scoring, personalization, consent, spam, retry, failure and archetype regression tests.");

// Reading resources must never send a quiz result email or populate quiz scores.
const reading = overrides => ({
  source: "Reading Resource", book: "coaching", email: "reader@example.com",
  requestId: crypto.randomUUID(), marketingConsent: false, startedAt: Date.now()-3500,
  website: "", ...overrides
});
const readData = reading();
const countBeforeRead = rows.length;
const mailBeforeRead = sent.length;
const readAck = context.doPost({parameter:{payload:JSON.stringify(readData)}});
assert.match(readAck.value,/ci-reading-result/);
assert.match(readAck.value,/"success":true/);
assert.ok(!readAck.value.includes(readData.email));
assert.equal(rows.length,countBeforeRead+1);
assert.deepEqual(Array.from(rows.at(-1).slice(3,9)),["Reading — The Art of Coaching",rows.at(-1)[4],"","","",false]);
assert.equal(rows.at(-1)[9],"");
assert.equal(rows.at(-1)[11],"Not requested");
assert.equal(context.processReadingSubmission(readData).success,true);
assert.equal(context.processReadingSubmission(reading()).success,true);
assert.equal(rows.length,countBeforeRead+1,"same reading does not duplicate row on retry");
assert.equal(context.processReadingSubmission({...readData,book:"intuition"}).success,false);
const intuition = reading({book:"intuition",marketingConsent:true});
assert.equal(context.processReadingSubmission(intuition).success,true);
assert.equal(rows.at(-1)[3],"Reading — The Intuition Barrier");
assert.equal(rows.at(-1)[8],true);
assert.equal(typeof rows.at(-1)[9].getTime,"function");
for(const invalid of [{book:"unknown"},{book:"constructor"},{email:"bad"},{website:"spam"},{startedAt:Date.now()},{requestId:"bad"},{marketingConsent:"true"}]){
  assert.equal(context.processReadingSubmission(reading(invalid)).success,false);
}
assert.equal(sent.length,mailBeforeRead,"reading must not send emails");
console.log("Passed reading selection, consent, acknowledgment, retry, abuse and email isolation tests.");
