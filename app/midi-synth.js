// Turns a MIDI file (notes only) into sound, using recorded instruments.
// On Windows these are Windows' own instruments, the ones Windows Media Player uses. Otherwise a free SoundFont file is used.
// Runs in the background as a worker. The finished sound is an ordinary WAV, so the player treats it like any song.
// TVs have slow processors, so they ask for the light version (midi-synth.js?light): half the detail, fewer notes at once and no room echo.
const LIGHT=typeof location==='object'&&location.search==='?light'
const RATE=LIGHT?22050:44100, BLOCK=LIGHT?32:64, MAX_VOICES=LIGHT?48:128
const GEN={start:0,end:1,loopStart:2,loopEnd:3,startCoarse:4,lfoPitch:5,vibPitch:6,envPitch:7,cutoff:8,resonance:9,lfoCutoff:10,envCutoff:11,
  endCoarse:12,lfoVolume:13,reverb:16,pan:17,lfoDelay:21,lfoRate:22,vibDelay:23,vibRate:24,modEnv:25,volEnv:33,instrument:41,keys:43,velocities:44,
  loopStartCoarse:45,key:46,velocity:47,attenuation:48,loopEndCoarse:50,coarseTune:51,fineTune:52,sample:53,loopMode:54,scale:56,group:57,root:58}
const DEFAULTS=(()=>{
  const g=new Float64Array(61)
  g[GEN.cutoff]=13500
  for(const i of [21,23,25,26,27,28,30,33,34,35,36,38])g[i]=-12000
  g[GEN.scale]=100
  g[GEN.key]=g[GEN.velocity]=g[GEN.root]=-1
  return g
})()
const FIXED=new Set([0,1,2,3,4,12,45,46,47,50,54,57,58]) // settings that belong to the instrument only

// ---------- Reading the instruments ----------
function readSoundFont(buffer){
  const view=new DataView(buffer), chunks={}
  const text=(at,n)=>String.fromCharCode(...new Uint8Array(buffer,at,n)).replace(/\0.*$/s,'')
  const walk=(at,end)=>{
    while(at+8<=end){
      const id=text(at,4), size=view.getUint32(at+4,true)
      if(id==='RIFF'||id==='LIST')walk(at+12,Math.min(end,at+8+size))
      else chunks[id]={at:at+8,size}
      at+=8+size+(size&1)
    }
  }
  walk(0,buffer.byteLength)
  if(!chunks.smpl||!chunks.phdr)throw Error('not a SoundFont')
  const rows=(id,size,read)=>Array.from({length:chunks[id].size/size},(_,i)=>read(chunks[id].at+i*size))
  const u16=at=>view.getUint16(at,true), u32=at=>view.getUint32(at,true)
  const presets=rows('phdr',38,at=>({program:u16(at+20),bank:u16(at+22),bag:u16(at+24)}))
  const instruments=rows('inst',22,at=>u16(at+20))
  const samples=rows('shdr',46,at=>({start:u32(at+20),end:u32(at+24),loopStart:u32(at+28),loopEnd:u32(at+32),rate:u32(at+36),
    root:view.getUint8(at+40),correction:view.getInt8(at+41)}))
  // A zone is a group of settings for some keys. The first zone may hold settings shared by the rest.
  const zones=(bags,gens,from,to,link)=>{
    const found=[]
    let shared=new Map
    for(let b=from;b<to;b++){
      const set=new Map
      for(let g=u16(chunks[bags].at+4*b);g<u16(chunks[bags].at+4*b+4);g++){
        const at=chunks[gens].at+4*g, id=u16(at)
        set.set(id,id===GEN.keys||id===GEN.velocities?[view.getUint8(at+2),view.getUint8(at+3)]:id===link?u16(at+2):view.getInt16(at+2,true))
      }
      if(set.has(link))found.push(new Map([...shared,...set]))
      else if(b===from)shared=set
    }
    return found
  }
  const all=[0,127], cache=new Map
  const build=index=>{
    const list=[]
    for(const p of zones('pbag','pgen',presets[index].bag,presets[index+1].bag,GEN.instrument)){
      const n=p.get(GEN.instrument), pk=p.get(GEN.keys)||all, pv=p.get(GEN.velocities)||all
      for(const z of zones('ibag','igen',instruments[n],instruments[n+1],GEN.sample)){
        const zk=z.get(GEN.keys)||all, zv=z.get(GEN.velocities)||all, g=DEFAULTS.slice()
        for(const [id,v] of z)if(typeof v==='number'&&id<61)g[id]=v
        for(const [id,v] of p)if(typeof v==='number'&&id<61&&!FIXED.has(id)&&id!==GEN.instrument)g[id]+=v
        // Added together, settings can leave their allowed range. The SoundFont standard says to limit them.
        for(const [id,most] of [[GEN.volEnv+4,1440],[GEN.modEnv+4,1000],[GEN.attenuation,1440],[GEN.reverb,1000],[GEN.resonance,960]])g[id]=Math.max(0,Math.min(most,g[id]))
        const s=samples[z.get(GEN.sample)]
        if(!s||s.end<=s.start)continue
        list.push({keys:[Math.max(pk[0],zk[0]),Math.min(pk[1],zk[1])],velocities:[Math.max(pv[0],zv[0]),Math.min(pv[1],zv[1])],g,
          start:s.start+g[GEN.start]+32768*g[GEN.startCoarse], end:s.end+g[GEN.end]+32768*g[GEN.endCoarse],
          loopStart:s.loopStart+g[GEN.loopStart]+32768*g[GEN.loopStartCoarse], loopEnd:s.loopEnd+g[GEN.loopEnd]+32768*g[GEN.loopEndCoarse],
          root:g[GEN.root]>=0?g[GEN.root]:s.root, tune:100*g[GEN.coarseTune]+g[GEN.fineTune]+s.correction, step:s.rate/RATE})
      }
    }
    return list
  }
  return {
    echo:.35,
    wave:new Int16Array(buffer,chunks.smpl.at,chunks.smpl.size>>1),
    regions(bank,program){
      const key=bank*1000+program
      if(!cache.has(key)){
        const find=(b,p)=>presets.slice(0,-1).findIndex(x=>x.bank===b&&x.program===p)
        let i=find(bank,program)
        if(i<0)i=bank===128?find(128,0):find(0,program)
        cache.set(key,i<0?[]:build(i))
      }
      return cache.get(key)
    }
  }
}

