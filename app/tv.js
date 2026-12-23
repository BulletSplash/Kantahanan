// Android TV only: use Kantahanan with the arrow keys, OK and Back of a TV remote.
{
  const box=document.documentElement.classList
  let lastKey=0
  box.add('tv')
  const big=()=>box.contains('big')
  const setBig=on=>{box.toggle('big',on);if(!on)focusOn(el('play'))}
  // Back closes one thing at a time: the typing, the suggestions, then the big words.
  globalThis.leaveTyping=()=>{if(!typing)return false;stopTyping();return true}
  globalThis.leaveStage=()=>{
    if(!el('suggest').hidden){el('search').focus();el('search').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true}
    if(!big())return false
    setBig(false)
    return true
  }
  // When a song starts, show only the words, unless someone is busy choosing the next song.
  globalThis.showStage=()=>{
    if([el('play'),el('skip')].includes(document.activeElement)||Date.now()-lastKey>20000)setBig(true)
  }
  el('songs').before(el('pager')) // above the long list, so that the remote reaches it quickly
  showSongs() // now with the button at the end of the list
  el('full').onclick=()=>setBig(true)
  el('stage').onclick=null

  const area=()=>document.querySelector('dialog[open]')||document
  const canFocus=()=>[...area().querySelectorAll('button,input,select,summary,a[href]')].filter(e=>!e.disabled&&e.getClientRects().length&&(e.matches('summary')||!e.closest('details:not([open])')))
  function focusOn(node){node.focus({preventScroll:true});node.scrollIntoView({block:'center',behavior:'smooth'})}

  // ---------- Text boxes ----------
  // Moving to a text box only marks it. OK starts the typing; until then the box is read-only, so no keyboard opens.
  const isText=node=>node.matches('input:is([type=text],[type=search],:not([type]))')
  const texts=[...document.querySelectorAll('input')].filter(isText)
  let typing=null, low=0 // the box being typed in, and the height of the page above the keyboard
  let dialled=false // the song number was typed with the number keys
  function startTyping(node){
    node.blur() // the keyboard opens when a box that can be typed in gets the focus
    node.readOnly=false
    focusOn(node)
    typing=node;low=innerHeight;dialled=false
    node.setSelectionRange(node.value.length,node.value.length)
  }
  function stopTyping(){if(typing)typing.readOnly=true;typing=null}
  for(const node of texts){
    node.readOnly=true
    node.addEventListener('blur',()=>{if(node===typing)stopTyping()})
    node.addEventListener('click',()=>{if(node!==typing)startTyping(node)}) // a mouse or a finger
  }
  el('search').placeholder='Press OK to search'
  // The page grows again when the keyboard closes.
  addEventListener('resize',()=>{if(innerHeight>low+80)stopTyping();low=Math.min(low,innerHeight)})

  // ---------- Moving ----------
  // The page has parts (header, song, queue, library). Up and down go to the next row of the same part, then to the
  // part above or below. Left and right stay on the row, then go to the part beside it.
  const partOf=node=>node.closest('dialog')||!el('suggest').hidden&&node.closest('.find')||node.closest('header,section,aside,footer')||document.body
  const gap=(from,to,start,end)=>Math.max(0,start-to,from-end)
  let column={} // up and down keep to the column where they started
  function move(x,y){
    const now=document.activeElement, all=canFocus()
    if(!all.includes(now))return focusOn(all.includes(el('play'))?el('play'):all[0])
    const a=now.getBoundingClientRect(), part=partOf(now), p=part.getBoundingClientRect()
    const goal=y&&column.node===now?column.x:(a.left+a.right)/2
    const ahead=(b,a)=>x?(x>0?b.left-a.right:a.left-b.right):y>0?b.top-a.bottom:a.top-b.bottom
    const spots=all.filter(node=>node!==now).map(node=>({node,part:partOf(node),b:node.getBoundingClientRect()}))
    const least=(list,cost)=>list.reduce((best,s)=>!best||cost(s)<cost(best)?s:best,null)
    const across=s=>gap(goal,goal,s.b.left,s.b.right)+Math.abs(s.b.left+s.b.right-2*goal)/1000
    const height=s=>gap(a.top,a.bottom,s.b.top,s.b.bottom)
    // The best control of the nearest row.
    const nextRow=(list,from)=>{
      const first=least(list,s=>ahead(s.b,from))
      return first&&least(list.filter(s=>y>0?s.b.top<first.b.bottom:s.b.bottom>first.b.top),across)
    }
    const mine=spots.filter(s=>s.part===part&&ahead(s.b,a)>=-4)
    const others=spots.filter(s=>s.part!==part&&ahead(s.part.getBoundingClientRect(),p)>=-4)
    let best
    if(x){
      best=least(mine.filter(s=>!height(s)),s=>ahead(s.b,a)+Math.abs(s.b.top+s.b.bottom-a.top-a.bottom)/50)
      // Not onto a slider: the next press would change it.
      ||least(others.filter(s=>{const o=s.part.getBoundingClientRect();return o.top<p.bottom&&o.bottom>p.top&&!s.node.matches('[type=range]')}),
        s=>height(s)*100+ahead(s.b,a))
    }else{
      const straight=others.filter(s=>{const o=s.part.getBoundingClientRect();return goal>=o.left&&goal<=o.right})
      best=nextRow(mine,a)||nextRow(straight.length?straight:others,p)
    }
    if(best){
      focusOn(best.node)
      column=y?{node:best.node,x:goal}:{}
    }else if(y)scrollBy({top:200*y,behavior:'smooth'})
  }
  function seekBy(seconds){
    el('seek').value=Math.max(0,Math.min(media.duration||0,media.currentTime+seconds))
    el('seek').oninput({target:el('seek')})
  }
  const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
  // Returns true when the key has been used.
  function press(key,node,held){
    if(key==='MediaPlayPause'||key==='MediaPlay'||key==='MediaPause')el('play').onclick()
    else if(key==='MediaTrackNext'){el('skip').focus({preventScroll:true});advance()}
    else if(big()&&!document.querySelector('dialog[open]')&&!/^\d$/.test(key)){
      if(key==='Enter'||key===' ')el('play').onclick()
      else if(key==='ArrowLeft')seekBy(-10)
      else if(key==='ArrowRight')seekBy(10)
      else if(key==='ArrowDown')setBig(false)
      else return false
    }
    else if(/^\d$/.test(key)&&!typing&&area()===document){
      // Number keys on the TV remote type a song number, like on a karaoke machine.
      if(big())setBig(false)
      focusOn(el('number'))
      el('number').value=(dialled?el('number').value:'')+key
      dialled=true
      el('number').oninput()
    }
    else if(key==='Enter'&&isText(node)){
      if(held)return true
      if(node===typing){stopTyping();return false} // the page then uses what was typed
      if(node===el('number')&&dialled){dialled=false;el('numberForm').requestSubmit()}
      else startTyping(node)
    }
    else if(key==='Enter'&&node.matches('select'))try{node.showPicker()}catch{return false}
    else if(arrows[key]){
      const [x,y]=arrows[key]
      if(x&&node.matches('[type=range]')){
        if(node===el('seek'))seekBy(10*x)
        else{node.value=Number(node.value)+10*x;node.oninput()}
      }
      // While typing, left and right move the cursor until it reaches the end.
      else if(x&&node===typing&&node.selectionStart!==(x<0?0:node.value.length))return false
      else move(x,y)
    }
    else return false
    return true
  }
  addEventListener('keydown',e=>{
    lastKey=Date.now()
    if(press(e.key,document.activeElement||document.body,e.repeat)){e.preventDefault();e.stopPropagation()}
  },true)
  // After a song number is accepted, go to Next. This also closes the on-screen keyboard.
  el('numberForm').addEventListener('submit',()=>{if(!el('number').value)focusOn(el('skip'))})
  focusOn(el('play'))
}
