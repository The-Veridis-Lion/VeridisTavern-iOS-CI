/* Adapted from Showdown 2.1.0
MIT License

Copyright (c) 2018,2021 ShowdownJS

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
export function trialTagScan(showdown) {
const plainMarksOnIOS=true;
var blockTagInitials = (function blockInitials(showdown) {
    var desc = Object.getOwnPropertyDescriptor;
    var holder = desc(showdown, 'helper')?.value;
    var index = holder && desc(holder, 'regexIndexOf')?.value;
    var string = holder && desc(holder, 'isString')?.value;
    var bits, lower=String.prototype.toLowerCase, slice=String.prototype.slice;
    return function (text,tags) {
        if (!index || !string || typeof text !== 'string' || desc(showdown, 'helper')?.value !== holder ||
            desc(holder, 'regexIndexOf')?.value !== index || desc(holder, 'isString')?.value !== string) return -1;
        // /im is ASCII case-insensitive for these tag names. Extra collisions
        // only keep searches. No RegExp probe can overwrite legacy captures.
        if (!bits) {
            bits={__proto__:null};
            for(var j=0;j<tags.length;j++)bits[tags[j]]=1<<j;
        }
        var mask=0;
        for(var p=text.indexOf("<");p>=0;p=text.indexOf("<",p+1)) {
            var q=p, c, k;
            while(q>p-3 && text.charCodeAt(q-1)===32) --q;
            c=text.charCodeAt(q-1);
            if(q && c!==10 && c!==13 && c!==8232 && c!==8233) continue;
            var begin=p+1, end=begin;
            while(end<begin+11){
                c=text.charCodeAt(end); k=c|32;
                if((k<97||k>122) && !(c>=48&&c<=57) && c!==95)break;
                end++;
            }
            if(end>begin && end-begin<=10) mask |= bits[lower.call(slice.call(text,begin,end))];
        }
        return mask;
    };
})(showdown);
return function (text, options, globals) {
  'use strict';
  text = globals.converter._dispatch('hashHTMLBlocks.before', text, options, globals);

  var blockTags = [
        'pre',
        'div',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'blockquote',
        'table',
        'dl',
        'ol',
        'ul',
        'script',
        'noscript',
        'form',
        'fieldset',
        'iframe',
        'math',
        'style',
        'section',
        'header',
        'footer',
        'nav',
        'article',
        'aside',
        'address',
        'audio',
        'canvas',
        'figure',
        'hgroup',
        'output',
        'video',
        'p'
      ],
      repFunc = function (wholeMatch, match, left, right) {
        var txt = wholeMatch;
        // check if this html element is marked as markdown
        // if so, it's contents should be parsed as markdown
        if (left.search(/\bmarkdown\b/) !== -1) {
          txt = left + globals.converter.makeHtml(match) + right;
        }
        return '\n\n¨K' + (globals.gHtmlBlocks.push(txt) - 1) + 'K\n\n';
      };

  if (options.backslashEscapesHTMLTags) {
    // encode backslash escaped HTML tags
    text = text.replace(/\\<(\/?[^>]+?)>/g, function (wm, inside) {
      return '&lt;' + inside + '&gt;';
    });
  }

  // hash HTML Blocks
  var initials = plainMarksOnIOS ? blockTagInitials(text,blockTags) : -1;
  for (var i = 0; i < blockTags.length; ++i) {
    if (!(initials & (1 << i))) continue;

    var opTagPos,
        rgx1     = new RegExp('^ {0,3}(<' + blockTags[i] + '\\b[^>]*>)', 'im'),
        patLeft  = '<' + blockTags[i] + '\\b[^>]*>',
        patRight = '</' + blockTags[i] + '>';
    // 1. Look for the first position of the first opening HTML tag in the text
    while ((opTagPos = showdown.helper.regexIndexOf(text, rgx1)) !== -1) {
      initials = -1; // A hit may invoke recursive converters or modified helpers.

      // if the HTML tag is \ escaped, we need to escape it and break


      //2. Split the text in that position
      var subTexts = showdown.helper.splitAtIndex(text, opTagPos),
          //3. Match recursively
          newSubText1 = showdown.helper.replaceRecursiveRegExp(subTexts[1], repFunc, patLeft, patRight, 'im');

      // prevent an infinite loop
      if (newSubText1 === subTexts[1]) {
        break;
      }
      text = subTexts[0].concat(newSubText1);
    }
  }
  // HR SPECIAL CASE
  text = text.replace(/(\n {0,3}(<(hr)\b([^<>])*?\/?>)[ \t]*(?=\n{2,}))/g,
    showdown.subParser('hashElement')(text, options, globals));

  // Special case for standalone HTML comments
  text = showdown.helper.replaceRecursiveRegExp(text, function (txt) {
    return '\n\n¨K' + (globals.gHtmlBlocks.push(txt) - 1) + 'K\n\n';
  }, '^ {0,3}<!--', '-->', 'gm');

  // PHP and ASP-style processor instructions (<?...?> and <%...%>)
  text = text.replace(/(?:\n\n)( {0,3}(?:<([?%])[^\r]*?\2>)[ \t]*(?=\n{2,}))/g,
    showdown.subParser('hashElement')(text, options, globals));

  text = globals.converter._dispatch('hashHTMLBlocks.after', text, options, globals);
  return text;
};
}
