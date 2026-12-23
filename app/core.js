// Kantahanan's "thinking" code: reading lyrics, searching, hearing notes and scoring.
// Also what Kantahanan's page and the phone remote both need. midi-synth.js loads it too.

// ---------- Small helpers for both pages ----------
const el=id=>document.getElementById(id)
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
// This browser's memory. It can be switched off or full; then nothing is remembered.
function recall(key){try{return localStorage[key]}catch{}}
function remember(key,value){try{localStorage[key]=value}catch{}}
function recallJson(key,otherwise){try{return JSON.parse(localStorage[key])}catch{return otherwise}}
// Makes one page element. Text always goes through textContent/append, never as HTML.
function make(tag,props={},...children){
  const node=document.createElement(tag)
  const {label,mark,icon,...rest}=props
  Object.assign(node,rest)
  if(label)node.setAttribute('aria-label',label)
  if(mark)node.dataset.mark=mark
  if(icon)node.dataset.icon=icon
  node.append(...children)
  return node
}
// Redraws a list, then puts keyboard focus back on the same button.
function redraw(box,nodes){
  const mark=document.activeElement?.dataset?.mark
  box.replaceChildren(...nodes)
  if(mark)box.querySelector('[data-mark="'+mark+'"]')?.focus()
}
// The choices of a menu, as pairs of value and name.
function fillMenu(box,choices){box.replaceChildren(...choices.map(([value,textContent])=>make('option',{value,textContent})))}
// Any text with only letters, digits and % signs, as the servers want it.
const coded=text=>encodeURIComponent(text).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))
// Ready when every address of this device is known, or after a second. Used to connect a phone's microphone.
const gathered=pc=>new Promise(done=>{
  if(pc.iceGatheringState==='complete')return done()
  pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')done()}
  setTimeout(done,1000)
})
// Works something out for each song once, and again only when one of these fields has changed. This keeps a very large library quick.
// The answer hangs on the song under a symbol, which is much faster than a WeakMap. Symbols are not saved with the song.
function perSong(fields,work){
  const mine=Symbol()
  return song=>{
    let known=song[mine]
    if(known){
      let same=true
      for(let i=0;i<fields.length;i++)if(known.from[i]!==song[fields[i]]){same=false;break}
      if(same)return known.answer
    }
    known={from:fields.map(f=>song[f]),answer:work(song)}
    song[mine]=known
    return known.answer
  }
}

// ---------- Lyrics ----------
function parseLrc(raw){
  const result=[]
  for(const row of raw.split(/\r?\n/)){
    const tags=/\[(\d+):([0-5]\d)(?:\.(\d{1,3}))?\]/g
    const {words,parts}=wordTimes(row.replace(tags,'').trim())
    const times=[...row.matchAll(tags)]
    for(const [,m,s,f] of times)
      result.push({t:60*Number(m)+Number(s)+Number('0.'+(f||0)),words,parts:times.length===1?parts:[]})
  }
  return result.sort((a,b)=>a.t-b.t)
}
// Some LRC files also time each word: <00:12.30>Hello <00:12.90>there
function wordTimes(text){
  const parts=[]
  let words=''
  for(const [,m,s,piece] of text.matchAll(/(?:<(\d+):(\d\d(?:\.\d+)?)>)?([^<]+|<|$)/g)){
    const from=words.length
    words+=piece
    if(m===undefined)continue
    const t=60*Number(m)+Number(s)
    if(parts.length)parts.at(-1).end=t
    if(piece)parts.push({t,end:t+.5,from,to:words.length})
  }
  return {words:words.trimEnd(),parts}
}
// How many letters of a line have been sung at time t. Fractions mean part of a letter.
function lettersSung(line,next,t){
  const all=line.words.length
  if(line.parts?.length){
    let done=0
    for(const p of line.parts){
      if(t<p.t)break
      done=p.from+(p.to-p.from)*Math.min(1,(t-p.t)/Math.max(.01,p.end-p.t))
    }
    return Math.min(all,done)
  }
  // Ordinary LRC files time only the start of each line, so estimate a natural singing speed.
  const natural=.5+all*.12, room=next?(next.t-line.t)*.92:natural
  return all*Math.max(0,Math.min(1,(t-line.t)/Math.min(natural,room)))
}
// UltraStar .txt files hold lyrics AND melody notes, so they allow true note scoring.
function parseUltraStar(raw){
  const head=name=>raw.match(new RegExp('^#'+name+':(.*)$','mi'))?.[1].trim().replace(',','.')
  const beat=60/(Number(head('BPM'))*4), gap=Number(head('GAP')||0)/1000
  const lines=[], notes=[]
  let line=null
  if(!(beat>0&&beat<Infinity)||/yes/i.test(head('RELATIVE')||''))return {lines,notes}
  const finish=()=>{if(line){line.words=line.words.trimEnd();lines.push(line)}line=null}
  for(const row of raw.split(/\r?\n/)){
    if(/^P\s*2/.test(row))break // duets: first singer only
    if(/^[-E]/.test(row)){finish();continue}
    const n=row.match(/^([:*FRG])\s*(-?\d+)\s+(\d+)\s+(-?\d+) ?(.*)$/)
    if(!n)continue
    const t=gap+Number(n[2])*beat, end=t+Number(n[3])*beat
    line??={t,words:'',parts:[]}
    const piece=n[5].replace('~',''), from=line.words.length
    line.words+=from?piece:piece.trimStart()
    line.parts.push({t,end,from,to:line.words.length})
    line.end=end
    if(n[1]===':'||n[1]==='*')notes.push({t,end,midi:60+Number(n[4])})
  }
  finish()
  return {lines,notes}
}
function parseLyrics(raw){
  return /^#BPM:/mi.test(raw)?parseUltraStar(raw):{lines:parseLrc(raw),notes:[]}
}

