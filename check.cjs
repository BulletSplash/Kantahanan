// Run with node check.cjs. A simulated DOM and playback clock test logic only.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const read=name=>fs.readFileSync(__dirname+'/app/'+name,'utf8')
const html=read('index.html'), core=read('genres.js')+read('core.js')
function element(){return {style:{setProperty(){}},dataset:{},value:'',kids:[],classList:{toggle(){}},setAttribute(){},
 append(...k){this.kids.push(...k)},replaceChildren(...k){this.kids=k},querySelectorAll(){return []},showModal(){},close(){},files:[]}}
const ids=Object.fromEntries([...html.matchAll(/id="(.*?)"/g)].map(m=>[m[1],element()]))
const a=ids.audio
Object.assign(a,{currentTime:0,duration:24,paused:true,volume:1,pause(){this.paused=true},play(){this.paused=false}})
let answer='Party'
const context={document:{head:element(),getElementById:id=>ids[id],createElement:element},location:{protocol:'file:'},URL,setTimeout,clearTimeout,
 prompt:()=>answer,confirm:()=>true}
const heard={}
Object.assign(context,{TextDecoder,Blob,addEventListener:(name,f)=>{heard[name]=f}})
Object.assign(context.document,{querySelector:()=>null,documentElement:{classList:{contains:()=>false}}})
vm.createContext(context)
vm.runInContext(core,context)
vm.runInContext(html.split('<script>')[1].split('</script>')[0],context)
const get=code=>vm.runInContext(code,context)
const file=(name,text='test')=>Object.assign(new Blob([text]),{name})
const pick=(...files)=>{ids.files.files=files;return ids.files.onchange()}

