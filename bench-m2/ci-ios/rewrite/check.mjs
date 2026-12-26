// Clean simulator profiles only. Both archives use the same VT build and generated messages.
import fs from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {callPilot} from '../icon-check/pilot.mjs';

const id=process.argv[2], app='com.veridistavern.client', folder='Veridis-Rewrite-local';
const sim=(...args)=>execFileSync('xcrun',['simctl',...args],{encoding:'utf8'}).trim();
const before='3.5.5',after='3.5.6';
const hashes={
    [before]:'835e6fc8bc17e9e984cb83b367aec4192871735d659f7e34ac5239a446d34b44',
    [after]:'8bccf47bc3deb5ba2c5d0d91649900e0919f216c13a25a4d67f31ef303839e93',
};
const report={app:'1.0.1',build:51859178087,probe:process.env.GITHUB_SHA,runtime:process.env.VT_RUNTIME,hashes,samples:[]};
const save=()=>fs.writeFileSync('evidence/comparison.json',JSON.stringify(report,null,2)+'\n');

function installObserver() {
    if(window.rewriteClock)return true;
    const clock=window.rewriteClock={attached:performance.now()};
    localStorage.setItem('tt:notification-permission-rejection-count','3');
    function observe(){
        const rescue=document.querySelector('#tt-safe-mode')?.shadowRoot?.querySelector('button[name="normal"]');
        if(rescue){clock.prompt=true;rescue.click();}
        const wizard=document.querySelector('dialog[open] .onboarding');
        if(wizard){wizard.closest('dialog').querySelector('.popup-button-ok')?.click();}
        let ctx;
        try{ctx=window.SillyTavern?.getContext?.();}catch{}
        if(!clock.listening&&ctx?.event_types?.APP_READY){
            clock.listening=true;
            ctx.eventSource.on(ctx.event_types.APP_READY,()=>{clock.ready=performance.now()});
        }
        if(!clock.ui&&document.querySelector('#blai-purifier-popup')&&document.querySelector('#blai-wand-btn-panel')){
            clock.ui=performance.now();
        }
        if(!clock.home&&clock.ready&&!document.querySelector('#loader,dialog[open],#tt-startup-status-overlay')&&document.visibilityState==='visible'){
            clock.home=performance.now();
        }
        if(!clock.home||!clock.ui)requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
    return true;
}

// Prepare the same native storage fixture on every clean install, before installing the plugin.
async function sample(version,avatar,cycle) {
    const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
    const frame=()=>new Promise(ok=>requestAnimationFrame(ok));
    const check=(ok,why)=>{if(!ok)throw Error(why)};
    const load=p=>import(new URL('/'+p,location.href).href);
    const clock=window.rewriteClock;
    const until=async(test,message)=>{
        const end=performance.now()+60000;
        while(!test()){if(performance.now()>end)throw Error(message);await frame();}
    };
    await until(()=>clock.home,'home not ready');
    const main=await load('script.js');
    const {power_user:prefs}=await load('scripts/power-user.js');
    const {extensionNames,getExtensionManifest,extension_settings}=await load('scripts/extensions.js');
    const name='Sample',fileName='sample-1001';
    Object.assign(prefs,{auto_load_chat:false,chat_truncation:12,cold_swipes_enabled:false});
    if(!version){
        const response=await fetch('/api/characters/create',{method:'POST',headers:main.getRequestHeaders(),
            body:JSON.stringify({ch_name:name,description:'Generated test',first_mes:'Hello'})});
        check(response.ok,'character creation');
        avatar=(await response.text()).trim();
        await main.getCharacters();
        const payload=[{chat_metadata:{integrity:'sample-1001'}}];
        for(let i=0;i<1001;i++){
            const data={score:i+500,items:Array.from({length:160},(_,j)=>({name:'item'+j,index:i,score:j,active:true,tag:'wood'}))};
            const mes='Sample '+i+' A walk in the park.';
            payload.push({name,mes,is_user:false,is_system:false,extra:{},send_date:'2026-01-01T12:00:00Z',
                swipe_id:1,swipes:['alternate',mes],swipe_info:[{extra:{}},{extra:{}}],
                variables_initialized:[true,true],variables:[{score:73},data]});
        }
        const {saveCharacterChatPayload}=await load('scripts/tauri/chat/transport.js');
        await saveCharacterChatPayload({characterName:name,avatarUrl:avatar,fileName,payload,force:true});
        await main.saveSettings();
        return {avatar};
    }
    const key='third-party/Veridis-Rewrite-local';
    await until(()=>clock.ui&&document.querySelector('#blai-wand-btn-panel'),'Rewrite UI missing');
    check(extensionNames.filter(x=>x.startsWith('third-party/')).length===1,'extension count');
    check(getExtensionManifest(key)?.version===version,'manifest mismatch');
    check(!extension_settings.disabledExtensions?.includes(key),'disabled plugin');
    check(document.querySelectorAll('#blai-purifier-popup').length===1,'duplicate UI');
    const index=main.characters.findIndex(c=>c.avatar===avatar);
    check(index>=0,'character missing');
    check(main.getCurrentChatId()!==fileName,'unexpected automatic chat load');
    const start=performance.now();
    const visible=async()=>{
        const last=()=>document.querySelector('#chat > .mes[mesid="1000"] .mes_text');
        await until(()=>last()?.textContent.includes('Sample 1000')&&last().getBoundingClientRect().height>0,'no visible message');
        return performance.now();
    };
    const [body]=await Promise.all([visible(),main.selectCharacterById(index,{chatFile:fileName})]);
    const done=performance.now();
    const verify=()=>{
        check(main.chat.length===1001,'message count');
        check(document.querySelectorAll('#chat > .mes').length===12,'mounted rows');
        check(main.chat[0].variables[0].score===73&&main.chat.at(-1).variables[1].score===1500,'variables');
        check(main.chat.at(-1).mes==='Sample 1000 A walk in the park.','message changed');
    };
    verify();
    const result={version,cycle,attached:clock.attached,ready:clock.ready,home:clock.home,ui:clock.ui,
        selected:start,body,open:body-start,done:done-start,safePrompt:!!clock.prompt};
    const config=extension_settings.ultimate_purifier_ai_rewrite;
    check(config,'Rewrite settings missing');
    config.guidedTourSeen.main=true;
    const popup=document.querySelector('#blai-purifier-popup');
    document.querySelector('#blai-wand-btn-panel').click();
    window.jQuery(popup).finish();
    check(popup.getBoundingClientRect().height>0,'panel did not open');
    for(const tab of ['ai','clean','tools','overview']){
        popup.querySelector('[data-page-target="'+tab+'"]').click();
        check(popup.querySelector('.page-panel.active')?.dataset.page===tab,'tab '+tab);
    }
    popup.querySelector('#blai-close-btn').click();
    window.jQuery(popup).finish();
    check(getComputedStyle(popup).display==='none','panel did not close');
    result.panel=true;
    main.chat[0].variables[1].score=501+cycle;
    await main.saveChatConditional();
    await main.reloadCurrentChat();
    await frame();await frame();
    verify();
    check(main.chat[0].variables[1].score===501+cycle,'save/reload');
    result.persisted=501+cycle;
    result.rows=main.chat.length;
    result.mounted=document.querySelectorAll('#chat > .mes').length;
    await wait(320);
    return result;
}

async function launch(version,avatar,cycle) {
    const socket=fs.mkdtempSync('/tmp/rewrite.');
    const js=script=>callPilot(join(socket,'tauri-pilot-'+app+'.sock'),'eval',{window:'main',script});
    execFileSync('xcrun',['simctl','launch',id,app],{env:{...process.env,SIMCTL_CHILD_XDG_RUNTIME_DIR:socket}});
    let state=null,previous='',lastError='';
    try {
        for(let i=0;i<440;i++){
            try{
                const script='(()=>{('+installObserver.toString()+')();if(!window.rewriteJob){window.rewriteJob={};('+
                    sample.toString()+')(...'+JSON.stringify([version,avatar,cycle])+').then(value=>rewriteJob.value=value,e=>rewriteJob.error=String(e).slice(0,200))}return true})()';
                if(!state)await js(script);
                const raw=await js('JSON.stringify({...window.rewriteJob,clock:window.rewriteClock})');
                state=JSON.parse(raw);
                if(!state.clock){state=null;await delay(100);continue;}
            }catch(e){lastError=String(e).slice(0,100);state=null;await delay(230);continue;}
            if(state.error)throw Error(state.error);
            if(state.value)return state.value;
            const next=JSON.stringify(state.clock);
            if(next!==previous){console.log(version,cycle,next);previous=next;}
            await delay(250);
        }
        throw Error('Timeout '+lastError);
    } finally {
        if(version&&cycle===0)try{sim('io',id,'screenshot','evidence/'+version+'.png')}catch{}
        if(!state?.value)try{sim('io',id,'screenshot','evidence/failure.png')}catch{}
        await delay(1000);
        try{sim('terminate',id,app)}catch{}
    }
}

const plan=[before,after,after,before];
for(const [block,version] of plan.entries()){
    console.log('Fresh profile',block,version);
    if(block){
        sim('uninstall',id,app);
        sim('install',id,join(process.env.RUNNER_TEMP,'client/TauriTavern.app'));
    }
    const {avatar}=await launch(null,null,0);
    const container=sim('get_app_container',id,app,'data');
    const paths=fs.readdirSync(container,{recursive:true}).filter(name=>name==='data/default-user'||name.endsWith('/data/default-user'));
    console.log('Synthetic profile paths:',paths);
    assert.equal(paths.length,1,'expected a single fresh data/default-user');
    const user=join(container,paths[0]);
    const zip=join(import.meta.dirname,'Veridis-Rewrite-VT-'+version+'-import.zip');
    assert.equal(createHash('sha256').update(fs.readFileSync(zip)).digest('hex'),hashes[version]);
    const temp=fs.mkdtempSync(join(process.env.RUNNER_TEMP,'rewrite-'));
    execFileSync('ditto',['-x','-k',zip,temp]);
    const source=join(temp,'data/default-user/extensions',folder);
    assert.equal(JSON.parse(fs.readFileSync(join(source,'manifest.json'))).version,version);
    const target=join(user,'extensions',folder);
    assert(!fs.existsSync(target));
    fs.cpSync(source,target,{recursive:true,force:false,errorOnExist:true});
    for(let cycle=0;cycle<3;cycle++){
        const value=await launch(version,avatar,cycle);
        console.log(JSON.stringify({...value,block}));
        report.samples.push({...value,block});
        save();
    }
}
assert.equal(report.samples.length,12);
assert(report.samples.every(x=>x.panel&&x.rows===1001&&x.mounted===12&&x.persisted===501+x.cycle));
report.done=true;
save();
