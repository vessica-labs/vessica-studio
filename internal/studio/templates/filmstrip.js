  // ---- filmstrip: slide thumbnails while editing (click to jump, drag to reorder) ----
  const filmList=document.getElementById('filmList');
  const filmResize=new ResizeObserver(()=>filmList.style.setProperty('--film-preview-scale',Math.max(0,(filmList.clientWidth-2-2*parseFloat(getComputedStyle(filmList).paddingLeft))/1280)));
  filmResize.observe(filmList);
  // Each thumbnail renders in its own shadow root (with the page's stylesheets cloned in)
  // so slide ids and scripts never collide with the live slide in the document.
  let filmStyles=null;
  function filmStyleNodes(){
    if(!filmStyles){filmStyles=document.createDocumentFragment();document.querySelectorAll('head style,head link[rel="stylesheet"]').forEach(n=>filmStyles.appendChild(n.cloneNode(true)));}
    return filmStyles.cloneNode(true);
  }
  function miniClone(s){
    const host=document.createElement('div');host.className='fmini';
    const root=host.attachShadow({mode:'open'});
    root.appendChild(filmStyleNodes());
    const c=s.cloneNode(true);c.classList.add('active','mini');
    if(window.__vhydrateAssets)window.__vhydrateAssets(c,'low');
    c.removeAttribute('data-vstd');c.querySelectorAll('[contenteditable]').forEach(el=>el.removeAttribute('contenteditable'));
    c.querySelectorAll('video').forEach(v=>{v.removeAttribute('autoplay');v.muted=true;});
    // keep the slide's own inline style (themes put backgrounds there), then pin the thumbnail geometry
    c.style.cssText=(c.getAttribute('style')||'')+';display:block;width:1280px;height:720px;position:absolute;top:0;left:0;transform:scale(var(--film-preview-scale, .136));transform-origin:top left;pointer-events:none';
    root.appendChild(c);
    return host;
  }
  let filmMoveVersion=0;
  async function moveFilmSlide(id,targetId,before){
    const oldOrder=slides.slice();
    const moved=slides.find(s=>s.dataset.vstd===id);
    const target=slides.find(s=>s.dataset.vstd===targetId);
    if(!moved||!target||moved===target)return;
    const next=slides.filter(s=>s!==moved);
    next.splice(next.indexOf(target)+(before?0:1),0,moved);
    if(next.every((s,i)=>s===slides[i]))return;
    const index=next.indexOf(moved);
    const apply=order=>{
      const active=slides[cur];
      slides.splice(0,slides.length,...order);
      const thumbnails=new Map([...filmList.querySelectorAll('.fthumb')].map(t=>[t.dataset.vstd,t]));
      const unused=filmList.querySelector('.funused');
      const following=order.slice(order.indexOf(moved)+1).find(s=>!s.hasAttribute('data-parked'));
      filmList.insertBefore(thumbnails.get(id),following?thumbnails.get(following.dataset.vstd):unused);
      const numbers=new Map(visIdx().map((index,position)=>[index,position+1]));
      slides.forEach((s,i)=>{
        const thumb=thumbnails.get(s.dataset.vstd);
        if(!thumb)return;
        thumb.dataset.i=i;
        if(s.hasAttribute('data-parked'))return;
        const number=numbers.get(i);
        thumb.querySelector('.fn').textContent=number;
        thumb.setAttribute('aria-label','Slide '+number);
        const pill=thumb.querySelector('.fmini')?.shadowRoot?.querySelector('.pgpill');
        if(pill)pill.textContent=number;
      });
      cur=slides.indexOf(active);
      renumberPills();
    };
    const version=++filmMoveVersion;
    apply(next);
    show(index);
    buildAgenda();
    try{
      await moveSeq([id],next[index-1]?.dataset.vstd||'');
      toast('Slide moved');
    }catch(error){
      if(version===filmMoveVersion){
        apply(oldOrder);
        show(cur);
        buildAgenda();
      }
      toast('Move failed: '+error.message);
    }finally{
      await refreshPresentation(true);
    }
  }
  function filmThumb(s,i){
    const t=document.createElement('div');t.className='fthumb';t.dataset.i=i;t.dataset.vstd=s.dataset.vstd||'';t.tabIndex=0;
    const parked=s.hasAttribute('data-parked'),title=s.querySelector('.s-title,h1,h2')?.textContent.trim()||s.dataset.sec||'Slide '+(i+1);
    t.setAttribute('role','button');t.setAttribute('aria-label',parked?'Unused slide: '+title:'Slide '+dispNum(i));
    if(s.hasAttribute('data-hidden'))t.classList.add('hiddenSlide');
    if(parked)t.classList.add('parkedSlide');
    t.appendChild(miniClone(s));
    const n=document.createElement('span');n.className='fn';n.textContent=parked?'Unused':dispNum(i);t.appendChild(n);
    t.addEventListener('click',()=>show(Number(t.dataset.i)));
    t.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show(Number(t.dataset.i));}});
    if(canEditDeck()&&s.dataset.vstd){
      t.draggable=true;
      t.addEventListener('dragstart',e=>{dragSrc=s.dataset.vstd;ovSel.clear();t.classList.add('dragging');try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragSrc);}catch(_){}});
      t.addEventListener('dragend',()=>{t.classList.remove('dragging');filmList.querySelectorAll('.dropbefore,.dropafter').forEach(x=>x.classList.remove('dropbefore','dropafter'));});
      t.addEventListener('dragover',e=>{e.preventDefault();try{e.dataTransfer.dropEffect='move';}catch(_){}const r=t.getBoundingClientRect();const before=e.clientY<r.top+r.height/2;t.classList.toggle('dropbefore',before);t.classList.toggle('dropafter',!before);});
      t.addEventListener('dragleave',()=>t.classList.remove('dropbefore','dropafter'));
      t.addEventListener('drop',e=>{
        e.preventDefault();t.classList.remove('dropbefore','dropafter');
        if(!dragSrc||dragSrc===s.dataset.vstd)return;
        if(s.hasAttribute('data-parked')){dropSel({type:'park'},{stay:true,index:cur});return;}
        const r=t.getBoundingClientRect(),before=e.clientY<r.top+r.height/2;
        if(slides.find(x=>x.dataset.vstd===dragSrc)?.hasAttribute('data-parked')){
          const rest=slides.filter(x=>!x.hasAttribute('data-parked'));
          const after=rest[rest.indexOf(s)-(before?1:0)];
          dropSel(after?{type:'after',id:after.dataset.vstd}:{type:'front'},{stay:true,index:after?slides.filter(x=>x.dataset.vstd!==dragSrc).indexOf(after)+1:0});
          return;
        }
        const id=dragSrc;dragSrc=null;
        void moveFilmSlide(id,s.dataset.vstd,before);
      });
    }
    return t;
  }
  function buildFilm(){
    if(!editMode||!filmList)return;
    filmList.innerHTML='';
    slides.forEach((s,i)=>{if(!s.hasAttribute('data-parked'))filmList.appendChild(filmThumb(s,i));});
    if(slides.some(s=>s.hasAttribute('data-parked'))){
      const h=document.createElement('div');h.className='funused';h.textContent='Unused';filmList.appendChild(h);
      slides.forEach((s,i)=>{if(s.hasAttribute('data-parked'))filmList.appendChild(filmThumb(s,i));});
    }
    filmSetCur();
  }
  function refreshThumb(i){
    if(!editMode||!filmList)return;
    const t=filmList.querySelector('.fthumb[data-i="'+i+'"]');if(!t||!slides[i])return;
    const old=t.querySelector('.fmini');if(old)old.replaceWith(miniClone(slides[i]));
    t.classList.toggle('hiddenSlide',slides[i].hasAttribute('data-hidden'));
  }
  function filmSetCur(){
    if(!filmList)return;
    let curT=null;
    filmList.querySelectorAll('.fthumb').forEach(t=>{const on=parseInt(t.dataset.i)===cur;t.classList.toggle('cur',on);if(on)curT=t;});
    if(curT&&editMode)curT.scrollIntoView({block:'nearest'});
  }
  function toggleFilm(){
    const off=document.body.classList.toggle('nofilm');
    const b=document.getElementById('filmToggle');
    if(b){b.dataset.tip=off?'Show slide panel':'Hide slide panel';b.setAttribute('aria-label',b.dataset.tip);}
    try{localStorage.setItem('vstd_nofilm',off?'1':'');}catch(_){}
    fit();
  }
  try{if(localStorage.getItem('vstd_nofilm')==='1')toggleFilm();}catch(_){}
