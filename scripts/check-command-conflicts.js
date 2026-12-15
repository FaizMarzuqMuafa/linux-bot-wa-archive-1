#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDeclaredCommands, chunkCommands } from '../src/utils/command-aliases.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..'), PLUGINS = path.join(ROOT, 'src', 'bot', 'plugins');
function walk(dir,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory()){if(!e.name.startsWith('_'))walk(f,out);}else if(e.isFile()&&e.name.endsWith('.js')&&!e.name.startsWith('_'))out.push(f);}return out;}

// Every feature file declares its standardized triples directly in `commands`:
// [canonical, Indonesian alias, abbreviation] per logical action. The conflict scan reads those
// triples back verbatim from the files (never re-derives them), so it checks exactly the names the
// bot registers and dispatches at runtime.
const actions=[];
for(const file of walk(PLUGINS)){
 const source=fs.readFileSync(file,'utf8'),decl=extractDeclaredCommands(source);
 if(decl.kind==='none')continue;
 const rel=path.relative(PLUGINS,file).split(path.sep).join('/');
 for(const action of chunkCommands(decl.commands))actions.push({file:rel,canonical:action.canonical,aliases:action.aliases,names:action.names});
}

// Every registered name must belong to exactly one logical action. Because every name is
// dispatchable, any sharing lets one action shadow another; this single scan covers alias<->alias
// and alias<->canonical alike.
const owners=new Map();
for(const action of actions){
 const key=action.file+'#'+action.canonical;
 for(const name of action.names){
  if(!owners.has(name))owners.set(name,new Map());
  owners.get(name).set(key,action.canonical===name?'canonical':'derived');
 }
}
const aliasConflicts=[],shadows=[];
for(const [name,holdings] of owners){
 if(holdings.size<2)continue;
 const keys=[...holdings.keys()].sort(),kinds=[...holdings.values()];
 if(kinds.includes('canonical'))shadows.push({name,keys,kind:kinds.filter(k=>k==='canonical').length>1?'canonical<->canonical':'alias shadows canonical'});
 else aliasConflicts.push({name,keys});
}
for(const c of aliasConflicts)process.stderr.write('[CONFLICT] name '+c.name+' shared by '+c.keys.join(' <-> ')+'\n');
for(const c of shadows)process.stderr.write('[SHADOW] '+c.kind+': '+c.name+' ('+c.keys.join(' <-> ')+')\n');

const total=aliasConflicts.length+shadows.length;
if(total){process.stderr.write('\nFAILED: '+total+' shared command name(s).\n');process.exitCode=1;}
else process.stdout.write('OK: '+actions.length+' logical actions; '+owners.size+' unique names; no name shared between actions.\n');
