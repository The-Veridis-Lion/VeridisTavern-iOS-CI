function register(on) {
/**
 * Expand independent HTML spans without rebuilding the full reply for each tag.
 * Plain tags can appear out of order. Keep the original recursive replacement
 * for nested markers, duplicate keys or replacement-string substitutions.
 * @param {string} text
 * @param {string[]} spans
 * @returns {string | null}
 */
function joinPlainHtmlSpans(text, spans) {
    if (typeof text !== 'string' || !Array.isArray(spans) || spans.length < 2) return null;
    const seen = new Uint8Array(spans.length);
    const parts = [];
    let cursor = 0;
    for (let count = 0; count < spans.length; count++) {
        const start = text.indexOf('\u00a8C', cursor);
        if (start < 0) return null;
        const end = text.indexOf('C', start + 2);
        if (end < 0) return null;
        const key = text.slice(start + 2, end);
        const id = Number(key);
        if (!Number.isInteger(id) || id < 0 || id >= spans.length || String(id) !== key || seen[id]) return null;
        seen[id] = 1;
        const span = spans[id];
        // '<' and '>' also prevent creating a new marker across either join.
        if (typeof span !== 'string' || !span.startsWith('<') || !span.endsWith('>')
            || span.includes('\u00a8C') || span.includes('$')) return null;
        parts.push(text.slice(cursor, start), span);
        cursor = end + 1;
    }
    if (text.indexOf('\u00a8C', cursor) !== -1) return null;
    parts.push(text.slice(cursor));
    return parts.join('');
}

/**
 * Patches showdown to unrestrictedly unhash HTML spans.
 * @param {import('showdown')} showdown The showdown object to patch
 */
function addShowdownPatch(showdown) {
    showdown.subParser('unhashHTMLSpans', function (text, options, globals) {
        'use strict';
        text = globals.converter._dispatch('unhashHTMLSpans.before', text, options, globals);

        if (globalThis.__TAURITAVERN_HOST__?.platform === 'ios' && !CSS.supports('content-visibility', 'auto')) {
            const joined = joinPlainHtmlSpans(text, globals.gHtmlSpans);
            if (joined !== null) return globals.converter._dispatch('unhashHTMLSpans.after', joined, options, globals);
        }

        for (var i = 0; i < globals.gHtmlSpans.length; ++i) {
            var repText = globals.gHtmlSpans[i],
                // limiter to prevent infinite loop (assume 10 as limit for recurse)
                limit = 0;

            while (/¨C(\d+)C/.test(repText)) {
                var num = RegExp.$1;
                repText = repText.replace('¨C' + num + 'C', globals.gHtmlSpans[num]);
                if (limit === 10000) {
                    console.error('maximum nesting of 10000 spans reached!!!');
                    break;
                }
                ++limit;
            }
            text = text.replace('¨C' + i + 'C', repText);
        }

        text = globals.converter._dispatch('unhashHTMLSpans.after', text, options, globals);
        return text;
    });
}

addShowdownPatch({subParser:on});
}
