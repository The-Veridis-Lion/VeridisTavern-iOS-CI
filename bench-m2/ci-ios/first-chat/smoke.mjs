import fs from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {callPilot} from '../icon-check/pilot.mjs';

const socket=process.argv[2]+'/tauri-pilot-com.veridistavern.client.sock';
const js=script=>callPilot(socket,'eval',{window:'main',script});
const until=async(test,seconds)=>{
    const end=Date.now()+seconds*1000;
    let last;
    do{
        try{ const answer=await test();if(answer)return answer; }
        catch(e){last=e.message;}
        await sleep(480);
    }while(Date.now()<end);
    throw Error('Timeout '+(last||''));
};
await until(()=>js('('+function(){
    localStorage.setItem('tt:notification-permission-rejection-count','3');
    const wizard=document.querySelector('dialog[open] .onboarding');
    if(wizard){
        wizard.closest('dialog').querySelector('.popup-button-ok')?.click();
        return false;
    }
    if (!window.SillyTavern?.getContext?.()) return false;
    if (!window._timelineWatching) {
        window._timelineWatching=true;
        const {eventSource,event_types}=window.SillyTavern.getContext();
        eventSource.on(event_types.APP_READY,()=>{window._timelineReady=true;});
    }
    return !!window._timelineReady && !document.getElementById('loader');
}.toString()+')()'),120);
await sleep(1800);

async function appCheck() {
    const check=(v,why)=>{if(!v)throw Error(why)};
    const load=path=>import(new URL('/'+path,location.href).href);
    const main=await load('script.js');
    const {power_user}=await load('scripts/power-user.js');
    const {saveCharacterChatPayload}=await load('scripts/tauri/chat/transport.js');
    const icon=await window.__TAURI__.core.invoke('ios_app_icon',{name:null});
    check(icon==='RosePath','default icon');
    const name='Sample';
    const response=await fetch('/api/characters/create',{method:'POST',headers:main.getRequestHeaders(),
        body:JSON.stringify({ch_name:name,first_mes:'Hello',description:'Simulator test'})});
    check(response.ok,'synthetic record');
    const avatar=(await response.text()).trim();
    await main.getCharacters();
    check(main.characters.some(x=>x.avatar===avatar),'synthetic record missing');
    power_user.chat_truncation=12;
    power_user.cold_swipes_enabled=false;
    const fileName='example-1001';
    const save=async()=>{
        const payload=[{chat_metadata:{integrity:crypto.randomUUID?.()||'one'}}];
        for(let i=0;i<1001;i++){
            const data={score:i+500,items:Array.from({length:160},(_,j)=>({
                name:'Sample'+j,index:i,active:true,score:j,tag:'木',stats:[1,2,3,4],bag:{id:j,qty:i}
            }))};
            const mes='Example '+i+' · A walk in the park.';
            payload.push({name,mes,is_user:false,is_system:false,extra:{},send_date:'2026-01-01T12:00:00Z',
                swipe_id:1,swipes:['alternate',mes],swipe_info:[{extra:{}},{extra:{}}],
                variables_initialized:[true,true],variables:[{score:73},data]});
        }
        await saveCharacterChatPayload({characterName:name,avatarUrl:avatar,fileName,payload,force:true});
    };
    window.vtStatus.step='save-1001';
    await save();
    window.vtStatus.step='open';
    const start=performance.now();
    await main.openCharacterChat(fileName,avatar);
    const openedMs=performance.now()-start;
    const frame=()=>new Promise(done=>requestAnimationFrame(done));
    await frame();await frame();
    const count=main.chat.length;
    const visible=document.querySelectorAll('#chat > .mes').length;
    check(count===1001 && visible===12 && document.querySelector('#chat > .mes[mesid="1000"] .mes_text')?.textContent.includes('Example 1000'),'render');
    check(main.chat.at(-1).variables[1].score===1500,'latest');
    const lazy=main.chat.filter(m=>Object.getOwnPropertyDescriptor(m,'variables')?.get).length;
    check(lazy>900,'expected deferred history');
    window.vtStatus.step='historical-value';
    check(main.chat[0].variables[1].score===500 && main.chat[501].variables[1].items[12].bag.qty===501,'history');
    window.vtStatus.step='save-setting';
    main.chat_metadata.note='1';
    await main.saveMetadata();
    await main.reloadCurrentChat();
    check(main.chat_metadata.note==='1' && main.chat.length===1001 && main.chat[0].variables[1].score===500,'setting and original value');
    window.vtStatus.step='edit-history';
    main.chat[0].variables[1].score++;
    await main.saveChatConditional();
    await main.reloadCurrentChat();
    check(main.chat[0].variables[1].score===501 && main.chat[0].variables[0].score===73,'persisted first message');
    check(main.chat.length===1001 && main.chat.at(-1).variables[1].score===1500,'reopen');
    window.vtStatus.step='delete-last';
    await main.deleteLastMessage();
    check(main.chat.length===1000 && main.chat.at(-1).variables[1].score===1499,'undo to earlier message');
    await main.saveChatConditional();
    await main.reloadCurrentChat();
    await frame();await frame();
    check(main.chat.length===1000 && main.chat.at(-1).variables[1].score===1499 && main.chat[0].variables[1].score===501,'reopened once more');
    check(document.querySelector('#chat > .mes[mesid="999"] .mes_text')?.textContent.includes('Example 999'),'reopened body');
    return {icon,count,visible,lazy,openedMs,first:501,alternate:73,reopened:main.chat.length,last:1499};
}
const probe=process.env.VT_READ_SAVE==='1'?'read-save.mjs':'compare.mjs';
const runner=fs.readFileSync(probe,'utf8').replace('export async function compareHistory','async function compareHistory');
const body='(()=>{window.vtStatus={step:"start"};\n'+runner+'\n'+appCheck.toString()+
    '\n(async()=>{const app=await appCheck();vtStatus.step="benchmark";const results=await compareHistory();window.vtData={app,results};vtStatus.step="complete";})().catch(e=>vtStatus.error=String(e).slice(0,200));return true;})()';
await js(body);
let last;
const state=await until(async()=>{
    const status=JSON.parse(await js('JSON.stringify(window.vtStatus)'));
    if(last!==status.step) console.log('Step',last=status.step);
    return (status.step==='complete'||status.error) && status;
},270);
if(state.error)throw Error(state.step+' '+state.error);
const data=JSON.parse(await js('JSON.stringify(window.vtData)'));
data.runtime=process.env.VT_RUNTIME;
data.commit=process.env.VT_SOURCE_SHA || process.env.GITHUB_SHA;
data.probe=probe;
data.harness=process.env.GITHUB_SHA;
console.log('Verified app',JSON.stringify(data.app));
for(const sample of data.results){
    const median=(side,metric='elapsed')=>{
        const sorted=sample.pairs.map(p=>p[side][metric]).sort((a,b)=>a-b);
        return (sorted[5]+sorted[6])/2;
    };
    console.log('Frontend',sample.json,'bytes, ST',median('st'),'VT',median('vt'));
    if(probe==='read-save.mjs')console.log('Save (ms) ST',median('st','save'),'VT',median('vt','save'));
}
fs.writeFileSync(process.env.VT_PROOF+'/results.json',JSON.stringify(data,null,2)+'\n');
