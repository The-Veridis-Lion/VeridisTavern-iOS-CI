// Node 24 on macOS. node sample.mjs <WebContent PID> <Documents> <summary.json>
// The shell pipeline gives sample a POSIX pipe, never a stack file. Only the
// selected WebContent main thread enters the histogram. Counts are not ms.
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
const exec = promisify(execFile);

const stages = {
    script: /\bJSC::|\bllint_|\bjs_trampoline|JavaScriptCore::/,
    style: /WebCore::.*(?:resolveStyle|recalcStyle|Style::|StyleResolver|SelectorChecker|adjustRenderStyle|updateStyle|styleForElement|StyleBuilder)/i,
    layout: /WebCore::.*(?:layout|LineBuilder|computePreferredLogicalWidths|LineBreaker|lineWidth|InlineFormattingContext)/i,
    paint: /WebCore::.*(?:paint|draw|displayList|graphicsContext)|CGContext(?:Draw|Fill)|CoreGraphics.*draw/i,
    layer: /(?:WebKit|WebCore)::.*(?:RemoteLayerTree|LayerFlush|DrawingArea|GraphicsLayer|Compositing|flushLayers)|CA::Transaction::commit/i,
    ipc: /IPC::(?:Connection|MessageSender)|WebKit::.*(?:sendSync|waitFor)/,
    wait: /mach_msg2?_trap|__CFRunLoopServiceMachPort|kevent64|semaphore_wait_trap|__psynch_cvwait|__ulock_wait/,
};
const paths = {
    js: stages.script, inStyle: stages.style, inLayout: stages.layout, inPaint: stages.paint, inLayer: stages.layer,
    heapAll: /JSC::.*Heap::/,
    gcPath: /JSC::.*(?:Heap::(?:collect(?:Now|Sync|Async)?\(|waitForCollection|stopIfNecessarySlow|run[A-Za-z]+Phase|markRoots|sweep)|SlotVisitor::(?:drain|visit|append)|MarkStack|GCThread|Collector::)/,
    gcWait: /JSC::Heap::(?:waitForCollection|stopIfNecessarySlow)/,
};
const classifiers = Object.entries(stages);
const tags = Object.entries(paths);
function histogram(raw) {
    const counts = {samples:0, other:0};
    for (const key of [...Object.keys(stages), ...Object.keys(paths)]) counts[key] = 0;
    const start = raw.indexOf('Call graph:');
    if (start < 0) return null;
    const stack = [];
    let main = false, valid = true;
    function pop() {
        const {own, stage, mask} = stack.pop();
        if (own < 0) valid = false;
        counts[stage] += own;
        for (let i = 0; i < tags.length; i++) if (mask & (1 << i)) counts[tags[i][0]] += own;
    }
    for (const line of raw.slice(start + 'Call graph:'.length).split('\n')) {
        if (line.trim() && !/^\s/.test(line)) break;
        const thread = /^\s+(\d+)\s+Thread_[^\s:]+(.*)$/.exec(line);
        if (thread) {
            if (main) break;
            main = /com\.apple\.main-thread\b/.test(thread[2]);
            if (main) counts.samples = Number(thread[1]);
            continue;
        }
        if (!main) continue;
        const match = /^([\s+!|:.]+?)(\d+)\s+(.*)$/.exec(line);
        if (!match) continue;
        const [, indent, hits, frame] = match;
        while (stack.length && stack.at(-1).depth >= indent.length) pop();
        const parent = stack.at(-1);
        if (parent) parent.own -= Number(hits);
        // Exclusive category is the deepest recognized frame. Paths can overlap.
        const stage = classifiers.find(([, re]) => re.test(frame))?.[0] ?? parent?.stage ?? 'other';
        let mask = parent?.mask ?? 0;
        for (let i = 0; i < tags.length; i++) if (tags[i][1].test(frame)) mask |= 1 << i;
        stack.push({depth:indent.length, own:Number(hits), stage, mask});
    }
    while (stack.length) pop();
    const total = classifiers.reduce((sum, [key]) => sum + counts[key], counts.other);
    return valid && total > 0 && total === counts.samples ? counts : null;
}

async function identity(pid) {
    const {stdout} = await exec('/bin/ps', ['-ww', '-p', pid, '-o', 'lstart=,comm='], {timeout:1500});
    const id = stdout.trim();
    return /[\/\s](?:com\.apple\.)?WebKit\.WebContent(?:\.Development)?$/.test(id) ? id : '';
}
async function capture(row, pid, expected, deadline) {
    try {
        if (!expected || await identity(pid) !== expected) return 'pid-mismatch';
        const job = exec('/bin/bash', ['-o','pipefail','-c',
            '/usr/bin/sample "$1" 3 9 -file /dev/stdout | /bin/cat', 'sample-webcontent', pid],
            {timeout:Math.max(1, Math.min(30000, deadline-Date.now())), maxBuffer:32*1024*1024});
        let pending = '';
        job.child.stderr.on('data', chunk => {
            pending = (pending + chunk).slice(-2048);
            if (!row.startMs && /Sampling process|Sampling analysis/i.test(pending)) row.startMs = Date.now();
            if (!row.endMs && /Sampling completed|processing symbols/i.test(pending)) row.endMs = Date.now();
        });
        const {stdout} = await job;
        if (await identity(pid) !== expected) return 'pid-mismatch';
        row.stats = histogram(stdout);
        if (!row.stats) return 'missing-graph';
        // Never use symbolication completion time as the sampling end.
        return row.startMs && row.endMs > row.startMs ? 'observed' : 'missing-clock';
    } catch {
        return 'unavailable';
    }
}

async function monitor(has, sample, deadline, pause = delay) {
    const rows = Array.from({length:4}, (_, round) =>
        ({round, status:'missing-marker', markerMs:0, startMs:0, endMs:0, stats:null}));
    const pending = [];
    while (Date.now() < deadline && pending.length < 4 && !has('x-webkit.json')) {
        for (const row of rows) {
            if (row.markerMs || !has('start'+row.round)) continue;
            row.markerMs = Date.now();
            // Collect symbolicated results independently of the next start marker.
            pending.push(sample(row).then(status => { row.status = status; }));
        }
        if (pending.length < 4) await pause(35);
    }
    await Promise.all(pending);
    return rows;
}
async function test() {
    const raw = [
        'Call graph:',
        '    25 Thread_9: background',
        '    + 25 JSC::Heap::collectNow()',
        '    25 Thread_1   DispatchQueue_1: com.apple.main-thread (serial)',
        '    + 25 _start',
        '    +   11 JSC::llint_entry',
        '    +   ! 3 JSC::Heap::allocate()',
        '    +   ! 5 JSC::Heap::collectNow()',
        '    +   ! : 4 JSC::SlotVisitor::drain()',
        '    +   ! 3 WebCore::Document::updateLayout()',
        '    +   !   1 WebCore::StyleResolver::styleForElement()',
        '    +   10 WebCore::RenderElement::layout()',
        '    +   4 __CFRunLoopServiceMachPort',
        '    25 Thread_2: background',
        '    + 25 JSC::Heap::collectNow()',
    ].join('\n');
    const h = histogram(raw);
    if (h.samples!==25 || h.heapAll!==8 || h.gcPath!==5 || h.js!==11 || h.script!==8 ||
        h.layout!==12 || h.style!==1 || h.wait!==4 || h.inLayout!==13 ||
        histogram(raw.replace('25 Thread_1','24 Thread_1')) || histogram('')) throw Error();
    let tick = 0;
    const releases = [];
    const rows = await monitor(name => name === 'start'+tick,
        () => new Promise(resolve => {
            releases.push(resolve);
            if (releases.length === 4) for (const finish of releases.reverse()) finish('observed');
        }), Date.now()+1000, async () => { if (++tick > 4) throw Error(); });
    if (rows.some((row,i)=>row.round!==i || row.status!=='observed')) throw Error();
    const ended = await monitor(name=>name==='x-webkit.json', ()=>{ throw Error(); }, Date.now()+1000);
    if (ended.some(row=>row.markerMs)) throw Error();
    console.log('ok');
}

try {
    const [pid, docs, output] = process.argv.slice(2);
    if (pid === '--self-test') await test();
    else {
        if (process.platform !== 'darwin' || !/^[1-9]\d*$/.test(pid) || !docs || !output) throw Error();
        const deadline = Date.now()+395000;
        const expected = await identity(pid).catch(()=>'');
        const rows = await monitor(name=>existsSync(join(docs,name)), row=>capture(row,pid,expected,deadline), deadline);
        writeFileSync(output, JSON.stringify(rows));
    }
} catch {
    console.error('failed');
    process.exitCode = 1;
}
