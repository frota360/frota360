/* Frota360 v8.9.1.9 — Relatórios PDF por aba, com data/hora inicial e final.
 * Sem alterações de banco: consulta dados existentes, sempre limitados à empresa ativa.
 * Geração por impressão do navegador: escolha "Salvar como PDF" na janela aberta.
 */
(function(){
'use strict';
const MAX_RECORDS=20000;
const PAGE_SIZE=500;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=id=>document.getElementById(id);
const txt=v=>v==null||v===''?'—':String(v);
const num=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
const brl=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateTime=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})};
const onlyDate=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
const str=v=>String(v||'').trim().toLowerCase();
const screenName={incidents:'Sinistros',dashboard:'Dashboard',vehicles:'Veículos',journeys:'Jornadas 360°',inspections:'Vistorias',refuelings:'Abastecimentos',maintenance:'Manutenções',users:'Usuários',units:'Unidades',reports:'Relatório geral',billing:'Meu plano e pagamentos'};
const vTabNames={overview:'Visão geral',inspections:'Vistorias',refuelings:'Abastecimentos',maintenance:'Manutenções',journeys:'Jornadas',documents:'Documentos',costs:'Custos',history:'Histórico'};
let working=false;
function message(s,isError=false){const el=byId('f360rMsg');if(el){el.textContent=s;el.classList.toggle('error',isError)}}
function period(){
 const a=byId('f360rStart')?.value||'',b=byId('f360rEnd')?.value||'';
 const from=a?new Date(a):null,to=b?new Date(b):null;
 if((from&&Number.isNaN(from.getTime()))||(to&&Number.isNaN(to.getTime())))throw Error('Informe datas e horários válidos.');
 if(from&&to&&from>to)throw Error('A data/hora final deve ser igual ou posterior à inicial.');
 return {from:from?.toISOString()||'',to:to?.toISOString()||'',label:`${a?dateTime(from):'Início do histórico'} até ${b?dateTime(to):'Agora / fim do histórico'}`};
}
function within(value,p){
 if(!p.from&&!p.to)return true;
 if(!value)return false;
 const t=new Date(value).getTime();if(Number.isNaN(t))return false;
 return (!p.from||t>=new Date(p.from).getTime())&&(!p.to||t<=new Date(p.to).getTime());
}
function activeContext(){
 const screen=document.querySelector('.screen.active')?.id||'dashboard';
 const nested=screen==='vehicles'&&!byId('vehicle360Card')?.classList.contains('hidden')&&typeof vehicle360Data!=='undefined'&&vehicle360Data?.v?.id;
 const financial=screen==='dashboard'&&typeof f360MatrizAuthorized!=='undefined'&&f360MatrizAuthorized&&!byId('f360MatrizFinance')?.classList.contains('hidden');
 return {screen,vehicleId:nested?vehicle360Data.v.id:'',nestedTab:nested?(typeof vehicle360Tab!=='undefined'?vehicle360Tab:'overview'):'',financial};
}
function activeTitle(ctx){
 if(ctx.financial)return 'Dashboard — Recebimentos da Matriz';
 if(ctx.vehicleId)return `Veículo 360° — ${vTabNames[ctx.nestedTab]||'Visão geral'}`;
 return screenName[ctx.screen]||'Frota360';
}
function fieldValue(id){return byId(id)?.value||''}
async function fetchRows(table,field,p,opts={}){
 const out=[];const cid=currentCompany?.id;
 if(!cid)throw Error('Selecione uma empresa antes de gerar o relatório.');
 for(let offset=0;offset<MAX_RECORDS;offset+=PAGE_SIZE){
  let q=SB.from(table).select('*').eq('company_id',cid);
  if(table==='inspections'){
   if(opts.incidents){
    q=q.eq('checklist->>record_type','sinistro');
    if(f360OperatorRole())q=q.eq('user_id',currentUser.id);
    if(p.from)q=q.gte('checklist->>occurred_at',p.from);
    if(p.to)q=q.lte('checklist->>occurred_at',p.to);
   }else q=q.is('checklist->>record_type',null);
  }
  if(opts.vehicleId)q=q.eq('vehicle_id',opts.vehicleId);
  if(field&&opts.period!==false){if(p.from)q=q.gte(field,p.from);if(p.to)q=q.lte(field,p.to)}
  q=q.order(field||'created_at',{ascending:false}).range(offset,offset+PAGE_SIZE-1);
  const {data,error}=await q;
  if(error)throw Error(`Falha ao consultar ${table}: ${error.message}`);
  out.push(...(data||[]));
  if((data||[]).length<PAGE_SIZE)return out;
 }
 throw Error(`O relatório de ${table} ultrapassou ${MAX_RECORDS.toLocaleString('pt-BR')} registros. Reduza o intervalo de data e hora para evitar um PDF incompleto.`);
}
async function fetchRelated(table,key,ids){
 const all=[],uniq=[...new Set(ids.filter(Boolean))];
 for(let i=0;i<uniq.length;i+=75){
  const subset=uniq.slice(i,i+75);
  for(let offset=0;offset<MAX_RECORDS;offset+=PAGE_SIZE){
   const {data,error}=await SB.from(table).select('*').eq('company_id',currentCompany.id).in(key,subset).range(offset,offset+PAGE_SIZE-1);
   if(error)throw Error(`Falha ao consultar ${table}: ${error.message}`);
   all.push(...(data||[]));
   if((data||[]).length<PAGE_SIZE)break;
   if(offset+PAGE_SIZE>=MAX_RECORDS)throw Error(`Muitos anexos em ${table}. Reduza o período.`);
  }
 }
 return all;
}
async function fetchProfiles(ids){
 const all=[],uniq=[...new Set(ids.filter(Boolean))];
 for(let i=0;i<uniq.length;i+=75){
  const {data,error}=await SB.from('profiles').select('id,full_name,email').in('id',uniq.slice(i,i+75));
  if(error){console.warn('Relatório: perfis não disponíveis',error.message);continue}
  all.push(...(data||[]));
 }
 return all;
}
function rowTable(headers,rows){
 const head=headers.map(h=>`<th>${esc(h)}</th>`).join('');
 const body=rows.length?rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(txt(cell)).replace(/\n/g,'<br>')}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="none">Nenhum registro encontrado para os filtros aplicados.</td></tr>`;
 return `<div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function section(title,body){return `<section class="section"><h2>${esc(title)}</h2>${body}</section>`}
