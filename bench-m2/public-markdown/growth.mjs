// Inject watchGrowth.toString() into the synthetic iOS station only.
// One row per start(i)/end(): i, arm, editor reads, forwarded reads, prefix length,
// scrollH, offsetH, clientW, offsetW, offsetH, innerH, branch, secondH, secondMs,
// delta, final inline px, firstMs, order (1..5), firstAt, secondAt. Missing = -1.
// Branch 0 no reset read, 1 ineligible reset, 2 eligible control, 3 reused.
// The delta is meaningful only in branches 1 and 2. Clocks are performance.now().
export function watchGrowth(editor, reuse) {
    const view = editor.ownerDocument.defaultView;
    const legacy = !view.CSS.supports('field-sizing', 'content');
    const fields = ['scrollHeight', 'offsetHeight', 'clientWidth', 'offsetWidth'];
    const prefix = [1, 2, 3, 4, 2];
    const results = [], undo = [];
    let row, event, step;
    function capture(e) {
        if (!row) return;
        if (event) step = -1;
        event = e;
    }
    function intercept(target, name, id) {
        const own = Object.getOwnPropertyDescriptor(target, name);
        if (own && !own.configurable) return;
        let parent = target, desc = own;
        while (!desc && (parent = Object.getPrototypeOf(parent))) {
            desc = Object.getOwnPropertyDescriptor(parent, name);
        }
        if (!desc) return;
        // Window.innerHeight can also be a data property in a test DOM.
        const read = desc.get || function () { return desc.value; };
        const set = desc.set || (desc.writable ? function (v) { desc.value = v; } : undefined);
        Object.defineProperty(target, name, {
            configurable: true, enumerable: desc.enumerable, set,
            get() {
                // Window and its WindowProxy need not have identical JS receivers.
                if (!row || event?.currentTarget !== editor || (id !== 5 && this !== editor)) return read.call(this);
                if (row[17] < 10000000) row[17] = row[17] * 10 + id;
                if (id === 5) {
                    // Observe the existing Ross read, never query the viewport ourselves.
                    if (step !== 5) {
                        step = step < 0 || step === 6 ? -1 : 0;
                        return read.call(this);
                    }
                    step = 6;
                    return row[10] = read.call(this);
                }
                row[2]++;
                if ((step === 5 || step === 6) && id === 1 && editor.style.height === '1px') {
                    const eligible = step === 6 && legacy && view.__TAURITAVERN_HOST__?.platform === 'ios'
                        && editor.value !== '' && row[5] > row[6] && row[7] >= row[8]
                        && row[9] < row[10] / 2 && event instanceof view.InputEvent
                        && event.inputType === 'insertText' && !event.isComposing;
                    step = -1;
                    if (eligible && reuse) {
                        row[11] = 3;
                        return row[5];
                    }
                    row[11] = eligible ? 2 : 1;
                    row[3]++;
                    row[19] = view.performance.now();
                    const value = read.call(this);
                    row[13] = view.performance.now() - row[19];
                    row[14] = value - row[5];
                    return row[12] = value;
                }
                row[3]++;
                // Another listener can read geometry before Ross. The pattern has
                // only one leading 1, so any fresh 1 can start a new partial match.
                if (step >= 0 && step < 6 && id === 1) {
                    if (row[4]) row.fill(-1, 5, 11);
                    step = 0;
                }
                if (id !== prefix[step]) {
                    step = step < 0 || step === 6 ? -1 : 0;
                    return read.call(this);
                }
                if (step === 0) row[18] = view.performance.now();
                const value = read.call(this);
                if (step === 0) row[16] = view.performance.now() - row[18];
                row[5 + step] = value;
                row[4] = ++step;
                return value;
            },
        });
        undo.push(() => {
            if (own) Object.defineProperty(target, name, own);
            else delete target[name];
        });
    }
    fields.forEach((name, index) => intercept(editor, name, index + 1));
    intercept(view, 'innerHeight', 5);
    editor.addEventListener('input', capture, true);
    return {
        start(i) {
            step = 0;
            event = null;
            row = [i, Number(reuse), 0, 0, 0, -1, -1, -1, -1, -1, -1, 0, -1, -1, 0, -1, -1, 0, -1, -1];
        },
        end() {
            const h = editor.style.height;
            if (h.endsWith('px')) row[15] = parseFloat(h);
            results.push(row);
            row = event = null;
        },
        finish() {
            editor.removeEventListener('input', capture, true);
            for (const restore of undo) restore();
            return results;
        },
    };
}
