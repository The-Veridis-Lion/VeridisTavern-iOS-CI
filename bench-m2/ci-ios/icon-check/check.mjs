import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {callPilot} from './pilot.mjs';

const [, , mode, id, socketDir, out, tester] = process.argv;
const bundle = 'com.veridistavern.client';
const choices = ['RosePath','ForestPath','DuskPath','RoseCurtain','ForestCurtain','DuskCurtain'];
const sim = (...args) => execFileSync('xcrun',['simctl',...args],{env:{...process.env,SIMCTL_CHILD_XDG_RUNTIME_DIR:socketDir}, encoding:'utf8',stdio:['ignore','pipe','pipe']});
const js = script => callPilot(socketDir+'/tauri-pilot-'+bundle+'.sock','eval',{window:'main',script});
const snap = name => sim('io',id,'screenshot',out+'/'+name+'.png');
const active = '#tt-settings-app-icon button[aria-pressed="true"]';
const signal = name => fs.writeFileSync(tester+'/'+name,'1');
const record = data => {
    console.log('VTICON',JSON.stringify(data));
    fs.appendFileSync(out+'/events.jsonl',JSON.stringify(data)+'\n');
};
async function until(label, read, seconds) {
    let last;
    const end=Date.now()+seconds*1000;
    while(Date.now()<end) {
        try { const result=await read(); if(result)return result; }
        catch(error){last=error.message}
        await delay(450);
    }
    throw Error(label+' timeout '+(last??''));
}
const ack = name => until(name,()=>fs.existsSync(tester+'/'+name),90);
async function init() {
    let previous='';
    await until('open settings',async ()=>{
        const state = await js('('+function(){
            localStorage.setItem('tt:notification-permission-rejection-count','3');
            const doc=document;
            const start=doc.querySelector('dialog[open] .onboarding');
            if(start) {
                start.closest('dialog').querySelector('.popup-button-ok')?.click();
                return 'welcome';
            }
            if(doc.querySelector('#tt-settings-app-icon button[aria-pressed="true"]'))return 'visible';
            if(doc.querySelector('.tt-settings-root'))return 'settings';
            if(!window.SillyTavern?.getContext?.()||doc.getElementById('loader'))return 'loading';
            if(doc.querySelector('dialog[open]'))return 'dialog';
            const open=doc.getElementById('tauritavern_settings_button');
            if(open&&(!window.vtTried || performance.now()-window.vtTried>12000)) {
                window.vtTried=performance.now();
                open.click();
            }
            return 'opening';
        }.toString()+')()');
        if(state!==previous){console.log('phase',state);previous=state;}
        return state==='visible';
    },330);
    const loaded=await until('six previews',async()=>{
        const r=await js('JSON.stringify(Array.from(document.querySelectorAll("#tt-settings-app-icon button"),b=>[b.dataset.appIcon,b.querySelector("img").naturalWidth]))');
        const items=JSON.parse(r);
        return items.length===6&&items.every(([_,width])=>width>0)&&items;
    },25);
    assert.deepEqual(loaded.map(x=>x[0]),choices);
    console.log('Version panel',await js('JSON.stringify(["tauritavern_version_number","tauritavern_git_info"].map(id=>document.getElementById(id)?.textContent?.trim()))'));
    await js('document.querySelector("#tt-settings-app-icon").scrollIntoView({block:"nearest"});true');
    await delay(850);
}
async function verify(name,stage){
    const ui=await until('selected '+name,async()=>await js('document.querySelector('+JSON.stringify(active)+')?.dataset.appIcon')===name&&name,35);
    // Read the UIKit choice once more independently from the state of the React control.
    await js('window.vtRead=null;window.__TAURI__.core.invoke("ios_app_icon",{name:null}).then(x=>window.vtRead=x,e=>window.vtRead="error");true');
    const system=await until('read iOS',()=>js('window.vtRead'),20);
    record({stage,ui,system});
    assert.equal(system,name);
}
async function home(n) {
    signal('home-'+n);
    await ack('back-'+n);
    await delay(850);
}
async function select(name,n) {
    assert.equal(await js('(()=>{const el=document.querySelector('+JSON.stringify('#tt-settings-app-icon button[data-app-icon="'+name+'"]')+');if(!el||el.disabled)return false;el.click();return true})()'),true);
    await delay(1250);
    if(tester) {
        signal('notice-'+n);
        await ack('dismissed-'+n);
    }
    await verify(name,'change');
    await delay(450);
    snap('Settings-'+n+'-'+name);
    if(tester)await home(n);
}
async function relaunch(name) {
    sim('terminate',id,bundle);
    await delay(1200);
    sim('launch',id,bundle);
    await init();
    await verify(name,'relaunch');
    snap('Relaunch-'+name);
}
try {
    if(mode==='start') {
        await init();
        await verify(choices[0],'fresh');
        snap('Settings-0-RosePath');
    } else {
        if(tester)await home(0);
        for(let i=1;i<choices.length;i++)await select(choices[i],i);
        await relaunch(choices.at(-1));
        await select(choices[0],choices.length);
        await relaunch(choices[0]);
    }
} catch(error){
    try{snap('Failed-'+mode)}catch{}
    try{console.log('diagnosis',await js('JSON.stringify({host:window.__TAURITAVERN_HOST__?.platform,settings:!!document.querySelector(".tt-settings-root"),dialog:document.querySelectorAll("dialog[open]").length,error:document.querySelector(".tt-settings-root [role=alert]")?.textContent,icons:document.querySelectorAll("#tt-settings-app-icon button").length,active:document.querySelector("#tt-settings-app-icon [aria-pressed=true]")?.dataset.appIcon,busy:document.getElementById("tt-settings-app-icon")?.getAttribute("aria-busy")})'))}catch{}
    throw error;
} finally {if(tester)signal('done')}