// ---------- MIDI files ----------
// Reads the notes, timed lyrics and guide melody. Times are in seconds.
function readMidi(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), tag=at=>String.fromCharCode(...bytes.subarray(at,at+4))
  if(bytes.length<14||tag(0)!=='MThd')throw Error('not a MIDI file')
  const beat=view.getUint16(12), raw=[]
  if(!beat||beat&0x8000)throw Error('this kind of MIDI timing is not supported')
  let at=8+view.getUint32(4)
  while(at+8<=bytes.length){
    const end=Math.min(bytes.length,at+8+view.getUint32(at+4)), isTrack=tag(at)==='MTrk'
    at+=8
    let tick=0, status=0
    const number=()=>{let n=0,b;do{b=bytes[at++];n=n*128+(b&127)}while(b&128&&at<end);return n}
    while(isTrack&&at<end){
      tick+=number()
      if(bytes[at]&128)status=bytes[at++]
      if(status===255){
        const type=bytes[at++], size=number(), data=bytes.subarray(at,Math.min(end,at+size))
        at+=size
        if(type===47)break
        if(type===81&&size===3)raw.push({tick,tempo:data[0]*65536+data[1]*256+data[2]})
        if(type===1||type===5)raw.push({tick,type,data})
      }else if(status>=240){
        const size=number(), d=bytes.subarray(at,Math.min(end,at+size)) // the size must be read before moving on
        at+=size
        // Roland message "use this channel for drums": F0 41 .. 42 12 40 1x 15 on. Most songbook files make channel 11 a second drum kit.
        if(d[0]===0x41&&d[2]===0x42&&d[3]===0x12&&d[4]===0x40&&d[5]>>4===1&&d[6]===0x15){
          const part=d[5]&15
          raw.push({tick,kind:15,channel:part===0?9:part<10?part-1:part,a:d[7]?1:0,b:0})
        }
      }
      else if(status<128)break // damaged track: keep what was read
      else{
        const kind=status>>4, two=kind!==12&&kind!==13
        if(at+(two?2:1)>end)break
        raw.push({tick,kind,channel:status&15,a:bytes[at]&127,b:two?bytes[at+1]&127:0})
        at+=two?2:1
      }
    }
    at=end
  }
  raw.sort((a,b)=>a.tick-b.tick)
  const events=[], sung=[], written=[]
  let t=0, last=0, tempo=500000
  for(const e of raw){
    t+=(e.tick-last)*tempo/beat/1e6
    last=e.tick
    if(e.tempo)tempo=e.tempo
    else if(e.kind)events.push({t,kind:e.kind,channel:e.channel,a:e.a,b:e.b})
    else if(e.type)(e.type===5?sung:written).push({t,text:decodeText(e.data)})
  }
  const duration=events.findLast(e=>e.kind===8||e.kind===9)?.t||0
  return {events,duration,...midiLyrics(sung.length>20?sung:written.length>20?written.filter(p=>!/^@/.test(p.text)):[],events)}
}
function decodeText(data){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{return new TextDecoder('windows-1252').decode(data)}
}
function midiLyrics(pieces,events){
  // Collect the notes of each channel, then find the one that moves together with the words: the guide melody.
  const channels=Array.from({length:16},()=>[]), open=new Map, drums=new Set([9])
  for(const e of events){
    if(e.kind===15)if(e.a)drums.add(e.channel);else drums.delete(e.channel)
    if(e.kind!==8&&e.kind!==9)continue
    const key=e.channel*128+e.a, old=open.get(key)
    if(old){old.end=e.t;open.delete(key)}
    if(e.kind===9&&e.b){const n={t:e.t,end:e.t+.5,midi:e.a};channels[e.channel].push(n);open.set(key,n)}
  }
  const words=[]
  let fresh=true
  for(const p of pieces){
    let text=p.text
    if(/^[/\\]/.test(text)){fresh=true;text=text.slice(1)} // karaoke files with text instead of lyric events
    const clean=text.replace(/[\r\n\0]/g,'')
    if(clean.trim()){words.push({t:p.t,text:clean,fresh});fresh=false}
    else if(clean&&words.length&&!fresh)words.at(-1).text+=' '
    if(/[\r\n]/.test(text))fresh=true
  }
  let melody=[], best=.7
  channels.forEach((notes,channel)=>{
    if(drums.has(channel)||!notes.length||!words.length)return
    let i=0, hits=0
    for(const w of words){
      while(i<notes.length&&notes[i].t<w.t-.06)i++
      if(i<notes.length&&notes[i].t<w.t+.06)hits++
    }
    const match=hits/words.length*Math.min(1,words.length*1.3/notes.length)
    if(match>best){best=match;melody=notes}
  })
  const lines=[]
  let line=null, from=0
  words.forEach((w,i)=>{
    const next=words[i+1]?.t??Infinity
    while(from<melody.length&&melody[from].t<w.t-.06)from++
    let end=0
    for(let k=from;k<melody.length&&melody[k].t<next-.06;k++)if(melody[k].t<w.t+4)end=melody[k].end
    end=Math.max(w.t+.05,Math.min(next,end||w.t+.5))
    // These files break lines every few words. Join short neighbours so there is time to read them.
    const join=line&&w.fresh&&w.t-line.end<1&&line.words.trimEnd().length+lineLength(words,i)<34
    if(!line||w.fresh&&!join){line={t:w.t,words:'',parts:[],end};lines.push(line)}
    else if(w.fresh&&!/\s$/.test(line.words))line.words+=' '
    const start=line.words.length
    line.words+=start?w.text:w.text.trimStart()
    line.parts.push({t:w.t,end,from:start,to:line.words.length})
    line.end=end
  })
  for(const l of lines)l.words=l.words.trimEnd()
  // Score only the notes under the words, one at a time.
  const notes=[]
  let at=0
  for(const n of melody){
    while(at<lines.length&&lines[at].end<n.t)at++
    if(at===lines.length)break
    if(n.t<lines[at].t-.06)continue
    const before=notes.at(-1)
    if(before&&n.t-before.t<.03)continue
    if(before&&before.end>n.t)before.end=n.t
    notes.push({...n})
  }
  return {lines,notes:notes.filter(n=>n.end-n.t>.03)}
}
function lineLength(words,i){
  let n=words[i].text.length
  while(words[++i]&&!words[i].fresh)n+=words[i].text.length
  return n
}
const isMidi=name=>/\.(mid|midi|kar)$/i.test(name||'')
// Songbook files are named "000007 - Title - Artist.mid". Number 000007 becomes song 100007.
function songbookName(name){
  const [,digits,rest]=name.match(/^(\d{6}) - (.*)\.\w+$/)||[]
  if(!digits)return null
  const cut=rest.lastIndexOf(' - '), artist=cut<0?'':rest.slice(cut+3).trim()
  return {digits,number:100000+Number(digits),title:(cut<0?rest:rest.slice(0,cut)).replace(/\s+/g,' ').trim()||digits,artist:/^(unknown|anonymous)$/i.test(artist)?'':artist}
}