// Reads the instrument file that comes with Windows (gm.dls, in the DLS format).
function readDls(buffer){
  const view=new DataView(buffer), u16=at=>view.getUint16(at,true), u32=at=>view.getUint32(at,true), i32=at=>view.getInt32(at,true)
  const name=at=>String.fromCharCode(...new Uint8Array(buffer,at,4))
  // Lists hold smaller chunks, so read them as a tree.
  const children=(at,end)=>{
    const found=[]
    while(at+8<=end){
      const id=name(at), size=u32(at+4), list=id==='LIST'||id==='RIFF'
      found.push(list?{id:name(at+8).trim(),kids:children(at+12,Math.min(end,at+8+size))}:{id:id.trim(),at:at+8,size})
      at+=8+size+(size&1)
    }
    return found
  }
  const get=(node,id)=>node?.kids.find(k=>k.id===id), all=(node,id)=>node?node.kids.filter(k=>k.id===id):[]
  const root=children(0,buffer.byteLength)[0]
  if(root?.id!=='DLS')throw Error('not a DLS file')
  const waves=all(get(root,'wvpl'),'wave').map(w=>({data:get(w,'data'),rate:u32(get(w,'fmt').at+4),wide:u16(get(w,'fmt').at+14)===16,tuning:get(w,'wsmp')}))
  const wave=new Int16Array(waves.reduce((n,w)=>n+w.data.size/(w.wide?2:1)+4,0))
  let used=0
  for(const w of waves){
    w.start=used
    w.length=w.data.size/(w.wide?2:1)|0
    for(let i=0;i<w.length;i++)wave[used+i]=w.wide?view.getInt16(w.data.at+2*i,true):(view.getUint8(w.data.at+i)-128)<<8
    used+=w.length+4 // a little silence between recordings
  }
  // "Articulation" rows connect a source (1 = wobble, 2 = how hard, 3 = which key, 5 = envelope) to a setting.
  const settings=(g,extra,list)=>{
    const art=get(list,'art1')||get(list,'art2')
    if(!art)return
    const plain={0x104:GEN.vibRate,0x105:GEN.vibDelay,0x206:34,0x207:36,0x209:38,0x30a:26,0x30b:28,0x30d:30}
    for(let i=0;i<u32(art.at+4);i++){
      const at=art.at+8+12*i, source=u16(at), control=u16(at+2), to=u16(at+4), value=i32(at+8)/65536
      if(control===0x81){if(source===1&&to===3)extra.wheel=value;continue}
      if(control)continue
      if(source===0){
        if(plain[to])g[plain[to]]=Math.max(-12000,value)
        else if(to===0x20a)g[37]=960*(1-value/1000)
        else if(to===0x30e)g[29]=1000-value
        else if(to===4)g[GEN.pan]=value
      }
      else if(source===1&&to===3)g[GEN.vibPitch]=value
      else if(source===1&&to===1)g[GEN.lfoVolume]=value
      else if(source===5&&to===3)g[GEN.envPitch]=value
      else if((source===2||source===3)&&plain[to])extra.by.push([plain[to],source,value/128])
    }
    g[GEN.lfoRate]=g[GEN.vibRate];g[GEN.lfoDelay]=g[GEN.vibDelay] // DLS has one wobble for both pitch and volume
  }
  const base=DEFAULTS.slice()
  base[37]=0;base[29]=1000;base[GEN.vibRate]=base[GEN.lfoRate]=-851;base[GEN.vibDelay]=base[GEN.lfoDelay]=-7973
  const presets=all(get(root,'lins'),'ins').map(ins=>{
    const head=get(ins,'insh').at, bank=u32(head+4)
    return {bank:bank>>>31?128:bank>>8&127,program:u32(head+8),regions:all(get(ins,'lrgn'),'rgn').map(rgn=>{
      const at=get(rgn,'rgnh').at, w=waves[u32(get(rgn,'wlnk').at+8)], tune=(get(rgn,'wsmp')||w.tuning).at, g=base.slice(), extra={wheel:50,by:[]}
      if(get(rgn,'lart'))settings(g,extra,get(rgn,'lart'));else settings(g,extra,get(ins,'lart'))
      g[GEN.attenuation]=Math.max(0,-i32(tune+8)/65536*2.5)
      g[GEN.group]=u16(at+10)
      const loops=u32(tune+16)>0, loop=tune+u32(tune), from=loops?u32(loop+8):0
      if(loops)g[GEN.loopMode]=u32(loop+4)===1?3:1
      return {keys:[u16(at),u16(at+2)],velocities:[u16(at+4),u16(at+6)||127],g,...extra,start:w.start,end:w.start+w.length,
        loopStart:w.start+from,loopEnd:loops?w.start+Math.min(w.length,from+u32(loop+12)):0,root:u16(tune+4),tune:view.getInt16(tune+6,true),step:w.rate/RATE}
    })}
  })
  const find=(b,p)=>presets.find(x=>x.bank===b&&x.program===p)?.regions
  return {wave,echo:0,regions:(bank,program)=>find(bank,program)||(bank===128?find(128,0):find(0,program))||[]}
}

