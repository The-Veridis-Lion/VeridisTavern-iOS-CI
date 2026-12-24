// G3 station only. Each arm gets the same temporary editor, real document,
// positive association and removal. No dispatch or writes to existing controls.
// Rows: pair, arm (0 native / 1 empty check), order, getter ms, rest ms, total
// ms, skipped, traversed labels, document elements, document labels.
export async function labelBench() {
    const doc=document, id='vt-g17-editor';
    const check=ok=>{if(!ok)throw Error('label fixture');};
    check(!doc.getElementById(id) && !doc.querySelector('label[for="vt-g17-editor"]'));
    const nodes=doc.getElementsByTagName('*').length, count=doc.getElementsByTagName('label').length;
    const host=doc.createElement('div'), editor=doc.createElement('textarea'), proxy=doc.createElement('label');
    host.hidden=true; editor.id=id; proxy.htmlFor=id; host.append(editor);
    const getter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'labels').get;
    const empty=()=>editor.getAttribute('id')===id && editor.getRootNode()===doc
        && Object.getPrototypeOf(editor)===HTMLTextAreaElement.prototype && !Object.hasOwn(editor,'labels')
        && Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'labels')?.get===getter
        && !editor.closest('label') && !doc.querySelector('label[for="vt-g17-editor"]');
    function once(arm) {
        host.append(proxy);
        const linked=editor.labels;
        check(linked.length===1 && linked[0]===proxy && !empty());
        return new Promise((resolve,reject)=>{
            const observer=new MutationObserver(()=>{
                observer.disconnect();
                try {
                    const start=performance.now(), labels=editor.labels, got=performance.now();
                    const skip=arm===1 && empty();
                    let seen=0;
                    if(!skip)for(const label of labels)seen++;
                    const end=performance.now();
                    // Read only after timing. The previously primed live list
                    // must now be empty, even if WebKit reuses its identity.
                    check(linked.length===0 && labels.length===0 && !seen && skip===(arm===1));
                    resolve([got-start,end-got,end-start,+skip,seen,nodes,count]);
                } catch(error) {reject(error);}
            });
            observer.observe(host,{childList:true});
            proxy.remove();
        });
    }
    doc.body.append(host);
    try {
        const rows=[];
        for(let pair=-1;pair<32;pair++) {
            for(let order=0;order<2;order++) {
                const arm=(pair+order)&1;
                const sample=await once(arm);
                if(pair>=0)rows.push([pair,arm,order,...sample]);
            }
            if(pair%4===3)await new Promise(ok=>setTimeout(ok,10));
        }
        return rows;
    } finally {host.remove();}
}
