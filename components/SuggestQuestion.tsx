'use client';
import {useId,useRef,useState} from 'react';
import {ArrowRight,Check,X} from 'lucide-react';
import {CONTACT_EMAIL,SUGGESTION_LIMITS} from '@/lib/contact';

export default function SuggestQuestion({children='Suggest a question',inline=false}:{children?:React.ReactNode;inline?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);const sending=useRef(false);const id=useId();
 const [fields,setFields]=useState({question:'',estimate:'',sourceUrl:''});
 const [status,setStatus]=useState<'idle'|'sending'|'sent'|'error'>('idle');const [error,setError]=useState('');
 function open(){if(status==='sent'){setFields({question:'',estimate:'',sourceUrl:''});setStatus('idle');}dialog.current?.showModal();if(dialog.current)dialog.current.scrollTop=0;}
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(sending.current)return;sending.current=true;setStatus('sending');setError('');
  try{
   const response=await fetch('/api/suggestions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,sourceUrl:fields.sourceUrl.trim()})});
   if(!response.ok){const body=await response.json().catch(()=>null);setError(typeof body?.error==='string'?body.error:'Couldn’t send your suggestion. Please try again.');setStatus('error');return;}
   if((await response.json()).ok!==true)throw new Error('Missing confirmation');
   setStatus('sent');
  }catch{setError('Couldn’t send your suggestion. Please try again.');setStatus('error');}
  finally{sending.current=false;}
 }
 return <><button type="button" className={`suggestion-trigger${inline?' suggestion-inline':''}`} onClick={open}>{children}</button>
  <dialog ref={dialog} className="suggestion-dialog" aria-labelledby={`${id}-title`} onClick={event=>{if(event.target===event.currentTarget)dialog.current?.close();}}>
   <div className="suggestion-heading"><p className="eyebrow">FROM THE STANDS</p><button type="button" aria-label="Close question suggestion" onClick={()=>dialog.current?.close()}><X size={22}/></button></div>
   {status==='sent'?<div className="suggestion-success" role="status"><Check aria-hidden="true" size={28}/><h2 id={`${id}-title`}>Your idea’s in the dugout.</h2><p>Thanks for the pitch. We’ll take a look for a future lineup.</p><button autoFocus type="button" className="button primary" onClick={()=>dialog.current?.close()}>Back to the ballpark <ArrowRight size={18}/></button></div>:<>
    <h2 id={`${id}-title`}>Got a good question?</h2><p className="suggestion-intro">Pitch us something surprising.</p>
    <form onSubmit={submit} aria-busy={status==='sending'}><fieldset disabled={status==='sending'}><legend className="sr-only">Question suggestion</legend>
     <label htmlFor={`${id}-question`}>Your question</label><textarea autoFocus id={`${id}-question`} name="question" rows={3} required minLength={10} maxLength={SUGGESTION_LIMITS.question} value={fields.question} onChange={e=>setFields({...fields,question:e.target.value})} placeholder="How many…?"/>
     <label htmlFor={`${id}-estimate`}>Estimated answer <span>(optional)</span></label><input id={`${id}-estimate`} name="estimate" maxLength={SUGGESTION_LIMITS.estimate} value={fields.estimate} onChange={e=>setFields({...fields,estimate:e.target.value})} placeholder="Your best guess, with units"/>
     <label htmlFor={`${id}-source`}>Source link <span>(optional)</span></label><input id={`${id}-source`} name="sourceUrl" type="url" inputMode="url" pattern="https?://.+" title="Use an http:// or https:// link" maxLength={SUGGESTION_LIMITS.sourceUrl} value={fields.sourceUrl} onChange={e=>setFields({...fields,sourceUrl:e.target.value})} placeholder="https://"/>
     {status==='error'&&<p className="suggestion-error" role="alert">{error} You can also email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>}
     <button type="submit" className="button primary" disabled={status==='sending'}>{status==='sending'?'Sending your pitch…':'Send suggestion'}<ArrowRight size={18}/></button>
    </fieldset></form>
   </>}
  </dialog>
 </>;
}