// ---------- One sounding note ----------
const seconds=cents=>cents<=-12000?0:2**(cents/1200)
const hertz=cents=>8.176*2**(cents/1200)
function envelope(g,at,key){
  const byKey=n=>2**(g[n]*(60-key)/1200)
  return {delay:seconds(g[at]),attack:seconds(g[at+1]),hold:seconds(g[at+2])*byKey(at+6),decay:seconds(g[at+3])*byKey(at+7),
    sustain:g[at+4],release:seconds(g[at+5])}
}
function startVoice(r,channel,pressed,velocity){
  const g=r.by?.length?r.g.slice():r.g, key=g[GEN.key]>=0?g[GEN.key]:pressed, hit=g[GEN.velocity]>0?g[GEN.velocity]:velocity
  if(r.by)for(const [id,source,amount] of r.by)g[id]=Math.max(-12000,g[id]+amount*(source===2?hit:key))
  return {r,channel,note:pressed,g,pos:r.start,age:0,left:0,right:0,held:true,pedal:false,released:-1,
    cents:(key-r.root)*g[GEN.scale]+r.tune,
    loudness:10**(-(g[GEN.attenuation]*.04+40*Math.log10(127/hit))/20),
    vol:envelope(g,GEN.volEnv,key), mod:envelope(g,GEN.modEnv,key), quiet:100, bright:0,
    slowFrom:seconds(g[GEN.lfoDelay]),slowRate:hertz(g[GEN.lfoRate]),fastFrom:seconds(g[GEN.vibDelay]),fastRate:hertz(g[GEN.vibRate]),
    lastCents:NaN,step:0,lastPan:NaN,toLeft:0,toRight:0,x1:0,x2:0,y1:0,y2:0,cut:0,b0:0,b1:0,a1:0,a2:0}
}
// Volume of the note's shape, as decibels below full.
function volumeShape(v){
  const e=v.vol, dt=BLOCK/RATE
  if(v.released>=0)return v.quiet+=100*dt/Math.max(.005,e.release)
  let t=v.age-e.delay
  if(t<0)return v.quiet=100
  if(t<e.attack)return v.quiet=Math.min(100,-20*Math.log10(Math.min(1,Math.max(1e-5,(t+dt)/e.attack))))
  t-=e.attack+e.hold
  return v.quiet=t<=0?0:Math.min(e.sustain/10,100*t/Math.max(.001,e.decay))
}
function modShape(v){
  const e=v.mod, dt=BLOCK/RATE
  if(v.released>=0)return v.bright=Math.max(0,v.bright-dt/Math.max(.005,e.release))
  let t=v.age-e.delay
  if(t<0)return v.bright=0
  if(t<e.attack)return v.bright=t/e.attack
  t-=e.attack+e.hold
  return v.bright=t<=0?1:Math.max(1-e.sustain/1000,1-t/Math.max(.001,e.decay))
}
const wobble=(t,rate)=>t<=0?0:4*Math.abs(((t*rate+.75)%1)-.5)-1 // a triangle wave from -1 to 1
let echoes=0 // how strongly the room echo is used
const note=new Float64Array(BLOCK) // one block of a single note, before mixing
// Adds one block of the note to the mix. Returns false when the note is finished.
function playVoice(v,wave,mixL,mixR,send,from){
  const {g,r}=v, c=v.channel, e1=modShape(v), quiet=volumeShape(v)
  const slow=wobble(v.age-v.slowFrom,v.slowRate), fast=wobble(v.age-v.fastFrom,v.fastRate)
  const cents=v.cents+c.tune+c.bend*c.range*100+slow*g[GEN.lfoPitch]+fast*(g[GEN.vibPitch]+(r.wheel??50)*c.wheel/127)+e1*g[GEN.envPitch]
  if(cents!==v.lastCents){v.lastCents=cents;v.step=r.step*2**(cents/1200)}
  if(c.pan!==v.lastPan){
    const angle=(Math.max(-1,Math.min(1,g[GEN.pan]/500+(c.pan-64)/63))+1)*Math.PI/4
    v.lastPan=c.pan;v.toLeft=Math.cos(angle)/32768;v.toRight=Math.sin(angle)/32768
  }
  const step=v.step
  // Never louder than the recording itself.
  const shape=Math.min(1,v.loudness*Math.exp((slow*g[GEN.lfoVolume]/10-quiet)*.1151292546))
  if(shape<1e-4&&(v.released>=0||v.age>v.vol.delay+v.vol.attack+v.vol.hold))return false // too quiet to hear
  const level=shape*(c.volume*c.expression/16129)*(c.volume*c.expression/16129)
  const toL=level*v.toLeft, toR=level*v.toRight
  const echo=Math.min(1,g[GEN.reverb]/1000+echoes*c.reverb/127)
  const cutoff=Math.min(13500,Math.max(1500,g[GEN.cutoff]+e1*g[GEN.envCutoff]+slow*g[GEN.lfoCutoff])), filter=cutoff<13400||g[GEN.resonance]>0
  if(filter&&cutoff!==v.cut){
    const w=2*Math.PI*Math.min(.45,hertz(cutoff)/RATE), q=10**((g[GEN.resonance]/10-3.01)/20), alpha=Math.sin(w)/(2*q), a0=1+alpha, cos=Math.cos(w)
    const soften=1/Math.sqrt(Math.max(1,q)) // strong resonance should not also be louder
    v.cut=cutoff;v.b1=(1-cos)/a0*soften;v.b0=v.b1/2;v.a1=-2*cos/a0;v.a2=(1-alpha)/a0
  }
  const loops=r.loopEnd-r.loopStart>1&&(g[GEN.loopMode]===1||g[GEN.loopMode]===3&&v.released<0), stop=loops?r.loopEnd:r.end-1, size=r.loopEnd-r.loopStart
  let {pos,left,right}=v, count=BLOCK
  const addL=(toL-left)/BLOCK, addR=(toR-right)/BLOCK
  // Read the recording at the right speed, sliding between neighbouring values.
  if(pos+(BLOCK+1)*step<stop-1)for(let i=0;i<BLOCK;i++){ // far from the end, so no checks are needed
    const at=pos|0, s=wave[at]
    note[i]=s+(wave[at+1]-s)*(pos-at)
    pos+=step
  }
  else for(let i=0;i<BLOCK;i++){
    if(pos>=stop){
      if(!loops){count=i;note.fill(0,i);break}
      pos-=size*Math.ceil((pos-stop+1e-9)/size)
    }
    const at=pos|0, s=wave[at]
    note[i]=s+(wave[loops&&at+1>=stop?at+1-size:at+1]-s)*(pos-at)
    pos+=step
  }
  if(filter){
    const {b0,b1,a1,a2}=v
    let {x1,x2,y1,y2}=v
    for(let i=0;i<count;i++){
      const x=note[i], y=b0*(x+x2)+b1*x1-a1*y1-a2*y2
      x2=x1;x1=x;y2=y1;y1=y;note[i]=y
    }
    v.x1=x1;v.x2=x2;v.y1=y1;v.y2=y2
  }
  for(let i=0;i<count;i++){
    left+=addL;right+=addR
    const l=note[i]*left, r2=note[i]*right
    mixL[from+i]+=l;mixR[from+i]+=r2;send[from+i]+=(l+r2)*echo
  }
  v.pos=pos;v.left=left;v.right=right
  v.age+=BLOCK/RATE
  return count===BLOCK
}

