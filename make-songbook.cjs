// Makes songbook/Kantahanan-Songbook.pdf, a list of all songbook songs with their numbers. Run after changing the MIDI files, before building:
//   node make-songbook.cjs
// It writes the PDF itself with the fonts every PDF reader has, so it needs no packages.
const fs=require('node:fs'), {deflateSync}=require('node:zlib')
const {songbookName,plain}=new Function(fs.readFileSync(__dirname+'/app/core.js','utf8')+';return {songbookName,plain}')()
const songs=fs.readdirSync(__dirname+'/songs').filter(n=>/^\d{6} - .*\.(mid|kar)$/i.test(n)).map(songbookName)

// ---------- Letters ----------
// Those fonts know the Windows-1252 letters. Widths are for Helvetica, in thousandths of the letter size, from space to ~.
const WIDE=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const EXTRA='€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ' // bytes 128 to 159
const byteOf=c=>{const n=c.codePointAt(0);return n>31&&n<127||n>159&&n<256?n:c!=='\0'&&EXTRA.includes(c)?128+EXTRA.indexOf(c):0}
const clean=s=>[...s].filter(byteOf).join('').replace(/\s+/g,' ').trim()
const widthOf=c=>WIDE[(plain(c).charCodeAt(0)||0)-32]||(c==='…'?1000:600)
const width=(s,size)=>[...s].reduce((w,c)=>w+widthOf(c),0)*size/1000
function fit(s,room,size){
  if(width(s,size)<=room)return s
  while(s&&width(s+'…',size)>room)s=s.slice(0,-1)
  return s.trimEnd()+'…'
}
const quoted=s=>'('+[...s].map(c=>{const n=byteOf(c);return n>126||c==='('||c===')'||c==='\\'?'\\'+n.toString(8).padStart(3,'0'):c}).join('')+')'

// ---------- Pages ----------
const WIDTH=595, HEIGHT=842, SIDE=34, TOP=HEIGHT-58, BOTTOM=36, SIZE=7, STEP=8.7
const pages=[], marks=[] // marks are the bookmarks: {name, page, y, inside}
const text=(x,y,s,size=SIZE,bold,colour='0 g')=>`BT ${colour} /${bold?'B':'R'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${quoted(s)} Tj ET\n`
const GREEN='0.05 0.42 0.3 rg', GREY='0.4 g'
const byKey=new Intl.Collator('en',{numeric:true}).compare
// "'Di Ako" stands under D, and "The Beatles" under B, where people look for them.
const keyOf=s=>plain(s).replace(/^[^\p{L}\p{N}]+/u,'').replace(/^the (?=.)/,'')
const letterOf=key=>/^[a-z]/.test(key)?key[0].toUpperCase():'0-9'

// Fills columns from top to bottom. line(draw,rows) asks for space first, so that a heading never stands alone at the bottom.
function part(title,columns){
  const room=(WIDTH-2*SIDE+12)/columns
  let column=columns, y=0, page
  marks.push({name:title,page:pages.length,y:HEIGHT})
  return {wide:room-12,line(draw,rows=1){
    if(y-rows*STEP<BOTTOM){column++;y=TOP}
    if(column>=columns){
      column=0;y=TOP
      page={title,body:''}
      pages.push(page)
    }
    y-=STEP
    page.body+=draw(SIDE+column*room,y)
    return {page:pages.length-1,y:y+STEP}
  }}
}
function letters(out){
  let now
  return key=>{
    const letter=letterOf(key)
    if(letter===now)return
    now=letter
    if(out.started)out.line(()=>'',4)
    out.started=true
    const at=out.line((x,y)=>text(x,y-3,letter,13,true,GREEN),4)
    out.line(()=>'')
    marks.push({name:letter,inside:true,...at})
  }
}
pages.push({cover:true,body:
  text(SIDE,700,'KANTAHANAN',40,true,GREEN)+text(SIDE,662,'Songbook',26,true)+
  text(SIDE,628,songs.length.toLocaleString('en')+' songs, by title and by artist',13)+
  text(SIDE,570,'How to use it',13,true)+
  ['1. Find a song. The first part is in order of title, the second in order of artist.','2. In Kantahanan, type its number and press Enter, or search for it on the phone remote.','3. To find a song quickly in this file, press Ctrl+F and type a part of its name.','','The bookmarks of this file jump to every letter. "The" at the start of a name is skipped.','Songs that you add to Kantahanan yourself are not in this list.','To print only some pages, choose them in the print window. The whole list is very long.']
    .map((s,i)=>text(SIDE,548-i*17,s,11)).join('')+text(SIDE,60,'Kantahanan was made by Lawrence Blasco and Mesias Buenafe.',9,false,GREY)})