// ---------- Library ----------
function baseName(name){return name.replace(/\.[^.]+$/,'')}
function splitName(fileName){
  const [first,...rest]=baseName(fileName).split(' - ')
  return rest.length?{artist:first.trim(),title:rest.join(' - ').trim()}:{artist:'',title:first.trim()}
}
// Finds the 11-character video id in any usual YouTube link. Returns '' for anything else.
function videoId(text){
  // The link may stand between other words, as in a shared message.
  const found=text.match(/(https?:\/\/)?([\w-]+\.)*(youtube(-nocookie)?\.com|youtu\.be)\/[^\s"'<>]*/i)
  let link
  try{link=new URL(/^https?:/i.test(text)&&!/\s/.test(text)?text:!found?'':found[1]?found[0]:'https://'+found[0])}catch{return ''}
  const host=link.hostname.replace(/^(www|m|music|gaming)\./,''), [,first,second]=link.pathname.split('/')
  if(host==='youtube.com'&&first==='attribution_link')return videoId('https://youtube.com'+link.searchParams.get('u'))
  const id=host==='youtu.be'?first
    :host!=='youtube.com'&&host!=='youtube-nocookie.com'?''
    :link.searchParams.get('v')||(['watch','shorts','embed','live','v','e'].includes(first)?second:'')
  return /^[\w-]{11}$/.test(id||'')?id:''
}
// "Adele - Hello (Karaoke Version) | Sing along" becomes artist Adele, title Hello.
function videoName(text){
  const clean=text.replace(/[([][^)\]]*(karaoke|lyrics|instrumental)[^)\]]*[)\]]/gi,' ').split('|')[0].replace(/\s+/g,' ').trim()||text.trim()
  const [first,...rest]=clean.split(/ [-–—] /)
  return rest.length?{artist:first.trim(),title:rest.join(' - ').trim()}:{artist:'',title:first.trim()}
}
// Ignore capitals and accents, so "beyonce" finds "Beyoncé".
function plain(s){return String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()}
const searchable=perSong(['number','title','artist'],s=>plain(s.number+' '+s.title+' '+s.artist))
function searchWords(text){
  let words=plain(text).split(/\s+/).filter(Boolean)
  // Some songs are listed under "Beatles" and others under "The Beatles". Find both.
  if(words.some(w=>w!=='the'))words=words.filter(w=>w!=='the')
  return words
}
function searchSongs(songs,text){
  const words=searchWords(text)
  if(!words.length)return songs.slice()
  return songs.filter(s=>{
    const hay=searchable(s)
    return words.every(w=>hay.includes(w))
  })
}
// The same for a search box: after "lov", only the songs found so far are looked through for "love".
// Songs that were changed must come in a new list.
function typedSearch(){
  let list, words=[], found
  return (songs,text)=>{
    const now=searchWords(text), narrower=list===songs&&words.every(w=>now.some(n=>n.includes(w)))
    found=searchSongs(narrower?found:songs,text)
    list=songs;words=now
    return found
  }
}
// Suggestions for the search box, from the songs that match so far: artists first, then titles.
// Each one has a name, a detail and the text to search for.
const wordsOnly=s=>plain(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^the (?=.)/,'')
// Equal for songs that are probably the same: "Artist - Title" and "Title - Artist" count as one, and so do "(1)", "- Copy" and "(Karaoke Version)".
function songKey(title,artist){
  const tidy=s=>wordsOnly(s.replace(/['’]/g,'').replace(/\s*(- copy\b.*|\(\d+\))\s*$/i,'').replace(/[([][^)\]]*\b(karaoke|videoke|instrumental|minus one)\b[^)\]]*[)\]]/gi,''))
  return [tidy(title),tidy(artist||'')].filter(Boolean).sort().join('/')
}
const suggestText=perSong(['title','artist'],s=>({title:wordsOnly(s.title),artist:wordsOnly(s.artist)}))
function suggestions(found,text,most=6){
  const wanted=wordsOnly(text), words=wanted.split(' ')
  if(wanted.length<2)return []
  const artists=new Map, titles=new Map
  // 0 starts with the text, 1 has it at the start of a later word, 2 does not have it.
  const rank=s=>s.startsWith(wanted)?0:s.includes(' '+wanted)?1:2
  const count=(map,key,rank,song)=>{
    const known=map.get(key)
    if(!known)map.set(key,{rank,song,songs:1,artist:song.artist})
    else{known.songs++;if(wordsOnly(known.artist)!==wordsOnly(song.artist))known.many=true}
  }
  for(const song of found){
    const simple=suggestText(song), byArtist=rank(simple.artist), byTitle=rank(simple.title)
    if(byArtist<2)count(artists,simple.artist,byArtist,song)
    if(byTitle<2||words.every(w=>(' '+simple.title+' '+simple.artist).includes(' '+w)))count(titles,simple.title,byTitle,song)
  }
  const best=map=>[...map.values()].sort((a,b)=>a.rank-b.rank||b.songs-a.songs)
  const singers=best(artists).map(a=>({name:a.artist,detail:'Artist · '+a.songs+(a.songs===1?' song':' songs'),fill:a.artist}))
  const songs=best(titles).map(t=>({name:t.song.title,detail:t.many?t.songs+' versions':t.artist||'',fill:t.many||!t.artist?t.song.title:t.song.title+' '+t.artist}))
  const first=singers.slice(0,Math.max(3,most-songs.length))
  return [...first,...songs.slice(0,most-first.length)]
}
// Shows the suggestions in a list below the box. Call the result after each change of the text.
// The choices are buttons, so that a mouse, a finger and the arrows of a TV remote can all reach them.
function suggestBox(input,list,chosen){
  let at=-1
  const close=()=>{list.hidden=true;at=-1;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}
  const choose=item=>{input.value=item.fill;close();chosen()}
  const leave=()=>setTimeout(()=>{if(document.activeElement!==input&&!list.contains(document.activeElement))close()},0)
  const mark=to=>{
    const all=[...list.children]
    at=(to+all.length+1)%(all.length+1) // one place more than the list: back in the text
    all.forEach((b,i)=>b.setAttribute('aria-selected',String(i===at)))
    if(all[at])input.setAttribute('aria-activedescendant',all[at].id);else{at=-1;input.removeAttribute('aria-activedescendant')}
  }
  list.onmousedown=e=>e.preventDefault() // keep the text cursor in the box
  input.onblur=leave
  input.onkeydown=e=>{
    if(list.hidden||e.isComposing)return
    if(e.key==='ArrowDown')mark(at+1)
    else if(e.key==='ArrowUp')mark(at<0?list.children.length-1:at-1)
    else if(e.key==='Enter'&&at>=0)list.children[at].click()
    else if(e.key==='Enter')return close()
    else if(e.key==='Escape')close()
    else return
    e.preventDefault()
  }
  return found=>{
    const items=suggestions(found,input.value)
    if(!items.length||items.length===1&&wordsOnly(items[0].fill)===wordsOnly(input.value))return close()
    at=-1
    list.replaceChildren(...items.map((item,i)=>{
      const button=make('button',{type:'button',id:'suggest'+i,tabIndex:-1,onclick:()=>choose(item),onblur:leave},
        make('b',{textContent:item.name}),make('small',{textContent:item.detail}))
      button.setAttribute('role','option');button.setAttribute('aria-selected','false')
      return button
    }))
    list.hidden=false
    input.setAttribute('aria-expanded','true')
    input.removeAttribute('aria-activedescendant')
  }
}
// Songbook songs have ids below zero and keep their own numbers.
function nextNumber(songs){return songs.reduce((n,s)=>s.id<0?n:Math.max(n,s.number),1000)+1}

// ---------- Genres ----------
// Common words of each language. Lyrics that use many of them are probably in that language.
const LANGUAGE_WORDS=Object.entries({
  en:'the you i and to a my me in it of is that your we be on love for all im dont so with but just this know when do what like can',
  opm:'ang ng mga sa ako ikaw ko mo na hindi kung ay di lang sana puso iyong akin aking kong mong nang pa ba kay sayo iyo tayo naman wala walang may lahat pag nga kahit kita ito niya bakit ngayon at sila siya mahal pagibig',
  visayan:'ug dili kay akong imong gugma ikaw kanimo kanako unta kaayo wala lamang nga karon man ayaw bisan mao diha usa pagka imo ako ka sa ang og kong gihigugma',
  ilocano:'ti iti ken dagiti siak nga ayat ni no ta diay kaniak kenka biag puso awan adda laeng dayta aglalo naimbag nagan pay met dagita toy inkami',
  kapampangan:'ing king keng ning ku mu ika aku iti kaku keka lugud ne na ding kabang nung pusu ating e ya mung kekatamu nanu',
  latin:'que de la el mi tu no te en yo y un por con los las es se una me amor corazon como si para eres quiero todo porque',
  chinese:'wo ni de shi bu zai ai le you yi wei dao mei xin hao zhe na kan men xiang dui ren tian',
  japanese:'no wa ga wo ni to te mo kara na de kimi boku watashi yume kono ano sora ima itsu',
  indonesian:'yang aku kamu dan di tak ku mu cinta dengan untuk ini itu tidak ada hati kau akan bila kita dalam'
}).map(([name,words])=>[name,new Set(words.split(' '))])
// Returns a genre when the language settles it: opm, regional, latin or asian. Otherwise ''.
function guessLanguage(text){
  const words=plain(text).replace(/['`’~-]/g,'').match(/[a-z]+/g)||[]
  if(words.length<15)return ''
  const [[first,top],[second,next]]=LANGUAGE_WORDS.map(([name,set])=>[name,words.filter(w=>set.has(w)).length/words.length]).sort((a,b)=>b[1]-a[1])
  const local=['visayan','ilocano','kapampangan'], near=next>top*.8, filipino=n=>n==='opm'||local.includes(n)
  if(top<(first==='opm'||first==='latin'||first==='en'?.12:.16))return ''
  if(near&&!(filipino(first)&&filipino(second)))return ''
  if(local.includes(first)||near&&local.includes(second))return 'regional'
  return {opm:'opm',latin:'latin',chinese:'asian',japanese:'asian'}[first]||''
}
const nameKey=s=>plain(s).replace(/^the /,'').replace(/[^a-z0-9]/g,'')
let artistGenres
function genresOfArtist(name){
  if(!artistGenres){
    artistGenres=new Map
    for(const genre in GENRE_ARTISTS)for(const artist of GENRE_ARTISTS[genre].split('|')){
      const key=nameKey(artist), old=artistGenres.get(key)||[]
      if(key&&!old.includes(genre))artistGenres.set(key,[...old,genre])
    }
  }
  const whole=artistGenres.get(nameKey(name))
  if(whole)return whole
  // "Sting & Craig David" counts as the first name that is known.
  for(const part of name.split(/\s*(?:[&,\/+;]|\b(?:ft|feat|featuring|with|and|x)\b\.?)\s*/i)){
    const known=part&&artistGenres.get(nameKey(part))
    if(known)return known
  }
  return []
}
// The genres of a song. Your own choice in Edit always wins.
const genresOf=perSong(['title','artist','genre','language','lyrics'],({title='',artist='',genre='',language='',lyrics=''})=>{
  if(genre)return [genre]
  const t=plain(title), a=plain(artist), add=(when,g)=>{if(when)found.add(g)}
  const words=language||!lyrics?language:guessLanguage(parseLyrics(lyrics).lines.map(l=>l.words).join(' '))
  const found=new Set
  add(/\b(christmas|x-?mas|pasko|paskong|santa claus|jingle bells?|silent night|holy night|navidad|rudolph|frosty the|noche buena|feliz)\b/.test(t)||/christmas|holiday/.test(a),'christmas')
  add(/\b(child(ren)?|kids?)('?s)? (song|rhyme)|^(children|kids?)('?s)?$|hillsong for kids|nursery|cocomelon/.test(a),'kids')
  add(/\b(jesus|hesus|panginoon|hosanna|hallelujah|worship|praise|psalm|salmo|ginoo)\b/.test(t)||/gospel|worship|praise|\bs\.? ?j\b|pagdarasal|church|choir/.test(a),'christian')
  add(/\btheme\b|soundtrack|musical/.test(a),'screen')
  add(/visaya|ilocano|kapampangan|cebuano|waray|pangasinan|igorot|bicol|ilonggo|tausug|chavacano/.test(a)||words==='regional','regional')
  add(/tagalog|pinoy|pilipin/.test(a)||words==='opm','opm')
  add(/^(traditional|folk)\b/.test(a),'folk')
  add(words==='latin','latin')
  for(const g of genresOfArtist(artist))found.add(g)
  if(!found.size)add(words==='asian','asian')
  return [...found]
})

// ---------- QR code ----------
// Draws up to 42 plain characters as a QR code (version 3, medium error correction).
// Returns 29 rows of 29 true/false squares, or null if the text is too long.
function qrCode(text){
  const size=29, room=44, extra=26
  if(text.length>room-2||/[^ -~]/.test(text))return null
  // The message: "bytes" marker, length, letters, then standard filler.
  const bits=[]
  const push=(value,count)=>{for(let i=count-1;i>=0;i--)bits.push(value>>i&1)}
  push(4,4);push(text.length,8)
  for(const c of text)push(c.charCodeAt(0),8)
  push(0,4)
  const bytes=[]
  for(let i=0;i<bits.length;i+=8)bytes.push(parseInt(bits.slice(i,i+8).join(''),2))
  for(let i=0;bytes.length<room;i++)bytes.push(i%2?17:236)
  // Repair bytes (Reed-Solomon) let a phone read a slightly blurred or covered code.
  const times=(a,b)=>{let r=0;for(let i=7;i>=0;i--){r=r<<1^(r>>7)*285;if(b>>i&1)r^=a}return r}
  let factors=[1]
  for(let i=0,root=1;i<extra;i++,root=times(root,2)){
    const next=[...factors,0]
    factors.forEach((f,j)=>{next[j+1]^=times(f,root)})
    factors=next
  }
  const rest=[...bytes,...Array(extra).fill(0)]
  for(let i=0;i<room;i++){const lead=rest[i];factors.forEach((f,j)=>{rest[i+j]^=times(f,lead)})}
  const stream=[...bytes,...rest.slice(room)].flatMap(b=>[7,6,5,4,3,2,1,0].map(i=>b>>i&1))
  // Fixed patterns that help the camera find and straighten the code.
  const grid=Array.from({length:size},()=>Array(size).fill(false)), fixed=grid.map(r=>[...r])
  const set=(x,y,on)=>{if(x>=0&&y>=0&&x<size&&y<size){grid[y][x]=!!on;fixed[y][x]=true}}
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}
  for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(22+x,22+y,Math.max(Math.abs(x),Math.abs(y))!==1)
  const format=mask=>{
    let left=mask
    for(let i=0;i<10;i++)left=left<<1^(left>>9)*0x537
    const code=(mask<<10|left)^0x5412, bit=i=>code>>i&1
    for(let i=0;i<6;i++)set(8,i,bit(i))
    set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8))
    for(let i=9;i<15;i++)set(14-i,8,bit(i))
    for(let i=0;i<8;i++)set(size-1-i,8,bit(i))
    for(let i=8;i<15;i++)set(8,size-15+i,bit(i))
    set(8,size-8,true)
  }
  format(0)
  // The message snakes upwards and downwards from the bottom right corner.
  let n=0
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5
    for(let step=0;step<size;step++)for(const x of [right,right-1]){
      const y=(right+1&2)===0?size-1-step:step
      if(!fixed[y][x])grid[y][x]=!!stream[n++]
    }
  }
  // Try the eight standard masks and keep the one with the fewest confusing patterns.
  const masks=[(x,y)=>(x+y)%2,(x,y)=>y%2,(x,y)=>x%3,(x,y)=>(x+y)%3,(x,y)=>((x/3|0)+(y/2|0))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2]
  const flip=mask=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!fixed[y][x]&&!masks[mask](x,y))grid[y][x]=!grid[y][x]}
  const penalty=()=>{
    let bad=0
    const rows=grid.map(r=>r.map(Number).join('')), columns=rows.map((_,x)=>rows.map(r=>r[x]).join(''))
    for(const line of [...rows,...columns]){
      for(const run of line.match(/0{5,}|1{5,}/g)||[])bad+=run.length-2
      bad+=40*((line.match(/(?=10111010000|00001011101)/g)||[]).length)
    }
    for(let y=1;y<size;y++)for(let x=1;x<size;x++)if(grid[y][x]===grid[y-1][x]&&grid[y][x]===grid[y][x-1]&&grid[y][x]===grid[y-1][x-1])bad+=3
    return bad+10*Math.floor(Math.abs(rows.join('').replace(/0/g,'').length*20/size/size-10))
  }
  let best=0, least=Infinity
  for(let mask=0;mask<8;mask++){format(mask);flip(mask);const p=penalty();flip(mask);if(p<least){least=p;best=mask}}
  format(best);flip(best)
  return grid
}

