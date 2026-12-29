// The review page: every answer, what still needs the person, and one confirm button.
// All text from the directory's page is put in with textContent, never as HTML.
export const reviewHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Review before submitting</title><style>
:root{color-scheme:light dark;--bg:#f6f7f8;--card:#fff;--ink:#17202a;--dim:#5b6875;--line:#d9dfe4;--accent:#0b6b50;--on:#fff;--warn:#8a4b00;--warnbg:#fff4e0}
@media(prefers-color-scheme:dark){:root{--bg:#12171b;--card:#1b2228;--ink:#e9eef2;--dim:#9fadb8;--line:#333e47;--accent:#58c9a3;--on:#08251c;--warn:#ffca7a;--warnbg:#35280f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:32px 24px 130px;display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:32px}main.one{grid-template-columns:minmax(0,1fr);max-width:720px}
@media(max-width:860px){main{grid-template-columns:minmax(0,1fr)}}
h1{font-size:26px;line-height:1.25;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px}p{margin:0 0 12px}.dim{color:var(--dim);font-size:14px;overflow-wrap:anywhere}
.note{background:var(--warnbg);color:var(--warn);border-radius:8px;padding:12px 16px;margin:16px 0}.note ul{margin:4px 0 0;padding-left:20px}
.f{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px;margin-bottom:10px}.f.need{border-color:var(--warn)}
.f>label,.f>.q{display:block;font-weight:600;margin-bottom:6px}.f .dim{margin:6px 0 0}
input[type=text],textarea,select{width:100%;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px 10px}textarea{min-height:96px;resize:vertical}
.opts{display:flex;flex-wrap:wrap;gap:6px 18px}.opts label,.tick{display:flex;gap:8px;align-items:flex-start}.opts input,.tick input{margin-top:5px;accent-color:var(--accent)}
img{width:100%;border:1px solid var(--line);border-radius:8px}
footer{position:fixed;inset:auto 0 0;background:var(--card);border-top:1px solid var(--line);padding:14px 24px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}
button{font:inherit;padding:9px 16px;border-radius:7px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer}button.go{background:var(--accent);border-color:var(--accent);color:var(--on);font-weight:600}button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}footer label{margin-left:auto;font-size:14px}
</style></head><body><main id="m"><p>Reading the form…</p></main><footer id="bar" hidden></footer><script>
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k.filter(x=>x!=null&&x!==''));return e};
let view;
const values=()=>{const v={};for(const f of view.fields||[]){const b=document.querySelector('[data-f="'+f.id+'"]');if(!b)continue;
 v[f.id]=f.type==='choice'?[...b.querySelectorAll('input:checked')].map(i=>i.value):f.type==='checkbox'?b.querySelector('input').checked:b.querySelector('input,textarea,select').value}return v};
const act=(type)=>{for(const b of document.querySelectorAll('footer button'))b.disabled=true;window.seoAction({type,values:values(),remember:!!document.getElementById('rem')?.checked})};
const btn=(text,type,cls)=>{const b=el('button',{type:'button',textContent:text,className:cls||'',id:'do-'+type});b.onclick=()=>act(type);return b};
function field(f){const need=f.required&&(Array.isArray(f.value)?!f.value.length:!f.value);const box=el('div',{className:'f'+(need?' need':'')});box.dataset.f=f.id;const id='i-'+f.id;const q=(f.label||'Unnamed field')+(f.required?' (required)':'');
 if(f.type==='checkbox'){const i=el('input',{type:'checkbox',id,checked:!!f.value});box.append(el('div',{className:'tick'},i,el('label',{htmlFor:id,textContent:q})))}
 else if(f.type==='choice'){box.append(el('div',{className:'q',textContent:q}),el('div',{className:'opts'},...f.options.map(o=>el('label',{},el('input',{type:f.multiple?'checkbox':'radio',name:id,value:o.label,checked:f.value.includes(o.label)}),el('span',{textContent:o.label})))))}
 else{let i;if(f.type==='select'){i=el('select',{id},el('option',{value:'',textContent:'Not chosen'}),...f.options.map(o=>el('option',{value:o.label,textContent:o.label,selected:o.label===f.value})))}
  else if(f.type==='textarea'||String(f.value).length>70)i=el('textarea',{id,value:f.value});else i=el('input',{type:'text',id,value:f.value,placeholder:f.type==='file'?'Full path of a file on this computer':''});
  if(f.maxLength&&f.type!=='select')i.maxLength=f.maxLength;box.append(el('label',{htmlFor:id,textContent:q}),i)}
 const d=[f.source&&'From '+f.source.replace('already in the form','the form itself')+'.',f.note,f.hint&&'The site says: '+f.hint,f.maxLength?'Up to '+f.maxLength+' characters.':''].filter(Boolean).join(' ');if(d)box.append(el('p',{className:'dim',textContent:d}));return box}
