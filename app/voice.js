// The sound of your own voice in Hear myself: noise reduction, a voice filter and the volume.
// On a PC windows/Voice.cs does the same work outside the browser, because that is quicker. Keep both the same.
// Each tone is [kind, frequency, decibels or 0, sharpness].
const FILTERS={
  natural:{tones:[]},
  studio:{tones:[['low',120,-3,.7],['bell',350,-2,1],['bell',3500,3,.9],['high',9000,3,.7]],squeeze:.5,room:.08},
  echo:{tones:[],echo:.32,room:.08},
  hall:{tones:[],room:.35},
  warm:{tones:[['low',220,5,.7],['high',5000,-4,.7]]},
  bright:{tones:[['low',200,-4,.7],['high',4500,5,.7]]},
  radio:{tones:[['above',400,0,.7],['below',3200,0,.7],['bell',1500,5,1]],squeeze:.8}
}
// For Low, Medium and High: how loud noise may be, how far a voice must be above it, and how much of the noise is left.
const NOISE=[null,[.003,2,.35],[.006,3,.12],[.01,4,.04]]
const ROOM=[1557,1617,1491,1422,225,556] // echoes of a room, in steps of 1/44100 second
const small=x=>Math.abs(x)<1e-15?0:x

function tone([kind,frequency,gain,q],rate){
  const w=2*Math.PI*frequency/rate, c=Math.cos(w), s=Math.sin(w)/(2*q), a=10**(gain/40), r=2*Math.sqrt(a)*s
  let b
  if(kind==='bell')b=[1+s*a,-2*c,1-s*a,1+s/a,-2*c,1-s/a]
  else if(kind==='above')b=[(1+c)/2,-1-c,(1+c)/2,1+s,-2*c,1-s]
  else if(kind==='below')b=[(1-c)/2,1-c,(1-c)/2,1+s,-2*c,1-s]
  else{
    const d=kind==='low'?1:-1
    b=[a*(a+1-d*(a-1)*c+r),d*2*a*(a-1-d*(a+1)*c),a*(a+1-d*(a-1)*c-r),a+1+d*(a-1)*c+r,-d*2*(a-1+d*(a+1)*c),a+1+d*(a-1)*c-r]
  }
  return {b0:b[0]/b[3],b1:b[1]/b[3],b2:b[2]/b[3],a1:b[4]/b[3],a2:b[5]/b[3],x:0,y:0}
}
function ring(t,x){
  const y=t.b0*x+t.x
  t.x=small(t.b1*x-t.a1*y+t.y)
  t.y=small(t.b2*x-t.a2*y)
  return y
}
const line=length=>({at:0,low:0,mem:new Float32Array(Math.max(1,Math.round(length)))})

class Voice{
  constructor(rate){
    this.rate=rate
    this.ease=seconds=>1-Math.exp(-1/(seconds*rate))
    this.fast=this.ease(.003);this.slow=this.ease(.1);this.down=this.ease(.2);this.rise=10**(.1/20/rate) // noise is believed to rise 1 decibel in 10 seconds; faster would swallow long notes
    this.cut=[300,1200,4500].map(f=>1-Math.exp(-2*Math.PI*f/rate))
    this.now=0;this.press=0;this.out=[0,0]
    this.echo=line(rate*.28)
    this.rooms=[0,23].map(more=>ROOM.map(n=>line((n+more)*rate/44100)))
    this.set(0,'natural',0)
  }
  set(level,filter,noise){
    this.level=level
    if(filter!==this.filter){
      this.filter=filter;this.kind=FILTERS[filter]||FILTERS.natural
      this.tones=this.kind.tones.map(t=>tone(t,this.rate))
    }
    if(noise!==this.noise){
      this.noise=noise
      this.hum=tone(['above',90,0,.7],this.rate)
      this.bands=[0,1,2,3].map(()=>({low:0,size:0,floor:NOISE[noise]?.[0]||0,gain:1}))
    }
  }
  // Four ranges of sound are made quieter one by one while they hold only noise. This adds no delay.
  quiet(x){
    const [most,above,left]=NOISE[this.noise]
    let rest=ring(this.hum,x), sum=0
    for(let i=0;i<4;i++){
      const b=this.bands[i]
      let part=rest
      if(i<3){b.low=small(b.low+this.cut[i]*(rest-b.low));part=b.low;rest-=part}
      const size=Math.abs(part)
      b.size=small(b.size+(size>b.size?this.fast:this.slow)*(size-b.size))
      b.floor=b.size<b.floor?b.floor+this.down*(b.size-b.floor):Math.min(most,b.floor*this.rise+1e-9)
      const r=b.size/(b.floor*above+1e-9), want=r>=1?1:Math.max(left,r*r)
      b.gain+=(want>b.gain?this.fast:this.slow)*(want-b.gain)
      sum+=part*b.gain
    }
    return sum
  }
  room(lines,x){
    let y=0
    for(let i=0;i<4;i++){
      const l=lines[i], old=l.mem[l.at]
      l.low=small(old*.75+l.low*.25)
      l.mem[l.at]=x+l.low*.8
      l.at=(l.at+1)%l.mem.length
      y+=old
    }
    y*=.25
    for(let i=4;i<6;i++){
      const l=lines[i], old=l.mem[l.at]
      l.mem[l.at]=small(y+old*.5)
      l.at=(l.at+1)%l.mem.length
      y=old-y*.5
    }
    return y
  }
  // One moment of sound in; left and right are left in this.out.
  step(x){
    if(this.noise)x=this.quiet(x)
    for(const t of this.tones)x=ring(t,x)
    const k=this.kind
    if(k.squeeze){ // loud and soft singing come closer together
      const size=Math.abs(x)
      this.press=small(this.press+(size>this.press?this.fast:this.slow)*(size-this.press))
      x*=1.6*(this.press>.08?(.08/this.press)**k.squeeze:1)
    }
    let wet=x
    if(k.echo){
      const e=this.echo, old=e.mem[e.at]
      e.low=small(e.low+.35*(old-e.low))
      e.mem[e.at]=x+e.low*.4
      e.at=(e.at+1)%e.mem.length
      wet+=e.low*k.echo*1.6
    }
    this.now+=this.fast*(this.level-this.now) // no click when the volume changes
    for(let side=0;side<2;side++){
      let y=(wet+(k.room?this.room(this.rooms[side],x)*k.room*2:0))*this.now
      const loud=Math.abs(y)
      if(loud>.7)y=Math.sign(y)*(.7+.3*Math.tanh((loud-.7)/.3)) // soft limit
      this.out[side]=y
    }
  }
}

registerProcessor('voice',class extends AudioWorkletProcessor{
  constructor(){
    super()
    this.voice=new Voice(sampleRate)
    this.port.onmessage=e=>this.voice.set(...e.data)
  }
  process([input],[[left,right]]){
    if(input[0]&&(this.voice.level||this.voice.now>1e-5))for(let i=0;i<left.length;i++){
      this.voice.step(input[0][i])
      left[i]=this.voice.out[0];right[i]=this.voice.out[1]
    }
    return true
  }
})