{
  const out=part('Songs by title',2), letter=letters(out), artistRoom=out.wide*.36, titleRoom=out.wide-30-artistRoom
  for(const s of songs.map(s=>({...s,key:keyOf(s.title)})).sort((a,b)=>byKey(a.key,b.key)||byKey(a.artist,b.artist)||a.number-b.number)){
    letter(s.key)
    out.line((x,y)=>text(x,y,String(s.number),SIZE,true,GREEN)+text(x+30,y,fit(clean(s.title),titleRoom-5,SIZE))+(s.artist?text(x+30+titleRoom,y,fit(clean(s.artist),artistRoom,SIZE),SIZE,false,GREY):''))
  }
}
{
  const out=part('Songs by artist',3), letter=letters(out), artists=new Map
  for(const s of songs){const key=keyOf(s.artist)||'~';if(!artists.has(key))artists.set(key,[]);artists.get(key).push(s)}
  const named=[...artists].filter(([key])=>key!=='~').sort((a,b)=>byKey(a[0],b[0]))
  const list=(name,own)=>{
    out.line((x,y)=>text(x,y,fit(clean(name),out.wide*.94,SIZE),SIZE,true),2)
    for(const s of own.sort((a,b)=>byKey(keyOf(a.title),keyOf(b.title))||a.number-b.number))
      out.line((x,y)=>text(x,y,String(s.number),SIZE,false,GREEN)+text(x+27,y,fit(clean(s.title),out.wide-27,SIZE)))
  }
  for(const [key,own] of named){letter(key);list(own[0].artist,own)}
  if(artists.has('~'))list('Artist not known',artists.get('~'))
}

// ---------- The file ----------
const objects=[] // each one is text, or a Buffer that is packed
const add=o=>objects.push(o) // returns its number
const CATALOG=add(''), TREE=add(''), OUTLINE=add('')
add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>')
add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>')
const pageNumbers=pages.map((p,i)=>{
  const frame=p.cover?'':text(SIDE,HEIGHT-36,'KANTAHANAN  '+p.title,9,true,GREEN)+text(WIDTH-SIDE-30,HEIGHT-36,String(i+1),9,true)
  const body=add(Buffer.from(frame+p.body,'latin1'))
  return add(`<</Type/Page/Parent ${TREE} 0 R/MediaBox[0 0 ${WIDTH} ${HEIGHT}]/Contents ${body} 0 R/Resources<</Font<</R 4 0 R/B 5 0 R>>>>>>`)
})
const parts=[]
for(const m of marks){m.id=add('');if(m.inside){m.up=parts.at(-1);m.up.kids.push(m)}else{m.kids=[];parts.push(m)}}
const chain=(list,up)=>list.forEach((m,i)=>{
  objects[m.id-1]=`<</Title${quoted(m.name)}/Parent ${up} 0 R/Dest[${pageNumbers[m.page]} 0 R/XYZ 0 ${Math.round(m.y+6)} null]${i?`/Prev ${list[i-1].id} 0 R`:''}${list[i+1]?`/Next ${list[i+1].id} 0 R`:''}${m.kids?`/First ${m.kids[0].id} 0 R/Last ${m.kids.at(-1).id} 0 R/Count ${m.kids.length}`:''}>>`
  if(m.kids)chain(m.kids,m.id)
})
chain(parts,OUTLINE)
objects[OUTLINE-1]=`<</Type/Outlines/First ${parts[0].id} 0 R/Last ${parts.at(-1).id} 0 R/Count ${marks.length}>>`
objects[TREE-1]=`<</Type/Pages/Count ${pages.length}/Kids[${pageNumbers.map(n=>n+' 0 R').join(' ')}]>>`
objects[CATALOG-1]=`<</Type/Catalog/Pages ${TREE} 0 R/Outlines ${OUTLINE} 0 R/PageMode/UseOutlines/Lang(en)/ViewerPreferences<</DisplayDocTitle true>>>>`
const info=add('<</Title(Kantahanan Songbook)/Author(Lawrence Blasco and Mesias Buenafe)>>')
const file=[Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n','latin1')], places=[]
let at=file[0].length
const write=b=>{b=Buffer.isBuffer(b)?b:Buffer.from(b,'latin1');file.push(b);at+=b.length}
objects.forEach((o,i)=>{
  places.push(at)
  write(`${i+1} 0 obj\n`)
  if(Buffer.isBuffer(o)){const packed=deflateSync(o,{level:9});write(`<</Length ${packed.length}/Filter/FlateDecode>>stream\n`);write(packed);write('\nendstream')}else write(o)
  write('\nendobj\n')
})
const table=at
write(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${places.map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${objects.length+1}/Root ${CATALOG} 0 R/Info ${info} 0 R>>\nstartxref\n${table}\n%%EOF\n`)
fs.mkdirSync(__dirname+'/songbook',{recursive:true})
fs.mkdirSync(__dirname+'/songbook',{recursive:true})
fs.writeFileSync(__dirname+'/songbook/Kantahanan-Songbook.pdf',Buffer.concat(file))
console.log(songs.length+' songs on '+pages.length+' pages, '+(at/1e6).toFixed(1)+' MB')