// ---------- Room echo (the Freeverb method) ----------
function makeReverb(){
  const size=n=>Math.round(n*RATE/44100)
  const side=extra=>({combs:[1116,1188,1277,1356,1422,1491,1557,1617].map(n=>({b:new Float32Array(size(n+extra)),i:0,low:0})),
    passes:[556,441,341,225].map(n=>({b:new Float32Array(size(n+extra)),i:0}))})
  const run=(s,input,out)=>{
    const sum=new Float32Array(BLOCK)
    for(const c of s.combs){
      const b=c.b, n=b.length
      let {i,low}=c
      for(let k=0;k<BLOCK;k++){const y=b[i];low=y*.75+low*.25;b[i]=input[k]*.03+low*.82+1e-20;if(++i===n)i=0;sum[k]+=y}
      c.i=i;c.low=low
    }
    for(const p of s.passes){
      const b=p.b, n=b.length
      let i=p.i
      for(let k=0;k<BLOCK;k++){const y=b[i],x=sum[k];b[i]=x+y*.5;sum[k]=y-x;if(++i===n)i=0}
      p.i=i
    }
    for(let k=0;k<BLOCK;k++)out[k]+=sum[k]
  }
  const l=side(0), r=side(23)
  return (input,L,R)=>{run(l,input,L);run(r,input,R)}
}

