import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
const digest=s=>createHash('sha256').update(s).digest('hex');
export function importJsonl(text,{namespace='rag.import',profile='documents'}={}) {
  if(!/^[a-zA-Z0-9._-]+$/.test(namespace))throw Error('Invalid namespace');
  if(!['documents','qa'].includes(profile))throw Error('Profile must be documents or qa');
  const lines=text.split(/\r?\n/);const rows=[];
  for(let i=0;i<lines.length;i++){if(!lines[i].trim())continue;let row;try{row=JSON.parse(lines[i])}catch{throw Error(`Invalid JSON at line ${i+1}`)}if(!row||typeof row!=='object'||Array.isArray(row))throw Error(`Expected object at line ${i+1}`);rows.push({row,line:i+1})}
  const nodes=[],relationships=[],unresolved=[],ids=new Map();
  const rowType=row=>profile==='documents' && (row.parent_id!==undefined || row.document_id!==undefined && row.document_id!==(row.id??row._id))?'fragment':'source';
  const rowId=(row,line)=>`${namespace}:${rowType(row)}/row-${line}`;
  for(const {row,line} of rows){const external=row.id??row._id;if(external!==undefined){if(!['string','number'].includes(typeof external))throw Error(`Invalid id at line ${line}`);const key=JSON.stringify(external);if(ids.has(key))throw Error(`Duplicate external id at line ${line}`);ids.set(key,rowId(row,line))}}
  const textField=row=>typeof row.text==='string'?['text',row.text]:typeof row.page_content==='string'?['page_content',row.page_content]:typeof row.pageContent==='string'?['pageContent',row.pageContent]:null;
  for(const {row,line} of rows){const id=rowId(row,line);const selected=textField(row);
    if(profile==='documents'&&!selected)throw Error(`No text, page_content or pageContent string at line ${line}`);
    if(profile==='qa'&&(typeof row.question!=='string'||typeof row.answer!=='string'))throw Error(`QA requires question and answer strings at line ${line}`);
    nodes.push({protocol_id:id,type:rowType(row),importance:3,summary:`Imported dataset row ${line}; not verified.`,title:typeof row.title==='string'?row.title:`Dataset row ${line}`,body:selected?.[1]||'',external_id:row.id??row._id,metadata:row.metadata??{},review_status:'needs_review',relationships:[],interchange:{profile,row_number:line,text_field:selected?.[0]??null,original_row:row}});
    if(profile==='qa'){
      for(const [field,type] of [['question','question'],['answer','claim']]){const child=`${namespace}:${type}/row-${line}-${field}`;nodes.push({protocol_id:child,type,importance:3,summary:'Dataset-supplied content; not independently verified.',title:`${field} from row ${line}`,body:row[field],review_status:'needs_review',source_node:id,relationships:[{id:`${namespace}:rel/evidence-${line}-${field}`,type:'derived_from',direction:'outgoing',target:id}]});}
      relationships.push({id:`${namespace}:rel/qa-${line}`,source:`${namespace}:claim/row-${line}-answer`,target:`${namespace}:question/row-${line}-question`,type:'related_to',summary:'Dataset-provided answer/question pairing; not a correctness assertion.'});
    }
    const parent=row.document_id??row.parent_id;
    if(parent!==undefined){const target=ids.get(JSON.stringify(parent));if(target&&target!==id)relationships.push({id:`${namespace}:rel/parent-${line}`,source:id,target,type:'derived_from',summary:'Parent document reference supplied by the dataset.'});else unresolved.push({source:id,external_target:parent,reason:target===id?'self-parent':'parent not present in dataset'});}
  }
  const fragments=nodes.filter(n=>n.type==='fragment');
  if(fragments.length){
    const sourceId=`${namespace}:source/dataset`,sourceVersion='sha256:'+digest(text);
    nodes.push({protocol_id:sourceId,type:'source',title:'Original JSONL dataset',summary:'Unmodified input dataset for chunk provenance.',importance:3,body:text,content_id:sourceVersion,version_id:sourceVersion,relationships:[],review_status:'needs_review'});
    for(const n of fragments){const fragmentId=`row-${n.interchange.row_number}`,version='sha256:'+digest(n.body);Object.assign(n,{source_node:sourceId,source_content_id:sourceVersion,source_version_id:sourceVersion,fragment_id:fragmentId,content_id:version,version_id:version,tumbler:`${sourceId}@${sourceVersion}#fragment/${fragmentId}@${version}`,selector:{type:'FragmentSelector',value:`jsonl-line-${n.interchange.row_number}`,field:n.interchange.text_field}});}
  }
  return {format:'xananode.rag-interchange@0.1.0',manifest:{id:namespace,namespace,name:'Imported RAG dataset',version:'0.1.0',description:'Source-preserving dataset import',schema_version:'xananode-core@0.5.0',repository:{type:'git',url:'local',default_branch:'main'}},nodes,relationships,unresolved_relationships:unresolved,interchange:{profile,original_jsonl:text,sha256:digest(text),report:{rows:rows.length,mapped:['text and original IDs','metadata and unknown fields','parent links when present','QA pairs when requested'],retained_verbatim:'original_jsonl and original_row; includes any embeddings and provider-specific metadata',limitations:['No factual verification','No vector-index reconstruction','Embedding model compatibility is not inferred','Missing parent references remain unresolved']}}};
}
export function exportJsonl(bundle,{mode='original'}={}){
  if(mode==='original'){const text=bundle.interchange?.original_jsonl;if(typeof text!=='string'||digest(text)!==bundle.interchange.sha256)throw Error('Original dataset integrity check failed');return {text,report:{mode,losslessOriginal:true,note:'Restores imported dataset; later graph edits are not written back into original rows.'}}}
  if(mode!=='documents')throw Error('Export mode must be original or documents');
  const rows=bundle.nodes.map(n=>({id:n.protocol_id||n.id,text:n.body??n.content??'',metadata:{...n.metadata,xananode:{type:n.type,review_status:n.review_status,source_node:n.source_node}}}));
  return {text:rows.map(r=>JSON.stringify(r)).join('\n')+'\n',report:{mode,losslessOriginal:false,sidecarRequired:true,note:'Document projection; full graph, extensions, review state and provenance are in the accompanying substrate JSON.'}};
}
export function writeSourceWorkspace(bundle,destination){
  if(fs.existsSync(destination))throw Error('Destination already exists');
  fs.mkdirSync(destination,{recursive:true});fs.mkdirSync(path.join(destination,'nodes'));fs.mkdirSync(path.join(destination,'assets'));
  fs.writeFileSync(path.join(destination,'substrate.json'),JSON.stringify(bundle.manifest,null,2));
  bundle.nodes.forEach((n,i)=>fs.writeFileSync(path.join(destination,'nodes',`${i}.json`),JSON.stringify(n,null,2)));
  fs.writeFileSync(path.join(destination,'relationships.json'),JSON.stringify(bundle.relationships,null,2));
  fs.writeFileSync(path.join(destination,'assets','rag-interchange.json'),JSON.stringify(bundle,null,2));
}