function summary(items){return `<div class="stats">${items.map(([k,v])=>`<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`}
function matchesCurrentFilter(screen,rows,lookups){
 const veh=id=>lookups.vehicles.find(v=>v.id===id)||{};
 const label=id=>{const v=veh(id);return [v.asset_code,v.prefix,v.plate,v.make,v.model].filter(Boolean).join(' ')};
 const search=(id,make)=>{const q=str(fieldValue(id));return q?rows.filter(x=>str(make(x)).includes(q)):rows};
 if(screen==='vehicles'){
  let a=search('vehicleSearch',x=>[x.asset_code,x.prefix,x.plate,x.make,x.model].join(' '));
  const s=fieldValue('vehicleStatusFilter');return s?a.filter(x=>x.status===s):a;
 }
 if(screen==='units')return search('unitSearch',x=>[x.name,x.code].join(' '));
 if(screen==='inspections'){
  let a=search('inspectionSearch',x=>[label(x.vehicle_id),x.user_id,x.notes,x.checklist?.avarias_descricao].join(' '));
  const v=fieldValue('inspectionVehicleFilter');return v?a.filter(x=>x.vehicle_id===v):a;
 }
 if(screen==='refuelings'){
  let a=search('refSearch',x=>[label(x.vehicle_id),x.driver_name,x.employee_code,x.job_title].join(' '));
  const v=fieldValue('refVehicleFilter'),from=fieldValue('refDateFrom'),to=fieldValue('refDateTo');
  return a.filter(x=>(!v||x.vehicle_id===v)&&(!from||fuelDay(x.created_at)>=from)&&(!to||fuelDay(x.created_at)<=to));
 }
 if(screen==='journeys'){
  const vehicle=fieldValue('f360jVehicleFilter'),status=fieldValue('f360jStatus'),q=str(fieldValue('f360jSearch'));
  return rows.filter(x=>(!vehicle||x.vehicle_id===vehicle)&&(!status||(status==='open'?x.status==='open':x.status!=='open'))&&(!q||str([x.team_name,x.commander_name,x.operation_area].join(' ')).includes(q)));
 }
 if(screen==='maintenance'){
  let a=search('m931Search',x=>[label(x.vehicle_id),x.description,x.supplier,x.invoice_number].join(' '));
  const v=fieldValue('m931Vehicle'),s=fieldValue('m931Status'),from=fieldValue('m931From'),to=fieldValue('m931To');
  return a.filter(x=>{const d=String(x.completed_date||x.scheduled_date||x.created_at||'').slice(0,10);return(!v||x.vehicle_id===v)&&(!s||x.status===s)&&(!from||d>=from)&&(!to||d<=to)});
 }
 if(screen==='users'){
  let a=search('u841Search',x=>[x.profile?.full_name,x.profile?.email,x.employee_code,x.job_title].join(' '));
  const role=fieldValue('u841Role'),status=fieldValue('u841Status');return a.filter(x=>(!role||x.role===role)&&(!status||x.status===status));
 }
 return rows;
}
function reportVehicle(v){return [v?.asset_code,v?.prefix,v?.plate,v?.make,v?.model].filter(Boolean).join(' • ')||'Veículo não identificado'}
function chooseReportData(ctx,p){
 const type=ctx.vehicleId?(ctx.nestedTab==='inspections'?'inspections':ctx.nestedTab==='refuelings'?'refuelings':ctx.nestedTab==='maintenance'?'maintenance':ctx.nestedTab==='journeys'?'journeys':ctx.nestedTab==='documents'?'documents':'consolidated'):ctx.screen;
 return type;
}
async function collect(ctx,p){
 const type=chooseReportData(ctx,p),cid=currentCompany.id;
 const [vehicles,units]=await Promise.all([fetchRows('vehicles','created_at',p,{period:false}),fetchRows('units','created_at',p,{period:false})]);
 const data={vehicles,units,inspections:[],refuelings:[],maintenance:[],journeys:[],users:[],invoices:[],photos:[],gallery:[],profiles:[]};
 const isOperator=String(currentMembership?.role||'')==='operator';
 const wants={inspections:f360CanOpenScreen('inspections')&&['inspections','consolidated','dashboard','reports'].includes(type),refuelings:['refuelings','consolidated','dashboard','reports'].includes(type),maintenance:!isOperator&&['maintenance','consolidated','dashboard','reports'].includes(type),journeys:['journeys','consolidated','dashboard','reports'].includes(type)};
 const jobs=[];
 if(type==='incidents'){
  if(!f360CanOpenScreen('incidents'))throw Error('Sem acesso aos sinistros.');
  jobs.push(fetchRows('inspections','created_at',p,{period:false,incidents:true}).then(a=>data.incidents=a));
 }
 if(wants.inspections)jobs.push(fetchRows('inspections','created_at',p,{vehicleId:ctx.vehicleId}).then(a=>data.inspections=a));
 if(wants.refuelings)jobs.push(fetchRows('refuelings','created_at',p,{vehicleId:ctx.vehicleId}).then(a=>data.refuelings=a));
 if(wants.maintenance)jobs.push(fetchRows('maintenance_records','created_at',p,{vehicleId:ctx.vehicleId}).then(a=>data.maintenance=a));
 if(wants.journeys)jobs.push(fetchRows('journeys','started_at',p,{vehicleId:ctx.vehicleId}).then(a=>data.journeys=a));
 if(type==='users')jobs.push(fetchRows('company_members','created_at',p).then(a=>data.users=a));
 if(type==='billing')jobs.push(fetchRows('f360_pix_invoices','created_at',p).then(a=>data.invoices=a));
 if((type==='vehicles'||type==='documents'||(type==='consolidated'&&ctx.vehicleId))&&byId('f360rAttachments')?.checked)jobs.push(fetchRows('vehicle_photos','created_at',p,{period:false,vehicleId:ctx.vehicleId}).then(a=>data.gallery=a));
 await Promise.all(jobs);
 if(type==='users'){
  const profiles=await fetchProfiles(data.users.map(x=>x.user_id));
  data.users=data.users.map(x=>({...x,profile:profiles.find(z=>z.id===x.user_id)||{}}));
 }
 if(data.inspections.length&&byId('f360rAttachments')?.checked)data.photos=await fetchRelated('inspection_photos','inspection_id',data.inspections.map(x=>x.id));
 const ids=[...data.inspections.map(x=>x.user_id),...data.refuelings.map(x=>x.user_id)];
 if(ids.length)data.profiles=await fetchProfiles(ids);
 // No relatório consolidado, respeita os filtros de veículo, unidade e datas já existentes.
 if(ctx.screen==='reports'&&!ctx.vehicleId){
  const vid=fieldValue('r85Vehicle'),uid=fieldValue('r85Unit'),start=fieldValue('r85Start'),end=fieldValue('r85End');
  const match=(x,k)=>{const timestamp=k==='journeys'?x.started_at:x.created_at;const d=k==='refuelings'?fuelDay(timestamp):String(timestamp||'').slice(0,10);return(!vid||x.vehicle_id===vid)&&(!uid||x.unit_id===uid)&&(!start||d>=start)&&(!end||d<=end)};
  for(const k of ['inspections','refuelings','maintenance','journeys'])data[k]=data[k].filter(x=>match(x,k));
  data.vehicles=data.vehicles.filter(v=>(!vid||v.id===vid)&&(!uid||v.unit_id===uid));
  const ids=new Set(data.inspections.map(x=>x.id));data.photos=data.photos.filter(x=>ids.has(x.inspection_id));
 }
 return {type,data};
}
function sectionsFor(ctx,p,type,d){
 const vmap=new Map(d.vehicles.map(x=>[x.id,x])),umap=new Map(d.units.map(x=>[x.id,x])),pmap=new Map(d.profiles.map(x=>[x.id,x]));
 const vehicle=id=>reportVehicle(vmap.get(id)),unit=id=>umap.get(id)?.name||'—',profile=id=>pmap.get(id)?.full_name||'—';
 const sections=[];
 const vehicles=ctx.vehicleId?d.vehicles.filter(v=>v.id===ctx.vehicleId):type==='vehicles'?d.vehicles.filter(v=>within(v.created_at,p)):d.vehicles;
 const ins=matchesCurrentFilter(ctx.vehicleId?'':ctx.screen,d.inspections,d),ref=matchesCurrentFilter(ctx.vehicleId?'':ctx.screen,d.refuelings,d),mnt=matchesCurrentFilter(ctx.vehicleId?'':ctx.screen,d.maintenance,d);
 const filteredVehicles=ctx.vehicleId?vehicles:matchesCurrentFilter(ctx.screen,vehicles,d);
 const filteredUnits=type==='units'?matchesCurrentFilter('units',d.units.filter(x=>within(x.created_at,p)),d):d.units;
 const allowedIds=new Set(filteredVehicles.map(x=>x.id));
 const relevant=(arr)=>ctx.vehicleId?arr.filter(x=>x.vehicle_id===ctx.vehicleId):ctx.screen==='reports'?arr.filter(x=>allowedIds.has(x.vehicle_id)):arr;
 const iRows=relevant(ins),rRows=relevant(ref),mRows=relevant(mnt),jRows=relevant(matchesCurrentFilter(ctx.screen,d.journeys,d));
 if(['vehicles','documents','consolidated','dashboard','reports'].includes(type)){
  const show=type==='vehicles'?filteredVehicles:ctx.vehicleId?filteredVehicles:d.vehicles;
  sections.push(section('Veículos',summary([['Veículos',num(show.length)],['Ativos',num(show.filter(x=>x.status==='active').length)],['Em manutenção',num(show.filter(x=>x.status==='maintenance').length)]])+rowTable(['Cadastro','Patrimônio / prefixo','Placa','Marca / modelo','Unidade','KM atual','Status'],show.map(v=>[dateTime(v.created_at),[v.asset_code,v.prefix].filter(Boolean).join(' / '),v.plate,[v.make,v.model,v.model_year].filter(Boolean).join(' '),unit(v.unit_id),num(v.current_odometer),v.status]))));
 }
 if(type==='units')sections.push(section('Unidades',summary([['Unidades no período',num(filteredUnits.length)],['Ativas',num(filteredUnits.filter(x=>x.active!==false).length)]])+rowTable(['Cadastro','Unidade','Código','Situação','Veículos vinculados'],filteredUnits.map(x=>[dateTime(x.created_at),x.name,x.code,x.active!==false?'Ativa':'Inativa',num(d.vehicles.filter(v=>v.unit_id===x.id&&v.status!=='archived').length)]))));
 if(type==='users'){
  const users=matchesCurrentFilter('users',d.users,d);
  sections.push(section('Usuários da empresa',summary([['Usuários',num(users.length)],['Ativos',num(users.filter(x=>x.status==='active').length)]])+rowTable(['Cadastro','Nome','Perfil','Função','Matrícula','Status'],users.map(x=>[dateTime(x.created_at),x.profile?.full_name||'—',typeof u841RoleName==='function'?u841RoleName(x.role):x.role,x.job_title,x.employee_code,x.status]))));
 }
 if(type==='billing'){
  sections.push(section('Mensalidades e pagamentos',summary([['Cobranças emitidas',num(d.invoices.length)],['Total emitido',brl(d.invoices.reduce((a,x)=>a+Number(x.amount||0),0))],['Confirmado',brl(d.invoices.filter(x=>x.status==='paid').reduce((a,x)=>a+Number(x.amount||0),0))]])+rowTable(['Emissão','Referência','Veículos','Valor','Situação','Confirmação'],d.invoices.map(x=>[dateTime(x.created_at),onlyDate(x.reference_month),x.vehicle_count,brl(x.amount),typeof f360PixState==='function'?f360PixState(x.status):x.status,dateTime(x.confirmed_at)]))));
 }
 if(f360CanOpenScreen('inspections')&&['inspections','consolidated','dashboard','reports'].includes(type)){
  const avariaStatus=x=>x?.checklist?.avarias_presente===true?'Sim':x?.checklist?.avarias_presente===false?'Não':String(x?.checklist?.avarias_descricao||'').trim()?'Sim (registro anterior)':'Não informado';
  sections.push(section('Vistorias',summary([['Vistorias',num(iRows.length)],['Com avarias',num(iRows.filter(x=>avariaStatus(x).startsWith('Sim')).length)],['Sem avarias',num(iRows.filter(x=>avariaStatus(x)==='Não').length)],['Não informado',num(iRows.filter(x=>avariaStatus(x)==='Não informado').length)]])+rowTable(['Data / hora','Veículo','Responsável','KM','Combustível','Checklist','Possui avarias?','Descrição das avarias','Observações'],iRows.map(x=>[dateTime(x.created_at),vehicle(x.vehicle_id),profile(x.user_id),num(x.odometer),x.fuel_level,inspectionLines(x.checklist).join('\n'),avariaStatus(x),x.checklist?.avarias_descricao,x.notes]))));
 }
 if(['refuelings','consolidated','dashboard','reports'].includes(type)){
  const total=rRows.reduce((a,x)=>a+Number(x.total_amount||0),0),liters=rRows.reduce((a,x)=>a+Number(x.liters||0),0);
  sections.push(section('Abastecimentos',summary([['Abastecimentos',num(rRows.length)],['Litros',`${num(liters)} L`],['Valor total',brl(total)]])+rowTable(['Data / hora','Veículo','Motorista','KM','Litros','R$/L','Valor total','Observações'],rRows.map((x,i)=>[(i+1)+' · '+dateTime(x.created_at),vehicle(x.vehicle_id),x.driver_name,num(x.odometer),num(x.liters),brl(x.price_per_liter),brl(x.total_amount),x.notes]))));
 }
 if(['maintenance','consolidated','dashboard','reports'].includes(type)&&!(String(currentMembership?.role||'')==='operator'&&['dashboard','reports'].includes(type))){
  sections.push(section('Manutenções',summary([['Registros',num(mRows.length)],['Custo total',brl(mRows.reduce((a,x)=>a+Number(x.cost||0),0))]])+rowTable(['Registro','Veículo','Tipo','Descrição','Situação','KM','Fornecedor','NF / OS','Custo'],mRows.map(x=>[dateTime(x.created_at),vehicle(x.vehicle_id),typeof m931CL==='function'?m931CL(x.category):x.category,x.description,typeof m931SL==='function'?m931SL(x.status):x.status,num(x.odometer),x.supplier,x.invoice_number,brl(x.cost)]))));
 }
 if(['journeys','consolidated','dashboard','reports'].includes(type)){
  sections.push(section('Jornadas 360°',summary([['Jornadas iniciadas',num(jRows.length)],['Encerradas',num(jRows.filter(x=>x.ended_at).length)]])+rowTable(['Início','Fim','Veículo','Equipe','Responsável / CMT','Destino / área','KM inicial','KM final','KM rodado','Observações'],jRows.map(x=>[dateTime(x.started_at),dateTime(x.ended_at),vehicle(x.vehicle_id),x.team_name,x.commander_name,x.operation_area,num(x.initial_odometer),x.final_odometer==null?'—':num(x.final_odometer),x.final_odometer==null?'—':num(Number(x.final_odometer)-Number(x.initial_odometer)),[x.opening_notes,x.closing_notes].filter(Boolean).join(' / ')]))));
 }
 if(type==='incidents'){
  sections.push(section('Sinistros',rowTable(['Data e hora','Viatura','Matrícula','Militar','Relato'],d.incidents.map(x=>[dateTime(x.checklist.occurred_at),vmap.has(x.vehicle_id)?vehicle(x.vehicle_id):x.checklist.vehicle,x.checklist.employee_code,x.checklist.military_name,x.notes]))));
 }
 const attachmentRows={inspections:iRows,refuelings:rRows,maintenance:mRows,vehicles:filteredVehicles};
 return {sections,attachmentRows,vehicle};
}
async function signed(bucket,path){
 if(!path)return '';
 const {data,error}=await SB.storage.from(bucket).createSignedUrl(path,3600);
 if(error){console.warn('Foto indisponível no relatório',bucket,error.message);return ''}
 return data?.signedUrl||'';
}
function imageCard(url,label,info){return `<article class="photo-card"><b>${esc(label)}</b><small>${esc(info)}</small><img src="${esc(url)}" loading="eager" alt="${esc(label)}"></article>`}
async function withConcurrency(items,task,limit=6){
 const out=new Array(items.length);let index=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(index<items.length){const i=index++;try{out[i]=await task(items[i],i)}catch(e){console.warn('Anexo PDF:',e);out[i]=''}}}));
 return out.filter(Boolean);
}
async function attachmentSections(type,d,ctx,rows,vehicle){
 if(!byId('f360rAttachments')?.checked)return [];
 const parts=[];
 if(type==='incidents'){
  for(const x of d.incidents){
   const paths=attachmentPaths(x.checklist.photos);
   if(!paths.length)continue;
   const cards=await withConcurrency(paths,async(path,i)=>{
    const url=await signed('inspection-photos',path);
    return url?imageCard(url,'Foto '+(i+1),x.checklist.military_name):'<p>Foto indisponível</p>';
   });
   parts.push(section('Sinistro • '+x.checklist.vehicle+' • '+dateTime(x.checklist.occurred_at),'<div class="photo-grid">'+cards.join('')+'</div>'));
  }
 }
 const photos=d.photos.filter(x=>new Set(rows.inspections.map(z=>z.id)).has(x.inspection_id));
 if(photos.length){
  const byIns=new Map(rows.inspections.map(x=>[x.id,x]));
  const cards=await withConcurrency(photos,async x=>{const url=await signed('inspection-photos',x.storage_path);if(!url)return '';const i=byIns.get(x.inspection_id);return imageCard(url,inspectionPhotoLabel(x.photo_type,x.storage_path),`${i?dateTime(i.created_at):''} • ${i?vehicle(i.vehicle_id):''}`)});
  parts.push(section('Fotos das vistorias e avarias',cards.length?`<div class="photo-grid">${cards.join('')}</div>`:'<p>Fotos não disponíveis para este usuário.</p>'));
 }
 const tickets=expandAttachments(rows.refuelings,'ticket_path');
 if(tickets.length){
  const cards=await withConcurrency(tickets,async x=>{const url=await signed('fuel-tickets',x.ticket_path);return url?imageCard(url,'Ticket '+(x.recordIndex+'.'+x.fileIndex),`${dateTime(x.created_at)} • ${vehicle(x.vehicle_id)} • ${brl(x.total_amount)}`):''});
  parts.push(section('Comprovantes de abastecimento',cards.length?`<div class="photo-grid fuel-grid">${cards.join('')}</div>`:'<p>Comprovantes indisponíveis.</p>'));
 }
 const maint=expandAttachments(rows.maintenance,'attachment_path');
 if(maint.length){
  const cards=await withConcurrency(maint,async x=>{
   const url=await signed('maintenance-files',x.attachment_path);if(!url)return '';
   const label=`NF/OS • ${vehicle(x.vehicle_id)} • ${dateTime(x.created_at)}`;
   if(/\.pdf$/i.test(x.attachment_path)){
    const pages=typeof r878RenderPdfToImages==='function'?await r878RenderPdfToImages(url):[];
    return pages.length?pages.map((p,i)=>imageCard(p,`NF/OS — página ${i+1}`,label)).join(''):`<article class="photo-card"><b>${esc(label)}</b><p>Documento PDF original não pôde ser incorporado. <a href="${esc(url)}" target="_blank" rel="noopener">Abrir NF/OS</a></p></article>`;
   }
   return imageCard(url,'Nota fiscal / Ordem de serviço',label);
  },3);
  parts.push(section('Notas fiscais e ordens de serviço',cards.length?`<div class="photo-grid">${cards.join('')}</div>`:'<p>Anexos indisponíveis.</p>'));
 }
 if(['vehicles','documents','consolidated'].includes(type)&&(d.gallery.length||rows.vehicles.some(v=>v.vehicle_photo_path))){
  const ids=new Set(rows.vehicles.map(v=>v.id));
  const gallery=expandAttachments(d.gallery,'storage_path').filter(x=>ids.has(x.vehicle_id));
  const mainPhotos=rows.vehicles.filter(v=>v.vehicle_photo_path);
  const [galleryCards,mainCards]=await Promise.all([
   withConcurrency(gallery,async x=>{const url=await signed('vehicle-gallery',x.storage_path);return url?imageCard(url,`Veículo 360° — ${x.photo_type||'Foto'}`,vehicle(x.vehicle_id)):''}),
   withConcurrency(mainPhotos,async x=>{const url=await signed('fleet-assets',x.vehicle_photo_path);return url?imageCard(url,'Foto principal do veículo',vehicle(x.id)):''})
  ]);
  const cards=[...mainCards,...galleryCards];
  if(cards.length)parts.push(section('Galeria de veículos 360°',`<div class="photo-grid">${cards.join('')}</div>`));
 }
 if(type==='documents'&&ctx.vehicleId){
  const v=d.vehicles.find(x=>x.id===ctx.vehicleId);
  if(v?.vehicle_document_path){
   const url=await signed('vehicle-documents',v.vehicle_document_path);
   if(url){if(/\.pdf$/i.test(v.vehicle_document_path)){
     const pages=typeof r878RenderPdfToImages==='function'?await r878RenderPdfToImages(url):[];
     parts.push(section('Documento do veículo',pages.length?`<div class="photo-grid">${pages.map((p,i)=>imageCard(p,`Documento — página ${i+1}`,vehicle(v.id))).join('')}</div>`:`<p>Documento PDF: <a href="${esc(url)}" target="_blank" rel="noopener">Abrir original</a></p>`));
    }else parts.push(section('Documento do veículo',imageCard(url,'Documento do veículo',vehicle(v.id))));}
  }
 }
 return parts;
}
function generalVehicleLabel(vehicles){
 if(vehicles.length>1)return vehicles.length+' veículos';
 if(!vehicles.length)return '';
 const v=vehicles[0],asset=String(v.asset_code??'').trim();
 if(asset)return 'Patrimônio '+asset;
 return [v.prefix,v.plate].filter(Boolean).join(' • ')||'Patrimônio não informado';
}
function printableHtml(title,p,company,content,notice='',singleFuel=false,vehicleLabel=''){
 const generated=dateTime(new Date());
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)} — Frota360</title><style>
 @page{size:A4 portrait;margin:9mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;margin:0;padding:0;font-size:10px;line-height:1.45}
 .top{padding:15px 0;border-bottom:3px solid #0d3c59;display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.brand{font-size:22px;font-weight:800;color:#0b314d}.subtitle{font-size:14px;margin-top:4px;font-weight:700}.meta{text-align:right;font-size:10px;color:#475569}.period{padding:9px 12px;margin:12px 0;background:#edf5fa;border-radius:7px;color:#1e4055;font-weight:700}.note{font-size:9px;color:#64748b;margin-top:5px}
 .stats{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0}.stats>div{border:1px solid #dbe3ea;background:#f8fafc;border-radius:7px;min-width:125px;padding:8px 11px}.stats span{display:block;color:#64748b;font-size:9px}.stats b{display:block;color:#0d334f;font-size:15px;margin-top:3px}
 .section{margin:22px 0 14px;break-inside:auto}.section h2{font-size:15px;color:#0b314d;border-bottom:1px solid #cad5e1;padding:0 0 6px;margin:0 0 8px}.table-scroll{width:100%;overflow:visible}table{width:100%;border-collapse:collapse;table-layout:auto;font-size:9px}th{background:#0f2742;color:#fff;text-align:left;font-weight:700;padding:7px 6px}td{padding:6px;border-bottom:1px solid #dbe3ea;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f6f8fa}thead{display:table-header-group}tr{break-inside:avoid}.none{text-align:center;color:#64748b;padding:20px}.photo-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.photo-card{border:1px solid #cbd5e1;border-radius:8px;padding:8px;break-inside:avoid;min-width:0}.photo-card b,.photo-card small{display:block;margin-bottom:4px}.photo-card small{color:#64748b}.photo-card img{display:block;width:100%;max-height:205mm;object-fit:contain;background:#f8fafc}.foot{margin-top:22px;padding-top:10px;border-top:1px solid #cbd5e1;font-size:9px;color:#64748b}.printbar{position:sticky;top:0;z-index:9;background:#0f2742;color:#fff;padding:9px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px}.printbar button{background:#fff;color:#0f2742;border:0;padding:9px 13px;border-radius:7px;font-weight:700;cursor:pointer}.printbar .hint{font-size:11px}
 @media print{.printbar{display:none}.section{page-break-inside:auto}a{color:inherit;text-decoration:none}.photo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
 @media print{
 body{line-height:1.24}.top,.period,.stats>div{padding:4px}.meta{max-width:64%}
 .section,.period,.stats,.foot,.note{margin:5px 0}
 .section h2{font-size:13px;margin:0 0 4px;padding-bottom:2px;break-after:avoid}
 .stats{break-after:avoid}.stats>div{display:flex;align-items:center;gap:6px;min-width:0}
 .stats>div b{font-size:12px;margin:0}
 th,td{padding:4px 3px;overflow-wrap:anywhere}th{color:#123451;background:#e2edf5}
 .table-scroll:has(.none) thead{display:none}.none{padding:3px}
 .fuel-grid{display:block;font-size:0}.fuel-grid .photo-card{display:inline-block;vertical-align:top;width:32.6%;margin:0 .35% 5px;font-size:10px;padding:4px;page-break-inside:avoid}
 .fuel-grid .photo-card:only-child{width:99%}
 .fuel-grid .photo-card:first-child:nth-last-child(2),.fuel-grid .photo-card:first-child:nth-last-child(2)+article{width:49%}
 .fuel-grid .photo-card img{height:auto;max-height:107mm}
 .fuel-grid .photo-card:only-child img{max-height:143mm}
 .foot{padding-top:4px}
 .stats{display:block;margin:3px 0}.stats>div{display:inline-block;padding:2px 5px;margin-right:3px;border-radius:3px}
 .stats>div span,.stats>div b{display:inline;font-size:10px;margin:0}.stats>div b{margin-left:5px}
 .section .table-scroll:has(.none){display:none}
 .section:has(.none):not(:has(tbody td:not(.none))) h2:after{content:" · Sem registros";font-weight:normal;font-size:10px}
 .section:has(.none):not(:has(tbody td:not(.none))) .stats{display:none}
 .fuel-grid .photo-card:not(:only-child) img{max-height:93mm}
 .fuel-grid:has(>article:nth-child(4)):not(:has(>article:nth-child(5))) .photo-card{width:24.2%;font-size:9px;padding:3px}
 }
 ${singleFuel?`
 @page{size:A4 portrait;margin:10mm}
 .top,.period,.stats>div{padding:6px}
 .meta{max-width:65%}
 .section,.period,.stats,.foot{margin:8px 0}
 .section h2{font-size:14px;padding-bottom:3px;margin-bottom:5px}
 .stats>div{flex:1}
 table{font-size:10px}
 th,td{padding:5px 3px}
 th{color:#123451;background:#e2edf5}
 .photo-grid{display:block}
 .photo-card img{height:143mm;max-height:143mm;object-fit:contain}
 .foot{padding-top:5px}
 `:''}
 .top>div{min-width:0;overflow-wrap:anywhere}
 .subtitle.withVehicle{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;font-size:12pt}
 .vehicleLabel{border-left:2px solid #0d3c59;padding-left:10px;font-size:16pt;font-weight:800;color:#0b314d;line-height:1.15}
 </style></head><body><div class="printbar"><span class="hint">Relatório preparado. Na impressão, selecione <b>Salvar como PDF</b>.</span><div><button onclick="window.print()">Imprimir / Salvar PDF</button> <button onclick="window.close()">Fechar</button></div></div><div class="top"><div><div class="brand">Frota360</div><div class="subtitle${vehicleLabel?' withVehicle':''}">${esc(title)}${vehicleLabel?`<strong class="vehicleLabel">${esc(vehicleLabel)}</strong>`:''}</div></div><div class="meta"><b>${esc(company)}</b><br>Emitido em ${esc(generated)}<br>Relatório V8.9.1.10</div></div><div class="period">Filtro de data e hora: ${esc(p.label)}</div>${notice?`<p class="note">${esc(notice)}</p>`:''}${content}<div class="foot">Frota360 • Documento gerado com os registros disponíveis à empresa autenticada • ${esc(generated)}</div></body></html>`;
}
function writeWindow(win,html){win.document.open();win.document.write(html);win.document.close();}
function readyToPrint(win){
 try{
  const imgs=[...win.document.images];
  const waits=imgs.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true})}));
  Promise.race([Promise.all(waits),new Promise(resolve=>setTimeout(resolve,12000))]).then(()=>{if(!win.closed){win.focus();setTimeout(()=>{try{win.print()}catch(e){console.warn(e)}},350)}});
 }catch(e){console.warn('A janela de impressão pode ser aberta manualmente:',e)}
}
async function matrixReport(p){
 if(typeof f360MatrizAuthorized==='undefined'||!f360MatrizAuthorized)throw Error('Somente administradores da plataforma podem exportar o financeiro da matriz.');
 if(typeof f360MatrizLoad==='function'&&(!f360MatrizLoaded||!f360MatrizInvoices.length))await f360MatrizLoad();
 const company=fieldValue('f360MatrizCompany'),month=fieldValue('f360MatrizMonth'),status=fieldValue('f360MatrizStatus');
 const rows=(f360MatrizInvoices||[]).filter(x=>within(x.created_at,p)&&(!company||x.company_id===company)&&(!month||String(x.reference_month).slice(0,7)===month)&&(!status||x.status===status));
 const name=id=>(f360MatrizCompanies||[]).find(x=>x.id===id)?.name||'Empresa';
 return section('Recebimentos da Matriz',summary([['Cobranças',num(rows.length)],['Total emitido',brl(rows.reduce((a,x)=>a+Number(x.amount||0),0))],['Confirmado',brl(rows.filter(x=>x.status==='paid').reduce((a,x)=>a+Number(x.amount||0),0))]])+rowTable(['Emissão','Empresa','Competência','Veículos','Valor','Status','Confirmado em'],rows.map(x=>[dateTime(x.created_at),name(x.company_id),onlyDate(x.reference_month),x.vehicle_count,brl(x.amount),x.status,dateTime(x.confirmed_at)])));
}
async function adminReport(p){
 const {data:allowed,error}=await SB.rpc('is_platform_admin');
 if(error||allowed!==true)throw Error('Relatório de administração disponível apenas ao administrador da plataforma.');
 const list=typeof v88Companies!=='undefined'&&v88Companies.length?v88Companies:(await SB.rpc('platform_list_companies')).data||[];
 let content=section('Empresas cadastradas — situação atual',summary([['Empresas',num(list.length)],['Veículos',num(list.reduce((a,x)=>a+Number(x.vehicles_count||0),0))],['Usuários',num(list.reduce((a,x)=>a+Number(x.users_count||0),0))]])+rowTable(['Empresa','Plano','Situação','Veículos','Usuários','Unidades','Limite de veículos'],list.map(x=>[x.name,x.plan_code,x.subscription_status,x.vehicles_count,x.users_count,x.units_count,x.vehicle_limit])));
 // Consulta de faturamento somente após confirmação do perfil administrativo pelo servidor.
 const invoices=[];
 for(let offset=0;offset<MAX_RECORDS;offset+=PAGE_SIZE){
  let q=SB.from('f360_pix_invoices').select('company_id,created_at,reference_month,vehicle_count,amount,status,confirmed_at').order('created_at',{ascending:false}).range(offset,offset+PAGE_SIZE-1);
  if(p.from)q=q.gte('created_at',p.from);if(p.to)q=q.lte('created_at',p.to);
  const {data,error}=await q;if(error)throw Error('Não foi possível consultar as cobranças: '+error.message);
  invoices.push(...(data||[]));if((data||[]).length<PAGE_SIZE)break;
  if(offset+PAGE_SIZE>=MAX_RECORDS)throw Error('Muitas cobranças. Reduza o período.');
 }
 const name=id=>list.find(x=>x.id===id)?.name||'Empresa';
 content+=section('Cobranças Pix — filtradas por data/hora de emissão',summary([['Cobranças',num(invoices.length)],['Recebido confirmado',brl(invoices.filter(x=>x.status==='paid').reduce((a,x)=>a+Number(x.amount||0),0))]])+rowTable(['Emissão','Empresa','Referência','Veículos','Valor','Status'],invoices.map(x=>[dateTime(x.created_at),name(x.company_id),onlyDate(x.reference_month),x.vehicle_count,brl(x.amount),x.status])));
 return content;
}
async function generate(admin=false){
 if(working)return;
 let p;try{p=period()}catch(e){message(e.message,true);return}
 if(!currentUser?.id||!currentCompany?.id){message('Faça login e selecione uma empresa para gerar o relatório.',true);return}
 const ctx=activeContext();
 if(ctx.screen==='users'&&!['owner','admin'].includes(String(currentMembership?.role||''))&&!admin){message('Relatório de usuários disponível apenas para administradores da empresa.',true);return}
 const win=window.open('','_blank');if(!win){message('Permita pop-ups deste site para gerar o PDF.',true);return}
 win.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Preparando PDF...</title><body style="font:16px Arial;padding:28px">Preparando relatório da aba e carregando os dados autorizados...</body></html>');win.document.close();
 const btn=byId('f360rGenerate');working=true;if(btn)btn.disabled=true;message('Consultando registros e preparando o PDF...');
 try{
  const startCompany=currentCompany.id,startUser=currentUser.id;
  let vehicleLabel='',singleFuel=false,content='',title=admin?'Administração de empresas':activeTitle(ctx),notice='';
  if(admin){content=await adminReport(p);notice='Empresas representam a situação atual; o período filtra as cobranças por data/hora de emissão.'}
  else if(ctx.financial){content=await matrixReport(p);notice='O período filtra as cobranças pela data/hora de emissão.'}
  else{
   const {type,data}=await collect(ctx,p);
   if(type==='reports')vehicleLabel=generalVehicleLabel(data.vehicles);
   const result=sectionsFor(ctx,p,type,data);
   singleFuel=type==='refuelings' && result.attachmentRows.refuelings.length===1;
   content=result.sections.join('');
   const extra=await attachmentSections(type,data,ctx,result.attachmentRows,result.vehicle);
   const fuelIndex=result.sections.findIndex(html=>html.includes('<h2>Abastecimentos</h2>'));
   const ticketIndex=extra.findIndex(html=>html.includes('class="photo-grid fuel-grid"'));
   if(fuelIndex>=0 && ticketIndex>=0){
    result.sections.splice(fuelIndex+1,0,...extra.splice(ticketIndex,1));
    content=result.sections.join('');
   }
   content+=extra.join('');
   notice=['vehicles','users','units'].includes(type)?'Nestes cadastros, o filtro de data/hora considera a data de criação do registro. Os status apresentados são os atuais.':type==='maintenance'?'O filtro de data/hora considera a data de registro da manutenção (não a data agendada ou de conclusão).':type==='journeys'?'O filtro de data/hora considera o início da jornada.':type==='billing'?'O filtro de data/hora considera a emissão da cobrança.':'O filtro de data/hora considera o registro de cada evento; para jornadas, o início.';
   if(type==='incidents')notice='Período referente à data e hora do sinistro.';
   if(String(currentMembership?.role||'')==='operator'&&['reports','dashboard'].includes(type))notice+=' Perfil Operador: relatório operacional sem dados de manutenção.';
  }
  if(currentCompany?.id!==startCompany||currentUser?.id!==startUser)throw Error('A empresa ou sessão foi alterada durante a geração. Tente novamente.');
  writeWindow(win,printableHtml(title,p,admin?'Administração da plataforma':currentCompany.name||'Empresa',content,notice,singleFuel,vehicleLabel));
  message('Relatório preparado. Na janela aberta, escolha “Salvar como PDF”.');readyToPrint(win);
 }catch(e){console.error('Relatório por aba',e);message('Não foi possível gerar o relatório: '+(e?.message||e),true);if(!win.closed){writeWindow(win,`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="font:15px Arial;padding:28px"><h2>Não foi possível gerar o relatório</h2><p>${esc(e?.message||e)}</p><button onclick="window.close()">Fechar</button></body></html>`);}}
 finally{working=false;if(btn)btn.disabled=false}
}
window.f360rGenerate=()=>generate(false);
window.f360rAdmin=()=>generate(true);
window.f360rClear=()=>{if(byId('f360rStart'))byId('f360rStart').value='';if(byId('f360rEnd'))byId('f360rEnd').value='';message('Período limpo. O próximo relatório poderá incluir todo o histórico disponível.')};
})();
