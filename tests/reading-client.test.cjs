const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const script = fs.readFileSync(path.join(__dirname,"../js/reading.js"),"utf8");
for (const [book, route] of [["coaching","/ideas/the-art-of-coaching.html"],["intuition","/ideas/the-intuition-barrier.html"]]) {
  const nodes = {};
  const callbacks = {};
  let navigated = null, posted = null;
  const make = id => (nodes[id] ||= {
    hidden: true, value: "", checked:false, disabled:false, textContent:"",
    reportValidity: () => true,
    addEventListener: (type, fn) => {callbacks[id+type] = fn;}
  });
  const context = vm.createContext({
    URL, URLSearchParams, Date, JSON, crypto:{randomUUID:()=> "01234567-1234-1234-1234-012345678901"},
    document:{getElementById:make},
    location:{search:"?book="+book,assign:url=>{navigated = url;}},
    window:{addEventListener:(type,fn)=>{callbacks[type]=fn;}},
    setTimeout:()=>1, clearTimeout:()=>{},
    HTMLFormElement:{prototype:{submit(){posted=JSON.parse(nodes["reading-payload"].value);}}}
  });
  vm.runInContext(script,context);
  assert.equal(make("reading-form").hidden,false);
  make("reading-email").value="reader@example.com";
  make("reading-consent").checked=book==="intuition";
  callbacks["reading-formsubmit"]({preventDefault(){}});
  assert.equal(posted.book,book);
  assert.equal(posted.marketingConsent,book==="intuition");
  assert.equal(posted.email,"reader@example.com");
  assert.equal(navigated,null,"no redirect before acknowledgment");
  const ack={type:"ci-reading-result",success:true,requestId:posted.requestId};
  callbacks.message({origin:"https://example.com",data:ack});
  assert.equal(navigated,null,"ignore untrusted origin");
  callbacks.message({origin:"https://script.google.com",data:{...ack,requestId:"wrong"}});
  assert.equal(navigated,null,"ignore mismatching request");
  callbacks.message({origin:"https://script.googleusercontent.com",data:ack});
  assert.equal(navigated,route);
}
console.log("Passed both reading routes, consent, and acknowledgment verification.");