// ---------- Playing the notes ----------
const CHUNK=1024*BLOCK // the sound is made in pieces of about 1.5 seconds
const framesIn=midi=>Math.ceil(Math.min(1800,midi.duration+2)*RATE/BLOCK)*BLOCK, chunksIn=midi=>Math.ceil(framesIn(midi)/CHUNK)
// Plays every note, or only each part-th note of so many parts, so that several workers can share one song.
// Gives the sound piece by piece, as left, right and echo. Pass back a used piece each time:
// on Android, asking for new memory over and over makes the workers wait for each other.
// The notes as plain lists of numbers. Handing these to a worker is much quicker than handing over thousands of small objects.
function packNotes(events){
  const n=events.length, p={t:new Float64Array(n),kind:new Uint8Array(n),channel:new Uint8Array(n),a:new Uint8Array(n),b:new Uint8Array(n)}
  events.forEach((e,i)=>{p.t[i]=e.t;p.kind[i]=e.kind;p.channel[i]=e.channel;p.a[i]=e.a;p.b[i]=e.b})
  return p
}
const newPiece=()=>[0,0,0].map(()=>new Float32Array(CHUNK))
function* playNotes(midi,font,part,parts){
  const most=Math.ceil(MAX_VOICES/Math.sqrt(parts)), all=midi.packed||packNotes(midi.events), e={t:0,kind:0,channel:0,a:0,b:0}
  const channels=Array.from({length:16},(_,i)=>({drums:i===9,bank:0,program:0,volume:100,expression:127,pan:64,reverb:40,wheel:0,bend:0,range:2,tune:0,fine:0,coarse:0,pedal:false,rpn:-1,rpnHigh:127,rpnLow:127}))
  echoes=font.echo
  let voices=[], next=0, count=0, piece=newPiece()
  const release=v=>{v.held=false;if(v.channel.pedal)v.pedal=true;else if(v.released<0)v.released=v.age}
  const silence=c=>{for(const v of voices)if(v.channel===c&&v.released<0){v.pedal=false;v.released=v.age;v.vol={...v.vol,release:.02}}}
  function control(c,n,x){
    if(n===0)c.bank=x
    else if(n===1)c.wheel=x
    else if(n===7)c.volume=x
    else if(n===10)c.pan=x
    else if(n===11)c.expression=x
    else if(n===91)c.reverb=x
    else if(n===64){
      c.pedal=x>=64
      if(!c.pedal)for(const v of voices)if(v.channel===c&&v.pedal){v.pedal=false;if(v.released<0)v.released=v.age}
    }
    else if(n===98||n===99)c.rpn=-1 // special settings of particular keyboards
    else if(n===100||n===101){if(n===101)c.rpnHigh=x;else c.rpnLow=x;c.rpn=c.rpnHigh*128+c.rpnLow}
    else if(n===6){
      if(c.rpn===0)c.range=x
      if(c.rpn===1)c.fine=(x-64)/64*100
      if(c.rpn===2)c.coarse=(x-64)*100
      c.tune=c.fine+c.coarse
    }
    else if(n===120)silence(c)
    else if(n===121){c.wheel=0;c.expression=127;c.bend=0;c.rpn=-1;c.rpnHigh=c.rpnLow=127;control(c,64,0)}
    else if(n===123)for(const v of voices)if(v.channel===c&&v.held)release(v)
  }
  function apply(i){
    e.kind=all.kind[i];e.channel=all.channel[i];e.a=all.a[i];e.b=all.b[i]
    const c=channels[e.channel]
    if(e.kind===9&&e.b){
      const mine=count++%parts===part
      for(const r of font.regions(c.drums?128:c.bank,c.program)){
        if(e.a<r.keys[0]||e.a>r.keys[1]||e.b<r.velocities[0]||e.b>r.velocities[1])continue
        const group=r.g[GEN.group]
        if(group)for(const v of voices)if(v.channel===c&&v.g[GEN.group]===group&&v.age){v.released=v.age;v.vol={...v.vol,release:.02}} // a closed cymbal stops an open one
        if(!mine)continue
        if(voices.length>=most)voices.splice(voices.reduce((q,v,i)=>v.quiet>voices[q].quiet?i:q,0),1)
        voices.push(startVoice(r,c,e.a,e.b))
      }
    }
    else if(e.kind===8||e.kind===9){for(const v of voices)if(v.channel===c&&v.note===e.a&&v.held)release(v)}
    else if(e.kind===11)control(c,e.a,e.b)
    else if(e.kind===12)c.program=e.a
    else if(e.kind===15){c.drums=!!e.a;c.program=0}
    else if(e.kind===14)c.bend=(e.a+128*e.b-8192)/8192
  }
  for(let n=0,at=0;n<chunksIn(midi);n++){
    const [L,R,send]=piece
    for(const p of piece)p.fill(0)
    for(let from=0;from<CHUNK;from+=BLOCK,at+=BLOCK){
      const until=(at+BLOCK)/RATE
      while(next<all.t.length&&all.t[next]<until)apply(next++)
      if(!voices.length)continue
      let kept=0
      for(const v of voices)if(playVoice(v,font.wave,L,R,send,from))voices[kept++]=v
      voices.length=kept
    }
    piece=yield piece
  }
}

