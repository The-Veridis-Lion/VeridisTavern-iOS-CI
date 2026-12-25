import fs from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {callPilot} from '../icon-check/pilot.mjs';

const [mode,target] = process.argv.slice(2);
const code=fs.readFileSync('sessions.js','utf8');
const counts={trials:7,streams:5,extras:5};
// Both apps emit APP_READY only after onboarding and extension bootstrap.
// The event emitter also replays it to a late subscriber.
function readyForTest() {
    const ctx=window.SillyTavern?.getContext?.();
    if(!ctx?.eventSource||!ctx.event_types?.APP_READY)return false;
    if(!window.testReadyListener){
        window.testReadyListener=true;
        ctx.eventSource.on(ctx.event_types.APP_READY,()=>{window.testReadyEvent=true;});
    }
    return window.testReadyEvent===true && !document.querySelector('#loader,dialog[open]') && document.visibilityState==='visible';
}
const driver=side=>'(()=>{'+code+'\n'+
    'window.runState={step:"ready"};sessions("'+side+'",'+JSON.stringify(counts)+').then(r=>{runState.result=r;runState.step="done";},e=>{runState.error=String(e).slice(0,220)+" "+String(e?.stack).split("\\n")[0].slice(0,160)});return true;})()';

if(mode==='prepare'){
    const dir=process.env.ST_DIR;
    const profile=process.env.RUNNER_TEMP+'/synthetic/default-user';
    fs.mkdirSync(profile,{recursive:true});
    const settings=JSON.parse(fs.readFileSync(dir+'/default/content/settings.json'));
    Object.assign(settings,{firstRun:false,auto_connect:false,main_api:'openai'});
    Object.assign(settings.power_user??={},{chat_truncation:12});
    fs.writeFileSync(profile+'/settings.json',JSON.stringify(settings));
    const config=fs.readFileSync(dir+'/default/config.yaml','utf8')
        .replaceAll('autoUpdate: true','autoUpdate: false')
        .replaceAll('autoDownload: true','autoDownload: false')
        .replaceAll('enableDownloadableTokenizers: true','enableDownloadableTokenizers: false')
        .replaceAll('enableServerPluginsAutoUpdate: true','enableServerPluginsAutoUpdate: false')
        .replaceAll('skipContentCheck: false','skipContentCheck: true');
    fs.writeFileSync(dir+'/config.yaml',config);
    fs.writeFileSync(target+'/test.js',[
        '(()=>{if(location.origin!=="http://127.0.0.1:18791")return;',
        'window.runState={step:"app-start"};',
        'const send=()=>webkit.messageHandlers.progress.postMessage(JSON.stringify(runState));',
        'send();let prev;setInterval(()=>{if(prev!==runState.step||runState.error){send();prev=runState.step;}},420);',
        readyForTest.toString(),
        'const ready=setInterval(()=>{if(!readyForTest())return;',
        'clearInterval(ready);setTimeout(()=>{'+driver('st')+'},3500);},300);})();'
    ].join('\n'));
    process.exit(0);
}

const js=script=>callPilot(target+'/tauri-pilot-com.veridistavern.client.sock','eval',{window:'main',script});
if(mode==='vt'){
    let ready=false;
    for(let i=0;i<220;i++){
        try{
            ready=await js('(()=>{'+readyForTest.toString()+';return ('+function(){
                localStorage.setItem('tt:notification-permission-rejection-count','3');
                const wizard=document.querySelector('dialog[open] .onboarding');
                if(wizard){wizard.closest('dialog').querySelector('.popup-button-ok')?.click();return false;}
                return readyForTest();
            }.toString()+')()})()');
            if(ready)break;
        }catch{}
        await wait(500);
    }
    if(!ready)throw Error('VT startup timeout');
    await wait(3500);
    await js(driver(mode));
}
let step='',changed=Date.now();
for(let n=0;n<1200;n++){
    let state;
    try{
        state=JSON.parse(mode==='st'?fs.readFileSync(target,'utf8'):await js('JSON.stringify({step:runState.step,error:runState.error})'));
    }catch(e){
        if(Date.now()-changed>90000)throw e;
        await wait(500);continue;
    }
    if(step!==state.step || state.error){
        step=state.step;changed=Date.now();
        console.log(mode,step);
        if(mode==='vt')state=JSON.parse(await js('JSON.stringify(runState)'));
        if(state.result){
            const result={...state.result,config:counts,runtime:process.env.VT_RUNTIME,appInput:mode==='st'?process.env.ST_SHA:process.env.VT_SOURCE_SHA,probe:process.env.GITHUB_SHA,step:state.step};
            fs.writeFileSync(process.env.VT_PROOF+'/'+mode+'.json',JSON.stringify(result)+'\n');
        }
        if(state.error)throw Error(step+' '+state.error);
        if(state.step==='done'){
            console.log(JSON.stringify(state.result.tests));
            for(const [name,rows] of Object.entries(state.result.measures)){
                const one=rows[0];
                console.log(name,rows.length,JSON.stringify({...one,parts:one.parts?.length,gaps:one.gaps?.length}));
            }
            process.exit(0);
        }
    }
    if(Date.now()-changed>90000)throw Error('Stalled at '+step);
    await wait(500);
}
throw Error('Run timeout');
