(()=>{'use strict';
const SB_URL = 'https://tdcpxawarfgtgnfwdthh.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRkY3B4YXdhcmZndGduZndkdGhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MTk4ODIsImV4cCI6MjA5NDA5NTg4Mn0.birNHYp_IIp2LlZ1x5L8QQTke_jtVtG12jf1jJcuCFE';
const section=document.getElementById('guest-reviews'),list=document.getElementById('guest-review-list');
if(!section||!list)return;
const node=(tag,value,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(cls)el.className=cls;return el;};
fetch(SB_URL+'/rest/v1/rpc/bc_review_public_list',{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},body:'{}'}).then(res=>{if(!res.ok)throw Error('Unavailable');return res.json();}).then(rows=>{
if(!Array.isArray(rows)||!rows.length)return;
for(const r of rows){if(!Number.isInteger(r.rating)||r.rating<1||r.rating>5||typeof r.comment!=='string'||!r.comment.trim())continue;
const card=node('article',undefined,'testi-card'),stars=node('div','★'.repeat(r.rating)+'☆'.repeat(5-r.rating),'stars');
stars.setAttribute('aria-label',r.rating+'/5');
const quote=node('p',r.comment,'testi-text');quote.style.whiteSpace='pre-wrap';quote.style.overflowWrap='anywhere';
const author=node('div',r.display_name||'Baja Curated guest','author-name');if(!r.display_name){author.dataset.en='Baja Curated guest';author.dataset.es='Cliente de Baja Curated';author.textContent=author.dataset[document.documentElement.lang==='es'?'es':'en'];}
card.append(stars,quote,author);list.append(card);
}
section.hidden=!list.children.length;
}).catch(()=>{section.hidden=true;});
})();