// ---------- Making the WAV ----------
const GAIN=1.4
const soft=x=>{const a=Math.abs(x);return a<.7?x:Math.sign(x)*(.7+.29*Math.tanh((a-.7)/.29))} // rounds off peaks instead of crackling
const boostFor=power=>Math.max(.6,Math.min(3,.13/(GAIN*Math.sqrt(power/2)||1)))
function wavHead(wav,frames){
  const head=new DataView(wav)
  ;[0x52494646,0,0x57415645,0x666d7420,0,0,0,0,0,0x64617461].forEach((n,i)=>head.setUint32(i*4,n))
  head.setUint32(4,36+4*frames,true);head.setUint32(16,16,true);head.setUint16(20,1,true);head.setUint16(22,2,true)
  head.setUint32(24,RATE,true);head.setUint32(28,4*RATE,true);head.setUint16(32,4,true);head.setUint16(34,16,true)
  head.setUint32(40,4*frames,true)
}
// Adds the pieces from every worker together, in order, and passes them on.
function makeMixer(midi,echo,parts,giveBack,write){
  const reverb=echo&&!LIGHT&&makeReverb(), waiting=[]
  let done=0
  function mix(pieces){
    const [L,R,send]=pieces[0]
    for(const piece of pieces.slice(1))for(let i=0;i<CHUNK;i++){L[i]+=piece[0][i];R[i]+=piece[1][i];send[i]+=piece[2][i]}
    if(reverb)for(let i=0;i<CHUNK;i+=BLOCK)reverb(send.subarray(i,i+BLOCK),L.subarray(i,i+BLOCK),R.subarray(i,i+BLOCK))
    write(L,R,2*done*CHUNK)
  }
  return {
    // Returns true when the whole song has been passed on.
    add(n,piece){
      (waiting[n]??=[]).push(piece)
      while(waiting[done]?.length===parts){mix(waiting[done]);waiting[done].forEach(giveBack);waiting[done++]=null}
      return done===chunksIn(midi)
    },
    drop(){for(const pieces of waiting)pieces?.forEach(giveBack)}
  }
}
// Writes the whole song into a sound file.
function makeWav(midi,echo,parts,giveBack=()=>{}){
  const frames=framesIn(midi), wav=new ArrayBuffer(44+4*frames), out=new Int16Array(wav,44)
  wavHead(wav,frames)
  let power=0, heard=1
  return {
    ...makeMixer(midi,echo,parts,giveBack,(L,R,at)=>{
      for(let i=0;i<CHUNK;i+=4){const x=L[i]*L[i]+R[i]*R[i];if(x>1e-6){power+=x;heard++}}
      for(let i=0;i<CHUNK&&at+2*i<out.length;i++){out[at+2*i]=32767*soft(L[i]*GAIN);out[at+2*i+1]=32767*soft(R[i]*GAIN)}
    }),
    // Some files are written much quieter than others. Bring them to a similar loudness.
    finish(){
      const boost=boostFor(power/heard)
      for(let i=0;i<out.length;i++)out[i]=32767*soft(out[i]/32767*boost)
      return wav
    }
  }
}
// Passes the song on in parts, so that it can start playing before the rest is made. send gets the bytes in order.
function makeStream(midi,echo,parts,giveBack,send){
  const frames=framesIn(midi), total=2*frames, head=new ArrayBuffer(44)
  wavHead(head,frames)
  const stream={
    loud:1, // set from guessPower before the first piece arrives
    ...makeMixer(midi,echo,parts,giveBack,(L,R,at)=>{
      const out=new Int16Array(Math.min(2*CHUNK,total-at)), boost=boostFor(stream.loud)
      for(let i=0;2*i<out.length;i++){out[2*i]=32767*soft(soft(L[i]*GAIN)*boost);out[2*i+1]=32767*soft(soft(R[i]*GAIN)*boost)}
      send(at?out:new Blob([head,out]),44+4*frames)
    })
  }
  return stream
}
// Works out about how loud the song will be from at most 1000 of its notes. This is quick, and usually within 1 decibel.
function guessPower(midi,font){
  const channels=Array.from({length:16},(_,i)=>({drums:i===9,bank:0,program:0,volume:100,expression:127})), on=new Map, strengths=new Map
  const strength=r=>{ // how loud the recording itself is
    let s=strengths.get(r)
    if(s===undefined){
      let sum=0, n=0
      for(let i=r.start;i<Math.min(r.end,r.start+11025);i+=7){sum+=font.wave[i]**2;n++}
      strengths.set(r,s=n?sum/n/2**30:0)
    }
    return s
  }
  const all=midi.packed||packNotes(midi.events), every=Math.ceil(all.kind.reduce((n,kind,i)=>n+(kind===9&&all.b[i]>0),0)/1000)
  let total=0, count=0
  const end=(id,t)=>{
    const o=on.get(id)
    if(!o)return
    on.delete(id)
    const length=Math.max(.05,t-o.t+.1)
    for(const {r,g,vol,loudness} of o.voices){
      // Full strength first, then fading to the level at which the note is held.
      const full=Math.min(length,vol.attack+vol.hold), rest=length-full, decay=Math.max(.01,vol.decay), fading=Math.min(rest,vol.sustain/1000*decay), rate=23/decay
      let heard=full+(1-Math.exp(-rate*fading))/rate+(rest-fading)*10**(-vol.sustain/100)
      if(!g[GEN.loopMode])heard=Math.min(heard,(r.end-r.start)/r.step/RATE)
      total+=loudness**2*o.level*strength(r)*heard
    }
  }
  for(let i=0;i<all.t.length&&all.t[i]<=1800;i++){
    const e={t:all.t[i],kind:all.kind[i],channel:all.channel[i],a:all.a[i],b:all.b[i]}, c=channels[e.channel], id=e.channel*128+e.a
    if(e.kind===8||e.kind===9)end(id,e.t)
    if(e.kind===9&&e.b){if(count++%every===0)on.set(id,{t:e.t,level:(c.volume*c.expression/16129)**4,voices:font.regions(c.drums?128:c.bank,c.program)
      .filter(r=>e.a>=r.keys[0]&&e.a<=r.keys[1]&&e.b>=r.velocities[0]&&e.b<=r.velocities[1]).map(r=>startVoice(r,null,e.a,e.b))})}
    else if(e.kind===11){if(e.a===7)c.volume=e.b;else if(e.a===11)c.expression=e.b;else if(e.a===0)c.bank=e.b}
    else if(e.kind===12)c.program=e.a
    else if(e.kind===15){c.drums=!!e.a;c.program=0}
  }
  for(const id of [...on.keys()])end(id,midi.duration)
  return total*every/Math.max(1,Math.min(1800,midi.duration))
}
function renderMidi(midi,font){
  const wav=makeWav(midi,font.echo,1)
  const notes=playNotes(midi,font,0,1)
  for(let n=0,step=notes.next();!step.done;step=notes.next(step.value))wav.add(n++,step.value)
  return wav.finish()
}

