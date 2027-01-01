// Runs with Node's built-in test runner. No browser, network or production database is used.
// Simulates the DOM and captures the exact payloads sent by the real browser scripts.
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const inline=path=>fs.readFileSync(path,'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const reviewHtml=fs.readFileSync('review/index.html','utf8');
function node(tag='div'){
 return {tag,textContent:'',children:[],dataset:{},style:{},hidden:false,checked:false,value:'',disabled:false,events:{},classList:{toggle(){}},
 append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;},setAttribute(k,v){this[k]=v;},addEventListener(k,v){this.events[k]=v;},querySelector(){return {value:'1'}}};
}
function doc(){
 const byId={};return {documentElement:{lang:'en'},byId,getElementById(id){return byId[id]||=node(id);},querySelectorAll(){return []},createElement:node};
}
const flush=()=>new Promise(r=>setImmediate(r));
async function guest(fields,token='a'.repeat(64),serverStatus='ready'){
 const document=doc(), calls=[], val=(id,v)=>document.getElementById(id).value=v;
 val('comment',fields.comment||'');val('private-comment',fields.privateComment||'');val('name',fields.name||'');document.getElementById('consent').checked=!!fields.consent;
 const ctx={document,location:{search:'?lang=en',hash:'#'+token},URLSearchParams,FormData:class{get(k){return fields[k]??null}},fetch:async(url,req)=>{calls.push({url,body:JSON.parse(req.body)});return {ok:true,json:async()=>url.endsWith('bc_review_status')?serverStatus:'submitted'};}};
 vm.runInNewContext(inline('review/index.html'),ctx);
 await flush();return {document,calls,submit:async()=>document.getElementById('review-form').events.submit({preventDefault(){},target:{}})};
}
test('guest form, optional scores represent null, private comment distinct, unauthorized name omitted',async()=>{
 const x=await guest({rating:'5',guide:'4',recommendation:'10',comment:'My testimonial',privateComment:'Private issue',name:'must not send'});
 assert.equal(x.document.getElementById('review-form').hidden,false);
 await x.submit();const b=x.calls[1].body;
 assert.equal(b.p_rating,5);assert.equal(b.p_guide,4);assert.equal(b.p_vehicle,null);assert.equal(b.p_route,null);assert.equal(b.p_value,null);assert.equal(b.p_recommendation,10);assert.equal(b.p_comment,'My testimonial');assert.equal(b.p_private_comment,'Private issue');assert.equal(b.p_name,'');assert.equal(b.p_consent,false);assert.equal(x.document.getElementById('review-form').hidden,true);
});
test('low ratings and consent do not alter Google invitation; all detail fields transmitted',async()=>{
 const x=await guest({rating:'2',guide:'2',vehicle:'3',route:'2',value:'1',recommendation:'0',comment:'Not good',privateComment:'Private',name:'Guest',consent:true});
 await x.submit();const b=x.calls[1].body;assert.equal(b.p_rating,2);assert.equal(b.p_guide,2);assert.equal(b.p_vehicle,3);assert.equal(b.p_route,2);assert.equal(b.p_value,1);assert.equal(b.p_recommendation,0);assert.equal(b.p_name,'Guest');assert.equal(b.p_consent,true);
 assert.equal((reviewHtml.match(/https:\/\/g\.page\/r\/CV7WddDXDD8SEBM\/review/g)||[]).length,1);
 const section=reviewHtml.split('<section aria-labelledby="google-title">')[1].split('</section>')[0];assert.ok(!section.includes('hidden'));assert.ok(!inline('review/index.html').includes('google-title'));
});
test('invalid or used invitation cannot submit',async()=>{
 const a=await guest({rating:'5'},'bad');assert.equal(a.calls.length,0);assert.equal(a.document.getElementById('review-form').hidden,true);
 const b=await guest({rating:'5'},'b'.repeat(64),'submitted');assert.equal(b.document.getElementById('review-form').hidden,true);await b.submit();assert.equal(b.calls.length,1);
});
function all(n){return [n,...n.children.flatMap(all)]}
async function dashboard(role='admin',bookingRows=[]){
 const document=doc();const calls=[];
 const rows=[{id:'a',guest_slot:1,group_key:'demo-a',booking_date:'2026-12-31',submitted_at:'now',rating:5,guide_rating:5,vehicle_rating:4,route_rating:5,value_rating:4,recommendation:10,comment:'Publishable',private_comment:'Never public',publication_consent:true},{id:'b',guest_slot:1,group_key:'demo-b',booking_date:'2026-12-31',submitted_at:'now',rating:4,guide_rating:2,recommendation:6,comment:'Do not publish',private_comment:'Internal',publication_consent:false},{id:'c',guest_slot:1,group_key:'demo-expired',booking_date:'2024-01-01',expires_at:'2024-03-01T00:00:00Z',token:'c'.repeat(64)}];
 const sb={auth:{getSession:async()=>({data:{session:{user:{email:'test@example.test'}}}})},from(table){const chain={select(){return chain},eq(){return chain},maybeSingle:async()=>({data:{role}}),in(){return chain},lte(){return chain},order(){return chain},limit:async()=>({data:bookingRows,error:null})};return chain},rpc:async(name,args)=>{calls.push({name,args});if(name==='bc_review_admin_list')return {data:rows,error:null};if(name==='bc_review_issue'){const g=bookingRows.find(b=>b.id===args.p_booking_id).group_ref;for(let i=1;i<=args.p_count;i++)if(!rows.some(r=>r.group_key===g&&r.guest_slot===i))rows.push({id:g+'-'+i,group_key:g,guest_slot:i,booking_date:'2026-12-31',expires_at:'2099-12-31T00:00:00Z',token:String(i).padStart(64,'0')});return {data:rows.filter(r=>r.group_key===g),error:null};}if(name==='bc_review_moderate'){const row=rows.find(r=>r.id===args.p_id);if(args.p_action==='publish')row.published_at='now';if(args.p_action==='unpublish')row.published_at=null;if(args.p_action==='renew'){row.expires_at='2099-01-01T00:00:00Z';row.token='d'.repeat(64);row.invited_at=null;}return {data:row,error:null};}throw Error(name)}};
 const ctx={document,window:{supabase:{createClient:()=>sb}},location:{origin:'https://example.test'},navigator:{clipboard:{writeText:async()=>{}}},confirm:()=>true};
 vm.runInNewContext(inline('panel/reviews/index.html'),ctx);await flush();await flush();
 return {document,calls,rows,get(label){return all(document.getElementById('reviews')).filter(x=>x.textContent===label)}};
}
test('only authorized testimonials get publication action; detail low rating flags private attention',async()=>{
 const d=await dashboard();assert.equal(d.document.getElementById('dashboard').hidden,false);assert.equal(d.get('Aprobar y publicar').length,1);assert.equal(d.get('Sugerencia privada (no publicar)').length,2);assert.equal(d.get('Requiere atención').length,1);
 await d.get('Aprobar y publicar')[0].onclick();await flush();await flush();
 const changes=d.calls.filter(x=>x.name==='bc_review_moderate');assert.equal(changes.length,1);assert.equal(changes[0].args.p_id,'a');assert.equal(changes[0].args.p_action,'publish');assert.equal(d.rows[1].published_at,undefined);assert.equal(d.get('Retirar de la web').length,1);
 await d.get('Retirar de la web')[0].onclick();await flush();await flush();assert.equal(d.rows[0].published_at,null);
});
test('expired links cannot be copied and require explicit renewal; counts distinguish links and sent',async()=>{const d=await dashboard();assert.equal(d.get('Enlace vencido').length,1);assert.equal(d.get('Renovar enlace').length,1);assert.equal(d.get('Copiar EN').length,0);const k=all(d.document.getElementById('kpis'));assert.ok(k.some(x=>x.textContent==='Enlaces generados'));assert.ok(k.some(x=>x.textContent==='Envíos registrados'));await d.get('Renovar enlace')[0].onclick();await flush();await flush();assert.equal(d.get('Enlace vencido').length,0);assert.equal(d.get('Copiar EN').length,1);assert.equal(d.rows[2].token,'d'.repeat(64));});
test('non-admin does not load the private reviews endpoint',async()=>{const d=await dashboard('viewer');assert.equal(d.document.getElementById('dashboard').hidden,true);assert.equal(d.calls.length,0);});
test('homepage renders approved testimonial as text, never displays private comment or detailed scores',async()=>{
 const document=doc();const section=document.getElementById('guest-reviews');section.hidden=true;const sample={rating:4,comment:'<img onerror=alert(1)>',display_name:'Example',private_comment:'SECRET PRIVATE',guide_rating:1};
 const ctx={document,fetch:async()=>({ok:true,json:async()=>[sample]})};vm.runInNewContext(fs.readFileSync('media/baja/guest-reviews.js','utf8'),ctx);await flush();await flush();
 const list=all(document.getElementById('guest-review-list'));assert.ok(list.some(n=>n.textContent===sample.comment));assert.ok(!list.some(n=>String(n.textContent).includes('SECRET PRIVATE')));assert.equal(section.hidden,false);
});
test('SQL static privacy: anonymous app roles receive no table grants, private details excluded from public projection',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261231_bc_guest_reviews.sql','utf8');
 const publicFn=sql.split('create or replace function bc_review_private.public_list()')[1].split('-- Only invoker wrappers')[0];
 for(const secret of ['private_comment','guide_rating','vehicle_rating','route_rating','value_rating','recommendation','token','group_key','booking_id'])assert.ok(!publicFn.includes(secret),secret);
 assert.ok(sql.includes('where publication_consent and published_at is not null'));assert.ok(sql.includes('revoke all on bc_review_private.reviews from public, anon, authenticated'));assert.ok(sql.includes('alter table bc_review_private.reviews enable row level security'));
 assert.ok(sql.includes('where token=p_token and submitted_at is null and expires_at > now()'));assert.equal((sql.match(/\$\$/g)||[]).length%2,0);
});

