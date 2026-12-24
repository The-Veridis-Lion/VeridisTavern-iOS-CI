// Synthetic station test only. Supply the public updater factory (not its result).
// In receive(), after the clock bookkeeping, call start(stream) on every tick.
// Store finish() in the generation finally block. One generation per fresh page:
// TT's synchronous formatter registry offers addHook but no removal API.
//
// Numeric rows, absolute performance.now() in ms, -1 for unused time columns.
//  0..2   stream tick, final, processed message length
//  3..10  progress begin, writer begin/end, original return, second format begin/end,
//         second write end, wrapper end
// 11..16  beforeRegex / afterRegex / afterMarkdown counts, host then second pass
// 17..18  synchronous DOM mutation records inside each write (not paint counts)
// 19..21  writer calls, second writes, stored message text and identity unchanged
export function installProgress(app, ctx, updater) {
    const update = updater();
    const fmt = ctx().messageFormatter;
    const rows = [];
    let processor, original, writer, inherited, tick = 0, row, hookBase = 11;
    let watched = null;
    const observer = new MutationObserver(() => {});
    function observe(node) {
        if (node !== watched) {
            observer.disconnect();
            watched = node;
            if (node) observer.observe(node, { childList:true, subtree:true, characterData:true, attributes:true });
        }
        observer.takeRecords();
    }
    function write(id, text) {
        if (!row || this !== processor || id !== 82) return Reflect.apply(writer, this, arguments);
        observe(this.messageTextDom);
        row[19]++;
        row[4] = performance.now();
        const value = Reflect.apply(writer, this, arguments);
        row[5] = performance.now();
        row[17] += observer.takeRecords().length;
        return value;
    }
    async function progress(id, text, isFinal) {
        if (this !== processor || id !== 82 || this.type !== 'normal') {
            return Reflect.apply(original, this, arguments);
        }
        row = [tick, Number(!!isFinal), 0, performance.now(), -1,-1,-1,-1,-1,-1,-1,
               0,0,0,0,0,0,0,0,0,0,0];
        hookBase = 11;
        try {
            const result = await Reflect.apply(original, this, arguments);
            row[6] = performance.now();
            const message = app.chat[id];
            const source = message.mes;
            row[2] = source.length;
            // The G3 host has already balanced the preview and committed it. Only
            // the second formatter sees this equal-length station colour change.
            if (!isFinal && row[19] && this.messageTextDom) {
                const alternate = source.replaceAll('青色', '绿色');
                if (alternate !== source) {
                    const body = this.messageTextDom;
                    observe(body);
                    hookBase = 14;
                    row[7] = performance.now();
                    const html = app.messageFormatting(alternate, message.name, message.is_system,
                        message.is_user, id, {}, false);
                    row[8] = performance.now();
                    update(body, html);
                    row[9] = performance.now();
                    row[20]++;
                    row[18] = observer.takeRecords().length;
                }
            }
            row[21] = Number(app.chat[id] === message && message.mes === source);
            row[10] = performance.now();
            rows.push(row);
            return result;
        } finally {
            row = null;
        }
    }
    function start(stream) {
        tick = stream;
        if (processor) return;
        processor = app.streamingProcessor;
        if (!processor) return;
        const stages = [fmt.stage.BEFORE_REGEX, fmt.stage.AFTER_REGEX, fmt.stage.AFTER_MARKDOWN];
        stages.forEach((stage, index) => fmt.addHook((s, context) => {
            if (row && context.messageId === 82 && !context.isReasoning) row[hookBase + index]++;
            return s;
        }, {stage}));
        original = processor.onProgressStreaming;
        inherited = !Object.hasOwn(processor, 'onProgressStreaming');
        writer = processor.writeMesText;
        processor.writeMesText = write;
        processor.onProgressStreaming = progress;
    }
    function finish() {
        observer.disconnect();
        watched = null;
        if (processor?.writeMesText === write) processor.writeMesText = writer;
        if (processor?.onProgressStreaming === progress) {
            if (inherited) delete processor.onProgressStreaming;
            else processor.onProgressStreaming = original;
        }
        return rows;
    }
    return {start, finish};
}

// Same generated-station updater used in the detached block comparison.
export function updater() {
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
