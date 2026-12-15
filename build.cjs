// Share the exact same pure engine with blob Workers on file: URLs.
const fs=require('node:fs')
const src=fs.readFileSync('conductor.js','utf8')
const boundary=src.lastIndexOf('(function (SC)')
if(boundary<0)throw Error('Cannot locate DOM entry point')
fs.writeFileSync('conductor.js','function createEngine(){\n'+src.slice(0,boundary)+'\nreturn SC\n}\nvar SC=createEngine();\n'+src.slice(boundary))