// ---------- Messages ----------
if(typeof importScripts==='function'){
  if(name==='helper'){
    // A helper plays its share of the notes.
    let font, busy=Promise.resolve(), made=1
    const stopped=new Set
    const free=[], waiting=[] // four pieces go back and forth between this helper and the main worker
    const freePiece=()=>free.pop()||(made<4?(made++,newPiece()):new Promise(done=>waiting.push(done)))
    async function play({job,midi,part,parts,guess}){
      try{
        if(stopped.has(job))return
        if(guess)postMessage({job,loud:guessPower(midi,font)})
        const notes=playNotes(midi,font,part,parts)
        for(let n=0,step=notes.next();!step.done;){
          postMessage({job,n:n++,piece:step.value},step.value.map(p=>p.buffer))
          const piece=await freePiece()
          if(stopped.has(job)){free.push(piece);return} // the singer chose another song
          step=notes.next(piece)
        }
      }catch(e){postMessage({job,error:e.message})}
    }
    onmessage=({data})=>{
      if(data.back){if(waiting.length)waiting.shift()(data.back);else free.push(data.back)}
      else if(data.stop)stopped.add(data.stop)
      else if(data.instruments)font=(data.dls?readDls:readSoundFont)(data.instruments)
      else busy=busy.then(()=>play(data)) // one song at a time
    }
  }else{
    // The page talks to the main worker, which shares the work between helpers, one for each spare processor core.
    importScripts('core.js')
    const jobs=new Map, stopped=new Set, soundIds=new Map
    const giveBack=(h,piece)=>h.postMessage({back:[...piece]},piece.map(p=>p.buffer))
    const get=async url=>{const r=await fetch(url);if(!r.ok)throw Error('The instrument sounds are missing.');return r.arrayBuffer()}
    async function start(){
      let dls=true, instruments
      try{instruments=await get('sounds/windows.dls');readDls(instruments)}catch{dls=false;instruments=await get('sounds/GeneralUser-GS.sf2')}
      // Every helper keeps its own copy of the instruments. The Windows ones are small, the others take 32 MB each.
      const count=Math.max(1,Math.min(dls?6:3,(navigator.hardwareConcurrency||2)-1))
      const helpers=Array.from({length:count},()=>new Worker(location.href,{name:'helper'}))
      for(const h of helpers){
        h.onmessage=({data})=>{
          const job=jobs.get(data.job)
          if(data.error)job?.fail(Error(data.error))
          else if(data.loud!==undefined){if(job)job.wav.loud=data.loud}
          else if(!job)giveBack(h,data.piece)
          else if(job.wav.add(data.n,Object.assign(data.piece,{owner:h})))job.done(job.wav.finish?.())
        }
        h.onerror=()=>{for(const job of jobs.values())job.fail(Error('MIDI sound is unavailable.'));for(const x of helpers)x.terminate();ready=null}
        h.postMessage({instruments,dls})
      }
      return {helpers,echo:dls?0:.35}
    }
    let ready
    const helpersReady=()=>ready??=start().catch(e=>{ready=null;throw e})
    // The Android app keeps the sound while it is being made, and gives the player the part that is ready.
    const tell=(path,body)=>fetch('api/sound/'+path,{method:'POST',body,headers:{'X-Kanta':'1'}}).then(r=>{if(!r.ok)throw Error('This device may be out of space.')})
    function dropSound(job){
      const sound=soundIds.get(job)
      soundIds.delete(job)
      sound?.sent().catch(()=>{}).then(()=>tell(sound.id+'/0','')).catch(()=>{})
    }
    function stop(job){
      stopped.add(job)
      soundIds.get(job)?.release()
      jobs.get(job)?.fail(Error('stopped'))
      ready?.then(({helpers})=>helpers.forEach(h=>h.postMessage({stop:job}))).catch(()=>{})
    }
    onmessage=async({data:{job,bytes,stream,warm,stop:end,drop}})=>{
      if(warm)return helpersReady().catch(()=>{})
      if(end||drop){
        stop(end||drop)
        if(drop)dropSound(drop)
        return
      }
      try{
        const midi=readMidi(new Uint8Array(bytes)), {helpers,echo}=await helpersReady(), parts=helpers.length
        if(stopped.has(job))throw Error('stopped')
        const wav=await new Promise((done,fail)=>{
          const held=[]
          let made, started=!stream
          // Until the player has the start of the song, the helpers wait. That leaves a slow processor free to deliver it.
          const back=piece=>started||stopped.has(job)?giveBack(piece.owner,piece):held.push(piece)
          const release=()=>{started=true;for(const piece of held.splice(0))giveBack(piece.owner,piece)}
          if(stream){
            const id=1+Math.floor(Math.random()*999999998)
            const first=Math.min(3,chunksIn(midi)) // about 4 seconds of sound: enough to start
            let sent=Promise.resolve(), count=0, unsent=[]
            soundIds.set(job,{id,sent:()=>sent,release})
            made=makeStream(midi,echo,parts,back,(part,size)=>{
              unsent.push(part)
              if(++count<first)return
              sent=sent.then(async()=>{
                if(!unsent.length||!soundIds.has(job))return // it went along with an earlier part
                await tell(id+'/'+size,new Blob(unsent.splice(0)))
                if(started)return
                postMessage({job,url:'sound/'+id+'.wav',lines:midi.lines,notes:midi.notes})
                release()
              })
              sent.catch(fail)
            })
          }else made=makeWav(midi,echo,parts,back)
          jobs.set(job,{done,fail,wav:made})
          const packed=packNotes(midi.events)
          helpers.forEach((h,part)=>h.postMessage({job,midi:{packed,duration:midi.duration},part,parts,guess:stream&&!part}))
        })
        if(stream)await soundIds.get(job)?.sent()
        else postMessage({job,wav,lines:midi.lines,notes:midi.notes},[wav])
      }catch(e){
        jobs.get(job)?.wav.drop()
        if(!stopped.has(job)){stop(job);dropSound(job)}
        postMessage({job,error:e.message})
      }
      jobs.delete(job)
    }
  }
}