// ---------- Hearing a note (the YIN method) ----------
const QUIET_VOICE=.003 // softer than this is silence
const loudness=buf=>{let power=0;for(const v of buf)power+=v*v;return Math.sqrt(power/buf.length)}
const meterLevel=buf=>Math.min(1,2*Math.sqrt(loudness(buf))) // for the bar beside a microphone; soft voices must move it too
// Removes hiss and breath above the notes, so that the wave repeats more clearly.
function softened(buf,rate){
  const keep=Math.exp(-2*Math.PI*1000/rate), out=new Float32Array(buf.length)
  let a=buf[0], b=a
  for(let i=0;i<buf.length;i++){a=buf[i]+(a-buf[i])*keep;b=a+(b-a)*keep;out[i]=b}
  return out
}
// Finds how often the sound wave repeats. Returns a piano-key number (69 = A4), or null for no clear note.
function detectPitch(buf,rate){
  if(loudness(buf)<QUIET_VOICE)return null
  buf=softened(buf,rate)
  const max=Math.min(Math.floor(rate/70),buf.length>>1), min=Math.floor(rate/1100), size=buf.length-max
  const d=new Float32Array(max+1)
  // The first clear dip is the note. Longer waves need no look, which saves most of the work for a clear voice.
  let sum=0, dip=0
  d[0]=1
  for(let lag=1;lag<=max;lag++){
    let diff=0
    for(let i=0;i<size;i++){const x=buf[i]-buf[i+lag];diff+=x*x}
    sum+=diff
    d[lag]=sum?diff*lag/sum:1
    if(dip?d[lag]<d[dip]:lag>=min&&lag<max&&d[lag]<.15)dip=lag
    else if(dip)break
  }
  let lag=dip
  if(!dip){
    // A breathy or rough voice repeats less exactly: take the first place that is nearly as good as the best one.
    let best=min
    for(let i=min;i<max;i++)if(d[i]<d[best])best=i
    if(d[best]>.4)return null
    lag=min
    while(d[lag]>d[best]+.05)lag++
    while(lag<max&&d[lag+1]<d[lag])lag++
  }
  const a=d[lag-1], b=d[lag], c=d[Math.min(lag+1,max)], curve=a-2*b+c
  const exact=lag+(curve?(a-c)/(2*curve):0)
  return 69+12*Math.log2(rate/exact/440)
}