test('group with eight participants suggests eight independent links and preserves existing links on retry',async()=>{
 const d=await dashboard('admin',[{id:'br1',group_ref:'eight-guests',booking_date:'2026-12-31',client_name:'QA',status:'pending',num_guests:8},{id:'br2',group_ref:'eight-guests',booking_date:'2026-12-31',client_name:'QA',status:'pending',num_guests:8}]);
 const bookingNodes=()=>all(d.document.getElementById('bookings'));const field=bookingNodes().find(n=>n.tag==='input');assert.equal(field.value,'8');
 await bookingNodes().find(n=>n.textContent==='Generar enlaces').onclick();await flush();await flush();
 assert.equal(d.calls.filter(x=>x.name==='bc_review_issue')[0].args.p_count,8);assert.equal(d.calls.filter(x=>x.name==='bc_review_issue')[0].args.p_confirm_completed,true);
 const issued=d.rows.filter(r=>r.group_key==='eight-guests');assert.equal(issued.length,8);assert.equal(new Set(issued.map(r=>r.token)).size,8);
 assert.ok(bookingNodes().some(n=>n.textContent==='0/8 respuestas'));assert.equal(d.get('Copiar EN').length,8);
 await bookingNodes().find(n=>n.textContent==='Completar enlaces').onclick();await flush();await flush();assert.equal(d.rows.filter(r=>r.group_key==='eight-guests').length,8);
});
test('SQL supports idempotent separate participant slots and caps each group at 50',()=>{const sql=fs.readFileSync('supabase/migrations/20261231_bc_guest_reviews.sql','utf8');assert.ok(sql.includes('unique(group_key,guest_slot)'));assert.ok(sql.includes('on conflict(group_key,guest_slot) do nothing'));assert.ok(sql.includes('p_count not between 1 and 50'));assert.ok(sql.includes('generate_series(1,p_count)'));assert.ok(!sql.includes('group_key text not null unique'));});

test('review-only completion is explicit and never updates bookings or payments',()=>{const sql=fs.readFileSync('supabase/migrations/20261231_bc_guest_reviews.sql','utf8');assert.ok(sql.includes('p_confirm_completed is distinct from true'));assert.ok(sql.includes('completion_confirmed_by'));assert.ok(!/update\s+public\.bc_bookings/i.test(sql));assert.ok(!/insert\s+into\s+public\.bc_bookings/i.test(sql));});
