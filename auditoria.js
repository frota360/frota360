/* Frota360 v8.9.1.10 — Consulta e exportação da auditoria.
 * A origem da verdade é a tabela f360_audit_logs, preenchida por gatilhos SQL.
 * Nenhum evento de auditoria é criado ou alterado pelo navegador.
 */
(function(){
'use strict';
const el=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modules={companies:'Empresas',company_members:'Usuários / permissões',company_subscriptions:'Planos',units:'Unidades',vehicles:'Veículos',vehicle_photos:'Fotos dos veículos',inspections:'Vistorias',inspection_photos:'Fotos das vistorias',refuelings:'Abastecimentos',maintenance_records:'Manutenções',journeys:'Jornadas',f360_pix_invoices:'Cobranças Pix'};
const fields={name:'Nome',active:'Situação',status:'Status',role:'Perfil',unit_id:'Unidade',vehicle_id:'Veículo',odometer:'Odômetro',current_odometer:'KM atual',notes:'Observações',checklist:'Checklist',attachment_path:'Anexo',ticket_path:'Comprovante',plate:'Placa',asset_code:'Patrimônio',prefix:'Prefixo',started_at:'Início',ended_at:'Encerramento',initial_odometer:'KM inicial',final_odometer:'KM final',liters:'Litros',total_amount:'Valor total',price_per_liter:'Preço por litro',amount:'Valor',logo_path:'Logomarca',plan_code:'Plano',subscription_status:'Situação do plano',user_id:'Usuário',full_name:'Nome',photo_type:'Tipo de foto',storage_path:'Arquivo de foto',company_id:'Empresa'};
const actions={INSERT:'Inclusão',UPDATE:'Alteração',DELETE:'Exclusão'};
const LIMIT=150;
const MAX_EXPORT=10000;
const EXPORT_PAGE=500;
let actorNames=new Map(), vehicleNames=new Map(), page=0, total=0, rows=[], cached=[], loading=false, initializedCompany='', latestQuery=0;
const fmtDate=v=>v?new Date(v).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium'}):'—';
const shortId=v=>v?String(v).slice(0,8):'—';
function setMessage(message,error=false){const n=el('f360aMessage');if(n){n.textContent=message;n.classList.toggle('error',error)}}
function canAccess(){return !!(currentUser?.id&&currentCompany?.id&&['owner','admin'].includes(String(currentMembership?.role||'')));}
function refreshAccess(){const nav=el('f360AuditNav');if(nav)nav.style.display=canAccess()?'block':'none';if(!canAccess()&&el('audit')?.classList.contains('active')){const dash=document.querySelector('.nav button[data-screen="dashboard"]');if(dash&&typeof go==='function')go('dashboard',dash)}}
function localDateInput(d){const pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`}
function setDefaults(){const end=new Date(),start=new Date(end.getTime()-30*86400000);el('f360aFrom').value=localDateInput(start);el('f360aTo').value=localDateInput(end)}
function filters(){
 const from=el('f360aFrom').value,to=el('f360aTo').value;
 const a=from?new Date(from):null,b=to?new Date(to):null;
 if((a&&!Number.isFinite(a.getTime()))||(b&&!Number.isFinite(b.getTime())))throw Error('Informe data e hora válidas.');
 if(a&&b&&a>b)throw Error('A data/hora final deve ser posterior à inicial.');
 return {from:a?.toISOString()||'',to:b?.toISOString()||'',action:el('f360aAction').value,module:el('f360aModule').value,actor:el('f360aActor').value,vehicle:el('f360aVehicle').value,fromLabel:from?fmtDate(a):'Início dos registros',toLabel:to?fmtDate(b):'Agora'};
}
function queryTable(table,f){
 let q=SB.from(table).select('id,company_id,actor_id,event_at,action,entity_type,entity_id,vehicle_id,summary,changed_fields',{count:'exact'}).eq('company_id',currentCompany.id);
 if(f.from)q=q.gte('event_at',f.from);if(f.to)q=q.lte('event_at',f.to);
 if(f.action)q=q.eq('action',f.action);if(f.module)q=q.eq('entity_type',f.module);
 if(f.actor==='system')q=q.is('actor_id',null);else if(f.actor)q=q.eq('actor_id',f.actor);
 if(f.vehicle)q=q.eq('vehicle_id',f.vehicle);
 return q.order('event_at',{ascending:false}).order('id',{ascending:false});
}
async function allEvents(f){
 const result=[];
 for(const [table,source] of [['f360_audit_logs','automatic'],['f360_audit_history','historical_snapshot']]){
  // Registros historicos sem ator nao significam uma acao do sistema.
  if(f.actor==='system' && source==='historical_snapshot')continue;
  for(let offset=0;offset<=MAX_EXPORT;offset+=EXPORT_PAGE){
   const {data,error}=await queryTable(table,f).range(offset,offset+EXPORT_PAGE-1);
   if(error)throw error;
   result.push(...(data||[]).map(x=>({...x,source})));
   if(result.length>MAX_EXPORT)throw Error('Mais de 10.000 eventos. Reduza o período ou aplique filtros.');
   if((data||[]).length<EXPORT_PAGE)break;
  }
 }
 return result.sort((a,b)=>new Date(b.event_at)-new Date(a.event_at)||Number(b.id)-Number(a.id));
}
function option(select,value,label){const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.appendChild(opt)}
async function loadChoices(){
 const cid=currentCompany.id;
 if(initializedCompany===cid)return;
 initializedCompany=cid;actorNames=new Map();vehicleNames=new Map();
 const actorSelect=el('f360aActor'),vehicleSelect=el('f360aVehicle');
 actorSelect.replaceChildren();vehicleSelect.replaceChildren();
 option(actorSelect,'','Todos os usuários');option(actorSelect,'system','Sistema / integração');option(vehicleSelect,'','Todos os veículos');
 const [members,vehicles]=await Promise.all([
  SB.from('company_members').select('user_id').eq('company_id',cid).limit(3000),
  SB.from('vehicles').select('id,asset_code,prefix,plate').eq('company_id',cid).order('asset_code',{ascending:true}).limit(3000)
 ]);
 if(members.error)console.warn('Auditoria: membros não disponíveis',members.error.message);
 if(vehicles.error)console.warn('Auditoria: veículos não disponíveis',vehicles.error.message);
 const ids=[...new Set((members.data||[]).map(m=>m.user_id).filter(Boolean))];
 if(currentUser?.id&&!ids.includes(currentUser.id))ids.push(currentUser.id);
 for(let i=0;i<ids.length;i+=75){
  const {data,error}=await SB.from('profiles').select('id,full_name').in('id',ids.slice(i,i+75));
  if(error){console.warn('Auditoria: nomes indisponíveis',error.message);break}
  (data||[]).forEach(p=>actorNames.set(p.id,p.full_name||'Usuário '+shortId(p.id)));
 }
 if(currentUser?.id&&!actorNames.has(currentUser.id))actorNames.set(currentUser.id,currentProfile?.full_name||'Meu usuário');
 for(const id of ids)option(actorSelect,id,actorNames.get(id)||'Usuário '+shortId(id));
 for(const v of vehicles.data||[]){const name=[v.asset_code,v.prefix,v.plate].filter(Boolean).join(' • ')||'Veículo '+shortId(v.id);vehicleNames.set(String(v.id),name);option(vehicleSelect,v.id,name)}
}
function actorName(id,source){return id?(actorNames.get(id)||'Usuário '+shortId(id)):(source==='historical_snapshot'?'Responsável não registrado':'Sistema / integração')}
function vehicleName(id){return id?(vehicleNames.get(String(id))||'Veículo '+shortId(id)):'—'}
function changed(x){return (Array.isArray(x.changed_fields)?x.changed_fields:[]).map(f=>fields[f]||f).join(', ')||'—'}
function actionTag(a){return `<span class="f360a-action ${esc(String(a||'').toLowerCase())}">${esc(actions[a]||a||'—')}</span>`}
function render(){
 el('f360aCount').textContent=total.toLocaleString('pt-BR');
 el('f360aShown').textContent=rows.length.toLocaleString('pt-BR');
 el('f360aLast').textContent=rows.length?fmtDate(rows[0].event_at):'—';
 const tbody=el('f360aBody');
 tbody.innerHTML=rows.length?rows.map(x=>`<tr>
 <td>${esc(fmtDate(x.event_at))}</td>
 <td>${esc(actorName(x.actor_id,x.source))}</td>
 <td>${actionTag(x.action)}${x.source==='historical_snapshot'?'<small>Histórico reconstruído</small>':'<small>Registro automático</small>'}</td>
 <td>${esc(modules[x.entity_type]||x.entity_type)}</td>
 <td><b>${esc(x.summary||'Registro '+shortId(x.entity_id))}</b><small>Identificador: ${esc(shortId(x.entity_id))}${x.vehicle_id?' · '+esc(vehicleName(x.vehicle_id)):''}</small></td>
 <td>${esc(changed(x))}</td>
 </tr>`).join(''):`<tr><td colspan="6" style="padding:30px;text-align:center;color:#64748b">Nenhum evento de auditoria encontrado para os filtros.</td></tr>`;
 el('f360aMore').style.display=rows.length<total?'inline-block':'none';
 el('f360aPosition').textContent=`Exibindo ${rows.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} registros`;
}
function dbError(error){
 const code=String(error?.code||'');
 if(['42P01','PGRST205','PGRST116'].includes(code)||/f360_audit_(logs|history).*(not found|does not exist|schema cache)/i.test(error?.message||''))
  return 'A auditoria atual ou histórica ainda não foi ativada no Supabase. Verifique os arquivos SQL correspondentes antes de publicar esta versão.';
 if(code==='42501'||/permission denied/i.test(error?.message||''))return 'Sem permissão para consultar a auditoria. Verifique seu perfil de administrador e as políticas de acesso no Supabase.';
 return 'Não foi possível consultar a auditoria: '+(error?.message||'erro desconhecido');
}
async function load(reset=true){
 if(!canAccess()){setMessage('Acesso permitido apenas aos administradores da empresa.',true);return}
 if(loading)return;
 let f;try{f=filters()}catch(e){setMessage(e.message,true);return}
 loading=true;const ticket=++latestQuery;const btn=el('f360aSearch'),more=el('f360aMore');btn.disabled=true;more.disabled=true;
 if(reset){page=0;rows=[];cached=[];total=0;render()}
 setMessage('Consultando auditoria atual e histórica...');
 try{
  if(reset)cached=await allEvents(f);
  if(ticket!==latestQuery||!canAccess())return;
  page++;total=cached.length;rows=cached.slice(0,page*LIMIT);render();
  setMessage(total?`Consulta concluída: ${total} eventos, incluindo inclusões históricas identificadas.`:'Nenhum evento encontrado nos filtros.');
 }catch(e){console.warn('Auditoria',e);setMessage(dbError(e),true)}
 finally{loading=false;btn.disabled=false;more.disabled=false}
}
async function open(){
 if(!canAccess())return;
 const toolbar=el('f360rToolbar');if(toolbar)toolbar.style.display='none';
 if(!el('f360aFrom').value&&!el('f360aTo').value)setDefaults();
 try{await loadChoices()}catch(e){setMessage('Não foi possível carregar todos os filtros: '+e.message,true)}
 await load(true);
}
function leave(){const toolbar=el('f360rToolbar');if(toolbar)toolbar.style.display=''}
function clear(){
 ['f360aFrom','f360aTo','f360aAction','f360aModule','f360aActor','f360aVehicle'].forEach(id=>{if(el(id))el(id).value=''});
 load(true);
}
function reportHtml(f,data,company){
 const created=fmtDate(new Date());
 const styles=`body{font:12px Arial,sans-serif;color:#17243b;margin:0;padding:24px}h1{margin:0;font-size:24px;color:#102239}h2{margin:22px 0 9px;font-size:16px}.head{display:flex;justify-content:space-between;gap:20px;border-bottom:3px solid #102239;padding-bottom:14px}.muted{color:#64748b;font-size:11px}.filters{background:#f1f5f9;border-radius:8px;padding:12px;margin:16px 0;line-height:1.8}.stats{display:flex;gap:14px;margin:12px 0}.stat{border:1px solid #cbd5e1;border-radius:8px;padding:10px;min-width:130px}.stat b{display:block;font-size:18px;margin-top:4px}table{width:100%;border-collapse:collapse;font-size:10px;table-layout:fixed}th{background:#e2e8f0;text-align:left;color:#334155;padding:8px}td{padding:8px;vertical-align:top;border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere}tr{break-inside:avoid}thead{display:table-header-group}.foot{margin-top:24px;padding-top:9px;border-top:1px solid #cbd5e1;color:#64748b;font-size:10px}.printbar{position:sticky;top:0;background:#102239;color:#fff;padding:10px;margin:-24px -24px 20px;display:flex;align-items:center;justify-content:space-between}.printbar button{border:0;border-radius:7px;padding:9px 14px;cursor:pointer;font-weight:bold}.tag{font-weight:bold}@media print{.printbar{display:none}body{padding:0}table{width:100%;table-layout:fixed;font-size:10px}th,td{padding:4px;overflow-wrap:anywhere}.foot{margin-top:6px}@page{size:A4 portrait;margin:9mm}}`;
 const filtersText=[`Período: ${f.fromLabel} até ${f.toLabel}`,`Ação: ${actions[f.action]||'Todas'}`,`Módulo: ${modules[f.module]||'Todos'}`,`Usuário: ${f.actor==='system'?'Sistema / integração':f.actor?actorName(f.actor):'Todos'}`,`Veículo: ${f.vehicle?vehicleName(f.vehicle):'Todos'}`].map(esc).join(' | ');
 const body=data.length?data.map(x=>`<tr><td>${esc(fmtDate(x.event_at))}</td><td>${esc(actorName(x.actor_id,x.source))}</td><td><b>${esc(actions[x.action]||x.action)}</b><br><span class="muted">${x.source==='historical_snapshot'?'Histórico reconstruído':'Auditoria automática'}</span></td><td>${esc(modules[x.entity_type]||x.entity_type)}</td><td>${esc(x.summary||shortId(x.entity_id))}${x.vehicle_id?'<br><span class="muted">'+esc(vehicleName(x.vehicle_id))+'</span>':''}</td><td>${esc(changed(x))}</td></tr>`).join(''):'<tr><td colspan="6">Nenhum registro no período.</td></tr>';
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Frota360 — Auditoria</title><style>${styles}</style></head><body><div class="printbar"><span>Relatório pronto. Selecione “Salvar como PDF” na impressão.</span><div><button onclick="window.print()">Imprimir / Salvar PDF</button> <button onclick="window.close()">Fechar</button></div></div><div class="head"><div><h1>Frota360 — Relatório de Auditoria</h1><div class="muted">Histórico de inclusões, alterações e exclusões</div></div><div><b>${esc(company)}</b><div class="muted">Emitido em ${esc(created)}<br>Versão 8.9.1.12</div></div></div><div class="filters">${filtersText}</div><div class="stats"><div class="stat"><span>Eventos no filtro</span><b>${data.length.toLocaleString('pt-BR')}</b></div><div class="stat"><span>Inclusões</span><b>${data.filter(x=>x.action==='INSERT').length}</b></div><div class="stat"><span>Alterações</span><b>${data.filter(x=>x.action==='UPDATE').length}</b></div><div class="stat"><span>Exclusões</span><b>${data.filter(x=>x.action==='DELETE').length}</b></div></div><h2>Histórico de eventos</h2><table><thead><tr><th style="width:16%">Data / hora</th><th style="width:16%">Responsável</th><th style="width:10%">Ação</th><th style="width:14%">Módulo</th><th style="width:23%">Registro</th><th style="width:21%">Campos alterados</th></tr></thead><tbody>${body}</tbody></table><div class="foot">Frota360 • Relatório emitido a partir dos registros de auditoria disponíveis para a empresa autenticada. Inclusões históricas são reconstruídas a partir de registros existentes; não equivalem a logs originais. Os valores antigos e novos não são armazenados.</div></body></html>`;
}
async function exportPdf(){
 if(!canAccess()){setMessage('Acesso negado.',true);return}
 let f;try{f=filters()}catch(e){setMessage(e.message,true);return}
 const win=window.open('','_blank');if(!win){setMessage('Permita pop-ups para abrir o relatório PDF.',true);return}
 win.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="font:16px Arial;padding:28px">Preparando o relatório de auditoria...</body></html>');win.document.close();
 const btn=el('f360aPdf'),startCompany=currentCompany.id,startUser=currentUser.id;btn.disabled=true;setMessage('Consultando todos os eventos do filtro para gerar o PDF...');
 try{
  const all=await allEvents(f);
  if(currentCompany?.id!==startCompany||currentUser?.id!==startUser)throw Error('A empresa ou sessão mudou durante a geração. Refaça a consulta.');
  win.document.open();win.document.write(reportHtml(f,all,currentCompany.name||'Empresa'));win.document.close();
  setMessage(`Relatório com ${all.length.toLocaleString('pt-BR')} eventos preparado. Escolha “Salvar como PDF” na janela de impressão.`);
  win.focus();setTimeout(()=>{if(!win.closed)win.print()},400);
 }catch(e){setMessage(dbError(e),true);if(!win.closed){win.document.open();win.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="font:15px Arial;padding:30px"><h2>Não foi possível gerar o relatório</h2><p>'+esc(dbError(e))+'</p><button onclick="window.close()">Fechar</button></body></html>');win.document.close()}}
 finally{btn.disabled=false}
}
window.f360AuditCanAccess=canAccess;
window.f360AuditRefreshAccess=refreshAccess;
window.f360AuditOpen=open;
window.f360AuditLeave=leave;
window.f360AuditLoad=()=>load(true);
window.f360AuditMore=()=>load(false);
window.f360AuditClear=clear;
window.f360AuditPDF=exportPdf;
refreshAccess();
})();
