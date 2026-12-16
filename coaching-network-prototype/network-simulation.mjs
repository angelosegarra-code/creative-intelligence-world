// Isolated in-memory simulation. Never use as production authentication or storage.
export function createNetwork(){
 const drafts=new Map(),published=new Map();
 const fail=(message)=>{throw new Error(message)};
 const coach=a=>{if(a?.role!=="coach"||!a.id)fail("Forbidden")};
 const own=a=>{coach(a);const d=drafts.get(a.id);if(!d)fail("Not found");return d};
 const reviewer=a=>{if(a?.role!=="reviewer"||!a.id)fail("Forbidden")};
 const copy=x=>structuredClone(x);
 const categories=["Art & creativity","Leadership","Life transitions","Career development","Team coaching"];
 function validate(p){const out={};for(const [k,max] of Object.entries({slug:80,name:100,headline:150,bio:2000,specialty:80,website:500,services:2000,articles:2000,events:2000})){const v=p[k]??"";if(typeof v!=="string"||v.length>max)fail("Invalid "+k);out[k]=v.trim()}if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(out.slug)||!out.name||!categories.includes(out.specialty))fail("Invalid profile");if(out.website){let u;try{u=new URL(out.website)}catch{fail("Invalid URL")}if(u.protocol!=="https:")fail("Invalid URL")}return out}
 return {
 save(a,p,revision=0){coach(a);const old=drafts.get(a.id);if((old?.revision??0)!==revision)fail("Stale revision");const data=validate(p);if(old&&old.data.slug!==data.slug)fail("Slug immutable");if([...drafts.values()].some(d=>d.owner!==a.id&&d.data.slug===data.slug))fail("Slug taken");const d={owner:a.id,data,revision:revision+1,state:"draft"};drafts.set(a.id,d);return copy(d)},
 get(a){return copy(own(a))},
 submit(a,revision){const d=own(a);if(d.revision!==revision)fail("Stale revision");d.state="pending";return copy(d)},
 approve(a,owner,revision){reviewer(a);const d=drafts.get(owner);if(!d||d.state!=="pending"||d.revision!==revision)fail("Invalid submission");published.set(d.data.slug,copy(d.data));d.state="approved";return copy(d.data)},
 reject(a,owner,revision){reviewer(a);const d=drafts.get(owner);if(!d||d.state!=="pending"||d.revision!==revision)fail("Invalid submission");d.state="rejected"},
 unpublish(a){const d=own(a);published.delete(d.data.slug);d.state="draft"},
 publicProfile(slug){return copy(published.get(slug)??null)},
 directory({q="",specialty=""}={}){return [...published.values()].filter(p=>(!specialty||p.specialty===specialty)&&[p.name,p.headline,p.bio].join(" ").toLowerCase().includes(q.toLowerCase())).map(copy)}
 };
}
