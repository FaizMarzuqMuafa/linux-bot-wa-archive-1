#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDeclaredCommands, chunkCommands, NAMES_PER_ACTION } from '../src/utils/command-aliases.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..'), PLUGINS = path.join(ROOT, 'src', 'bot', 'plugins');
function walk(dir,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory()){if(!e.name.startsWith('_'))walk(f,out);}else if(e.isFile()&&e.name.endsWith('.js')&&!e.name.startsWith('_'))out.push(f);}return out;}
const seen=new Map(),issues=[],computed=[],unregistered=[];
let files=0,actions=0,names=0;
// The standardized contract lives in the feature files themselves: `commands` is a flat list of
// triples, [canonical, Indonesian alias, abbreviation], one triple per logical action, and the old
// `commandAliases` block is gone. The audit re-reads those triples verbatim from each file.
for(const file of walk(PLUGINS)){
 files++;
 const source=fs.readFileSync(file,'utf8'),rel=path.relative(PLUGINS,file).split(path.sep).join('/');
 if(/\bcommandAliases\s*:/.test(source))issues.push('[LEGACY] '+rel+' still declares a commandAliases block');
 const decl=extractDeclaredCommands(source);
 if(decl.kind==='none'){unregistered.push(rel);continue;}
 if(decl.kind!=='literal')computed.push(rel+' ('+decl.kind+')');
 if(decl.commands.length%NAMES_PER_ACTION!==0)issues.push('[COUNT] '+rel+' declares '+decl.commands.length+' name(s), not a multiple of '+NAMES_PER_ACTION);
 for(const action of chunkCommands(decl.commands)){
  actions++;
  if(action.names.length!==NAMES_PER_ACTION||new Set(action.names).size!==NAMES_PER_ACTION)issues.push('[BREAK] '+rel+' :: '+action.canonical+' => '+action.names.join(', '));
  for(const name of action.names){
   names++;
   if(name!==name.toLowerCase()||/\s/.test(name)||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name))issues.push('[FORMAT] '+rel+' :: '+name);
   const owner=rel+'#'+action.canonical;
   if(seen.has(name)&&seen.get(name)!==owner)issues.push('[CONFLICT] '+name+': '+seen.get(name)+' <-> '+owner);
   else seen.set(name,owner);
  }
 }
}
process.stdout.write('COMMAND STANDARDIZATION AUDIT: '+files+' plugin files; '+actions+' logical actions; '+names+' registered names ('+NAMES_PER_ACTION+' per action); '+computed.length+' computed declarations; '+unregistered.length+' files without command declarations.\n');
for(const item of computed)process.stdout.write('[COMPUTED] '+item+'\n');
for(const item of unregistered)process.stdout.write('[NO COMMANDS] '+item+'\n');
for(const issue of issues)process.stderr.write(issue+'\n');
if(issues.length){process.stderr.write('\nFAILED: '+issues.length+' issue(s).\n');process.exitCode=1;}
else process.stdout.write('OK: every logical action declares exactly three unique names, no legacy commandAliases block remains.\n');