// A long note must not break when one moment of it is unclear. While the voice still sounds, the last note counts for up to 0.3 seconds.
function makeEar(){
  let note=null, at=-9
  return (buf,rate,now)=>{
    const heard=detectPitch(buf,rate)
    if(heard!==null){note=heard;at=now;return heard}
    return loudness(buf)>=QUIET_VOICE&&now-at<=.3&&now>=at?note:null
  }
}

// ---------- Scoring ----------
const SCORE_STEP=.05 // listen 20 times a second
// How forgiving the score is. full and half: how many semitones off still earn all or half of the points. need: how much of a note
// must be right for all its points. slack: how many seconds early or late is fine. words: how much of a line must be sung, and
// soft: how kindly tuning and steadiness count, when a song has no melody.
const LEVELS={
  easiest:{name:'Very forgiving',full:1.2,half:2.5,need:.6,slack:.2,words:.3,soft:.4},
  easy:{name:'Forgiving',full:.9,half:2,need:.8,slack:.1,words:.4,soft:.7},
  normal:{name:'Normal',full:.6,half:1.5,need:1,slack:0,words:.5,soft:1},
  strict:{name:'Strict',full:.4,half:.9,need:1,slack:0,words:.7,soft:1.5}
}
function makeScorer(lines,notes,duration,level='normal'){
  const byNote=notes.length>0
  const parts=byNote
    ?notes.map(n=>({...n,seen:0,good:0,sung:0}))
    :lines.map((l,i)=>({t:l.t,end:Math.min(lines[i+1]?.t??duration,l.t+8),words:l.words,seen:0,good:0,sung:0}))
      .filter(l=>l.words&&l.end>l.t)
  let cos=0, sin=0, heard=0, steady=0, pairs=0, last=null, lastPart=null
  return {
    byNote,
    level, // may change during a song
    add(time,midi,key=0){
      const p=parts.find(p=>time>=p.t&&time<p.end)
      if(!p){last=null;return}
      p.seen++
      if(midi===null){last=null;return}
      p.sung++
      if(byNote){
        if(last!==null&&lastPart===p){pairs++;if(Math.abs(midi-last)<.6)steady++} // within one note, so that the melody itself is not unsteady
        last=midi;lastPart=p
        // Singing an octave higher or lower is fine, so only the note name counts.
        const {full,half,slack}=LEVELS[this.level]
        let off=Infinity
        for(const n of slack?parts.filter(n=>time>=n.t-slack&&time<n.end+slack):[p])off=Math.min(off,Math.abs((((midi-n.midi-key+6)%12)+12)%12-6))
        p.good+=off<=full?1:off<half?.5:0
        return
      }
      p.good++;heard++
      cos+=Math.cos(2*Math.PI*midi);sin+=Math.sin(2*Math.PI*midi)
      if(last!==null){pairs++;if(Math.abs(midi-last)<.4)steady++}
      last=midi
    },
    result(){
      if(!parts.length)return null
      const {name,need,words,soft}=LEVELS[this.level], how=this.level==='normal'?'':' · '+name+' scoring'
      let got=0, total=0, sung=0
      for(const p of parts){
        const length=p.end-p.t, weight=byNote?length:1
        const covered=Math.min(1,p.seen/Math.max(1,length/SCORE_STEP/2)) // skipped parts earn nothing
        const hit=p.seen?p.good/p.seen:0
        total+=weight
        sung+=weight*covered*(p.seen?p.sung/p.seen:0)
        got+=weight*covered*Math.min(1,hit/(byNote?need:words))
      }
      const main=got/total
      const pc=x=>Math.round(100*x)+'%'
      const show=(timing,tuning,calm)=>'Timing '+pc(timing)+' · Tuning '+pc(tuning)+' · Steadiness '+pc(calm)+how
      // With a melody the score is timing times tuning: how much was sung, and how much of that was the right note.
      if(byNote){
        const timing=Math.max(sung/total,main)
        return {total:Math.round(100*main),detail:show(timing,timing?main/timing:0,(pairs?steady/pairs:0)**soft)}
      }
      const tuning=(heard?Math.min(1,Math.hypot(cos,sin)/heard/.5):0)**soft, calm=(pairs?steady/pairs:0)**soft
      return {total:Math.round(100*main*(.5+.3*tuning+.2*calm)),
        detail:show(main,tuning,calm)}
    }
  }
}