function sine(midi,rate=48000,length=2048){
 const f=440*2**((midi-69)/12)
 return Float32Array.from({length},(_,i)=>.3*Math.sin(2*Math.PI*f*i/rate)+.1*Math.sin(4*Math.PI*f*i/rate))
}
function shift(semitones,midi){ // feeds a steady note through the real key changer
 let Shifter
 vm.runInNewContext(read('pitch-worklet.js'),{AudioWorkletProcessor:class{port={}},registerProcessor:(n,c)=>{Shifter=c}})
 const s=new Shifter(), wave=sine(midi,48000,48000), out=new Float32Array(48000)
 s.port.onmessage({data:semitones})
 for(let i=0;i+128<=48000;i+=128)s.process([[wave.subarray(i,i+128)]],[[out.subarray(i,i+128),new Float32Array(128)]])
 return out
}
function voice(filter,noise,signal){ // sends a sound through the real voice filters
 const c={AudioWorkletProcessor:class{},registerProcessor(){},Float32Array}
 vm.runInNewContext(read('voice.js')+';globalThis.Voice=Voice',c)
 const v=new c.Voice(48000);v.set(1,filter,noise)
 return Float32Array.from(signal,x=>{v.step(x);return v.out[0]})
}
async function run(){
 await get('ready')
 // Original player
 assert.equal(get('lineText'),'Count me in')
 a.currentTime=6.05;a.ontimeupdate()
 assert.match(get('lineText'),/City/)
 ids.late.onclick();assert.match(get('lineText'),/One/)
 ids.early.onclick();ids.restart.onclick();assert.equal(a.currentTime,0)
 assert.equal(context.parseLrc('[00:10][00:01.25]A')[0].t,1.25)

 // Lyric progress
 const lit=()=>[...get('items[active].parts.map(p=>p.sung)')]
 a.currentTime=6;a.ontimeupdate();assert.ok(lit().every(s=>s<=0))
 a.currentTime=7.4;a.ontimeupdate();assert.deepEqual([lit()[0],lit()[1],lit().at(-1)],[100,100,0])
 a.currentTime=8.9;a.ontimeupdate();assert.ok(lit().every(s=>s===100))
 a.currentTime=0
 const timed=context.parseLrc('[00:01]<00:01.00>One <00:03.00>two<00:04.00>')[0]
 assert.equal(timed.words,'One two')
 assert.deepEqual([1,2,3,3.5,9].map(t=>context.lettersSung(timed,null,t)),[0,2,4,5.5,7])
 const held=context.parseUltraStar('#BPM:60\n: 0 4 0 La\n: 4 4 0 ~\n: 12 4 0  la\n- 20').lines[0]
 assert.equal(held.words,'La la')
 assert.deepEqual([.5,1.5,2.9,3.5,5].map(t=>context.lettersSung(held,null,t)),[1,2,2,3.5,5])

 // 1. Library
 await pick(file('Artist - Bad.mp3'),file('Artist - Bad.lrc','no times'))
 assert.match(ids.msg.textContent,/timestamps/);assert.equal(get('songs.length'),0)
 await pick(file('Beyoncé - Halo.mp3'),file('Beyoncé - Halo.lrc','[00:00]First'),file('Zed - Alpha.mp3','other'))
 assert.equal(get('songs.length'),2)
 assert.deepEqual(get('songs.map(s=>s.artist+"/"+s.title+"/"+s.number+"/"+s.lyrics)').join(),'Beyoncé/Halo/1001/[00:00]First,Zed/Alpha/1002/')
 await pick(file('Zed - Alpha.mp3','other'));assert.match(ids.msg.textContent,/already/)
 assert.equal(get('searchSongs(songs,"HALO beyonce").length'),1)
 assert.equal(get('searchSongs(songs,"1002")[0].title'),'Alpha')
 // Suggestions
 {
  const list=[['Halo','Beyoncé'],['Listen','Beyoncé'],['Yesterday','The Beatles'],['Help!','Beatles'],['My Way','Frank Sinatra'],['My Way','Elvis Presley'],["'Di Ako",'Agsunta']].map(([title,artist],i)=>({title,artist,number:i+1}))
  const offer=text=>[...context.suggestions(context.searchSongs(list,text),text)].map(s=>s.name+'|'+s.detail+'|'+s.fill)
  assert.deepEqual(offer('beyon'),['Beyoncé|Artist · 2 songs|Beyoncé','Halo|Beyoncé|Halo Beyoncé','Listen|Beyoncé|Listen Beyoncé'])
  assert.equal(offer('the beat')[0],'The Beatles|Artist · 2 songs|The Beatles')
  assert.deepEqual(offer('my w'),['My Way|2 versions|My Way'])
  assert.deepEqual(offer('di a'),["'Di Ako|Agsunta|'Di Ako Agsunta"])
  assert.deepEqual(offer('halo bey'),['Halo|Beyoncé|Halo Beyoncé'])
  assert.deepEqual([offer('h'),offer(''),offer('zzz'),offer('alo')].flat(),[])
  for(const text of ['beyon','the beat','my w','di a'])for(const s of context.suggestions(context.searchSongs(list,text),text))assert.ok(context.searchSongs(list,s.fill).length)
 }

 // Breaks: dots or a number that counts down
 {
  get('lines=parseLrc("[00:10]Hello");rollOf=null;setLook({breaks:"number"})')
  const left=t=>{a.currentTime=t;a.ontimeupdate();return get('items[0].count.textContent')}
  assert.deepEqual([left(0),left(.5),left(6.2),left(9.99)],['10','10','4','1'])
  get('setLook({breaks:"wrong"})');assert.equal(get('look.breaks'),'dots');a.currentTime=0;a.ontimeupdate()
 }
 // Lyric colour: a saved value that is not a colour must not reach the page
 get('setLook({ink:"own",ownInk:"red;x"})');assert.deepEqual([get('look.ink'),get('look.ownInk'),ids.ownInkBox.hidden],['own','#ff9ecb',false])
 get('setLook({ink:"zzz"})');assert.deepEqual([get('look.ink'),ids.ownInkBox.hidden],['#ffffff',true])
 get('setLook({outline:4,edge:"own",ownEdge:"#12"})');assert.deepEqual([get('look.ownEdge'),ids.outlineBox.hidden,ids.ownEdgeBox.hidden],['#2b1a6b',false,false])
 get('setLook({outline:99,edge:"no"})');assert.deepEqual([get('look.outline'),get('look.edge'),ids.outlineBox.hidden],[0,'#000000',true])
 // Typing in the search box finds the same songs as a whole new search
 {
  const list=['The Love','Lovely Day','Glove','The End','Hello','Then'].map((title,i)=>({title,artist:'',number:i+1})), typed=context.typedSearch()
  for(const text of ['t','th','the','the l','the lo','lov','love','lovel','lo','','he','hello','hello x','hel'])
   assert.deepEqual([...typed(list,text)].map(s=>s.title),[...context.searchSongs(list,text)].map(s=>s.title),text)
  list[0].title='New';assert.equal(typed([...list],'new').length,1)
 }

 // 2. Song numbers
 ids.number.value='9999';ids.numberForm.onsubmit({preventDefault(){}});assert.equal(get('queue.length'),0)
 ids.number.value='1001';ids.number.oninput();assert.match(ids.match.textContent,/Halo/)
 ids.numberForm.onsubmit({preventDefault(){}});assert.equal(get('queue.length'),1)
 await ids.skip.onclick()
 assert.equal(get('lineText'),'First');assert.equal(a.paused,false)
 await ids.skip.onclick();assert.match(ids.msg.textContent,/empty/)

 // 3. Favorites
 await get('favorite(songs[1])')
 ids.view.value='fav';ids.search.value='';ids.view.onchange();assert.equal(ids.songs.kids[0].kids[1].kids.length,1)

 // 4. Playlists
 await ids.newList.onclick()
 get('playlists[0].songIds=[songs[0].id,songs[1].id]')
 await get('move(playlists[0],songs[1],-1)')
 ids.queueList.onclick()
 assert.equal(get('queue.map(q=>q.song.title)').join(),'Alpha,Halo')
 // A broken file must not stop the queue
 await a.onerror();await new Promise(r=>setTimeout(r,10));assert.match(ids.song.textContent,/Alpha/)
 get('openEdit(songs[0])');await ids.eDelete.onclick()
 assert.equal(get('queue.length+","+playlists[0].songIds.length+","+songs.length'),'0,1,1')

 // 5. Speed and key
 ids.slower.onclick();assert.equal(a.playbackRate,.95);assert.equal(get('songs[0].tempo'),95)
 for(const by of [-6,-3,2,6]){
  const out=shift(by,60), heard=[20000,30000,40000].map(at=>context.detectPitch(out.subarray(at,at+2048),48000))
  for(const midi of heard)assert.ok(Math.abs(midi-60-by)<.15,'shift '+by+' gave '+midi)
 }

 // 6 and 7. Hearing notes and scoring
 for(const midi of [45,57,69,76])assert.ok(Math.abs(context.detectPitch(sine(midi),48000)-midi)<.05)
 assert.equal(context.detectPitch(new Float32Array(2048),48000),null)
 const us=context.parseLyrics('#BPM:60\n#GAP:1000\n: 0 4 0 Hel\n: 4 4 2 lo\n- 8\n* 8 4 4 You\nE')
 assert.equal(us.lines.map(l=>l.t+l.words).join(),'1Hello,3You')
 const sing=(lines,notes,voice,key,to=4)=>{const s=context.makeScorer(lines,notes,4);for(let t=0;t<to;t+=.05)s.add(t,voice(t),key);return s.result()}
 const tune=t=>t<1?null:60+(t<2?0:t<3?2:4)
 assert.equal(sing([],us.notes,tune,0).total,100)
 assert.equal(sing([],us.notes,t=>tune(t)&&tune(t)-12,0).total,100) // an octave lower is fine
 assert.equal(sing([],us.notes,tune,3).total,0)
 assert.equal(sing([],us.notes,t=>tune(t)&&tune(t)+3,3).total,100) // follows the key change
 assert.equal(sing([],us.notes,()=>null,0).total,0)
 assert.ok(sing([],us.notes,tune,0,2).total<40) // stopping early costs points
 const words=[{t:0,words:'A'},{t:2,words:'B'}]
 assert.equal(sing(words,[],()=>60,0).total,100)
 assert.equal(sing(words,[],()=>null,0).total,0)
 assert.equal(sing([],[],()=>60,0),null)
 // The same three criteria for every song and every score; with a melody, timing times tuning is the score
 {
  const three=/^Timing (\d+)% · Tuning (\d+)% · Steadiness (\d+)%$/, off=sing([],us.notes,t=>tune(t)&&tune(t)+1,0), half=sing([],us.notes,t=>t<2.5?tune(t):null,0)
  for(const r of [sing([],us.notes,tune,0),sing([],us.notes,()=>null,0),off,half,sing(words,[],()=>60,0),sing(words,[],()=>null,0)])assert.match(r.detail,three)
  assert.equal(sing([],us.notes,tune,0).detail,'Timing 100% · Tuning 100% · Steadiness 100%');assert.equal(sing([],us.notes,()=>null,0).detail,'Timing 0% · Tuning 0% · Steadiness 0%')
  assert.equal(off.detail.match(three)[1],'100');assert.ok(off.detail.match(three)[2]<60)
  for(const r of [off,half]){const [,a,b]=r.detail.match(three);assert.ok(Math.abs(a*b/100-r.total)<=1,r.detail+' '+r.total)}
 }
 // Scoring levels: the more forgiving, the more points for the same singing; silence and stopping early never pay
 const at=(level,lines,notes,voice,to=4)=>{const s=context.makeScorer(lines,notes,4,level);for(let t=0;t<to;t+=.05)s.add(t,voice(t));return s.result().total}
 const all=(...x)=>['strict','normal','easy','easiest'].map(l=>at(l,...x)), climbs=x=>x.every((v,i)=>!i||v>=x[i-1])&&x[3]>x[0]
 for(const voice of [t=>tune(t)&&tune(t)+.8,t=>tune(t)&&tune(t)+2*Math.sin(9*t),t=>tune(t-.15)])assert.ok(climbs(all([],us.notes,voice)),all([],us.notes,voice).join())
 assert.ok(climbs(all(words,[],t=>t%1<.35?60+Math.sin(20*t):null)))
 assert.deepEqual(all([],us.notes,tune),[100,100,100,100]);assert.deepEqual(all([],us.notes,()=>null),[0,0,0,0]);assert.deepEqual(all(words,[],()=>null),[0,0,0,0])
 assert.ok(all([],us.notes,tune,2)[3]<45);assert.ok(at('easiest',[],us.notes,t=>60+(t*37)%12)<65)

 // 8. Phone commands
 get('command("tempo 1")');assert.equal(get('tempo'),100)
 get('command("volume 30")');assert.equal(a.volume,.3);assert.equal(ids.volumeNow.textContent,'30%')
 ids.monitor.value='40';ids.monitor.oninput();assert.equal(ids.monitorNow.textContent,'40%');ids.monitor.value='0';ids.monitor.oninput()
 get('command("add "+songs[0].id)');assert.equal(get('queue.length'),1)
 get('command("remove "+queue[0].ticket)');assert.equal(get('queue.length'),0)
 // The order of the queue can be changed, also from a phone
 get('for(let i=0;i<3;i++)command("add "+songs[0].id)');const t=get('queue.map(q=>q.ticket)'),order=()=>get('queue.map(q=>q.ticket)').join()
 get('command("move '+t[2]+' '+t[0]+'")');assert.equal(order(),[t[2],t[0],t[1]].join())
 get('command("move '+t[2]+' 0")');assert.equal(order(),t.join())
 get('command("move '+t[0]+' 999999")');get('command("move 999999 '+t[0]+'")');get('command("move '+t[0]+' '+t[0]+'")');assert.equal(order(),t.join())
 get('shiftQueued(queue[0].ticket,1)');assert.equal(order(),[t[1],t[0],t[2]].join())
 get('shiftQueued(queue[0].ticket,-1);shiftQueued(queue[2].ticket,1)');assert.equal(order(),[t[1],t[0],t[2]].join())
 get('queue.length=0;showQueue()')
 get('command("add "+songs[0].id+" 123456789 Ana%20%C3%91")');assert.equal(get('nameOf(queue[0].by)'),'Ana Ñ')
 get('command("name 123456789 Bea%0A%E2%80%AE")');assert.equal(get('nameOf(queue[0].by)'),'Bea') // new name, without hidden characters
 get('command("name 123456789 %E0")');assert.equal(get('nameOf(queue[0].by)'),'Bea')
 get('command("remove "+queue[0].ticket)');assert.equal(get('queue.length'),0)

 // YouTube
 const vid='WEXU1jqs9_s'
 for(const link of ['https://www.youtube.com/watch?v='+vid+'&t=9','https://youtu.be/'+vid+'?si=x','music.youtube.com/watch?list=1&v='+vid,'https://m.youtube.com/shorts/'+vid,' https://youtube.com/live/'+vid,'https://www.youtube.com/v/'+vid,'https://gaming.youtube.com/watch/'+vid,'Sing this! https://youtu.be/'+vid+'?si=x now','https://www.youtube.com/attribution_link?a=x&u=%2Fwatch%3Fv%3D'+vid+'%26feature%3Dshare'])
  assert.equal(context.videoId(link.trim()),vid,link)
 for(const link of ['','hello','https://example.com/watch?v='+vid,'https://youtube.com.example.com/watch?v='+vid,'https://youtu.be/short','https://www.youtube.com/@name'])
  assert.equal(context.videoId(link),'',link)
 const named=t=>{const n=context.videoName(t);return n.artist+'/'+n.title}
 assert.equal(named('P!nk ft. Nate Ruess - Just Give Me A Reason (Karaoke Version)'),'P!nk ft. Nate Ruess/Just Give Me A Reason')
 assert.equal(named('Tuloy Pa Rin (Karaoke Version) – Neocolours | 90s OPM'),'Tuloy Pa Rin/Neocolours')
 assert.equal(named('(Karaoke)'),'/(Karaoke)')
 const calls=[];let events
 context.YT={Player:class{constructor(p,o){events=o.events;setTimeout(()=>o.events.onReady())}
  getDuration(){return 200} getCurrentTime(){return 42} getVideoData(){return {title:'A - B'}} destroy(){}}}
 for(const f of ['loadVideoById','cueVideoById','playVideo','pauseVideo','seekTo','setVolume','setPlaybackRate'])context.YT.Player.prototype[f]=(...x)=>calls.push([f,...x].join(' '))
 const tick=()=>new Promise(r=>setTimeout(r,5))
 ids.vLink.value='https://youtu.be/'+vid
 const checking=ids.vLink.oninput();await tick();assert.ok(calls.includes('cueVideoById '+vid));events.onStateChange({data:5});await checking
 assert.equal(ids.vTitle.value,'B');await ids.vSave.onclick()
 assert.equal(get('songs.at(-1).video'),vid)
 ids.vLink.value='https://youtu.be/aaaaaaaaaaa'
 const refused=ids.vLink.oninput();await tick();events.onError({data:100});await refused
 assert.match(ids.vMsg.textContent,/cannot find/);assert.equal(ids.vSave.disabled,true)
 // A video that its owner allows only on YouTube can be added; Kanta never loads it, but shows a button
 const outside=ids.vLink.oninput();await tick();events.onError({data:150});await outside
 assert.match(ids.vMsg.textContent,/other apps/);assert.equal(ids.vSave.disabled,false)
 ids.vTitle.value='Elsewhere';await ids.vSave.onclick();assert.equal(get('songs.at(-1).outside'),true)
 get('enqueue(songs.at(-1))');await ids.skip.onclick();await tick()
 assert.equal(ids.outside.hidden,false);assert.equal(ids.screen.hidden,true);assert.match(ids.outsideLink.href,/aaaaaaaaaaa$/);assert.ok(!calls.some(c=>/^loadVideo.*aaaaaaaaaaa/.test(c)))
 let opened='';context.open=link=>{opened=link};ids.play.onclick();assert.match(opened,/aaaaaaaaaaa$/)
 get('songs.pop()')
 get('enqueue(songs.at(-1));enqueue(songs[0])');await ids.skip.onclick();await tick()
 assert.ok(calls.includes('loadVideoById '+vid+' 0'));assert.equal(a.paused,true)
 events.onStateChange({data:1});assert.equal(ids.screen.hidden,false);assert.equal(ids.outside.hidden,true);assert.equal(ids.seek.value,42);assert.equal(Number(ids.seek.max),200)
 ids.play.onclick();assert.equal(calls.at(-1),'pauseVideo');assert.equal(get('media.paused'),true)
 ids.seek.oninput({target:{value:'90'}});assert.equal(ids.seek.value,90)
 ids.keyUp.onclick();assert.match(ids.msg.textContent,/cannot be changed/)
 events.onStateChange({data:0});await tick() // the end of a video starts the next song
 assert.equal(get('media===audio'),true);assert.equal(ids.screen.hidden,true);assert.equal(a.paused,false)
 events.onStateChange({data:0});events.onError();assert.equal(get('media===audio'),true) // late YouTube news is ignored

 // MIDI songs
 assert.deepEqual({...context.songbookName('000007 - Listen - To Me - Buddy Holly.mid')},{digits:'000007',number:100007,title:'Listen - To Me',artist:'Buddy Holly'})
 {
  const key=context.songKey
  assert.equal(key('Hey Jude','The Beatles'),key('beatles','Hey Jude (Karaoke Version)'));assert.equal(key("Don't Stop",'Queen'),key('Dont stop (1)','QUEEN'));assert.equal(key('My Way - Copy',''),key('My way',''))
  assert.notEqual(key('Hey Jude','The Beatles'),key('Hey Jude',''));assert.notEqual(key('Angel','Sarah'),key('Angel','Shaggy'));assert.equal(key('',''),'')
 }
 assert.equal(context.songbookName('000312 - Kahit Di Sabihin - .mid').artist,'');assert.equal(context.songbookName('song.mid'),null)
 assert.equal(context.nextNumber([{id:1,number:1004},{id:-7,number:100007}]),1005)
 const num=n=>n<128?[n]:[128|n>>7,n&127], track=rows=>{const d=rows.flatMap(([wait,...x])=>[...num(wait),...x]).concat(0,255,47,0);return [77,84,114,107,0,0,d.length>>8,d.length&255,...d]}
 const word=(wait,t)=>[wait,255,5,t.length,...Buffer.from(t)], scale=[60,62,64,65]
 // 24 syllables, one each half second (120 beats a minute), a line break after every fourth, and a bass part that must not be taken for the melody
 const song=new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,3,0,96,...track([[0,255,81,3,7,161,32],...Array.from({length:24},(_,i)=>[word(i?96:0,i%4===3?'la\r':'la ')]).flat()]),
  ...track(Array.from({length:24},(_,i)=>[[0,0x93,scale[i%4],100],[96,0x83,scale[i%4],0]]).flat()),...track([[0,0x91,36,90],[960,0x81,36,0]])])
 const midi=context.readMidi(song)
 assert.equal(midi.lines.map(l=>l.words).join('|'),['la la la la la la la la','la la la la la la la la','la la la la la la la la'].join('|'))
 assert.equal(midi.lines[1].t,4);assert.equal(midi.duration,12)
 assert.deepEqual(midi.notes.slice(0,5).map(n=>n.t+':'+n.midi).join(),'0:60,0.5:62,1:64,1.5:65,2:60')
 assert.equal(context.lettersSung(midi.lines[0],midi.lines[1],1),6)
 // A system message before the tempo once made Kanta miss the tempo. 90 beats a minute: 12 beats last 8 seconds.
 const sysex=[0,240,10,65,16,66,18,64,26,21,2,15,247], slow=new Uint8Array([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...track([sysex,[0,255,81,3,10,44,43],[0,0x9a,36,99],[96,0x8a,36,0]]),
  ...track(Array.from({length:12},(_,i)=>[[0,0x93,60,100],[96,0x83,60,0]]).flat())])
 const calm=context.readMidi(slow)
 assert.ok(Math.abs(calm.duration-8)<.001,'tempo after a system message: '+calm.duration)
 assert.equal(calm.events.find(e=>e.kind===15).channel,10);assert.equal(calm.events.filter(e=>e.kind===9).length,13)
 assert.throws(()=>context.readMidi(new Uint8Array(20)),/not a MIDI/)
 // The instrument player must produce the right notes at a sensible loudness
 const synth=new Function(core+read('midi-synth.js')+';return {readSoundFont,readDls,renderMidi}')(), sf=fs.readFileSync(__dirname+'/sounds/GeneralUser-GS.sf2')
 const font=synth.readSoundFont(sf.buffer.slice(sf.byteOffset,sf.byteOffset+sf.length))
 const windows='C:/Windows/System32/drivers/gm.dls', dls=fs.existsSync(windows)&&fs.readFileSync(windows)
 const fonts=[font,...dls?[synth.readDls(dls.buffer.slice(dls.byteOffset,dls.byteOffset+dls.length))]:[]]
 for(const font of fonts)for(const program of [0,24,40,56,73,82])for(const want of [57,69]){
  const wav=synth.renderMidi({duration:1.5,events:[{t:0,kind:12,channel:0,a:program,b:0},{t:0,kind:9,channel:0,a:want,b:100},{t:1.5,kind:8,channel:0,a:want,b:0}]},font)
  const all=new Int16Array(wav,44), part=Float32Array.from({length:2048},(_,i)=>all[2*(35000+i)]/32768), got=context.detectPitch(part,44100)
  assert.ok(got!==null&&Math.abs(got-want)<.4,'instrument '+program+' note '+want+' sounded as '+got)
 }
 // A songbook song plays through the queue, and only its changes are saved
 context.Worker=class{postMessage({job}){setTimeout(()=>this.onmessage({data:{job,wav:new ArrayBuffer(44),lines:midi.lines,notes:midi.notes}}))}}
 context.fetch=async url=>url==='songs/midi.json'?{ok:true,json:async()=>['000007 - Listen to Me - Buddy Holly.mid','notes.txt']}:{ok:url==='songs/midi/000007.mid',blob:async()=>new Blob(['x'])}
 await get('addSongbook()');assert.equal(get('songs.at(-1).id'),-7)
 ids.number.value='100007';ids.numberForm.onsubmit({preventDefault(){}});await ids.skip.onclick()
 assert.match(ids.song.textContent,/Buddy Holly/);assert.match(get('lineText'),/^la la/);assert.equal(get('notes.length'),24)
 ids.slower.onclick();await tick();assert.equal(get('memory.songs.get(-7).tempo'),95)
 {
  // Without the songbook its songs are not shown, but what is saved about them comes back with it
  const before=get('songs'), real=context.fetch
  context.before=[...before];context.fetch=async()=>({ok:false})
  await get('addSongbook()');assert.ok(!get('songs').some(s=>s.id<0));assert.equal(get('songs.length'),before.length-1);assert.equal(get('memory.songs.get(-7).tempo'),95)
  context.fetch=real;get('songs=before');await get('addSongbook()');assert.equal(get('songs.length'),before.length);assert.equal(get('songs.find(s=>s.id===-7).tempo'),95)
 }

 // Genres
 const genres=(artist,title='',more={})=>[...get('genresOf')({title,artist,...more})].sort().join()
 assert.equal(genres('BEYONCÉ'),'pop');assert.equal(genres('Beatles'),genres('The Beatles'));assert.equal(genres('Parokya Ni Edgar'),'opm,rock')
 assert.equal(genres('George Strait ft. Nobody'),'country');assert.equal(genres('Nobody Known'),'');assert.equal(genres('Kids Song'),'kids');assert.equal(genres('New Kids on the Block'),'pop');assert.equal(genres("Children's"),'kids')
 assert.equal(genres('Mariah Carey','All I Want for Christmas'),'christmas,pop');assert.equal(genres('Nobody','X',{language:'latin'}),'latin')
 assert.equal(genres('Adele','Hello',{genre:'jazz'}),'jazz')
 assert.equal(context.guessLanguage('Ako ay sa iyo lang at ikaw ay sa akin sana ngayon mahal kita puso ko ay iyong iyo lahat'),'opm')
 assert.equal(context.guessLanguage('I love you and you know that all of my heart is for you when we are in the rain'),'')
 ids.view.value='all';ids.search.value='';ids.genre.value='oldies';ids.genre.onchange();assert.equal(ids.songs.kids[0].kids[1].kids.length,1)
 get('openEdit(songs.at(-1))');ids.eGenre.value='rock';await ids.eSave.onclick();ids.genre.value='rock';ids.genre.onchange()
 assert.equal(ids.songs.kids[0].kids[1].kids.length,1);assert.equal(get('memory.songs.get(-7).genre'),'rock')

 // QR code: this exact picture was read back correctly by a separate QR reader
 const qr=context.qrCode('http://192.168.1.20:47822/#012345')
 assert.equal(qr.length,29);assert.ok(qr.every(r=>r.length===29))
 assert.equal(require('crypto').createHash('sha256').update(qr.map(r=>r.map(Number).join('')).join()).digest('hex').slice(0,16),'a8ce31c302bbc53a')
 assert.ok(context.qrCode('a'.repeat(42)));assert.equal(context.qrCode('a'.repeat(43)),null);assert.equal(context.qrCode('é'),null)

 // The Windows and Android apps are built from the same files, so they carry the same version
 const version=/"DisplayVersion", "(.*?)"/.exec(fs.readFileSync(__dirname+'/windows/Setup.cs','utf8'))[1], [x,y,z]=version.split('.')
 const manifest=fs.readFileSync(__dirname+'/android/AndroidManifest.xml','utf8')
 assert.ok(manifest.includes('versionName="'+version+'"')&&manifest.includes('versionCode="'+(x*10000+y*100+ +z)+'"'))

 // Repeat plays the same song again and leaves the queue alone; Next still moves on
 await pick(file('One.mp3','1'),file('Two.mp3','22'),file('Three.mp3','333'));ids.view.value='mine';ids.genre.value='';ids.search.value=''
 get('songs=songs.filter(s=>!s.video);sorted=null;songs.forEach(s=>{s.lyrics="[00:00]La"});queue.length=0;setRandom(false)')
 const [first,second]=get('shownSongs()')
 context.enqueue(first);context.enqueue(second);await ids.skip.onclick();assert.equal(get('current.song'),first)
 ids.repeat.onclick();assert.match(ids.repeat.textContent,/on$/)
 a.currentTime=20;a.paused=true;await a.onended();await tick();assert.equal(get('current.song'),first);assert.equal(a.currentTime,0);assert.equal(a.paused,false);assert.equal(get('queue.length'),1)
 await ids.skip.onclick();assert.equal(get('current.song'),second)
 // Random next is used only when the queue is empty, and does not choose the same song twice in a row
 ids.repeat.onclick();a.paused=true;await a.onended();await tick();assert.equal(get('current.song'),second)
 ids.random.onclick();a.paused=true;await a.onended();await tick();assert.notEqual(get('current.song'),second);assert.equal(a.paused,false)
 context.enqueue(second);await ids.skip.onclick();assert.equal(get('current.song'),second)
 ids.random.onclick()
 // Keyboard shortcuts
 const press=(key,matches=()=>false,more={})=>{let used=false;heard.keydown({key,target:{matches,blur(){}},preventDefault(){used=true},...more});return used}
 get('media.pause()');assert.ok(press(' '));await tick();assert.equal(a.paused,false);assert.ok(press(' '));assert.equal(a.paused,true)
 a.currentTime=10;press('ArrowRight');assert.equal(a.currentTime,15);press('ArrowLeft');assert.equal(a.currentTime,10)
 get('setVolume(100)');press('ArrowDown');assert.equal(a.volume,.95);press('ArrowUp');assert.equal(a.volume,1)
 press('L');assert.equal(get('repeat'),true);press('l');assert.equal(get('repeat'),false)
 assert.equal(press('n',s=>s.startsWith('select')),false);assert.equal(press('r',()=>false,{ctrlKey:true}),false);assert.equal(press(' ',s=>s.startsWith('button')),false)
 heard.pointerdown();assert.ok(press(' ',s=>s.startsWith('button')))
 const names=get('shortcuts.flatMap(s=>s[0])');assert.equal(new Set(names).size,names.length)

 // Long notes: quiet and breathy ones are heard to the end, short gaps do not break them, and noise is not a note
 {
  let seed=5
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647-.5)*2
  const sung=(size,breath)=>Float32Array.from({length:2048},(_,i)=>size*(Math.sin(2*Math.PI*220*i/48000)+.6*Math.sin(4*Math.PI*220*i/48000)+breath*rnd()))
  for(const [size,breath] of [[.005,0],[.05,.9],[.2,0]])for(let i=0;i<20;i++)assert.ok(Math.abs(context.detectPitch(sung(size,breath),48000)-57)<.5,size+' '+breath)
  for(let i=0;i<20;i++)assert.equal(context.detectPitch(Float32Array.from({length:2048},()=>.05*rnd()),48000),null)
  const ear=context.makeEar(), noise=Float32Array.from({length:2048},()=>.05*rnd()), silence=new Float32Array(2048)
  assert.equal(ear(noise,48000,0),null)
  const note=ear(sung(.1,0),48000,1)
  assert.equal(ear(noise,48000,1.2),note);assert.equal(ear(silence,48000,1.25),null);assert.equal(ear(noise,48000,1.4),null)
 }
 // Hear myself: every filter works, noise gets quieter and singing does not
 {
  const rms=w=>Math.sqrt(w.reduce((s,v)=>s+v*v,0)/w.length), half=24000
  let seed=7
  const both=Float32Array.from({length:3*half},(_,i)=>(((seed=seed*16807%2147483647)/2147483647)-.5)*.004+(i<2*half?0:.2*Math.sin(2*Math.PI*220*i/48000)))
  for(const f of get('Object.keys(VOICES)')){
   const out=voice(f,0,both);assert.ok(out.every(x=>Math.abs(x)<=1),f);assert.ok(rms(out.subarray(2.2*half))>.03,f)
   assert.match(fs.readFileSync(__dirname+'/windows/Voice.cs','utf8'),new RegExp('"'+f+'"'))
  }
  const plain=voice('natural',0,both);assert.ok(Math.abs(plain[40000]-both[40000])<1e-3)
  let last=rms(plain.subarray(half,2*half))
  for(const n of [1,2,3]){
   const out=voice('natural',n,both), noise=rms(out.subarray(half,2*half));assert.ok(noise<last*.6,'noise '+n);last=noise
   assert.ok(rms(out.subarray(2.2*half))>.13,'singing '+n)
  }
 }
 // The library shows one batch at a time
 {
  get('songs.push(...Array.from({length:250},(_,i)=>({id:5000+i,number:5000+i,title:"Batch "+i,artist:"",lyrics:""})));refresh()')
  ids.view.value='all';ids.genre.value='';ids.search.value='batch';ids.view.onchange()
  const rows=()=>ids.songs.kids[0].kids[1].kids.length
  assert.equal(rows(),100);ids.pageBack.onclick();assert.match(ids.count.textContent,/^1–100 of 250/)
  ids.pageNext.onclick();ids.pageNext.onclick();assert.equal(rows(),50);assert.match(ids.count.textContent,/^201–250 of 250/)
  ids.pageNext.onclick();assert.equal(rows(),50)
  get('songs.splice(songs.findIndex(s=>s.id===5000),180);refresh()');assert.equal(rows(),70);assert.equal(ids.pageNext.hidden,true)
  get('songs.splice(songs.findIndex(s=>s.id===5180),70);refresh()');ids.search.value='';ids.view.onchange()
 }
 // Backgrounds take turns: in line, or at random with every one shown before any comes back
 {
  const list=[4,2,9].map(ticket=>({ticket})), used=new Set()
  assert.deepEqual([4,2,9,0].map(t=>context.nextTurn(list,t,false,used)),[2,9,4,4])
  assert.equal(context.nextTurn([],0,true,used),0);assert.equal(context.nextTurn([{ticket:7}],7,true,used),7)
  let now=0;const seen=[]
  for(let i=0;i<30;i++){const next=context.nextTurn(list,now,true,used);assert.notEqual(next,now);used.add(next);seen.push(now=next)}
  assert.equal(new Set(seen.slice(0,3)).size,3)
  get('setLook({every:1,turns:"zzz"})');assert.deepEqual([get('look.every'),get('look.turns')],[20,'order'])
 }
 // Every app file must be saved for offline use
 for(const f of fs.readdirSync(__dirname+'/app'))if(f!=='sw.js')assert.ok(read('sw.js').includes("'"+f+"'"),f+' missing from sw.js')
 console.log('Logic tests passed')
}
run().catch(e=>{console.error(e);process.exitCode=1})
