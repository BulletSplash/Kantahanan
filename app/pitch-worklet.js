// Changes the key of the music without changing its speed.
// Sound is written into a loop of memory and read back faster (higher) or slower (lower).
// When the reader drifts too near or far from the writer, it jumps to a spot where the
// wave looks the same, and crossfades so that the jump is not heard.
const SIZE=16384, MASK=SIZE-1, FADE=512, NEAR=300, FAR=2400, JUMP_MIN=400, JUMP_MAX=1800, LOOK=768

class PitchShifter extends AudioWorkletProcessor{
  constructor(){
    super()
    this.ring=[new Float32Array(SIZE),new Float32Array(SIZE)]
    this.mono=new Float32Array(SIZE)
    this.w=SIZE // samples written so far
    this.delay=1200
    this.old=0
    this.fade=0
    this.ratio=1
    this.port.onmessage=e=>{this.ratio=2**(e.data/12)}
  }
  read(ring,delay){
    const pos=this.w-1-delay, i=Math.floor(pos), f=pos-i
    const a=ring[(i-1)&MASK], b=ring[i&MASK], c=ring[(i+1)&MASK], d=ring[(i+2)&MASK]
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))
  }
  match(from,to,step){
    let sum=0, power=1e-9
    for(let k=0;k<LOOK;k+=step){
      const x=this.mono[(from-k)&MASK], y=this.mono[(to-k)&MASK]
      sum+=x*y;power+=y*y
    }
    return sum/Math.sqrt(power)
  }
  jump(sign){
    const from=Math.floor(this.w-1-this.delay)
    let best=JUMP_MIN, top=-Infinity
    const test=(j,step)=>{const m=this.match(from,from-sign*j,step);if(m>top){top=m;best=j}}
    for(let j=JUMP_MIN;j<=JUMP_MAX;j+=4)test(j,4)
    const near=best
    top=-Infinity
    for(let j=Math.max(JUMP_MIN,near-4);j<=near+4;j++)test(j,1)
    this.old=this.delay
    this.delay+=sign*best
    this.fade=FADE
  }
  process(inputs,outputs){
    const input=inputs[0], out=outputs[0], [L,R]=this.ring
    for(let i=0;i<out[0].length;i++){
      const l=input[0]?.[i]??0, r=input[1]?.[i]??l, at=this.w&MASK
      L[at]=l;R[at]=r;this.mono[at]=l+r
      this.w++
      if(!this.fade){
        if(this.ratio>1&&this.delay<NEAR)this.jump(1)
        else if(this.ratio<1&&this.delay>FAR)this.jump(-1)
      }
      const mix=this.fade/FADE
      for(let c=0;c<out.length;c++){
        const ring=this.ring[c]??R
        let v=this.read(ring,this.delay)
        if(mix)v=v*(1-mix)+this.read(ring,this.old)*mix
        out[c][i]=v
      }
      this.delay+=1-this.ratio
      if(this.fade){this.old+=1-this.ratio;this.fade--}
    }
    return true
  }
}
registerProcessor('pitch-shifter',PitchShifter)