const note=(title,items)=>el('div',{className:'note',role:'status'},el('strong',{textContent:title}),items&&items.length?el('ul',{},...items.map(t=>el('li',{textContent:t}))):'');
window.render=(v)=>{view=v;const m=document.getElementById('m'),bar=document.getElementById('bar');m.replaceChildren();bar.replaceChildren();bar.hidden=false;m.className='one';
 if(v.mode==='done'){document.title='Submitted';m.append(el('div',{},el('h1',{textContent:'Submitted to '+v.site}),el('p',{className:'dim',textContent:v.url}),el('p',{textContent:'The site replied:'}),el('p',{className:'f',textContent:v.text})));bar.append(btn('Continue','ok','go'));return}
 if(v.mode==='ask'){document.title='Did it go through?';m.append(el('div',{},el('h1',{textContent:'Did '+v.site+' accept the form?'}),el('p',{textContent:'The submit button was pressed, but the page gave no clear answer. Look at the form tab, then tell me.'})));bar.append(btn('Yes, it was accepted','yes','go'),btn('No, go back to the form','no'));return}
 document.title='Review: '+v.site;const left=el('div',{},el('h1',{textContent:'Review your listing on '+v.site}),el('p',{className:'dim',textContent:v.url}));
 if(v.message)left.append(note(v.message));
 if(v.blocked)left.append(note('This site is checking that you are human. Finish its check in the form tab, then press "Read the form again".'));
 if(v.login)left.append(note('This page asks for a password. Sign in or choose one yourself in the form tab. Passwords are never filled in or saved here.'));
 if(v.captcha)left.append(note('This form has a CAPTCHA. Solve it in the form tab before you confirm.'));
 if(!v.fields.length&&!v.blocked)left.append(note('There is no listing form on this page yet. In the form tab, go to the page where you add your business, then press "Read the form again".'));
 if(v.problems.length)left.append(note('Needed before it can be sent',v.problems));
 if(v.failed.length)left.append(note('These could not be filled in. Fix them here or in the form tab',v.failed));
 const need=v.fields.filter(f=>f.promise||f.note||(f.required&&(Array.isArray(f.value)?!f.value.length:!f.value)));const done=v.fields.filter(f=>!need.includes(f)&&(Array.isArray(f.value)?f.value.length:f.value));const rest=v.fields.filter(f=>!need.includes(f)&&!done.includes(f));
 for(const [t,l] of [['Needs you',need],['Filled in',done],['Optional, left empty',rest]])if(l.length)left.append(el('h2',{textContent:t}),...l.map(field));
 m.append(left);if(v.shot&&v.fields.length){m.className='';m.append(el('aside',{},el('h2',{textContent:'The form as it stands',style:'margin-top:0'}),el('img',{src:v.shot,alt:'Screenshot of the filled form'})))}
 if(v.fields.length)bar.append(btn(v.button&&v.button.next?'Confirm and go to the next step':'Confirm and submit','submit','go'),btn('Update the form','update'));
 bar.append(btn('Show the form','show'),btn('Read the form again','read'),btn('I submitted it myself','mine'),btn('Skip this site','skip'));
 if(v.fields.length){const c=el('input',{type:'checkbox',id:'rem',checked:true});bar.append(el('label',{className:'tick'},c,el('span',{textContent:'Remember what I type for the next site'})))}
 scrollTo(0,0)};
</script></body></html>`;
