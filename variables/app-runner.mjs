import fs from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {callPilot} from '../bench-m2/ci-ios/icon-check/pilot.mjs';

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
const html=fs.readFileSync('bench.html','utf8');
const readers=html.slice(html.indexOf('const readers ='),html.indexOf('async function compare(')).replaceAll('return { jsonlStreamToPayload,','return { parseChatMessage: typeof parseChatMessage==="function"?parseChatMessage:null, jsonlStreamToPayload,');
const action=fs.readFileSync('screen.mjs','utf8');
const script='(()=>{'+readers+'\n'+action+'\nwindow._timelineStep="init";nativeRun(readers).then(()=>window._timelineStep="done",error=>{window._timelineError=String(error.message).slice(0,220);});return true;})()';
await js(script);
let previous='';
await until(async()=>{
    const state=await js('JSON.stringify([window._timelineStep,window._timelineError,window._timelineResults?.length,window._timelineResults?.at(-1)?.timings.length])');
    const [key,error]=JSON.parse(state);
    if(state!==previous)console.log('Timeline',state);
    previous=state;
    return key==='done'||error;
},180);
const rows=JSON.parse(await js('JSON.stringify(window._timelineResults||[])'));
for(const {large,timings} of rows){
    for(const pair of timings)console.log('VT_SCREEN '+JSON.stringify({large,pair}));
}
if(await js('!!window._timelineError') || rows.length!==2)throw Error('Incomplete timing run');
