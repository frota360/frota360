/* Frota360 v8.9.1.4 - Relatorio financeiro mensal da matriz.
 * Impressao nativa: no navegador, selecionar "Salvar como PDF".
 * Somente administradores da plataforma. Consulta novamente antes de imprimir.
 * Valores recebidos = cobrancas Pix confirmadas manualmente no Frota360.
 */
(function(){
'use strict';
let reportBusy=false;
const money = value => f360MatrizMoney(value);
const esc = value => f360MatrizEscape(value);
const sum = (rows, predicate=()=>true) => rows.filter(predicate).reduce((total,row)=>total+Number(row.amount||0),0);
const count = (rows, predicate=()=>true) => rows.filter(predicate).length;
const formatDate = value => {
 if(!value)return '—';
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'—':new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Recife',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(date);
};
const statusText = status => ({paid:'Recebido',reported:'Informado - a conferir',pending:'Aguardando pagamento'})[status]||'Não identificado';
const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
function reportData(month,companyId,rows,companies,generatedAt=new Date()){
 if(!validMonth(month))throw new Error('Selecione um mês de referência válido.');
 const scoped=rows.filter(row=>!companyId||row.company_id===companyId);
 const reference=scoped.filter(row=>String(row.reference_month).slice(0,7)===month);
 const receivedMonth=scoped.filter(row=>row.status==='paid'&&f360MatrizMonthOfDate(row.confirmed_at)===month);
 const companyMap=new Map(companies.map(company=>[company.id,company.name]));
 const name=id=>companyMap.get(id)||'Empresa não identificada';
 const groupMap=new Map();
 for(const invoice of reference){
  const id=invoice.company_id;
  if(!groupMap.has(id))groupMap.set(id,{id,name:name(id),rows:[],vehicles:0,billed:0,received:0,pending:0,reported:0});
  const group=groupMap.get(id);
  const amount=Number(invoice.amount||0);
  group.rows.push(invoice);
  group.vehicles+=Number(invoice.vehicle_count||0);
  group.billed+=amount;
  if(invoice.status==='paid')group.received+=amount;
  else group.pending+=amount;
  if(invoice.status==='reported')group.reported+=amount;
 }
 const groups=Array.from(groupMap.values()).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const details=reference.slice().sort((a,b)=>name(a.company_id).localeCompare(name(b.company_id),'pt-BR')||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 return {
  month,companyId,companyName:companyId?(companyMap.get(companyId)||'Empresa não identificada'):'Todas as empresas',
  generatedAt,reference,receivedMonth,groups,details,
  billed:sum(reference),received:sum(reference,r=>r.status==='paid'),
  outstanding:sum(reference,r=>r.status!=='paid'),
  toReview:sum(reference,r=>r.status==='reported'),
  receivedByDate:sum(receivedMonth),
  paidCount:count(reference,r=>r.status==='paid'),
  pendingCount:count(reference,r=>r.status==='pending'),
  reportedCount:count(reference,r=>r.status==='reported'),
  vehicles:reference.reduce((total,row)=>total+Number(row.vehicle_count||0),0)
 };
}
function reportHtml(data,logoUrl){
 const {month,companyName,generatedAt,reference,groups,details}=data;
 const ref=f360MatrizMonthLabel(month);
 const gen=formatDate(generatedAt);
 const rows=groups.map(g=>`<tr>
   <td class="name">${esc(g.name)}</td><td class="num">${g.vehicles}</td>
   <td class="num">${money(g.billed)}</td><td class="num good">${money(g.received)}</td>
   <td class="num due">${money(g.pending)}</td></tr>`).join('');
 const detailsHtml=details.map(row=>`<tr>
  <td class="name">${esc(data.groups.find(g=>g.id===row.company_id)?.name||'Empresa não identificada')}</td>
  <td class="num">${Number(row.vehicle_count)||0}</td><td class="num">${money(row.amount)}</td>
  <td><span class="state ${['paid','pending','reported'].includes(row.status)?row.status:'pending'}">${esc(statusText(row.status))}</span></td>
  <td>${esc(formatDate(row.confirmed_at))}</td></tr>`).join('');
 const companyScope=data.companyId?`Empresa: ${esc(companyName)}`:'Consolidado de todas as empresas';
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Frota360 - Relatório Financeiro - ${esc(ref)}</title><style>
 @page{size:A4 portrait;margin:10mm 11mm 12mm}
 *{box-sizing:border-box}html,body{margin:0;padding:0;background:#edf2f7;color:#15263b;font:12px/1.5 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 body{padding:25px}.paper{max-width:900px;margin:auto;background:#fff;padding:0 0 22px;box-shadow:0 7px 28px #1c2d4418}
 .head{background:linear-gradient(112deg,#0b1b2e,#153c58);padding:22px 25px;color:#fff;display:flex;gap:17px;align-items:center;justify-content:space-between}
 .head img{height:64px;width:64px;object-fit:contain;border-radius:50%;background:#061424}
 .brand{display:flex;align-items:center;gap:12px}.brand-title{font-size:22px;font-weight:900;letter-spacing:.4px}.brand-sub{font-size:11px;color:#bbd2e4;margin-top:3px}
 .head-right{text-align:right;font-size:11px;color:#c5d8e5}.head-right strong{display:block;color:#fff;font-size:15px;margin-top:5px}
 .stripe{height:5px;background:linear-gradient(90deg,#0d9488,#20b8c2,#60a5fa)}.body{padding:24px 25px 0}
 .kicker{font-size:10px;letter-spacing:1.3px;text-transform:uppercase;color:#0f766e;font-weight:900}
 h1{font-size:23px;margin:4px 0 4px;color:#10243b;line-height:1.2}h2{font-size:15px;color:#112c45;margin:16px 0 8px;border-left:4px solid #0d9488;padding-left:9px}
 .sub{font-size:11px;color:#64748b;margin:0 0 13px}.meta{display:flex;gap:8px;flex-wrap:wrap;margin:9px 0 13px}
 .pill{border-radius:8px;background:#edf4f9;color:#334e68;font-size:11px;padding:7px 10px;font-weight:700}
 .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:13px 0 9px}
 .kpi{border:1px solid #e0e9f0;border-radius:11px;padding:10px 10px;background:#f9fbfd;min-height:69px}
 .kpi span{display:block;font-size:10px;color:#64748b;font-weight:800;text-transform:uppercase;line-height:1.4}
 .kpi b{display:block;font-size:17px;margin-top:7px;color:#15283d;overflow-wrap:anywhere}
 .kpi.good{border-top:3px solid #059669}.kpi.good b{color:#047857}.kpi.due{border-top:3px solid #d97706}.kpi.due b{color:#a16207}
 .stats{display:flex;flex-wrap:wrap;gap:8px;margin:9px 0}.stat{background:#edf5f7;border-radius:7px;padding:6px 9px;font-size:11px;color:#36536a}
 .stat b{color:#10243b}.cash{border:1px solid #b8e5dc;background:#eefbf7;border-radius:10px;padding:10px 13px;display:flex;justify-content:space-between;align-items:center;gap:12px}
 .cash strong{font-size:20px;color:#047857}.cash p{margin:4px 0 0;color:#57746f;font-size:10px}
 table{border-collapse:collapse;width:100%;font-size:10.5px}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
 th{text-align:left;background:#eaf1f7;color:#35536e;font-size:9px;text-transform:uppercase;letter-spacing:.3px;padding:10px 7px}
 td{padding:7px 7px;border-bottom:1px solid #e8edf2;vertical-align:middle}td.name{font-weight:700;color:#19334a;max-width:190px;overflow-wrap:anywhere}
 .num{text-align:right;white-space:nowrap}.good{color:#047857}.due{color:#a16207}
 tfoot td{background:#eef4f8;font-weight:800;color:#10243b;border-top:2px solid #b8cbd9}
 .state{display:inline-block;border-radius:15px;padding:3px 6px;font-size:9px;font-weight:700;white-space:nowrap}
 .state.paid{background:#dcfce7;color:#166534}.state.reported{background:#dbeafe;color:#1d4ed8}.state.pending{background:#fef3c7;color:#92400e}
 .empty{border:1px dashed #cbd5e1;border-radius:10px;padding:20px;text-align:center;color:#64748b;background:#f8fafc}
 .notes{background:#f3f7fa;border-left:3px solid #94a3b8;padding:9px 11px;font-size:10px;color:#536679;margin-top:12px;line-height:1.55}
 .foot{font-size:9px;color:#64748b;margin-top:13px;border-top:1px solid #dce5ec;padding-top:11px;display:flex;justify-content:space-between;gap:15px}
 .print-action{margin:18px auto;display:flex;justify-content:center;gap:10px}.print-action button{background:#0f766e;border:0;color:#fff;border-radius:8px;padding:12px 18px;font-weight:800;cursor:pointer}
 .print-action button.secondary{background:#334155}
 @media print{html,body{background:#fff}body{padding:0}.paper{max-width:none;box-shadow:none;padding:0}.head{padding:14px 20px}.body{padding:14px 20px 0}.print-action{display:none}.kpis{gap:8px}.kpi{min-height:62px}.kpi b{font-size:15px}h2{break-after:avoid;page-break-after:avoid}.cash,.kpi,.meta,.stats,.notes,.foot{break-inside:avoid;page-break-inside:avoid}}
 @media screen and (max-width:650px){body{padding:8px}.head{padding:15px}.head img{width:46px;height:46px}.brand-title{font-size:18px}.body{padding:15px}.kpis{grid-template-columns:1fr 1fr}.kpi b{font-size:15px}.cash{flex-direction:column;align-items:flex-start}.num{white-space:normal}}
 </style></head><body>
 <div class="paper"><header class="head"><div class="brand"><img src="${esc(logoUrl)}" alt="Logo Frota360"><div><div class="brand-title">FROTA360</div><div class="brand-sub">Gestão inteligente de frotas • Administração</div></div></div>
 <div class="head-right">RELATÓRIO FINANCEIRO<strong>${esc(ref)}</strong></div></header><div class="stripe"></div>
 <div class="body"><div class="kicker">Controle de mensalidades Pix</div><h1>Demonstrativo financeiro mensal</h1>
 <p class="sub">Cobranças de R$ 39,90 por veículo • Confirmação manual de recebimentos</p>
 <div class="meta"><span class="pill">Competência: ${esc(ref)}</span><span class="pill">${companyScope}</span><span class="pill">Emitido em: ${esc(gen)} (PE)</span></div>
 <div class="kpis"><div class="kpi"><span>Faturamento emitido</span><b>${money(data.billed)}</b></div>
 <div class="kpi good"><span>Recebido da competência</span><b>${money(data.received)}</b></div>
 <div class="kpi due"><span>Em aberto</span><b>${money(data.outstanding)}</b></div>
 <div class="kpi"><span>Informado, a conferir</span><b>${money(data.toReview)}</b></div></div>
 <div class="stats"><span class="stat"><b>${reference.length}</b> cobrança(s)</span><span class="stat"><b>${groups.length}</b> empresa(s) com cobrança</span><span class="stat"><b>${data.vehicles}</b> veículo(s) faturado(s)</span><span class="stat"><b>${data.paidCount}</b> confirmado(s)</span><span class="stat"><b>${data.pendingCount}</b> pendente(s)</span><span class="stat"><b>${data.reportedCount}</b> a conferir</span></div>
 <h2>Entradas confirmadas no mês</h2><div class="cash"><div><b>Pix confirmado entre o primeiro e o último dia de ${esc(ref)}</b>
 <p>Inclui pagamentos de outras competências confirmados neste mês.</p></div><strong>${money(data.receivedByDate)}</strong></div>
 <h2>Demonstrativo por empresa</h2>
 ${groups.length?`<table><thead><tr><th>Empresa</th><th class="num">Veículos</th><th class="num">Faturado</th><th class="num">Recebido</th><th class="num">Em aberto</th></tr></thead><tbody>${rows}</tbody>
 <tfoot><tr><td>TOTAL</td><td class="num">${data.vehicles}</td><td class="num">${money(data.billed)}</td><td class="num">${money(data.received)}</td><td class="num">${money(data.outstanding)}</td></tr></tfoot></table>`:
 `<div class="empty">Não há cobranças emitidas para esta competência e seleção de empresa.</div>`}
 <h2>Lançamentos detalhados</h2>
 ${details.length?`<table><thead><tr><th>Empresa</th><th class="num">Veículos</th><th class="num">Valor</th><th>Situação</th><th>Confirmado em</th></tr></thead><tbody>${detailsHtml}</tbody></table>`:
 `<div class="empty">Nenhum lançamento registrado para o período.</div>`}
 <div class="notes"><b>Critérios do relatório.</b> Faturamento emitido: somente cobranças registradas no Frota360 para a competência selecionada. Recebido da competência: cobranças com status <b>Recebido</b>, independentemente da data da confirmação. Em aberto: cobranças aguardando pagamento ou informadas pelo cliente, mas ainda não confirmadas. Entradas confirmadas no mês: soma por data de confirmação do Pix, podendo incluir outras competências. Empresas sem cobrança emitida não entram no faturamento. Este demonstrativo é gerencial e não substitui extrato bancário, nota fiscal ou documento contábil.</div>
 <div class="foot"><span>Frota360 • Relatório gerencial • Acesso restrito à Administração</span><span>Gerado em ${esc(gen)} • ${esc(ref)}</span></div></div></div>
 <div class="print-action"><button type="button" onclick="window.print()">Imprimir / Salvar como PDF</button><button type="button" class="secondary" onclick="window.close()">Fechar</button></div>
 </body></html>`;
}
async function f360MatrizExportPdf(){
 if(reportBusy)return;
 if(!f360MatrizAuthorized||!currentUser?.id){f360MatrizSetMessage('Apenas a Administração da plataforma pode gerar este relatório.',true);return;}
 const month=document.getElementById('f360MatrizMonth')?.value||'';
 const companyId=document.getElementById('f360MatrizCompany')?.value||'';
 if(!validMonth(month)){
  f360MatrizSetMessage('Selecione uma competência (mês) para gerar o relatório financeiro em PDF.',true);
  document.getElementById('f360MatrizMonth')?.focus();return;
 }
 // Abrir durante o clique do usuário para não bloquear por pop-up após await.
 const popup=window.open('','_blank');
 if(!popup){f360MatrizSetMessage('Seu navegador bloqueou a janela do relatório. Permita pop-ups do Frota360 e tente novamente.',true);return;}
 popup.opener=null;
 popup.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Preparando relatório financeiro</title></head><body style="font:16px Arial;padding:30px;color:#15344a">Carregando os dados financeiros atualizados...</body></html>');
 popup.document.close();
 reportBusy=true;
 const button=document.getElementById('f360MatrizPdf');
 if(button)button.disabled=true;
 const userId=currentUser.id;
 try{
  // Não usar dados antigos em relatórios financeiros: atualizar diretamente do Supabase.
  await f360MatrizLoad();
  if(!f360MatrizAuthorized||currentUser?.id!==userId||!f360MatrizLoaded)throw new Error('Não foi possível atualizar os dados ou a sessão expirou.');
  const data=reportData(month,companyId,f360MatrizInvoices,f360MatrizCompanies);
  let logo=location.origin&&location.origin!=='null'?location.origin+'/logo-frota360.png':'logo-frota360.png';
  // Inclui a marca carregada na propria pagina para que a impressao nao dependa de outro download.
  try{
   const source=document.querySelector('.app-logo img');
   if(source?.complete&&source.naturalWidth){
    const canvas=document.createElement('canvas');canvas.width=140;canvas.height=140;
    canvas.getContext('2d').drawImage(source,0,0,140,140);
    logo=canvas.toDataURL('image/png');
   }
  }catch(e){/* Mantem URL local como alternativa. */}
  popup.document.open();popup.document.write(reportHtml(data,logo));popup.document.close();
  f360MatrizSetMessage('Relatório de '+f360MatrizMonthLabel(month)+' preparado. Na nova janela, escolha "Salvar como PDF" na impressão.');
  // A janela fica aberta para o usuário salvar novamente se necessário.
  const printWhenReady=()=>{
   const img=popup.document.querySelector('.head img');
   const waitImage=img&&!img.complete?new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});setTimeout(resolve,3000)}):Promise.resolve();
   waitImage.then(()=>{if(!popup.closed)popup.setTimeout(()=>{try{popup.focus();popup.print();}catch(e){/* Botão de impressão permanece visível. */}},350)});
  };
  if(popup.document.readyState==='complete')printWhenReady();
  else popup.addEventListener('load',printWhenReady,{once:true});
 }catch(error){
  const msg='Não foi possível gerar o relatório: '+(error?.message||error);
  f360MatrizSetMessage(msg,true);
  if(!popup.closed){popup.document.open();popup.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Erro no relatório</title><body style="font:16px Arial;padding:30px"><h2>Relatório indisponível</h2><p>'+esc(msg)+'</p><button onclick="window.close()">Fechar</button></body>');popup.document.close();}
 }finally{reportBusy=false;if(button)button.disabled=false;}
}
window.f360MatrizExportPdf=f360MatrizExportPdf;
// Exposição apenas para testes automatizados; não grava nem confirma pagamentos.
window.f360MatrizReportData=reportData;
window.f360MatrizReportHtml=reportHtml;
})();
