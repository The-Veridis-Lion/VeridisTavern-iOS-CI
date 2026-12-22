// Offline and synthetic-build tooling for the pinned Showdown 2.1.0 parser.
// Apply to source after .before, never before listener input has settled.
// No event changes; no Markdown results are cached between renders.
export const markers = {
    italicsAndBold: ['*','_'], images: ['!['], anchors: ['[','@'],
    underline: ['_'], strikethrough: ['~~'], emoji: [':'],
    codeSpans: [String.fromCharCode(96)], encodeBackslashEscapes: ['\\'],
    escapeSpecialCharsWithinTagAttributes: ['<'], hashHTMLSpans: ['<'],
    encodeAmpsAndAngles: ['&','<','>'],
};
export function guardSource(source, enabled='', keys=Object.keys(markers)){
    for(const stage of keys){
        const before="text = globals.converter._dispatch('"+stage+".before', text, options, globals);";
        const offset=source.indexOf(before);
        if(offset<0 || offset!==source.lastIndexOf(before))throw Error('before mismatch '+stage);
        const after=before.replace('.before','.after');
        if(!source.includes(after,offset))throw Error('after mismatch '+stage);
        const indent=source.slice(source.lastIndexOf('\n',offset)+1,offset);
        const cond=markers[stage].map(c=>'text.indexOf('+JSON.stringify(c)+') === -1').join(' && ');
        const pass=after.replace('text = ','return ');
        source=source.replace(before,before+'\n'+indent+"if ("+enabled+"typeof text === 'string' && "+cond+") "+pass);
    }
    return source;
}
