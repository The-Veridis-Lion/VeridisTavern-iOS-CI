import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export function pageReadiness(acceptOnboarding) {
    const stage = globalThis.__TAURITAVERN_STARTUP_STAGE__;
    const documentReady = ['loading', 'interactive', 'complete'].includes(document.readyState) ? document.readyState : 'other';
    const visible = document.visibilityState === 'visible';
    const nativeIos = globalThis.__TAURITAVERN_HOST__?.platform === 'ios';
    const invokeReady = typeof (globalThis.__TAURI__?.core ?? globalThis.__TAURI_INTERNALS__)?.invoke === 'function';
    const assetsReady = globalThis.__TAURI_RUNNING__ === true && typeof globalThis.SillyTavern?.getContext === 'function';
    const appFull = stage === 'full' && !document.querySelector('#tt-startup-status-overlay');
    const startupFailed = Boolean(document.querySelector('#tt-startup-failure'));
    const dialog = document.querySelector('dialog.popup[open]');
    const onboarding = Boolean(dialog?.querySelector('.popup-content .onboarding #onboarding_ui_language_select') &&
        dialog.querySelector('textarea.popup-input'));
    let acceptedOnboarding = false;
    if (acceptOnboarding && onboarding && stage === 'full' && !appFull && !startupFailed &&
        documentReady === 'complete' && visible && nativeIos && invokeReady && assetsReady) {
        const button = dialog.querySelector('button.popup-button-ok[data-result="1"]:not(:disabled)');
        if (button?.getClientRects().length) {
            button.click();
            acceptedOnboarding = true;
        }
    }
    return { documentReady, visible, nativeIos, invokeReady, assetsReady, appFull, startupFailed,
        stage: ['shell', 'core', 'full'].includes(stage) ? stage : 'unknown', onboarding, acceptedOnboarding };
}

