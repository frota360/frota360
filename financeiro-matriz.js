/* Frota360 v8.9.1.3 — Painel financeiro da matriz.
 * Somente administradores da plataforma: autorização por RPC is_platform_admin
 * e proteção real das consultas por RLS no Supabase.
 * Dados de recebimento são apenas cobranças Pix confirmadas manualmente.
 */
let f360MatrizAuthorized=false;
let f360MatrizInvoices=[];
let f360MatrizCompanies=[];
let f360MatrizLoaded=false;
let f360MatrizRequestSeq=0;
let f360MatrizVisibleRows=100;

function f360MatrizEscape(v){
 return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function f360MatrizMonthOfDate(v){
 if(!v)return '';
 const d=new Date(v);
 if(Number.isNaN(d.getTime()))return '';
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Recife',year:'numeric',month:'2-digit'}).formatToParts(d);
 const year=parts.find(p=>p.type==='year')?.value;
 const month=parts.find(p=>p.type==='month')?.value;
 return year&&month?`${year}-${month}`:'';
}
function f360MatrizMoney(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});}
function f360MatrizCompanyName(id){return f360MatrizCompanies.find(c=>c.id===id)?.name||'Empresa não identificada';}
function f360MatrizMonthLabel(month){return /^\d{4}-\d{2}$/.test(month)?`${month.slice(5)}/${month.slice(0,4)}`:'Todo o histórico';}
function f360MatrizMonthBack(month,back){
 const [year,m]=month.split('-').map(Number);
 const d=new Date(Date.UTC(year,m-1-back,1));
 return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
}
function f360MatrizSetMessage(message,error=false){
 const el=document.getElementById('f360MatrizMessage');
 if(!el)return;
 el.textContent=message;
 el.classList.toggle('error',error);
}
function f360MatrizAuthorize(allow){
 const authorized=allow===true&&Boolean(currentUser?.id);
 if(authorized===f360MatrizAuthorized)return;
 f360MatrizAuthorized=authorized;
 const tabs=document.getElementById('f360MatrizTabs');
 if(tabs)tabs.classList.toggle('hidden',!authorized);
 if(!authorized){
  ++f360MatrizRequestSeq;
  f360MatrizInvoices=[];f360MatrizCompanies=[];f360MatrizLoaded=false;
  f360MatrizSelectTab('frota');
 }else{
  const month=document.getElementById('f360MatrizMonth');
  if(month&&!month.value)month.value=typeof f360PixMonth==='function'?f360PixMonth():new Date().toISOString().slice(0,7);
 }
}
function f360MatrizSelectTab(tab){
 const finance=tab==='financeiro'&&f360MatrizAuthorized;
 document.getElementById('f360FleetDashboardContent')?.classList.toggle('hidden',finance);
 document.getElementById('f360MatrizFinance')?.classList.toggle('hidden',!finance);
 document.getElementById('f360MatrizTabFrota')?.classList.toggle('active',!finance);
 document.getElementById('f360MatrizTabFinance')?.classList.toggle('active',finance);
 document.getElementById('f360MatrizTabFrota')?.setAttribute('aria-selected',String(!finance));
 document.getElementById('f360MatrizTabFinance')?.setAttribute('aria-selected',String(finance));
 if(finance)f360MatrizLoad();
}
function f360MatrizClearMonth(){
 if(!f360MatrizAuthorized)return;
 document.getElementById('f360MatrizMonth').value='';
 f360MatrizRender();
}
async function f360MatrizLoad(){
 if(!f360MatrizAuthorized||!currentUser?.id)return;
 const userId=currentUser.id;
 const seq=++f360MatrizRequestSeq;
 f360MatrizSetMessage('Atualizando cobranças e recebimentos...');
 try{
  // Paginação para não truncar o histórico nas primeiras 250 cobranças.
  const pageSize=500, maxRows=50000;
  const [companiesResult]=await Promise.all([SB.rpc('platform_list_companies')]);
  if(companiesResult.error)throw companiesResult.error;
  const companies=companiesResult.data||[];
  const invoices=[];
  for(let offset=0;offset<maxRows;offset+=pageSize){
   const {data,error}=await SB.from('f360_pix_invoices')
    .select('id,company_id,reference_month,vehicle_count,amount,status,reported_at,confirmed_at,created_at')
    .order('reference_month',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:true})
    .range(offset,offset+pageSize-1);
   if(error)throw error;
   if(!f360MatrizAuthorized||currentUser?.id!==userId||seq!==f360MatrizRequestSeq)return;
   invoices.push(...(data||[]));
   if((data||[]).length<pageSize)break;
   if(offset+pageSize>=maxRows)throw new Error('O histórico excede 50 mil cobranças. Solicite um relatório paginado para evitar totais incompletos.');
  }
  if(!f360MatrizAuthorized||currentUser?.id!==userId||seq!==f360MatrizRequestSeq)return;
  f360MatrizInvoices=invoices;
  f360MatrizCompanies=companies;
  f360MatrizLoaded=true;
  const select=document.getElementById('f360MatrizCompany');
  const old=select.value;
  select.innerHTML='<option value="">Todas as empresas</option>'+companies.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'))
   .map(c=>`<option value="${f360MatrizEscape(c.id)}">${f360MatrizEscape(c.name)}</option>`).join('');
  if(companies.some(c=>c.id===old))select.value=old;
  f360MatrizRender();
  f360MatrizSetMessage(`${invoices.length} cobrança(s) carregada(s). Atualizado em ${new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.`);
 }catch(e){
  if(seq!==f360MatrizRequestSeq)return;
  f360MatrizLoaded=false;
  f360MatrizSetMessage('Não foi possível consultar os recebimentos: '+(e?.message||e),true);
 }
}
function f360MatrizFiltered(){
 const company=document.getElementById('f360MatrizCompany')?.value||'';
 const month=document.getElementById('f360MatrizMonth')?.value||'';
 const status=document.getElementById('f360MatrizStatus')?.value||'';
 const scope=f360MatrizInvoices.filter(x=>!company||x.company_id===company);
 const reference=scope.filter(x=>!month||String(x.reference_month).slice(0,7)===month);
 const visible=reference.filter(x=>!status||x.status===status);
 return {company,month,status,scope,reference,visible};
}
function f360MatrizRender(resetCount=true){
 if(!f360MatrizAuthorized||!f360MatrizLoaded)return;
 if(resetCount)f360MatrizVisibleRows=100;
 const {company,month,scope,reference,visible}=f360MatrizFiltered();
 const paid=scope.filter(x=>x.status==='paid');
 const receivedAll=paid.reduce((s,x)=>s+Number(x.amount||0),0);
 const receivedMonth=paid.filter(x=>!month||f360MatrizMonthOfDate(x.confirmed_at)===month)
  .reduce((s,x)=>s+Number(x.amount||0),0);
 const due=reference.filter(x=>x.status==='pending'||x.status==='reported').reduce((s,x)=>s+Number(x.amount||0),0);
 const reported=reference.filter(x=>x.status==='reported').length;
 const issued=reference.reduce((s,x)=>s+Number(x.amount||0),0);
 const receivedRef=reference.filter(x=>x.status==='paid').reduce((s,x)=>s+Number(x.amount||0),0);
 const companies=new Set(reference.map(x=>x.company_id)).size;
 const put=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v;};
 put('f360MatrizReceivedMonth',f360MatrizMoney(receivedMonth));
 put('f360MatrizReceivedAll',f360MatrizMoney(receivedAll));
 put('f360MatrizDue',f360MatrizMoney(due));
 put('f360MatrizReview',String(reported));
 put('f360MatrizIssued',f360MatrizMoney(issued));
 put('f360MatrizCompanies',String(companies));
 put('f360MatrizReceivedRef',f360MatrizMoney(receivedRef));
 const title=document.querySelector('#f360MatrizReceivedMonth')?.parentElement?.querySelector('span');
 if(title)title.textContent=month?'Recebido no mês':'Total recebido no período';
 put('f360MatrizPeriodHint',month?`Competência: ${f360MatrizMonthLabel(month)}. Recebido no mês usa a data de confirmação, enquanto “a receber” considera a competência. O filtro de situação afeta apenas a tabela.`:'Todo o histórico. Os valores recebidos usam a data de confirmação e os pendentes incluem todas as competências. O filtro de situação afeta apenas a tabela.');
 f360MatrizRenderChart(paid,month);
 f360MatrizRenderRows(visible);
}
function f360MatrizRenderChart(paid,month){
 const target=document.getElementById('f360MatrizChart');
 if(!target)return;
 const end=/^\d{4}-(0[1-9]|1[0-2])$/.test(month)?month:(typeof f360PixMonth==='function'?f360PixMonth():new Date().toISOString().slice(0,7));
 const months=Array.from({length:6},(_,i)=>f360MatrizMonthBack(end,5-i));
 const amounts=months.map(m=>paid.filter(x=>f360MatrizMonthOfDate(x.confirmed_at)===m).reduce((s,x)=>s+Number(x.amount||0),0));
 const max=Math.max(...amounts,0);
 if(max===0){target.innerHTML='<div class="f360m-no-data">Nenhum recebimento confirmado nesses seis meses.</div>';return;}
 target.innerHTML=months.map((m,i)=>`<div class="f360m-chart-col" title="${f360MatrizMonthLabel(m)}: ${f360MatrizMoney(amounts[i])}">
  <span class="f360m-chart-value">${amounts[i]?f360MatrizMoney(amounts[i]):'—'}</span>
  <div class="f360m-chart-track"><div class="f360m-chart-bar" style="height:${Math.round(amounts[i]/max*100)}%"></div></div>
  <span class="f360m-chart-label">${m.slice(5)}/${m.slice(2,4)}</span></div>`).join('');
}
function f360MatrizRenderRows(rows){
 const body=document.getElementById('f360MatrizRows');
 if(!body)return;
 const state={paid:'Confirmado',reported:'A conferir',pending:'Aguardando'};
 const sorted=rows.slice().sort((a,b)=>String(b.reference_month).localeCompare(String(a.reference_month))||String(b.created_at).localeCompare(String(a.created_at)));
 const current=sorted.slice(0,f360MatrizVisibleRows);
 body.innerHTML=current.map(x=>{
  const id=/^[0-9a-f-]{36}$/i.test(String(x.company_id))?x.company_id:'';
  const date=x.confirmed_at?new Date(x.confirmed_at).toLocaleDateString('pt-BR',{timeZone:'America/Recife'}):'—';
  return `<tr><td data-label="Empresa"><strong>${f360MatrizEscape(f360MatrizCompanyName(x.company_id))}</strong></td>
   <td data-label="Referência">${f360MatrizEscape(f360MatrizMonthLabel(String(x.reference_month).slice(0,7)))}</td>
   <td data-label="Veículos">${Number(x.vehicle_count)||0}</td>
   <td data-label="Valor"><strong>${f360MatrizMoney(x.amount)}</strong></td>
   <td data-label="Situação"><span class="f360m-status ${['paid','reported','pending'].includes(x.status)?x.status:'pending'}">${state[x.status]||'Pendente'}</span></td>
   <td data-label="Confirmado em">${date}</td>
   <td data-label="Ação"><button type="button" onclick="f360MatrizOpenCompany('${id}')">Detalhes</button></td></tr>`;
 }).join('')||'<tr><td colspan="7" class="f360m-no-data">Nenhuma cobrança encontrada para esses filtros. Empresas sem cobrança emitida não aparecem nesta tabela.</td></tr>';
 const count=document.getElementById('f360MatrizCount');
 if(count)count.textContent=sorted.length===current.length?`${sorted.length} cobrança(s)`:`${current.length} de ${sorted.length} cobranças`;
 const more=document.getElementById('f360MatrizMore');
 if(more)more.classList.toggle('hidden',current.length>=sorted.length);
}
function f360MatrizShowMore(){f360MatrizVisibleRows+=100;f360MatrizRender(false);}
async function f360MatrizOpenAdmin(){
 if(!f360MatrizAuthorized)return;
 if(typeof v88Open==='function')await v88Open('pix');
}
async function f360MatrizOpenCompany(companyId){
 if(!f360MatrizAuthorized||!companyId)return;
 await f360MatrizOpenAdmin();
 const picker=document.getElementById('f360PixAdminCompany');
 if(picker){picker.value=companyId;if(typeof f360PixAdminRender==='function')f360PixAdminRender();}
 const month=document.getElementById('f360MatrizMonth')?.value;
 if(month)document.getElementById('f360PixAdminMonth').value=month;
}
function f360MatrizExportCsv(){
 if(!f360MatrizAuthorized||!f360MatrizLoaded)return;
 const {visible}=f360MatrizFiltered();
 if(!visible.length){f360MatrizSetMessage('Não há cobranças nos filtros selecionados para exportar.');return;}
 const safe=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const lines=[['Empresa','Competência','Veículos','Valor (R$)','Situação','Confirmado em'].map(safe).join(';')];
 for(const x of visible){
  const confirmed=x.confirmed_at?new Date(x.confirmed_at).toLocaleDateString('pt-BR',{timeZone:'America/Recife'}):'';
  lines.push([f360MatrizCompanyName(x.company_id),String(x.reference_month).slice(0,7),x.vehicle_count,Number(x.amount||0).toFixed(2).replace('.',','),x.status,confirmed].map(safe).join(';'));
 }
 const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='Frota360_Recebimentos_Matriz_'+(document.getElementById('f360MatrizMonth')?.value||'historico')+'.csv';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 f360MatrizSetMessage(`${visible.length} cobrança(s) exportada(s) para CSV.`);
}
function f360MatrizRefreshAfterPayment(){
 if(f360MatrizAuthorized&&f360MatrizLoaded)f360MatrizLoad();
}
window.f360MatrizAuthorize=f360MatrizAuthorize;
window.f360MatrizRefreshAfterPayment=f360MatrizRefreshAfterPayment;
