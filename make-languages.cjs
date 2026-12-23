// Finds the lyric language of every songbook song, for the genre filter. Run after changing the MIDI files, before building:
//   node make-languages.cjs
const fs=require('node:fs'), {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads'), dir=__dirname+'/songs/', SHARE=4
const {readMidi,guessLanguage}=new Function(fs.readFileSync(__dirname+'/app/core.js','utf8')+';return {readMidi,guessLanguage}')()
const names=fs.readdirSync(dir).filter(n=>/^\d{6} - .*\.(mid|kar)$/i.test(n)).sort()
if(!isMainThread){
  const found=[]
  for(let i=workerData;i<names.length;i+=SHARE)
    try{const g=guessLanguage(readMidi(new Uint8Array(fs.readFileSync(dir+names[i]))).lines.map(l=>l.words).join(' '));if(g)found.push([names[i].slice(0,6),g])}catch{}
  parentPort.postMessage(found)
}else Promise.all(Array.from({length:SHARE},(_,i)=>new Promise((done,fail)=>new Worker(__filename,{workerData:i}).on('message',done).on('error',fail)))).then(parts=>{
  const out={}
  for(const [digits,g] of parts.flat().sort())(out[g]??=[]).push(digits)
  fs.writeFileSync(dir+'languages.json',JSON.stringify(out))
  console.log(names.length+' songs read.',Object.entries(out).map(([g,l])=>g+' '+l.length).join(', '))
})