function pilot(socketPath, method, params, record) {
    return new Promise((resolve, reject) => {
        if(record)record[1]=performance.now();
        const socket = net.createConnection(socketPath);
        let pending = '';
        const timer = setTimeout(() => finish(Error('pilot-timeout')), 12000);
        function finish(error, result) {
            if(record&&!record[3]){record[3]=performance.now();record[4]=+!error;}
            clearTimeout(timer);
            socket.destroy();
            if (error) reject(error);
            else resolve(result);
        }
        socket.setEncoding('utf8');
        socket.once('connect', () => socket.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n'));
        socket.once('error', () => finish(Error('pilot-connection-error')));
        socket.once('end', () => finish(Error('pilot-incomplete-reply')));
        socket.on('data', chunk => {
            if(record&&!record[2])record[2]=performance.now();
            pending += chunk;
            // One batch contains six complete generated HTML replies of up to 12,480 input characters each.
            if (pending.length > 512 * 1024) return finish(Error('pilot-unexpected-reply-size'));
            const newline = pending.indexOf('\n');
            if (newline === -1) return;
            try {
                const data = JSON.parse(pending.slice(0, newline));
                if (data.error) return finish(Error('pilot-eval-error-' + Number(data.error.code)));
                if (data.jsonrpc !== '2.0' || data.id !== 1) return finish(Error('pilot-envelope'));
                finish(null, data.result);
            } catch {
                finish(Error('pilot-unexpected-reply'));
            }
        });
    });
}

async function connect(stateFile) {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(state.bundleId === 'com.tauritavern.client' &&
        /^\/tmp\/vtios\.[a-zA-Z0-9]+\/tauri-pilot-com\.tauritavern\.client\.sock$/.test(state.pilotSocket), 'simulator-state');
    const rpc = (method, params) => pilot(state.pilotSocket, method, params);
    const evalMain = script => rpc('eval', { window: 'main', script });
    const pong = await rpc('ping');
    assert.ok(pong?.status === 'ok' && pong.plugin_version === '0.8.1', 'pilot-version');
    const start = Date.now(), resolveBy = start + 240_000;
    let lastStage;

    let readiness;
    let onboardingAccepted = false;
    while (Date.now() < resolveBy) {
        const status = await evalMain(`(${pageReadiness.toString()})(${!onboardingAccepted})`).catch(() => null);
        if (status) {
            readiness = status;
            const label = [status.stage, !!status.onboarding, !!status.appFull].join('/');
            if (lastStage !== label) console.error('boot', Date.now() - start, label);
            lastStage = label;
        }
        if (status?.acceptedOnboarding === true) onboardingAccepted = true;
        if (status?.startupFailed || (status?.documentReady === 'complete' && status.visible &&
            status.nativeIos && status.invokeReady && status.assetsReady && status.appFull)) break;
        await delay(750);
    }
    if (!readiness?.appFull || readiness.startupFailed || readiness.documentReady !== 'complete' ||
        !readiness.visible || !readiness.nativeIos || !readiness.invokeReady || !readiness.assetsReady) {
        console.error('native-startup-phase', JSON.stringify({ ...readiness, onboardingAccepted }));
        throw Error(readiness?.startupFailed ? 'native-ios-startup-failed' : 'native-ios-app-not-ready');
    }

    return evalMain;
}

async function measureDraft() {
    const report=window.__vtDraft={phase:0,hidden:null,events:0};
    const {getCurrentUserHandle}=await import(new URL('/scripts/user.js',location.href).href);
    const key=getCurrentUserHandle()+'_userInput';
    const box=document.querySelector('#send_textarea');
    const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
    const edit=value=>{
        box.value=value;
        box.dispatchEvent(new InputEvent('input',{bubbles:true,
            inputType:value?'insertText':'deleteContentBackward',data:value||null}));
    };
    box.addEventListener('input',()=>{report.events++;});
    const checkValue=()=>Number(localStorage.getItem(key)===box.value);
    const first='海边的列车';
    edit(first);
    await sleep(680);
    report.normal=[checkValue(),Number(box.value===first)];
    const sample=async value=>{
        edit(value);
        const t=performance.now(),before=checkValue();
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
        const synchronous=checkValue();
        await Promise.resolve();
        await Promise.resolve();
        const immediate=checkValue(),ms=performance.now()-t;
        await sleep(680);
        return [before,immediate,checkValue(),Math.round(ms),synchronous];
    };
    report.pending=await sample('海边的列车到站了。');
    report.cleared=await sample('');
    edit('站台');
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    report.repeat=[checkValue()];
    await Promise.resolve();
    edit('站台旁的灯塔');
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    report.repeat.push(checkValue());
    await sleep(680);
    report.repeat.push(checkValue());
    // Replay an extension's silent update after an early hide without
    // contacting a translation service or changing any registered handler.
    const silent=async update=>{
        edit('station');
        const t=performance.now(),events=report.events;
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
        const early=checkValue();
        await sleep(90);
        const before=checkValue();
        window.jQuery(box).val(update);
        const elapsed=Math.round(performance.now()-t);
        const expected=Number(box.value===update);
        await sleep(650);
        return [early,before,elapsed,report.events-events,expected,checkValue(),Number(box.value===update)];
    };
    report.silent=[await silent('站台'),await silent('')];
    report.phase=1;
    let n=0,last=0,id;
    const tick=()=>{
        if(document.hidden || n>=300){clearInterval(id);return;}
        n++;
        edit('下一站，港口。'+n);
        last=performance.now();
    };
    const pause=()=>{
        if(!document.hidden||report.hidden)return;
        clearInterval(id);
        const at=performance.now(),before=checkValue();
        report.hidden=[n,Math.round(at-last),before,null,null];
    };
    const afterPause=()=>{
        if(!document.hidden || !report.hidden || report.hidden[3]!==null)return;
        report.hidden[3]=checkValue();
        report.hidden[4]=Math.round(performance.now()-last)-report.hidden[1];
    };
    document.addEventListener('visibilitychange',pause,true);
    document.addEventListener('visibilitychange',afterPause);
    window.__vtFinish=()=>{
        clearInterval(id);
        document.removeEventListener('visibilitychange',pause,true);
        document.removeEventListener('visibilitychange',afterPause);
        report.resume=[n,Number(box.value==='下一站，港口。'+n),checkValue(),Number(!document.hidden)];
        report.phase=2;
    };
    tick();
    id=setInterval(tick,90);
}

const [variant,file,ordinal]=process.argv.slice(2);
const output=process.env.PACKAGE_READS;
const prior=fs.existsSync(output)?JSON.parse(fs.readFileSync(output,'utf8')):[];
assert.equal(prior.length,Number(ordinal)-1);
const {udid,pilotSocket,bundleId}=JSON.parse(fs.readFileSync(file,'utf8'));
const sim=(...args)=>execFileSync('xcrun',['simctl',...args],{
    env:{...process.env,SIMCTL_CHILD_XDG_RUNTIME_DIR:path.dirname(pilotSocket),SIMCTL_CHILD_RUST_LOG:'warn'}});
const snapshot=row=>fs.writeFileSync(output,JSON.stringify([...prior,row])+'\n');
const run=await connect(file);
assert.equal(await run(`(()=>{(${measureDraft.toString()})().catch(()=>window.__vtDraft.failed=1);return true;})()`),true);
let row={variant};
for(let i=0;i<90;i++){
    await delay(500);
    row={variant,...await run('window.__vtDraft')};
    if(row.phase===1 || row.failed)break;
}
snapshot(row);
assert.equal(row.phase,1);
assert.equal(row.silent.length,2);
for(const [early,before,elapsed,newEvents,expected,stored,text] of row.silent){
    assert.ok(elapsed<300 && elapsed>=0);
    assert.deepEqual([newEvents,expected,stored,text],[0,1,1,1]);
    if(variant==='G24')assert.deepEqual([early,before],[1,1]);
}
assert.deepEqual(row.normal,[1,1]);
for(const trial of [row.pending,row.cleared]){
    assert.equal(trial[0],0);
    assert.equal(trial[2],1);
    if(variant==='G24')assert.deepEqual([trial[1],trial[4]],[1,1]);
}
if(variant==='G24')assert.deepEqual(row.repeat,[1,1,1]);
// Switch to another app on the same simulator. An observed visibility
// transition is required for the background result, even if pagehide passed.
sim('launch',udid,'com.apple.Preferences');
await delay(1100);
sim('launch',udid,bundleId);
await delay(1000);
row={variant,...await run('(()=>{window.__vtFinish();return window.__vtDraft;})()')};
const h=row.hidden;
row.liveSwitch=!!(h && h[0]>0 && h[0]===row.resume[0] && h[1]<300 && h[2]===0 && h[4]!==null && h[1]+h[4]<300);
snapshot(row);
assert.equal(row.phase,2);
assert.equal(row.resume[1],1);
assert.equal(row.resume[3],1);
const n=row.resume[0];
assert.ok(Number.isSafeInteger(n)&&n>0);
await delay(750);
sim('terminate',udid,bundleId);
sim('launch',udid,bundleId);
for(let i=0;i<120;i++){
    try{if((await pilot(pilotSocket,'ping'))?.status==='ok')break;}catch{}
    await delay(500);
}
const next=await connect(file);
await delay(900);
row.reopened=await next(`document.querySelector('#send_textarea').value==='下一站，港口。'+${n}`);
snapshot(row);
process.stdout.write(JSON.stringify(row)+'\n');
assert.equal(row.reopened,true);
if(row.liveSwitch && variant==='G24')assert.deepEqual([row.hidden[3],row.resume[2]],[1,1]);
