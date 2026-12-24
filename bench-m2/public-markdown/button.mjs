// This probe runs only in the generated iOS case. All entries are numeric.
// For each input, record synchronous registration and native callback times,
// then time only operations already made by the app. No extra layout reads.
export function watchButton(editor) {
    const doc = editor.ownerDocument, view = doc.defaultView;
    const host = editor.parentElement, button = doc.getElementById('send_textarea_expand');
    const now = () => view.performance.now();
    const undo = [], result = [];
    let active = null, owner = null, label = null;
    function patch(target, key, custom) {
        const own = Object.getOwnPropertyDescriptor(target, key);
        let base = target;
        while (base && !Object.hasOwn(base, key)) base = Object.getPrototypeOf(base);
        const old = Object.getOwnPropertyDescriptor(base, key);
        Object.defineProperty(target, key, {...old, configurable: true, ...custom(old)});
        undo.push(() => {
            if (own) Object.defineProperty(target, key, own);
            else delete target[key];
        });
    }
    patch(view, 'requestAnimationFrame', ({value}) => ({
        value(fn) {
            if (!active) return value.call(this, fn);
            const item = [active, now(), -1, -1, -1, []];
            return value.call(this, function (timestamp) {
                item[2] = now();
                item[3] = timestamp;
                result.push(item);
                owner = item;
                try { return fn.call(this, timestamp); }
                finally { item[4] = now(); owner = null; }
            });
        }
    }));
    function measure(fn, code, target, args, extra = -1) {
        if (!owner) return fn.apply(target, args);
        const t = now();
        try { return fn.apply(target, args); }
        finally { owner[5].push([code, t, now(), extra]); }
    }
    for (const [node,code] of [[editor,4],[host,5]]) {
        patch(node, 'getBoundingClientRect', ({value}) => ({
            value() { return measure(value, code, this, arguments); }
        }));
    }
    patch(editor, 'scrollHeight', ({get}) => ({
        get() { return measure(get, 1, this, arguments); }
    }));
    patch(button, 'hidden', ({set}) => ({
        set(v) { return measure(set, 2, this, arguments, Number(v)); }
    }));
    const tokens = editor.classList;
    patch(tokens, 'toggle', ({value}) => ({
        value(name, force) {
            if (name !== 'tt-chat-input--has-expand' || !owner) return value.apply(this, arguments);
            label = owner;
            return measure(value, 3, this, arguments, Number(force));
        }
    }));
    // In the legacy observer, traversal starts with .labels and ends
    // just before .classList.contains('not_focusable'). The span also
    // includes callback work for associated labels, if present.
    let pending;
    patch(editor, 'labels', ({get}) => ({
        get() {
            if (!label) return get.call(this);
            pending = [6, now(), -1, -1];
            const list = get.call(this);
            pending[3] = now();
            label[5].push(pending);
            return list;
        }
    }));
    patch(tokens, 'contains', ({value}) => ({
        value(name) {
            if (pending && name === 'not_focusable') {
                pending[2] = now();
                pending = label = null;
            }
            return value.apply(this, arguments);
        }
    }));
    return {
        start(i) { active = i+1; label = pending = null; },
        end() { active = null; },
        finish() { undo.reverse().forEach(fn => fn()); return result; },
    };
}
