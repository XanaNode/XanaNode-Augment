import {exportSourceArchive} from '../../XanaNode-Core-SDK/src/source-archive.js';
import fs from 'node:fs';import {importJsonl,exportJsonl,writeSourceWorkspace} from './jsonl.mjs';
const [command,input,output,option]=process.argv.slice(2);
try{
if(command==='import'){const bundle=importJsonl(fs.readFileSync(input,'utf8'),{profile:option||'documents'});fs.writeFileSync(output,JSON.stringify(bundle,null,2),{flag:'wx'});console.log(JSON.stringify(bundle.interchange.report));}
else if(command==='export'){const bundle=JSON.parse(fs.readFileSync(input));const result=exportJsonl(bundle,{mode:option||'original'});fs.writeFileSync(output,result.text,{flag:'wx'});fs.writeFileSync(output+'.report.json',JSON.stringify(result.report,null,2),{flag:'wx'});if(result.report.sidecarRequired)fs.writeFileSync(output+'.substrate.json',JSON.stringify(bundle,null,2),{flag:'wx'});console.log(JSON.stringify(result.report));}
else if(command==='pack'){fs.writeFileSync(output,exportSourceArchive(input),{flag:'wx'})}
else if(command==='workspace'){writeSourceWorkspace(JSON.parse(fs.readFileSync(input)),output)}
else throw Error('Usage: node interchange/cli.mjs import input.jsonl output.json [documents|qa] | export input.json output.jsonl [original|documents] | workspace input.json new-directory | pack workspace-directory output.substrate');
}catch(e){console.error(e.message);process.exitCode=1}
