import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPluginAliasActions,expandNames,chunkCommands,NAMES_PER_ACTION} from '../src/utils/command-aliases.js';
test('true synonyms are grouped; distinct actions remain separate',()=>{
 const source=["if (cmd === 'cekcuaca' || cmd === 'weather') return runWeather();","if (cmd === 'mulaiabsen') return startAttendance();","if (cmd === 'hapusabsen') return stopAttendance();"].join('\n');
 const actions=buildPluginAliasActions('group/attendance.js','group',source,['cekcuaca','weather','mulaiabsen','hapusabsen']);
 assert.equal(actions.length,3);
 assert.deepEqual(actions[0].originals,['cekcuaca','weather']);
 assert.deepEqual(actions[1].originals,['mulaiabsen']);
 assert.deepEqual(actions[2].originals,['hapusabsen']);
});
test('every logical action declares exactly three unique valid names (canonical + alias + abbreviation)',()=>{
 const actions=buildPluginAliasActions('tools/sample.js','tools',"if(cmd==='calc'||cmd==='kalkulator'){}; if(cmd==='base64'){}",['calc','kalkulator','base64']);
 for(const action of actions){
  assert.equal(action.names.length,NAMES_PER_ACTION);
  assert.equal(new Set(action.names).size,NAMES_PER_ACTION);
  assert.equal(action.names[0],action.canonical);
  assert.deepEqual(action.aliases,action.names.slice(1));
  for(const name of action.names)assert.match(name,/^[a-z0-9][a-z0-9_-]{0,63}$/);
 }
 assert.deepEqual(expandNames(actions),[...new Set(actions.flatMap(a=>a.names))]);
});
test('plugin command standardization is deterministic',()=>{
 const args=['tools/demo.js','tools',"if(cmd==='cekapi'||cmd==='healthcheck'){}",['cekapi','healthcheck']];
 assert.deepEqual(buildPluginAliasActions(...args),buildPluginAliasActions(...args));
});
test('chunkCommands reads the declared triples back verbatim',()=>{
 assert.deepEqual(chunkCommands(['a','b','c','d','e','f']),[
  {canonical:'a',aliases:['b','c'],names:['a','b','c']},
  {canonical:'d',aliases:['e','f'],names:['d','e','f']}
 ]);
});
