(()=>{
  const cfg=window.WHISKY_CONFIG||{};
  const configured=cfg.supabaseUrl && !cfg.supabaseUrl.includes('YOUR_') && cfg.supabaseKey && !cfg.supabaseKey.includes('YOUR_');
  const $=id=>document.getElementById(id);
  let sb=null, whiskies=[], currentUser=null;
  let viewMode='list', orderMode=false, orderDirty=false, sortableInstances=[], editReturnState=null, viewBeforeOrder=null;
  try{const saved=localStorage.getItem('whiskyViewModeV8');if(['list','grid','plain'].includes(saved))viewMode=saved}catch{}
  const els={
    search:$('search'), country:$('countryFilter'), region:$('regionFilter'), distillery:$('distilleryFilter'), status:$('statusFilter'), sort:$('sortFilter'),
    collection:$('collection'), visible:$('visibleCount'), total:$('totalCount'), dcount:$('distilleryCount'), opened:$('openedCount'), notice:$('notice'),
    adminBtn:$('adminBtn'), addBtn:$('addBtn'), loginDialog:$('loginDialog'), loginForm:$('loginForm'), loginError:$('loginError'),
    editDialog:$('editDialog'), whiskyForm:$('whiskyForm'), formError:$('formError'), saveBtn:$('saveBtn'), deleteBtn:$('deleteBtn'), formTitle:$('formTitle'),
    imageFile:$('imageFile'), imageUrl:$('imageUrl'), imagePreview:$('imagePreview'), imagePreviewWrap:$('imagePreviewWrap'), detailDialog:$('detailDialog'), detailContent:$('detailContent'),
    gridViewBtn:$('gridViewBtn'), listViewBtn:$('listViewBtn'), plainViewBtn:$('plainViewBtn'), orderBtn:$('orderBtn')
  };
  const esc=(v='')=>String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const norm=v=>(v??'').toString().trim();
  const statusLabel=v=>({unopened:'미개봉',opened:'개봉',empty:'소진'})[v]||norm(v);
  const showNotice=msg=>{els.notice.textContent=msg;els.notice.classList.remove('hidden')}; const hideNotice=()=>els.notice.classList.add('hidden');

  function initQr(){
    const target=location.protocol.startsWith('http')?`${location.origin}${location.pathname}`:'';
    if(target&&window.QRCode){$('qrCode').innerHTML='';new QRCode($('qrCode'),{text:target,width:116,height:116,correctLevel:QRCode.CorrectLevel.M});$('qrHint').textContent='이 페이지 주소'}
  }
  function uniqueSorted(field){return [...new Set(whiskies.map(x=>norm(x[field])).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'))}
  function fillSelect(el,values,label){const old=el.value;el.innerHTML=`<option value="all">${label}</option>`+values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');if(values.includes(old))el.value=old}
  function fillFilters(){fillSelect(els.country,uniqueSorted('country'),'전체 국가');fillSelect(els.region,uniqueSorted('region'),'전체 지역');fillSelect(els.distillery,uniqueSorted('distillery'),'전체 증류소')}

  function filtered(){
    const q=els.search.value.trim().toLowerCase();
    let rows=whiskies.filter(w=>{
      const blob=[w.country,w.category,w.region,w.distillery,w.name,w.edition,w.age,w.abv,w.release_year,w.note].join(' ').toLowerCase();
      return (!q||blob.includes(q))&&(els.country.value==='all'||w.country===els.country.value)&&(els.region.value==='all'||w.region===els.region.value)&&(els.distillery.value==='all'||w.distillery===els.distillery.value)&&(els.status.value==='all'||w.status===els.status.value)
    });
    const n=v=>Number(v)||0;
    rows=[...rows].sort((a,b)=>{
      if(els.sort.value==='age_desc')return n(b.age)-n(a.age)||norm(a.name).localeCompare(norm(b.name),'ko');
      if(els.sort.value==='abv_desc')return n(b.abv)-n(a.abv)||norm(a.name).localeCompare(norm(b.name),'ko');
      if(els.sort.value==='year_desc')return n(b.release_year)-n(a.release_year)||norm(a.name).localeCompare(norm(b.name),'ko');
      if(els.sort.value==='custom'){const sa=Number(a.sort_order),sb=Number(b.sort_order);const va=Number.isFinite(sa)&&sa>0?sa:Number.MAX_SAFE_INTEGER;const vb=Number.isFinite(sb)&&sb>0?sb:Number.MAX_SAFE_INTEGER;return va-vb||n(a.id)-n(b.id);}
      return norm(a.name).localeCompare(norm(b.name),'ko');
    }); return rows;
  }
  const distilleryKoMap={
    'Macallan':'맥켈란','Balvenie':'발베니','Clynelish':'클라이넬리쉬','Douglas Laing':'더글라스 랭','Dufftown':'싱글톤 더프타운',
    'Fettercairn':'패터캐른','Glendronach':'글렌드로낙','Isle of Jura':'주라','Kavalan':'카발란','Matsui Shuzo':'마쓰이 주조',
    'Roseisle':'로즈아일','Shindo Distillery':'신도','Springbank':'스프링뱅크','Undisclosed Islay Distillery':'비공개 아일라 증류소'
  };
  const koreanDistillery=v=>distilleryKoMap[norm(v)]||norm(v);
  function displayImageUrl(url){
    const original=norm(url);
    if(!original||original.startsWith('blob:')||original.startsWith('data:'))return original;
    if(original.includes('wsrv.nl/?url='))return original;
    return `https://wsrv.nl/?url=${encodeURIComponent(original)}&w=900&h=1100&fit=contain&cbg=white&trim=10&q=90`;
  }
  function imageHtml(w){
    if(!w.image_url)return `<div class="image-fallback">BOTTLE IMAGE<br>NOT REGISTERED</div>`;
    const original=String(w.image_url);
    const display=displayImageUrl(original);
    return `<img src="${esc(display)}" data-original="${esc(original)}" data-fallback="0" alt="${esc(w.name||koreanDistillery(w.distillery))}" loading="lazy" onerror="if(this.dataset.fallback==='0'){this.dataset.fallback='1';this.src=this.dataset.original}else{this.parentElement.innerHTML='<div class=&quot;image-fallback review&quot;>IMAGE ERROR<br><small>파일 확인 필요</small></div>'}">`;
  }
  function card(w){
    const age=w.age?`<div class="age-line"><strong>${esc(w.age)}</strong><span>YEAR OLD</span></div>`:`<div class="age-line nas-age"><strong>NAS</strong><span>NO AGE STATEMENT</span></div>`;
    const location=[w.country,w.region].filter(Boolean).join(' · ');
    const facts=[];
    if(location) facts.push(`<div class="card-fact full"><small>ORIGIN</small><strong>${esc(location)}</strong></div>`);
    if(w.category) facts.push(`<div class="card-fact"><small>CATEGORY</small><strong>${esc(w.category)}</strong></div>`);
    if(w.bottling_series) facts.push(`<div class="card-fact"><small>SERIES</small><strong>${esc(w.bottling_series)}</strong></div>`);
    if(w.bottler) facts.push(`<div class="card-fact"><small>BOTTLER</small><strong>${esc(w.bottler)}</strong></div>`);
    if(w.bottled_year) facts.push(`<div class="card-fact"><small>BOTTLED</small><strong>${esc(w.bottled_year)}</strong></div>`);
    if(w.size_ml) facts.push(`<div class="card-fact"><small>SIZE</small><strong>${esc(w.size_ml)} ml</strong></div>`);
    if(w.whiskybase_rating!=null) facts.push(`<div class="card-fact"><small>WB SCORE</small><strong>${esc(Number(w.whiskybase_rating).toFixed(1))} / 100${w.whiskybase_ratings_count?` · ${esc(w.whiskybase_ratings_count)}`:''}</strong></div>`);
    if(w.whiskybase_id) facts.push(`<div class="card-fact"><small>WHISKYBASE</small><strong>${esc(w.whiskybase_id)}</strong></div>`);
    const cask=w.cask_type?`<div class="cask-box"><small>CASK / MATURATION</small><strong>${esc(w.cask_type)}</strong></div>`:'';
    const traits=[w.non_chill_filtered===true?'Non-chill filtered':'',w.cask_strength===true?'Cask strength':'',w.uncolored===true?'Uncolored':''].filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join('');
    const dragHandle=orderMode?`<button class="card-drag-handle" type="button" title="드래그하여 순서 변경" aria-label="드래그하여 순서 변경">⋮⋮</button>`:'';
    return `<article class="whisky-card ${currentUser?'admin-card':''} ${orderMode?'is-sortable':''}" data-id="${w.id}">${dragHandle}<span class="status-badge">${esc(statusLabel(w.status||'unopened'))}</span><div class="image-stage">${imageHtml(w)}</div><div class="card-body"><p class="distillery-name">${esc(w.distillery||'Unknown')}</p>${age}<p class="product-name">${esc(w.name||'')}</p><p class="edition">${esc(w.edition||'')}</p><div class="meta-line"><span>${w.abv!=null&&w.abv!==''?`${esc(w.abv)}% Vol.`:''}</span><span>${esc(w.release_year||'')}</span></div>${facts.length?`<div class="card-facts">${facts.join('')}</div>`:''}${cask}${traits?`<div class="card-traits">${traits}</div>`:''}</div></article>`
  }
  function listRow(w){
    const age=w.age?`${esc(w.age)}년`:'NAS';
    const origin=[w.country,w.region].filter(Boolean).join(' · ')||'-';
    const wb=w.whiskybase_rating!=null?`${esc(Number(w.whiskybase_rating).toFixed(1))}`:'-';
    const sub=[w.edition,w.cask_type].filter(Boolean).join(' · ');
    const dragHandle=orderMode?`<button class="card-drag-handle list-drag-handle" type="button" title="드래그하여 순서 변경" aria-label="드래그하여 순서 변경">⋮⋮</button>`:'';
    return `<article class="whisky-card whisky-list-row ${currentUser?'admin-card':''} ${orderMode?'is-sortable':''}" data-id="${w.id}">${dragHandle}<div class="list-thumb">${imageHtml(w)}</div><div class="list-main"><p class="list-distillery">${esc(w.distillery||'Unknown')}</p><h3>${esc(w.name||'')}</h3>${sub?`<p class="list-sub">${esc(sub)}</p>`:''}</div><div class="list-cell age-cell"><small>AGE</small><strong>${age}</strong></div><div class="list-cell"><small>ABV</small><strong>${w.abv!=null&&w.abv!==''?`${esc(w.abv)}%`:'-'}</strong></div><div class="list-cell origin-cell"><small>ORIGIN</small><strong>${esc(origin)}</strong></div><div class="list-cell wb-cell"><small>WB</small><strong>${wb}</strong></div></article>`
  }
  function plainRow(w,index){
    const edition=norm(w.edition);
    return `<article class="whisky-plain-row ${currentUser?'admin-plain-row':''}" data-id="${w.id}"><span class="plain-no">${String(index+1).padStart(2,'0')}</span><div class="plain-name"><strong>${esc(w.name||w.distillery||'Whisky')}</strong>${edition?`<small>${esc(edition)}</small>`:''}</div><span class="plain-abv">${w.abv!=null&&w.abv!==''?`${esc(w.abv)}%`:'-'}</span></article>`
  }
  function syncViewButtons(){
    const isList=viewMode==='list', isGrid=viewMode==='grid', isPlain=viewMode==='plain';
    els.collection.classList.toggle('list-view',isList);
    els.collection.classList.toggle('plain-view',isPlain);
    els.gridViewBtn?.classList.toggle('active',isGrid);
    els.listViewBtn?.classList.toggle('active',isList);
    els.plainViewBtn?.classList.toggle('active',isPlain);
    els.gridViewBtn?.setAttribute('aria-pressed',String(isGrid));
    els.listViewBtn?.setAttribute('aria-pressed',String(isList));
    els.plainViewBtn?.setAttribute('aria-pressed',String(isPlain));
  }
  function setViewMode(mode){
    viewMode=['list','grid','plain'].includes(mode)?mode:'list';
    try{localStorage.setItem('whiskyViewModeV8',viewMode)}catch{}
    render();
  }
  function blendedGroupLabel(category){
    const c=norm(category).toLowerCase();
    if(c.includes('blended malt')||c.includes('블렌디드 몰트')) return '블렌디드 몰트';
    if(c.includes('blended whisky')||c.includes('blended whiskey')||c.includes('블렌디드 위스키')) return '블렌디드 위스키';
    return '';
  }
  function groupInfo(w){
    const blended=blendedGroupLabel(w.category);
    if(blended) return {key:`category:${blended}`,label:blended,sub:''};
    const label=norm(w.distillery)||'기타';
    return {key:`distillery:${label}`,label,sub:[w.country,w.region].filter(Boolean).join(' · ')};
  }
  function captureEditReturn(id){
    const el=[...els.collection.querySelectorAll('[data-id]')].find(x=>String(x.dataset.id)===String(id));
    editReturnState={id:String(id),scrollY:window.scrollY,top:el?el.getBoundingClientRect().top:null};
  }
  function restoreEditReturn(){
    if(!editReturnState)return;
    const state=editReturnState; editReturnState=null;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const el=[...els.collection.querySelectorAll('[data-id]')].find(x=>String(x.dataset.id)===state.id);
      if(el&&state.top!=null){window.scrollBy(0,el.getBoundingClientRect().top-state.top)}
      else window.scrollTo({top:state.scrollY,left:0,behavior:'auto'});
    }));
  }
  function restoreScrollY(y){requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo({top:y,left:0,behavior:'auto'})))}
  function destroySortables(){sortableInstances.forEach(x=>{try{x.destroy()}catch{}});sortableInstances=[]}
  function currentDomOrder(){
    return [...els.collection.querySelectorAll('.whisky-group')].flatMap(section=>[...section.querySelectorAll('.whisky-card')].map(card=>Number(card.dataset.id))).filter(Number.isFinite)
  }
  function initOrderSortables(){
    destroySortables();
    if(!orderMode||!currentUser||!window.Sortable)return;
    const markDirty=()=>{orderDirty=true;els.orderBtn.textContent='순서 저장';els.notice.textContent='순서를 변경했습니다. 「순서 저장」을 누르면 Supabase에 반영됩니다.';els.notice.classList.remove('hidden')};
    sortableInstances.push(new Sortable(els.collection,{animation:180,draggable:'.whisky-group',handle:'.group-drag-handle',ghostClass:'drag-ghost',chosenClass:'drag-chosen',dragClass:'drag-active',onEnd:markDirty}));
    els.collection.querySelectorAll('.card-grid,.list-grid').forEach(grid=>sortableInstances.push(new Sortable(grid,{animation:170,draggable:'.whisky-card',handle:'.card-drag-handle',ghostClass:'drag-ghost',chosenClass:'drag-chosen',dragClass:'drag-active',onEnd:markDirty})));
  }
  async function saveOrder(){
    if(!currentUser)return;
    const ids=currentDomOrder();
    if(!ids.length)return;
    const y=window.scrollY;
    els.orderBtn.disabled=true;els.orderBtn.textContent='저장 중...';
    try{
      const {error}=await sb.rpc('set_whisky_sort_order',{order_ids:ids});
      if(error)throw error;
      orderDirty=false;orderMode=false;destroySortables();els.sort.value='custom';
      if(viewBeforeOrder){viewMode=viewBeforeOrder;viewBeforeOrder=null}
      hideNotice();syncAdminButtons();await loadWhiskies();restoreScrollY(y);
    }catch(err){showNotice(`순서 저장 오류: ${err.message||String(err)}`);els.orderBtn.textContent='순서 저장'}
    finally{els.orderBtn.disabled=false}
  }
  function syncAdminButtons(){
    els.addBtn.classList.toggle('hidden',!currentUser||orderMode);
    els.orderBtn.classList.toggle('hidden',!currentUser);
    if(els.orderBtn)els.orderBtn.textContent=orderMode?(orderDirty?'순서 저장':'편집 완료'):'순서 편집';
    [els.search,els.country,els.region,els.distillery,els.status,els.sort,$('resetBtn'),els.gridViewBtn,els.listViewBtn,els.plainViewBtn].forEach(el=>{if(el)el.disabled=orderMode});
  }
  function enterOrderMode(){
    if(!currentUser)return;
    if(!window.Sortable){showNotice('드래그 정렬 모듈을 불러오지 못했습니다. 인터넷 연결 후 다시 시도해주세요.');return}
    viewBeforeOrder=viewMode;
    if(viewMode==='plain')viewMode='list';
    orderMode=true;orderDirty=false;
    els.search.value='';els.country.value=els.region.value=els.distillery.value=els.status.value='all';els.sort.value='custom';
    syncAdminButtons();showNotice('순서 편집 모드: 지금 저장된 사용자 지정 순서를 그대로 보여줍니다. 증류소 제목의 ≡ 손잡이로 그룹 순서를, 각 위스키의 ⋮⋮ 손잡이로 그룹 안 순서를 드래그하세요.');render();
  }
  async function toggleOrderMode(){
    if(!orderMode){enterOrderMode();return}
    if(orderDirty){await saveOrder();return}
    orderMode=false;destroySortables();hideNotice();if(viewBeforeOrder){viewMode=viewBeforeOrder;viewBeforeOrder=null}syncAdminButtons();render();
  }

  function bindItemClicks(){
    els.collection.querySelectorAll('[data-id]').forEach(el=>el.addEventListener('click',e=>{
      if(orderMode){e.preventDefault();return}
      currentUser?openEdit(el.dataset.id):openDetail(el.dataset.id)
    }));
  }
  function render(){
    syncViewButtons();
    const rows=filtered(); els.visible.textContent=rows.length;els.total.textContent=whiskies.length;els.dcount.textContent=new Set(whiskies.map(x=>x.distillery).filter(Boolean)).size;els.opened.textContent=whiskies.filter(x=>x.status==='opened').length;
    if(!rows.length){els.collection.innerHTML='<div class="empty">표시할 위스키가 없습니다.</div>';return}
    els.collection.classList.toggle('order-mode',orderMode);
    if(viewMode==='plain'&&!orderMode){
      els.collection.innerHTML=`<section class="plain-sheet"><div class="plain-sheet-head"><span>WHISKY LIST</span><small>${rows.length} bottles</small></div><div class="plain-list">${rows.map((w,i)=>plainRow(w,i)).join('')}</div></section>`;
      bindItemClicks();
      return;
    }
    const groups=new Map();
    rows.forEach(w=>{
      const info=groupInfo(w);
      if(!groups.has(info.key))groups.set(info.key,{key:info.key,label:info.label,sub:info.sub,items:[]});
      groups.get(info.key).items.push(w)
    });
    const orderedGroups=[...groups.values()].sort((a,b)=>{
      if(els.sort.value==='custom'){
        const valid=x=>{const v=Number(x.sort_order);return Number.isFinite(v)&&v>0?v:Number.MAX_SAFE_INTEGER};
        const amin=Math.min(...a.items.map(valid));
        const bmin=Math.min(...b.items.map(valid));
        return amin-bmin||a.label.localeCompare(b.label,'ko');
      }
      return a.label.localeCompare(b.label,'ko');
    });
    els.collection.innerHTML=orderedGroups.map(group=>{const list=viewMode==='list';const gh=orderMode?`<button class="group-drag-handle" type="button" title="증류소 그룹 순서 변경" aria-label="증류소 그룹 순서 변경">≡</button>`:'';return `<section class="whisky-group" data-group="${esc(group.key)}"><div class="group-head"><div><h2>${esc(group.label)}</h2><p>${esc(group.sub)}${group.sub?' · ':''}${group.items.length} bottles</p></div>${gh}</div><div class="${list?'list-grid':'card-grid'}">${group.items.map(list?listRow:card).join('')}</div></section>`}).join('');
    bindItemClicks();
    initOrderSortables();
  }
  function openDetail(id){
    const w=whiskies.find(x=>String(x.id)===String(id)); if(!w)return;
    const wbLink=w.whiskybase_url?`<a class="wb-link" href="${esc(w.whiskybase_url)}" target="_blank" rel="noopener">Whiskybase ${esc(w.whiskybase_id||'')}</a>`:'';
    const verified=w.data_verified?'<span class="verify verified">DATA VERIFIED</span>':'<span class="verify pending">DATA UNVERIFIED</span>';
    const imgVerified=w.image_verified?'<span class="verify verified">IMAGE VERIFIED</span>':'<span class="verify pending">IMAGE UNVERIFIED</span>';
    const extra=[
      ['WB RATING',w.whiskybase_rating!=null?`${esc(w.whiskybase_rating)} / 100${w.whiskybase_ratings_count!=null?` (${esc(w.whiskybase_ratings_count)})`:''}`:'-'],
      ['BOTTLER',w.bottler||'-'],['BOTTLING SERIES',w.bottling_series||'-'],['VINTAGE',w.vintage_year||'-'],['BOTTLED',w.bottled_year||'-'],
      ['CASK TYPE',w.cask_type||'-'],['CASK NO.',w.cask_number||'-'],['SIZE',w.size_ml?`${w.size_ml} ml`:'-'],['BOTTLE CODE',w.bottle_code||'-'],['BARCODE',w.barcode||'-']
    ].filter(x=>x[1]&&x[1]!=='-').map(([k,v])=>`<div><small>${k}</small><strong>${esc(v)}</strong></div>`).join('');
    const traits=[w.uncolored===true?'Uncolored':'',w.non_chill_filtered===true?'Non-chill filtered':'',w.cask_strength===true?'Cask strength':''].filter(Boolean).map(x=>`<span class="trait">${esc(x)}</span>`).join('');
    els.detailContent.innerHTML=`<div class="detail-layout"><div class="detail-image">${imageHtml(w)}</div><div class="detail-copy"><button type="button" class="icon-btn detail-close" id="detailClose">×</button><p class="eyebrow">${esc([w.country,w.region].filter(Boolean).join(' · ')||'WHISKY')}</p><h2>${esc(w.name||w.distillery||'Whisky')}</h2><p class="detail-edition">${esc(w.edition||'')}</p><div class="verify-row">${verified}${imgVerified}</div><div class="detail-meta"><div><small>DISTILLERY</small><strong>${esc(w.distillery||'-')}</strong></div><div><small>AGE</small><strong>${w.age?`${esc(w.age)} Years`:'NAS'}</strong></div><div><small>ABV</small><strong>${w.abv!=null?`${esc(w.abv)}%`:'-'}</strong></div><div><small>RELEASE</small><strong>${esc(w.release_year||'-')}</strong></div><div><small>STATUS</small><strong>${esc(statusLabel(w.status||'unopened'))}</strong></div><div><small>CATEGORY</small><strong>${esc(w.category||'-')}</strong></div>${extra}</div>${traits?`<div class="trait-row">${traits}</div>`:''}${w.label_info?`<div class="detail-note"><strong>LABEL INFO</strong><br>${esc(w.label_info)}</div>`:''}${currentUser&&w.verification_note?`<div class="detail-note audit"><strong>검증 메모</strong><br>${esc(w.verification_note)}</div>`:''}${w.note?`<div class="detail-note">${esc(w.note)}</div>`:''}${wbLink?`<div class="wb-row">${wbLink}</div>`:''}</div></div>`;
    els.detailDialog.showModal(); $('detailClose').addEventListener('click',()=>els.detailDialog.close())
  }
  async function loadWhiskies(){
    if(!sb)return;els.collection.innerHTML='<div class="empty">불러오는 중...</div>';const {data,error}=await sb.from(cfg.table||'whiskies').select('*');
    if(error){showNotice(`DB 조회 오류: ${error.message}`);whiskies=[]}else{hideNotice();whiskies=(data||[]).map(w=>({...w,distillery:koreanDistillery(w.distillery)}))}fillFilters();render()
  }
  async function refreshSession(){if(!sb)return;const {data:{session}}=await sb.auth.getSession();currentUser=session?.user||null;els.adminBtn.textContent=currentUser?'관리자 로그아웃':'관리자 로그인';if(!currentUser){orderMode=false;orderDirty=false;destroySortables()}syncAdminButtons();render()}
  function resetForm(){els.whiskyForm.reset();$('editId').value='';els.formTitle.textContent='위스키 추가';els.deleteBtn.classList.add('hidden');els.formError.textContent='';showPreview('')}
  function showPreview(url){if(url){els.imagePreview.src=url;els.imagePreviewWrap.classList.add('has-image')}else{els.imagePreview.removeAttribute('src');els.imagePreviewWrap.classList.remove('has-image')}}
  function openAdd(){editReturnState=null;resetForm();els.editDialog.showModal()}
  function openEdit(id){
    const w=whiskies.find(x=>String(x.id)===String(id));if(!w)return;captureEditReturn(id);resetForm();$('editId').value=w.id;els.formTitle.textContent='위스키 수정';els.deleteBtn.classList.remove('hidden');
    $('country').value=w.country||'';$('region').value=w.region||'';$('category').value=w.category||'';$('distillery').value=w.distillery||'';$('name').value=w.name||'';$('edition').value=w.edition||'';$('age').value=w.age??'';$('abv').value=w.abv??'';$('releaseYear').value=w.release_year??'';$('status').value=w.status||'unopened';$('imageUrl').value=w.image_url||'';$('note').value=w.note||'';showPreview(w.image_url);els.editDialog.showModal()
  }
  async function uploadImage(file){
    if(!file)return null; if(file.size>8*1024*1024)throw new Error('사진은 8MB 이하로 올려주세요.');
    const ext=(file.name.split('.').pop()||'jpg').toLowerCase();const base=(file.name.replace(/\.[^/.]+$/,'')||'bottle').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60);const path=`${Date.now()}_${base}.${ext}`;
    const {error}=await sb.storage.from(cfg.bucket||'whisky-images').upload(path,file,{cacheControl:'3600',upsert:false});if(error)throw error;return sb.storage.from(cfg.bucket||'whisky-images').getPublicUrl(path).data.publicUrl
  }
  els.loginForm.addEventListener('submit',async e=>{e.preventDefault();els.loginError.textContent='';const {error}=await sb.auth.signInWithPassword({email:$('loginEmail').value.trim(),password:$('loginPassword').value});if(error){els.loginError.textContent=error.message;return}els.loginDialog.close();await refreshSession()});
  els.adminBtn.addEventListener('click',async()=>{if(!sb)return;if(currentUser){if(orderMode&&orderDirty&&!confirm('저장하지 않은 순서 변경이 있습니다. 로그아웃할까요?'))return;await sb.auth.signOut();await refreshSession()}else els.loginDialog.showModal()});els.addBtn.addEventListener('click',openAdd);els.orderBtn?.addEventListener('click',toggleOrderMode);
  els.whiskyForm.addEventListener('submit',async e=>{
    e.preventDefault();if(!currentUser)return;els.formError.textContent='';els.saveBtn.disabled=true;els.saveBtn.textContent='저장 중...';
    try{let imageUrl=els.imageUrl.value.trim()||null;const file=els.imageFile.files[0];if(file)imageUrl=await uploadImage(file);const payload={country:norm($('country').value)||null,category:norm($('category').value)||null,region:norm($('region').value)||null,distillery:koreanDistillery($('distillery').value),name:norm($('name').value),edition:norm($('edition').value)||null,age:$('age').value?Number($('age').value):null,abv:$('abv').value?Number($('abv').value):null,release_year:$('releaseYear').value?Number($('releaseYear').value):null,image_url:imageUrl,status:$('status').value||'unopened',note:norm($('note').value)||null};const id=$('editId').value;if(!id){const maxOrder=Math.max(0,...whiskies.map(x=>Number(x.sort_order)||0));payload.sort_order=maxOrder+100}const result=id?await sb.from(cfg.table).update(payload).eq('id',id):await sb.from(cfg.table).insert(payload);if(result.error)throw result.error;els.editDialog.close();await loadWhiskies();restoreEditReturn()}catch(err){els.formError.textContent=err.message||String(err)}finally{els.saveBtn.disabled=false;els.saveBtn.textContent='저장'}
  });
  els.deleteBtn.addEventListener('click',async()=>{const id=$('editId').value;if(!id||!currentUser)return;if(!confirm('이 위스키를 목록에서 삭제할까요?'))return;const {error}=await sb.from(cfg.table).delete().eq('id',id);if(error){els.formError.textContent=error.message;return}els.editDialog.close();await loadWhiskies();restoreEditReturn()});
  els.imageFile.addEventListener('change',()=>{const f=els.imageFile.files[0];if(f)showPreview(URL.createObjectURL(f))});els.imageUrl.addEventListener('input',()=>showPreview(els.imageUrl.value.trim()));
  els.gridViewBtn?.addEventListener('click',()=>setViewMode('grid'));els.listViewBtn?.addEventListener('click',()=>setViewMode('list'));els.plainViewBtn?.addEventListener('click',()=>setViewMode('plain'));
  [els.search,els.country,els.region,els.distillery,els.status,els.sort].forEach(el=>el.addEventListener(el.tagName==='INPUT'?'input':'change',render));$('resetBtn').addEventListener('click',()=>{els.search.value='';els.country.value=els.region.value=els.distillery.value=els.status.value='all';els.sort.value='custom';render()});document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>$(btn.dataset.close).close()));
  els.detailDialog.addEventListener('click',e=>{if(e.target===els.detailDialog)els.detailDialog.close()});els.editDialog.addEventListener('click',e=>{if(e.target===els.editDialog)els.editDialog.close()});els.loginDialog.addEventListener('click',e=>{if(e.target===els.loginDialog)els.loginDialog.close()});
  window.addEventListener('beforeunload',e=>{if(orderMode&&orderDirty){e.preventDefault();e.returnValue=''}});
  initQr(); if(!configured){showNotice('config.js에 기존 Supabase Project URL과 Publishable key를 복사하면 연결됩니다.');els.collection.innerHTML='<div class="empty">Supabase 연결 정보를 기다리는 중입니다.</div>';return}
  try{sb=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey);sb.auth.onAuthStateChange((_e,session)=>{currentUser=session?.user||null;els.adminBtn.textContent=currentUser?'관리자 로그아웃':'관리자 로그인';if(!currentUser){orderMode=false;orderDirty=false;destroySortables()}syncAdminButtons();render()});refreshSession();loadWhiskies()}catch(err){showNotice(`Supabase 초기화 오류: ${err.message}`)}
})();
