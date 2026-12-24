// Inject paragraphBench.toString() in an empty G3 WebView. No plugin or user data.
// Rows [case, blocks, round, arm, order, writes, prepareMs, commitMs, externalMs].
// 0 = one block holding 200 paragraphs (~13k visible characters), 1–4 = ordinary 8/60/120/200,
// 5 = 120 including static structures. Arm 0 stock, 1 direct or batched. Times are sums.
export async function paragraphBench(reverse, supplied) {
    // Process-local transformation for the G3 block-content.js source.
    // Plain p and inline q only. No regex: preserve RegExp statics.
    function strictP(html) {
        if (!html.startsWith('<p>') || !html.endsWith('</p>')) return false;
        let quoted = false;
        for (let at = 3; at < html.length - 4;) {
            const left = html.indexOf('<', at);
            if (left === html.length - 4) break;
            if (!quoted && html.startsWith('<q>', left)) {
                quoted = true;
                at = left + 3;
            } else if (quoted && html.startsWith('</q>', left)) {
                quoted = false;
                at = left + 4;
            } else return false;
        }
        return !quoted;
    }

    function batch(source, {enabled='true'} = {}) {
        const before = 'const fresh = next.map((_, i) => same(i) ? null : parse(i));';
        if (source.indexOf(before) < 0 || source.indexOf(before) !== source.lastIndexOf(before)) throw Error('block writer changed');
        const after = `const fresh = new Array(next.length);
            const combine = !owned && !fadeIn && next.length > 1 && (${enabled}) &&
                target.localName === 'div' && target.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
                target.ownerDocument.contentType === 'text/html';
            for (let i = 0; i < next.length;) {
                if (!combine) {
                    fresh[i] = same(i) ? null : parse(i);
                    i++;
                    continue;
                }
                let end = i;
                while (end < next.length && strictP(next[end])) end++;
                if (end - i < 2) {
                    fresh[i] = parse(i);
                    i++;
                    continue;
                }
                const holder = /** @type {HTMLElement} */ (target.cloneNode(false));
                holder.innerHTML = (i ? '\\n' : '') + next.slice(i, end).join('\\n');
                while (i < end) {
                    const first = /** @type {ChildNode} */ (holder.firstChild);
                    const group = i ? [first, /** @type {ChildNode} */ (first.nextSibling)] : [first];
                    content.append(...group);
                    fresh[i++] = group;
                }
            }`;
        const point = '    function owns(target) {';
        const start = source.lastIndexOf('    /**', source.indexOf(point));
        if (start < 0) throw Error('owns changed');
        source = source.slice(0,start) + '    /** @param {string} html */\n    ' +
            strictP.toString().replaceAll('\n','\n    ') + '\n\n' + source.slice(start);
        return source.replace(before, () => after);
    }

    // Exercise just the initial, single-block parse in G3. Re-parsing a kept
    // block at commit time still follows the original transaction path.
    function customElementPossible(html) {
        for (let i = html.indexOf('<'); i >= 0; i = html.indexOf('<', i + 1)) {
            for (let j = i + 1; j < html.length; j++) {
                const c = html.charCodeAt(j);
                if (c === 45) return true;
                if (c <= 32 || c === 62 || c === 47 || c === 60) break;
            }
        }
        for (let i = html.indexOf('='); i >= 0; i = html.indexOf('=', i + 1)) {
            let j = i - 1;
            while (j >= 0 && html.charCodeAt(j) <= 32) j--;
            if ((html.charCodeAt(j) | 32) === 115 && (html.charCodeAt(j - 1) | 32) === 105) return true;
        }
        return false;
    }
    function once(s,a,b){
        if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('block writer changed');
        return s.replace(a,()=>b);
    }
    function direct(source,{enabled='true'}={}) {
        const i=source.lastIndexOf('    /**',source.indexOf('    function owns(target) {'));
        if(i<0)throw Error('owns changed');
        source=source.slice(0,i)+'    /** @param {string} html */\n    '+customElementPossible.toString().replaceAll('\n','\n    ')+'\n\n'+source.slice(i);
        const holder='const holder = /** @type {HTMLElement} */ (target.cloneNode(false));';
        const at=source.indexOf(holder);
        if(at<0)throw Error('holder missing');
        source=source.slice(0,at)+source.slice(at).replace(holder,holder.replace('= ','= direct ? content : '));
        source=once(source,'const parse = i => {',
            `const directly = next.length === 1 && !fadeIn && (${enabled}) && target.localName === 'div'
                && target.namespaceURI === 'http://www.w3.org/1999/xhtml' && target.ownerDocument.contentType === 'text/html'
                && !target.hasAttribute('is') && !customElementPossible(next[0]);
            /** @param {number} i */
            const parse = (i, direct = false) => {`);
        source=once(source,'content.append(...parsed);','if (!direct) content.append(...parsed);');
        return once(source,'same(i) ? null : parse(i)','same(i) ? null : parse(i, directly)');
    }

    // Same passive updater as 8059657:bench-m2/public-markdown/benchmark.mjs.
    function updater() {
        const proseTag = /^(?:p|q|b|i|u|s|em|span|strong|br|del|small|mark|sub|sup|blockquote|div)$/;

        function sameElement(a, b) {
            if (a.nodeType !== 1 || b.nodeType !== 1 || a.localName !== b.localName ||
                a.namespaceURI !== b.namespaceURI || a.attributes.length !== b.attributes.length) return false;
            for (const attr of a.attributes) {
                if (b.getAttribute(attr.name) !== attr.value) return false;
            }
            return true;
        }

        function syncProse(parent, source) {
            let before = parent.firstChild;
            let after = source.firstChild;
            while (before && after) {
                const left = before.nextSibling;
                const right = after.nextSibling;
                // Reuse text and passive containers only. A live card, control or
                // disclosure gets the same fresh subtree as a normal innerHTML write.
                if (before.nodeType === 3 && after.nodeType === 3) {
                    if (before.data !== after.data) before.data = after.data;
                } else if (proseTag.test(before.localName) && sameElement(before, after) &&
                    !before.matches('[contenteditable],.TH-render,.xiaobaix-iframe-wrapper,.tt-runtime-placeholder,.tt-runtime-ghost')) {
                    syncProse(before, after);
                } else {
                    parent.replaceChild(after, before);
                }
                before = left;
                after = right;
            }
            while (before) {
                const next = before.nextSibling;
                parent.removeChild(before);
                before = next;
            }
            while (after) {
                const next = after.nextSibling;
                parent.appendChild(after);
                after = next;
            }
        }

        function writeProse(surface, html) {
            const next = surface.cloneNode(false);
            next.innerHTML = html;
            syncProse(surface, next);
            return true;
        }
        return writeProse;
    }

    function check(ok, code) {
        if (!ok) throw Error('paragraph-' + code);
    }
    const source = (supplied ? supplied.source :
        await (await fetch(new URL('/scripts/tauri/message/block-content.js', location.href).href)).text()
    ).replaceAll('\r\n', '\n');
    const { morphdom } = supplied || await import(new URL('/lib.js', location.href).href);
    check(typeof morphdom === 'function' && source.includes('export function createBlockContent()'), 1);
    function writerFactory(text, probe) {
        const body = text.replace(/^import [^\n]+;$/gm, '').replace('export function createBlockContent', 'function createBlockContent');
        const code = probe ? body.replaceAll('holder.innerHTML =', 'probe.count++; if (holder===content) probe.direct++; holder.innerHTML =') : body;
        return Function('morphdom', 'probe', '"use strict";\n' + code + '\nreturn createBlockContent;')(morphdom, probe);
    }
    const changed = direct(batch(source));
    const make = [writerFactory(source), writerFactory(changed)];
    const probes = [{count:0}, {count:0}];
    const instrumented = [writerFactory(source, probes[0]), writerFactory(changed, probes[1])];
    const external = updater();
    const rows = [], checkList = [];
    const checks = {writes:0, foreign:0, html:0, dom:0, identities:0, sameOwned:0, parses:checkList};
    const now = () => performance.now();
    const create = () => {
        const div = document.createElement('div');
        div.className = 'mes_text';
        return div;
    };
    function sample(id, n, phase) {
        const stop = ['海湾', '湖畔', '山麓'][phase];
        const paragraphs = Array.from({length:n}, (_,i) => {
            if (id === 5) {
                if (i % 40 === 13) return '<blockquote><p>沿海观光列车，仅在港口停靠。</p></blockquote>';
                if (i % 40 === 24) return '<p class="station"><strong>换乘</strong> <span>二号站台</span></p>';
                if (i % 40 === 36) return '<p><q>旅途愉快。</q><br>请收好车票。</p>';
            }
            const line = i % 3 === 1 ? '远处的灯塔亮了起来。' : '<q>到站还要多久？</q>她看向站台的钟。';
            return '<p>第' + (i + 1) + '站，列车轻轻驶过长桥。' + line +
                (id === 0 ? '车厢的广播传来报站声，旅人卷起地图，沿着海岸线前行。' : '') +
                (i === n - 1 ? '<q>下一站是' + stop + '。</q>' : '窗外是映着云影的海面。') + '</p>';
        });
        const html = paragraphs.join('\n');
        const tree = create();
        tree.innerHTML = html;
        check(tree.innerHTML === html, 2);
        if (id === 0) {
            const chars = tree.textContent.replaceAll('\n','').length;
            check(tree.children.length === 200 && chars > 12700 && chars < 13300, 13);
            checks.singleChars = chars;
            checks.singleHtml = html.length;
        }
        return {html, tree, blocks:id === 0 ? [html] : paragraphs};
    }
    function nodes(root) {
        const walker = document.createTreeWalker(root, 0xFFFFFFFF);
        const list = [];
        while (walker.nextNode()) list.push(walker.currentNode);
        return list;
    }
    function verify(live, sample, refs, measured) {
        check(live.innerHTML === sample.html, 3);
        check(live.isEqualNode(sample.tree), 4);
        const w = document.createTreeWalker(live, 0xFFFFFFFF);
        for (const old of refs) check(w.nextNode() === old, 5);
        check(!w.nextNode(), 6);
        if (measured) {
            checks.html++;
            checks.dom++;
            checks.identities += refs.length;
        }
    }
    function setup(id, n, count) {
        const samples = [0,1,2].map(p => sample(id, n, p));
        const [initial,,other] = samples;
        const sides = [0,1].map(arm => {
            const live = create(), writer = make[arm]();
            writer.prepare(live, initial.blocks).commit();
            const refs = nodes(live);
            external(live, other.html);
            check(!writer.owns(live), 7);
            verify(live, other, refs, false);
            // Probe once on a separate writer. No parser instrumentation in timed sections.
            const probe = instrumented[arm]();
            probes[arm].direct = probes[arm].count = 0;
            const tx = probe.prepare(other.tree.cloneNode(false), initial.blocks);
            check(tx.content.isEqualNode(initial.tree), 8);
            return {writer, live, refs};
        });
        const [base,trial] = probes.map(p=>p.count);
        check(base === initial.blocks.length && (id === 0 ? trial === 1 : trial < base), 9);
        check(probes[0].direct===0 && probes[1].direct===Number(id===0),14);
        checkList.push([id,base,trial]);
        return {id,count,samples,sides};
    }
    function measure(test, arm, round, order) {
        const {id, count, samples, sides} = test;
        const {writer, live, refs} = sides[arm];
        const other = samples[2];
        const measured = round >= 0;
        let prep = 0, commit = 0, update = 0;
        const n = measured ? count : 1;
        for (let i = 0; i < n; i++) {
            const next = samples[(round + i) & 1];
            const a = now();
            const tx = writer.prepare(live, next.blocks);
            const b = now();
            const target = tx.commit();
            const c = now();
            check(target === live && writer.owns(live), 10);
            verify(live, next, refs, measured);
            check(writer.prepare(live, next.blocks) === null, 11);
            const d = now();
            external(live, other.html);
            const e = now();
            verify(live, other, refs, measured);
            check(!writer.owns(live), 12);
            prep += b-a;
            commit += c-b;
            update += e-d;
        }
        if (measured) {
            checks.writes += n;
            checks.foreign += n;
            checks.sameOwned += n;
            rows.push([id,samples[0].blocks.length,round,arm,order,n,prep,commit,update]);
        }
    }
    const started = now();
    const cases = [[200,2],[8,12],[60,4],[120,2],[200,2],[120,2]].map(([n,k],i)=>setup(i,n,k));
    for (const test of cases) {
        measure(test, +!!reverse, -1, 0);
        measure(test, +!reverse, -1, 1);
    }
    for (let round = 0; round < 8; round++) {
        for (let step = 0; step < cases.length; step++) {
            const test = cases[(step + round) % cases.length];
            const first = (round + test.id + Number(!!reverse)) & 1;
            measure(test, first, round, 0);
            measure(test, 1-first, round, 1);
            await new Promise(resolve => setTimeout(resolve, 0));
        }
        // Stop on an even round so all first/second orders remain balanced.
        if (round % 2 && now()-started > 19000) break;
    }
    return {reverse:!!reverse, elapsed:now()-started, rows, checks};
}