// ---------- Changing the order of the queue (Kantahanan and the phone remote) ----------
// Moves the entry with this ticket in front of another one, or to the end when before is 0.
// Tickets are used instead of places, because the next song may start while someone is moving one.
function placeBefore(list,ticket,before){
  const from=list.findIndex(q=>q.ticket===ticket)
  if(from<0||ticket===before||before&&!list.some(q=>q.ticket===before))return false
  const [entry]=list.splice(from,1), to=before?list.findIndex(q=>q.ticket===before):list.length
  list.splice(to,0,entry)
  return to!==from
}
// The ticket that comes after an entry once it has moved between two places.
const ticketAfter=(list,from,to)=>list.filter((q,i)=>i!==from)[to]?.ticket||0
// The same for one place up (-1) or down (1), or null when there is no such place.
function ticketBeside(list,ticket,step){
  const from=list.findIndex(q=>q.ticket===ticket), to=from+step
  return from>=0&&list[to]?ticketAfter(list,from,to):null
}
// The rows of a list that can be put in order: a grip to drag, ↑, ↓ and ×. The marks begin with the letter of the list.
function orderRows(list,letter,{name,text,move,remove}){
  return list.map((entry,i)=>make('div',{},
    make('b',{className:'grip',textContent:'≡',title:'Drag to change the order',ariaHidden:'true'}),
    text(entry,i),
    make('button',{textContent:'↑',label:'Move up '+name(entry),mark:letter+'u'+entry.ticket,ariaDisabled:String(!i),onclick:()=>move(entry.ticket,-1)}),
    make('button',{textContent:'↓',label:'Move down '+name(entry),mark:letter+'d'+entry.ticket,ariaDisabled:String(i===list.length-1),onclick:()=>move(entry.ticket,1)}),
    make('button',{textContent:'×',label:'Remove '+name(entry),mark:letter+entry.ticket,onclick:()=>remove(entry.ticket)})))
}
// The tickets of such rows as they were drawn, for after a drag.
const rowTickets=box=>[...box.children].map(r=>({ticket:Number(r.lastChild.dataset.mark.slice(1))}))
// The ticket that follows the one in use: the next in line, or any that was not used yet (used is a Set that starts again when all had a turn).
function nextTurn(list,now,shuffled,used,chance=Math.random){
  if(list.length<2)return list[0]?.ticket||0
  if(!shuffled)return list[(list.findIndex(q=>q.ticket===now)+1)%list.length].ticket
  const fresh=()=>list.filter(q=>q.ticket!==now&&!used.has(q.ticket))
  let left=fresh()
  if(!left.length){used.clear();left=fresh()}
  return left[Math.floor(chance()*left.length)].ticket
}
// Lets a mouse or finger drag the rows of a list by their .grip. drop(from,to) is always called at the end.
// Returns a function that tells whether a row is being dragged: do not redraw the list then.
function sortable(box,drop){
  let drag=null
  const start=()=>box.getBoundingClientRect().top-box.scrollTop // where the first row is, also when it is scrolled away
  const draw=()=>{
    const {rows,from,at,grab}=drag, last=rows.length-1, top=start()
    const wanted=drag.y-top-grab, y=Math.max(at[0].top,Math.min(at[last].bottom-at[from].height,wanted)), end=y+at[from].height
    drag.to=from
    rows.forEach((row,i)=>{
      const middle=(at[i].top+at[i].bottom)/2, step=i<from&&y<middle?1:i>from&&end>middle?-1:0
      drag.to-=step
      row.style.transform=i===from?'translateY('+(y-at[from].top)+'px)':step?'translateY('+step*at[from].height+'px)':''
    })
    return y===wanted
  }
  // Near the edge of a long list, scroll to the rest of it, but only when the row was moved towards that edge.
  const scroll=()=>{
    if(!drag)return
    const page=drag.area===document.scrollingElement, r=page?{top:0,bottom:innerHeight}:drag.area.getBoundingClientRect()
    const up=r.top+28-drag.y, down=drag.y-r.bottom+28, speed=deep=>Math.min(6,Math.ceil(deep/9)) // faster closer to the edge
    const step=up>0&&drag.y<drag.start-20?-speed(up):down>0&&drag.y>drag.start+20?speed(down):0
    if(draw()&&step)drag.area.scrollTop+=step
    requestAnimationFrame(scroll)
  }
  const stop=keep=>{
    if(!drag)return
    const {rows,from,to}=drag
    drag=null
    box.classList.remove('sorting')
    for(const row of rows){row.style.transform='';row.classList.remove('dragged')}
    drop(from,keep?to:from)
  }
  box.onpointerdown=e=>{
    const grip=e.target.closest('.grip'), rows=[...box.children], from=rows.findIndex(r=>r.contains(grip))
    if(!grip||drag||e.button||from<0)return
    e.preventDefault()
    const top=start()
    const at=rows.map(r=>{const b=r.getBoundingClientRect();return {top:b.top-top,bottom:b.bottom-top,height:b.height}})
    let area=box
    while(area&&!(area.scrollHeight>area.clientHeight&&/auto|scroll/.test(getComputedStyle(area).overflowY)))area=area.parentElement
    drag={id:e.pointerId,rows,from,to:from,at,y:e.clientY,start:e.clientY,grab:e.clientY-top-at[from].top,area:area||document.scrollingElement}
    grip.setPointerCapture(e.pointerId)
    box.classList.add('sorting');rows[from].classList.add('dragged')
    requestAnimationFrame(scroll)
  }
  box.onpointermove=e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;draw()}}
  box.onpointerup=e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;draw();stop(true)}}
  box.onpointercancel=box.onlostpointercapture=e=>{if(drag?.id===e.pointerId)stop(false)}
  return ()=>!!drag
}
