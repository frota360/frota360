/* Frota360 V8.9.1.13 — Jornadas no menu principal.
 * Utiliza a tabela journeys existente, sem criar ou alterar estrutura de banco.
 * Toda consulta e alteração é limitada à empresa ativa; o Supabase RLS deve validar o perfil.
 */
const f360jState={vehicles:[],journeys:[],companyId:'',loading:false};
const f360jEl=id=>document.getElementById(id);
const f360jEsc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f360jDate=value=>value?new Date(value).toLocaleString('pt-BR'):'—';
const f360jKm=value=>value==null?'—':Number(value).toLocaleString('pt-BR')+' km';
function f360jMessage(message,error=false){const el=f360jEl('f360jMsg');if(el){el.textContent=message;el.classList.toggle('f360j-error',error)}}
function f360jVehicleLabel(id){const v=f360jState.vehicles.find(x=>x.id===id);return v?[v.asset_code,v.plate,v.make,v.model].filter(Boolean).join(' • '):'Veículo não identificado'}
function f360jOpenForVehicle(id){return f360jState.journeys.some(j=>j.vehicle_id===id&&j.status==='open')}
function f360jActive(){return document.getElementById('journeys')?.classList.contains('active')}
async function f360jLoad(){
 if(!currentUser?.id||!currentCompany?.id)return;
 if(f360jState.loading)return;
 const cid=currentCompany.id;
 f360jState.loading=true;
 f360jMessage('Carregando jornadas da empresa selecionada...');
 try{
  const [vr,jr]=await Promise.all([
   SB.from('vehicles').select('id,company_id,unit_id,asset_code,plate,make,model,status,current_odometer').eq('company_id',cid).order('asset_code'),
   SB.from('journeys').select('id,company_id,vehicle_id,unit_id,opened_by,closed_by,started_at,ended_at,initial_odometer,final_odometer,team_name,commander_name,operation_area,opening_notes,closing_notes,delivery_responsible,status').eq('company_id',cid).order('started_at',{ascending:false}).limit(1000)
  ]);
  if(vr.error)throw new Error('Veículos: '+vr.error.message);
  if(jr.error)throw new Error('Jornadas: '+jr.error.message);
  if(currentCompany?.id!==cid)return;
  f360jState.vehicles=vr.data||[];
  f360jState.journeys=jr.data||[];
  f360jState.companyId=cid;
  const sel=f360jEl('f360jVehicleFilter'),previous=sel.value;
  sel.innerHTML='<option value="">Todos os veículos</option>'+f360jState.vehicles.map(v=>`<option value="${f360jEsc(v.id)}">${f360jEsc(f360jVehicleLabel(v.id))}</option>`).join('');
  sel.value=f360jState.vehicles.some(v=>v.id===previous)?previous:'';
  f360jMessage(f360jState.journeys.length?'':'Nenhuma jornada cadastrada nesta empresa.');
  f360jRender();return true;
 }catch(e){
  console.error('Frota360 jornadas:',e);
  f360jMessage('Não foi possível consultar as jornadas: '+(e?.message||e)+'. Verifique as permissões no Supabase.',true);
  f360jEl('f360jList').innerHTML='<div class="empty">Falha ao carregar jornadas. Verifique as permissões e tente novamente.</div>';
 }finally{f360jState.loading=false}
}
function f360jRender(){
 const root=f360jEl('f360jList');if(!root)return;
 const cid=currentCompany?.id;
 if(!cid||cid!==f360jState.companyId){root.innerHTML='<div class="empty">Carregue as jornadas da empresa ativa.</div>';return}
 const all=f360jState.journeys;
 f360jEl('f360jTotal').textContent=String(all.length);
 f360jEl('f360jOpenCount').textContent=String(all.filter(j=>j.status==='open').length);
 f360jEl('f360jClosedCount').textContent=String(all.filter(j=>j.status!=='open').length);
 const vehicle=f360jEl('f360jVehicleFilter').value,status=f360jEl('f360jStatus').value,q=f360jEl('f360jSearch').value.trim().toLocaleLowerCase('pt-BR');
 const rows=all.filter(j=>(!vehicle||j.vehicle_id===vehicle)&&(!status||(status==='open'?j.status==='open':j.status!=='open'))&&(!q||[f360jVehicleLabel(j.vehicle_id),j.team_name,j.commander_name,j.operation_area,j.delivery_responsible].join(' ').toLocaleLowerCase('pt-BR').includes(q)));
 if(!rows.length){root.innerHTML='<div class="empty">Nenhuma jornada encontrada para os filtros selecionados.</div>';return}
 root.innerHTML=rows.map(j=>{
  const open=j.status==='open',km=j.final_odometer==null?null:Number(j.final_odometer)-Number(j.initial_odometer);
  return `<article class="f360j-card">
   <div class="f360j-card-top"><div><strong>${f360jEsc(f360jVehicleLabel(j.vehicle_id))}</strong><small>Início: ${f360jEsc(f360jDate(j.started_at))}</small></div><span class="f360j-pill ${open?'f360j-running':'f360j-finished'}">${open?'Em andamento':'Encerrada'}</span></div>
   <div class="f360j-fields"><div><span>Equipe</span><b>${f360jEsc(j.team_name||'—')}</b></div><div><span>Responsável / CMT</span><b>${f360jEsc(j.commander_name||'—')}</b></div><div><span>Área / destino</span><b>${f360jEsc(j.operation_area||'—')}</b></div><div><span>KM inicial</span><b>${f360jEsc(f360jKm(j.initial_odometer))}</b></div><div><span>KM final</span><b>${f360jEsc(f360jKm(j.final_odometer))}</b></div><div><span>KM rodado</span><b>${km==null?'Em andamento':f360jEsc(f360jKm(km))}</b></div><div><span>Encerramento</span><b>${f360jEsc(f360jDate(j.ended_at))}</b></div></div>
   <div class="f360j-actions"><button type="button" class="mini" onclick="showJourneyPhotos('${f360jEsc(j.id)}')">Ver fotos</button><button type="button" class="mini" onclick="f360jPrint('${f360jEsc(j.id)}')">Gerar PDF</button>${open&&f360CanWriteOperation()?`<button type="button" class="btn primary btn-auto" onclick="f360jClose('${f360jEsc(j.id)}')">Encerrar jornada</button>`:''}</div>
  </article>`
 }).join('');
}
function f360jClear(){f360jEl('f360jVehicleFilter').value='';f360jEl('f360jStatus').value='';f360jEl('f360jSearch').value='';f360jRender()}
function f360jNow(){return new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}
function f360jNew(vehicleId){
 if(!f360CanWriteOperation())return alert('Seu perfil não tem permissão para criar jornadas.');
 if(f360jState.companyId!==currentCompany?.id)return alert('Carregue as jornadas antes de iniciar.');
 const available=f360jState.vehicles.filter(v=>(!vehicleId||vehicleId===v.id)&&v.status==='active'&&!f360jOpenForVehicle(v.id));
 if(!available.length)return alert('Não há veículos ativos disponíveis para iniciar outra jornada. Verifique as jornadas em andamento.');
 const filtered=f360jEl('f360jVehicleFilter').value;
 const selected=available.find(v=>v.id===filtered)||available[0];
 const options=available.map(v=>`<option value="${f360jEsc(v.id)}" ${v.id===selected.id?'selected':''}>${f360jEsc(f360jVehicleLabel(v.id))}</option>`).join('');
 v87Modal('Iniciar Jornada 360°',`<div class="v87-form">
  <div class="full"><label>Veículo *</label><select id="f360jFormVehicle" onchange="f360jVehicleChanged()">${options}</select></div>
  <div><label>KM inicial *</label><input id="f360jFormKm" type="number" min="0" step="1" value="${Number(selected.current_odometer||0)}"></div>
  <div><label>Data/hora de início *</label><input id="f360jFormStart" type="datetime-local" value="${f360jNow()}"></div>
  <div><label>Nome da equipe</label><input id="f360jFormTeam" placeholder="Equipe"></div>
  <div><label>Responsável / CMT</label><input id="f360jFormCmt" placeholder="Nome do responsável"></div>
  <div class="full"><label>Área / destino</label><input id="f360jFormArea" placeholder="Área de atuação ou destino"></div>
  <div class="full"><label>Observações da abertura</label><textarea id="f360jFormNotes"></textarea></div>
  ${journeyFields('start')}
  <div class="full"><button id="f360jSaveOpenBtn" disabled type="button" class="btn primary" onclick="f360jSaveOpen()">Iniciar jornada</button></div>
 </div>`);
}
function f360jVehicleChanged(){const box=f360jEl('journeyShots');if(box)box.outerHTML=journeyFields('start');shotProgress(f360jEl('journeyShots'));const v=f360jState.vehicles.find(x=>x.id===f360jEl('f360jFormVehicle')?.value);if(v)f360jEl('f360jFormKm').value=String(Number(v.current_odometer||0))}
async function f360jSaveOpen(){
 if(!f360CanWriteOperation()||!currentUser?.id||!currentCompany?.id)return alert('Sessão ou permissão inválida.');
 const v=f360jState.vehicles.find(x=>x.id===f360jEl('f360jFormVehicle')?.value);
 if(!v||v.company_id!==currentCompany.id||v.status!=='active')return alert('Selecione um veículo ativo da empresa atual.');
 if(f360jOpenForVehicle(v.id))return alert('Já existe uma jornada aberta para este veículo.');
 if(!f360jEl('f360jFormKm').value)return alert('Informe o KM inicial.');
 const km=Number(f360jEl('f360jFormKm').value),start=f360jEl('f360jFormStart').value;
 if(!Number.isFinite(km)||km<0)return alert('Informe um KM inicial válido.');
 if(km<Number(v.current_odometer||0))return alert('KM inicial não pode ser inferior ao hodômetro atual do veículo.');
 const started=new Date(start);if(!start||Number.isNaN(started.getTime()))return alert('Informe a data e hora de início.');
 const btn=f360jEl('f360jSaveOpenBtn');btn.disabled=true;btn.textContent='Salvando...';
 try{
  const {data,error}=await saveWithPhotos({company_id:currentCompany.id,unit_id:v.unit_id||null,vehicle_id:v.id,opened_by:currentUser.id,initial_odometer:km,started_at:started.toISOString(),team_name:f360jEl('f360jFormTeam').value.trim()||null,commander_name:f360jEl('f360jFormCmt').value.trim()||null,operation_area:f360jEl('f360jFormArea').value.trim()||null,opening_notes:f360jEl('f360jFormNotes').value.trim()||null,status:'open'});
  if(error)throw error;if(!data?.id)throw Error('O banco não confirmou a inclusão da jornada.');
  let kmWarning='';
  if(km>Number(v.current_odometer||0)){
   const up=await SB.from('vehicles').update({current_odometer:km}).eq('id',v.id).eq('company_id',currentCompany.id).select('id');
   if(up.error||!up.data?.length)kmWarning=' A jornada foi salva, mas o KM do cadastro do veículo não foi atualizado (verifique as permissões).';
  }
  await refreshJourneyView();f360jMessage('Jornada iniciada com sucesso.'+kmWarning,!!kmWarning);
 }catch(e){console.error('Iniciar jornada:',e);alert('Não foi possível iniciar a jornada: '+(e?.message||e));}
 finally{if(btn.isConnected){shotProgress(f360jEl('journeyShots'));btn.textContent='Iniciar jornada'}}
}
function f360jClose(id){
 if(!f360CanWriteOperation())return alert('Sem permissão para encerrar jornadas.');
 const j=f360jState.journeys.find(x=>x.id===id&&x.company_id===currentCompany?.id);
 if(!j||j.status!=='open')return alert('Jornada não encontrada ou já encerrada.');
 const v=f360jState.vehicles.find(x=>x.id===j.vehicle_id);
 const suggested=Math.max(Number(j.initial_odometer||0),Number(v?.current_odometer||0));
 v87Modal('Encerrar Jornada 360°',`<div class="v87-form">
  <div class="full"><strong>${f360jEsc(f360jVehicleLabel(j.vehicle_id))}</strong></div>
  <div><label>KM final *</label><input id="f360jFinalKm" type="number" min="${Number(j.initial_odometer||0)}" step="1" value="${suggested}"></div>
  <div><label>Data/hora de encerramento *</label><input id="f360jEnd" type="datetime-local" value="${f360jNow()}"></div>
  <div class="full"><label>Responsável pela entrega</label><input id="f360jDelivery"></div>
  <div class="full"><label>Observações / situação na entrega</label><textarea id="f360jCloseNotes"></textarea></div>
  ${journeyFields('end')}
  <div class="full"><button id="f360jSaveCloseBtn" disabled type="button" class="btn primary" onclick="f360jSaveClose('${f360jEsc(j.id)}')">Confirmar encerramento</button></div>
 </div>`);
}
async function f360jSaveClose(id){
 if(!f360CanWriteOperation()||!currentUser?.id||!currentCompany?.id)return alert('Sessão ou permissão inválida.');
 const j=f360jState.journeys.find(x=>x.id===id&&x.company_id===currentCompany.id&&x.status==='open');
 if(!j)return alert('Jornada não encontrada ou já encerrada.');
 if(!f360jEl('f360jFinalKm').value)return alert('Informe o KM final.');
 const km=Number(f360jEl('f360jFinalKm').value),end=f360jEl('f360jEnd').value;
 if(!Number.isFinite(km)||km<Number(j.initial_odometer||0))return alert('KM final não pode ser menor que o inicial.');
 const ended=new Date(end);if(!end||Number.isNaN(ended.getTime())||ended<new Date(j.started_at))return alert('O encerramento deve ocorrer após o início da jornada.');
 const btn=f360jEl('f360jSaveCloseBtn');btn.disabled=true;btn.textContent='Encerrando...';
 try{
  const {data,error}=await saveWithPhotos({final_odometer:km,ended_at:ended.toISOString(),delivery_responsible:f360jEl('f360jDelivery').value.trim()||null,closing_notes:f360jEl('f360jCloseNotes').value.trim()||null,closed_by:currentUser.id,status:'closed'},id);
  if(error)throw error;if(!data?.length)throw Error('A jornada não foi atualizada. Ela pode ter sido encerrada por outra pessoa ou seu perfil não possui permissão de atualização.');
  const v=f360jState.vehicles.find(x=>x.id===j.vehicle_id);
  let kmWarning='';
  if(v&&km>Number(v.current_odometer||0)){
   const up=await SB.from('vehicles').update({current_odometer:km}).eq('id',v.id).eq('company_id',currentCompany.id).select('id');
   if(up.error||!up.data?.length)kmWarning=' O KM do cadastro do veículo não foi atualizado (verifique as permissões).';
  }
  await refreshJourneyView();f360jMessage('Jornada encerrada com sucesso.'+kmWarning,!!kmWarning);
 }catch(e){console.error('Encerrar jornada:',e);alert('Não foi possível encerrar a jornada: '+(e?.message||e));}
 finally{if(btn.isConnected){shotProgress(f360jEl('journeyShots'));btn.textContent='Confirmar encerramento'}}
}
function f360jPrint(id){
 const j=f360jState.journeys.find(x=>x.id===id&&x.company_id===currentCompany?.id);if(!j)return alert('Jornada indisponível para a empresa ativa.');
 const win=window.open('','_blank');if(!win)return alert('Permita pop-ups para gerar o relatório em PDF.');
 return f360jPrintData(j,f360jVehicleLabel(j.vehicle_id),win);
}
function f360jPrintData(j,vehicleLabel,existingWindow){
 const win=existingWindow||window.open('','_blank');if(!win)return alert('Permita pop-ups para gerar o relatório em PDF.');
 const v=f360jEsc(vehicleLabel),dt=f360jDate,txt=x=>f360jEsc(x||'—'),field=(name,value)=>`<div class="cell"><small>${name}</small><strong>${txt(value)}</strong></div>`;
 const km=j.final_odometer==null?'Em andamento':f360jKm(Number(j.final_odometer)-Number(j.initial_odometer));
 const body=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Frota360 - Jornada ${v}</title><style>body{font:14px Arial,sans-serif;color:#172338;padding:32px;max-width:960px;margin:auto}h1{margin:0;font-size:26px;color:#0b3972}h2{font-size:18px}p{color:#52657d}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cell{padding:13px;border:1px solid #dbe5ef;border-radius:9px;break-inside:avoid}.cell small{display:block;color:#65758b;font-size:11px;text-transform:uppercase;margin-bottom:5px}.cell strong{font-size:14px;overflow-wrap:anywhere}.actions{margin:18px 0}.actions button{padding:11px 16px;background:#087df2;border:0;border-radius:8px;color:#fff;cursor:pointer}@media print{.actions{display:none}body{padding:0}.cell{padding:6px}.grid{gap:5px}h1{font-size:19px}h2{font-size:14px;margin:6px 0}.cell strong{font-size:12px}@page{size:A4 portrait;margin:9mm}}</style></head><body><h1>Frota360 — Relatório de Jornada 360°</h1><p>${txt(currentCompany?.name)} • Gerado em ${txt(dt(new Date()))}</p><h2>${v}</h2><div class="grid">${field('Situação',j.status==='open'?'Em andamento':'Encerrada')}${field('Início',dt(j.started_at))}${field('Encerramento',dt(j.ended_at))}${field('KM inicial',f360jKm(j.initial_odometer))}${field('KM final',f360jKm(j.final_odometer))}${field('KM percorrido',km)}${field('Equipe',j.team_name)}${field('Responsável / CMT',j.commander_name)}${field('Área / destino',j.operation_area)}${field('Responsável pela entrega',j.delivery_responsible)}${field('Observações da abertura',j.opening_notes)}${field('Observações do encerramento',j.closing_notes)}</div><div class="actions"><button onclick="window.print()">Imprimir / Salvar como PDF</button></div></body></html>`;
 win.document.open();win.document.write(body);win.document.close();
}

const journeyViews=['Dianteira','Lateral direita','Lateral esquerda','Traseira','Painel com hodômetro'];
function journeyFields(stage){
 return `<div class="full" id="journeyShots" data-stage="${stage}" data-cid="${currentCompany.id}" data-user="${currentUser.id}">
 <div style="display:flex;justify-content:space-between"><strong>${stage==='start'?'Início':'Fim'} da jornada</strong><b role="status">0 de 5</b></div>
 <p>Envie pelo menos uma foto de cada posição. Confira se o hodômetro está legível.</p>
 ${journeyViews.map((label,i)=>`<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #d8e1ea">
 <div class="shotGroup" data-slot="${i}"></div>
 <div style="flex:1"><strong>${label}</strong><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:5px">
 ${['Tirar foto','Anexar'].map((action,n)=>`<button type="button" class="mini" aria-label="${action} · ${label}" onclick="this.nextElementSibling.click()">${action}</button><input style="display:none" type="file" accept="image/*" ${n?'multiple':'capture="environment"'} onchange="readJourneyPhoto(this,${i})">`).join('')}
 </div></div></div>`).join('')}</div>`;
}
function shotProgress(box){
 const count=box.querySelectorAll('.shotGroup:has(img)').length;
 box.querySelector('[role=status]').textContent=count+' de 5';
 box.closest('.v87-form').querySelector('button.btn.primary').disabled=count!==5||!!box.pending||!!box.busy||!!box.saved;
}
async function readJourneyPhoto(input,i){
 const files=[...input.files],box=input.closest('#journeyShots');
 if(!files.length||box.busy)return;
 input.value='';
 const slot=box.querySelectorAll('.shotGroup')[i];
 box.pending=(box.pending||0)+1;shotProgress(box);
 try{for(const file of files){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas'),scale=Math.min(1,1920/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const src=canvas.toDataURL('image/jpeg',.86);
  if(!src.startsWith('data:image/jpeg'))throw Error();
  if([...box.querySelectorAll('img')].some(x=>x.src===src)){alert('Essa foto já foi usada. Escolha outra posição.');continue}
  const btn=document.createElement('button'),thumb=new Image();
  thumb.alt=journeyViews[i];thumb.src=src;thumb.style.cssText='width:74px;height:64px;object-fit:contain;display:block';
  btn.type='button';btn.className='mini';btn.style.display='block';btn.append(thumb,'Remover');
  btn.onclick=()=>{if(!box.busy){btn.remove();shotProgress(box)}};
  slot.append(btn);
 }catch{alert('Não foi possível ler a foto. Tente outra imagem.')}
 finally{URL.revokeObjectURL(url)}
 }}finally{box.pending--;shotProgress(box)}
}
function journeyFolder(cid,id,end,user){
 return cid+'/inspections/'+id+'/'+(end?'fim-'+new Date(end).getTime()+'-'+user:'inicio');
}
async function saveWithPhotos(payload,id){
 const box=f360jEl('journeyShots'),cid=currentCompany.id,user=currentUser.id;
 if(!box||box.saved||box.busy||box.pending||box.dataset.stage!==(id?'end':'start')||box.dataset.cid!==cid||box.dataset.user!==user)throw Error('Confira a sessão e aguarde o carregamento das fotos.');
 const groups=[...box.querySelectorAll('.shotGroup')];
 const pics=groups.flatMap((group,i)=>[...group.querySelectorAll('img')].map((img,n)=>({img,i,name:i+(n?'-'+n:'')+'.jpg'})));
 if(groups.length!==5||groups.some(g=>!g.querySelector('img')))throw Error('Inclua as cinco fotos obrigatórias.');
 if(!id)payload.id=crypto.randomUUID();
 const folder=journeyFolder(cid,id||payload.id,payload.ended_at,user);
 const bucket=SB.storage.from('inspection-photos'),sent=[];
 const modal=box.closest('#v87Modal');
 box.busy=true;modal.inert=true;
 let writing=false;
 try{
  for(const [k,{i,img,name}] of pics.entries()){
   box.querySelector('[role=status]').textContent='Enviando '+(k+1)+'/'+pics.length;
   const path=folder+'/'+name;
   const blob=await (await fetch(img.src)).blob();
   const up=await bucket.upload(path,blob,{contentType:'image/jpeg',upsert:false});
   if(up.error||!up.data)throw Error('Falha ao enviar '+journeyViews[i]+'. '+(up.error?.message||'Tente novamente.'));
   sent.push(path);
  }
  if(currentCompany?.id!==cid||currentUser?.id!==user||!f360CanWriteOperation())throw Error('A sessão mudou.');
  writing=true;
  const result=id?await SB.from('journeys').update(payload).eq('id',id).eq('company_id',cid).eq('status','open').select('id'):
   await SB.from('journeys').insert(payload).select('id').single();
  if(result.error?.code&&result.status>=400&&result.status<500||id&&!result.error&&result.data?.length===0)writing=false;
  if(!writing)throw Error(result.error?.message||'A jornada já foi encerrada ou não há permissão.');
  box.saved=!!(id?result.data?.length:result.data?.id);return result;
 }catch(e){
  if(!writing&&sent.length)await bucket.remove(sent).catch(()=>{});
  throw e;
 }finally{modal.inert=false;box.busy=false;shotProgress(box)}
}
async function showJourneyPhotos(id){
 const j=[...f360jState.journeys,...(vehicle360Data?.journeys||[])].find(x=>x.id===id&&x.company_id===currentCompany.id);
 if(!j)return;
 const stages=j.ended_at?['Início','Fim']:['Início'];
 v87Modal('Fotos da jornada',`<div id="journeyGallery">${journeyViews.map((label,i)=>`<h4>${label}</h4><div style="display:flex;gap:8px">${stages.map((stage,n)=>`<div style="flex:1;min-width:0">${stage}<div id="shot-${n}-${i}">Carregando…</div></div>`).join('')}</div>`).join('')}</div>`);
 const gallery=f360jEl('journeyGallery');
 await Promise.all(stages.map(async(_,n)=>{
  const folder=journeyFolder(j.company_id,id,n?j.ended_at:null,j.closed_by);
  const bucket=SB.storage.from('inspection-photos');
  const names=journeyViews.map((_,i)=>i+'.jpg');
  if(bucket.list){
   for(let offset=0;;offset+=100){
    const page=await bucket.list(folder,{limit:100,offset}).catch(()=>({}));
    if(page.error||!page.data){gallery.append('Não foi possível verificar as fotos adicionais.');break}
    names.push(...page.data.map(x=>x.name).filter(x=>/^[0-4]-[0-9]+[.]jpg$/.test(x)));
    if(page.data.length<100)break;
   }
  }
  const {data}=await bucket.createSignedUrls(names.map(name=>folder+'/'+name),600).catch(()=>({}));
  names.forEach((file,k)=>{
   const i=Number(file[0]),el=gallery.querySelector('#shot-'+n+'-'+i),url=data?.[k]?.signedUrl;
   if(k<5)el.replaceChildren();
   if(!url){el.append('Foto indisponível');return}
   const a=document.createElement('a'),img=new Image();a.href=url;a.target='_blank';a.rel='noopener';img.alt=journeyViews[i];img.style.width='100%';img.src=url;a.append(img);el.append(a);
  });
 }));
}

async function refreshJourneyView(){
 const vehicle=f360jEl('journeyShots').dataset.returnVehicle;
 v87Hide();await f360jLoad();
 if(vehicle){
  await openVehicle360(vehicle);
  showV360Tab('journeys',document.querySelector('#v360Tabs button[onclick*="journeys"]'));
 }
}
