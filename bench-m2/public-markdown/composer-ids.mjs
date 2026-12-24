// Only for the pinned jQuery 3.5.1. Keep the original token
// and compiler caches. Use the existing ID expression for a whole ID.
// No pre-reading attributes, changing event registration or calling eval.
export function composerIds(source, probe=false) {
    function change(before, after) {
        const i=source.indexOf(before);
        if(i<0 || source.lastIndexOf(before)!==i)throw Error('jQuery source mismatch');
        source=source.slice(0,i)+after+source.slice(i+before.length);
    }
    change('var d=function(n){var e,d,b,','var vtSeed={},d=function(n){var vtFilter,vtPattern'+(probe?',vtHits=0':'')+';var e,d,b,');
    change('T(),d.sortDetached=', 'T(),vtPattern=G.ID,vtFilter=b.filter.ID,d.sortDetached=');
    change('return g(t.replace($,"$1"),e,n,r)', 'return g(t.replace($,"$1"),e,n,r,arguments[4])');
    change('return(l||f(e,c))(r,t,','return(l||f(e,c,arguments[4]))(r,t,');
    const site='handlers:function(e,t){var n,r,i,o,a,s=[]';
    const guard='this===document&&e.target===document.getElementById("send_textarea")&&'+
        'window.__TAURITAVERN_HOST__&&window.__TAURITAVERN_HOST__.platform==="ios"&&!CSS.supports("content-visibility","auto")';
    change(site,site+',vtCheck="input"===e.type&&'+(probe?'window.__checkIds&&':'')+guard);
    const call='S.find(i,this,null,[l]).length';
    change(call,'vtCheck&&S.find===d?d(i,this,null,[l],vtSeed).length:'+call);
    // Build the normal one-token group from the original ID expression. Use
    // Sizzle for custom prefilters, non-ID syntax and previously cached tokens.
    change('if(l)return t?0:l.slice(0);a=e,s=[],u=b.preFilter;',
        'if(l)return t?0:l.slice(0);'+
        'if(arguments[2]===vtSeed&&e[0]==="#"&&!b.preFilter.ID&&G.ID===vtPattern&&'+
        'b.filter.ID===vtFilter&&(r=G.ID.exec(e))&&r[0]===e){r.shift();'+(probe?'if((++vtHits & 1023)===0)window.__quickTokens=true;':'')+'return x(e,[[{value:e,type:"ID",matches:r}]]).slice(0)}'+
        'a=e,s=[],u=b.preFilter;');
    change('if(!a){t||(t=h(e)),n=t.length;', 'if(!a){t||(t=h(e,false,arguments[2])),n=t.length;');
    return source;
}
