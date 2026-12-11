import type {AcceptedNodeSummary, SuggestedRelationship} from './extractor';
import {sentenceSpans, textBlocks} from './preprocess';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Deliberately conservative: suggestions require an explicit local predicate.
// No same-session, proximity-only, or vector-similarity relationships are emitted.
export function suggestContextRelationships(nodes: AcceptedNodeSummary[], source: string): SuggestedRelationship[] {
  const results: SuggestedRelationship[] = []; const seen = new Set<string>(); const blocks=textBlocks(source);
  for (const sentence of sentenceSpans(source)) {
    const mentions = nodes.flatMap(node => {
      const titles = [node.title, ...(node.aliases || [])];
      return titles.flatMap(title => [...sentence.text.matchAll(new RegExp('(?<![\\p{L}\\p{N}])'+escape(title)+'(?![\\p{L}\\p{N}])','giu'))].map(m=>({node,start:m.index!,end:m.index!+m[0].length,text:m[0]})));
    });
    const hits = mentions.filter((m,i)=>!mentions.some((other,j)=>j!==i && other.start<=m.start && other.end>=m.end && (other.end-other.start>m.end-m.start || j<i && other.node.id===m.node.id)));
    const ambiguous = hits.some(m=>hits.some(n=>n.node.id!==m.node.id && n.start===m.start && n.end===m.end));
    if (ambiguous) continue;
    const status = /\b(?:not|never|no evidence|denied|didn't|wasn't)\b/i.test(sentence.text) ? 'denied_or_unestablished' : /\b(?:might|may|could|perhaps|possibly|suggests?|hypothes\w*)\b/i.test(sentence.text) ? 'hypothetical' : /\b(?:said|says|reported|reportedly|claimed|according to)\b/i.test(sentence.text) ? 'attributed' : /\b(?:will|plans?|planned)\b/i.test(sentence.text) ? 'planned' : 'asserted_in_source';
    const attribution = /\b(?:said|says|reported|claimed|suggested|suggests)\b/i.exec(sentence.text);
    const speaker = attribution ? hits.filter(h=>h.end<=attribution.index).sort((a,b)=>b.end-a.end)[0]?.node.id : undefined;
    const block=blocks.find(b=>b.start<=sentence.start && b.end>=sentence.end);
    const predicates=[...sentence.text.matchAll(/\b(?:co-wrote|wrote|written|authored|collaborated with|worked with|purchased|bought|influenced)\b/gi)];
    for (const trigger of predicates) {
      const before=hits.filter(h=>h.end<=trigger.index!);const after=hits.filter(h=>h.start>=trigger.index!+trigger[0].length);
      const verb=trigger[0].toLowerCase();let pairs: Array<{from:typeof hits[number];to:typeof hits[number];type:string}>=[];
      if (/wrote|written|authored/.test(verb)) {
        if (verb==='written' || verb==='authored' && /\b(?:was|is|been)\s*$/i.test(sentence.text.slice(0,trigger.index))) {
          const work=before.filter(h=>['publication','project','essay'].includes(h.node.nodeType)).at(-1);
          if(work && /^\s+by\b/i.test(sentence.text.slice(trigger.index!+verb.length))) for(const person of after.filter(h=>h.node.nodeType==='person')) pairs.push({from:person,to:work,type:'authored'});
        } else {
          const work=after.find(h=>['publication','project','essay'].includes(h.node.nodeType));
          const people=before.filter(h=>h.node.nodeType==='person');const last=people.at(-1);
          if(work && last){pairs.push({from:last,to:work,type:'authored'});for(let i=people.length-2;i>=0;i--){if(!/^\s*(?:,|and|&)\s*$/i.test(sentence.text.slice(people[i].end,people[i+1].start)))break;pairs.push({from:people[i],to:work,type:'authored'});}}
        }
      } else {
        const from=before.at(-1),to=after[0];if(from&&to)pairs.push({from,to,type:/collaborated|worked/.test(verb)?'collaborated_with':/bought|purchased/.test(verb)?'purchased':'influenced'});
      }
      for(const {from,to,type} of pairs){
        if(from.node.id===to.node.id)continue;
        const key=[from.node.id,type,to.node.id,sentence.start].join(':');if(seen.has(key))continue;seen.add(key);
        results.push({fromId:from.node.id,toId:to.node.id,relationshipType:type,title:`${from.node.title} ${type} ${to.node.title}`,summary:`${status}: ${sentence.text}`,confidence:status==='asserted_in_source'?0.8:0.55,sourceFragment:sentence.text,evidence:{extractor:'xananode-context-rules',schemaVersion:'0.2.0',needsReview:true,reviewReason:'Explicit predicate candidate; grammatical scope and attribution require review.',evidenceText:sentence.text,sourceOffsets:{start:sentence.start,end:sentence.end,sentenceIndex:sentence.index},assertion:{status,speakerCandidateId:speaker,quoted:/[“”"]/.test(sentence.text),trigger:trigger[0],offsetUnit:'UTF-16 code units'},mentions:[from,to].map(h=>({candidateId:h.node.id,text:h.text,start:sentence.start+h.start,end:sentence.start+h.end})),context:block?{start:block.start,end:block.end,text:block.text}:undefined}});
      }
    }
  }
  return results;
}
