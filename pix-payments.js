/* Frota360 v8.9.1 - Cobrança Pix manual, sem gateway ou confirmação automática.
 * QR Code gerado LOCALMENTE a partir da chave Pix fornecida pelo proprietário.
 * Não há comunicação com serviços terceiros para montar o QR.
 * Valor oficial, quantidade e confirmação são protegidos por funções SQL/RLS.
 */
const F360_PIX_KEY='+5581971031623';
const F360_PIX_RECIPIENT='Pablo Michel de Gonzaga';
const F360_PIX_CITY='SAO PAULO';
const F360_PIX_UNIT=39.90;
const F360_PIX_QR_MAX=200;
let f360PixInvoices=[];
let f360PixSelectedId=null;
let f360PixAdminInvoices=[];

function f360PixField(tag,val){
 const s=String(val);
 const length=new TextEncoder().encode(s).length;
 if(length>99)throw new Error('Campo Pix muito longo.');
 return tag+String(length).padStart(2,'0')+s;
}
function f360PixCRC(text){
 let crc=0xffff;
 for(const b of new TextEncoder().encode(text)){
  crc^=b<<8;
  for(let i=0;i<8;i++)crc=crc&0x8000?((crc<<1)^0x1021)&0xffff:(crc<<1)&0xffff;
 }
 return crc.toString(16).toUpperCase().padStart(4,'0');
}
function f360PixPayload(vehicleCount){
 const n=Number(vehicleCount);
 if(!Number.isInteger(n)||n<1||n>9999)throw new Error('Quantidade inválida.');
 const mai=f360PixField('00','BR.GOV.BCB.PIX')+f360PixField('01',F360_PIX_KEY);
 const base=f360PixField('00','01')+f360PixField('26',mai)+f360PixField('52','0000')+
   f360PixField('53','986')+f360PixField('54',(n*F360_PIX_UNIT).toFixed(2))+
   f360PixField('58','BR')+f360PixField('59',F360_PIX_RECIPIENT)+
   f360PixField('60',F360_PIX_CITY)+f360PixField('62',f360PixField('05','***'))+'6304';
 return base+f360PixCRC(base);
}
function f360PixMonth(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function f360PixMonthName(value){
 if(!value)return '—';const [y,m]=String(value).slice(0,7).split('-');
 return `${m}/${y}`;
}
function f360PixState(s){return ({pending:'Aguardando pagamento',reported:'Pagamento informado — em análise',paid:'Pagamento confirmado'})[s]||s}
function f360PixBadge(s){return `<span class="f360pay-state ${['pending','reported','paid'].includes(s)?s:'pending'}">${f360PixState(s)}</span>`}
function f360PixSetMsg(id,msg){const el=document.getElementById(id);if(el)el.textContent=msg}
function f360PixCanManage(){return ['owner','admin'].includes(String(currentMembership?.role||''))}
function f360PixFormat(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}

async function f360LoadBilling(){
 if(!currentCompany?.id)return;
 const picker=document.getElementById('f360PixMonth');
 if(!picker.value)picker.value=f360PixMonth();
 f360PixSetMsg('f360PixMsg','Carregando mensalidades...');
 try{
  const [vs,inv]=await Promise.all([
   SB.from('vehicles').select('id',{count:'exact',head:true}).eq('company_id',currentCompany.id).neq('status','archived').is('archived_at',null),
   SB.from('f360_pix_invoices').select('*').eq('company_id',currentCompany.id).order('reference_month',{ascending:false}).limit(24)
  ]);
  if(vs.error)throw vs.error;
  if(inv.error)throw inv.error;
  f360PixInvoices=inv.data||[];
  const total=Number(vs.count||0);
  document.getElementById('f360PixCount').textContent=total;
  document.getElementById('f360PixUnit').textContent=f360PixFormat(F360_PIX_UNIT);
  document.getElementById('f360PixEstimate').textContent=f360PixFormat(total*F360_PIX_UNIT);
  document.getElementById('f360PixCreate').disabled=!f360PixCanManage()||total<1;
  document.getElementById('f360PixCreate').style.display=f360PixCanManage()?'':'none';
  const selected=f360PixInvoices.find(x=>x.id===f360PixSelectedId);
  f360PixSelectedId=selected?.id||f360PixInvoices[0]?.id||null;
  f360PixRenderList();f360PixRenderSelected();
  f360PixSetMsg('f360PixMsg',total?'Valores calculados por veículo cadastrado não arquivado.':'Cadastre pelo menos um veículo para gerar a cobrança.');
 }catch(e){
  f360PixSetMsg('f360PixMsg','Não foi possível carregar as cobranças: '+(e?.message||e)+'. Confirme se a migração Pix foi aplicada no Supabase.');
  document.getElementById('f360PixHistory').textContent='Cobranças indisponíveis.';
  document.getElementById('f360PixDetail').textContent='Aguardando configuração do banco de dados.';
 }
}
function f360PixRenderList(){
 const box=document.getElementById('f360PixHistory');
 if(!f360PixInvoices.length){box.innerHTML='<div class="empty">Nenhuma mensalidade emitida. Selecione o mês e clique em Gerar cobrança.</div>';return}
 box.innerHTML=f360PixInvoices.map(x=>`<div class="f360pay-row ${x.id===f360PixSelectedId?'selected':''}">
  <div><b>${f360PixMonthName(x.reference_month)}</b><div class="muted">${Number(x.vehicle_count)} veículo(s) · ${f360PixFormat(x.amount)}</div>${f360PixBadge(x.status)}</div>
  <button type="button" onclick="f360PixShow('${x.id}')">Visualizar</button></div>`).join('');
}
function f360PixShow(id){f360PixSelectedId=id;f360PixRenderList();f360PixRenderSelected()}
function f360PixRenderSelected(){
 const box=document.getElementById('f360PixDetail');
 const x=f360PixInvoices.find(z=>z.id===f360PixSelectedId);
 if(!x){box.innerHTML='<div class="empty">Selecione ou gere uma cobrança para visualizar o Pix.</div>';return}
 const count=Number(x.vehicle_count);
 const amount=Number(x.amount);
 if(!Number.isInteger(count)||count<1||Math.abs(amount-count*F360_PIX_UNIT)>.009){
  box.textContent='Divergência de valor detectada. Contate a administração antes de pagar.';return;
 }
 const code=f360PixPayload(count);
 const paid=x.status==='paid';
 const qr=count<=F360_PIX_QR_MAX?`<img class="f360pay-qr" src="pix-qr/${count}.png" alt="QR Code Pix no valor de ${f360PixFormat(amount)}" loading="lazy">`:
   '<div class="notice">Para frotas acima de 200 veículos, use o Pix Copia e Cola abaixo. O QR Code visual não está disponível para esta quantidade.</div>';
 box.innerHTML=`<div class="f360pay-row" style="border:0;padding-top:0"><b>Referência ${f360PixMonthName(x.reference_month)}</b>${f360PixBadge(x.status)}</div>
  <p class="f360pay-note">${count} veículo(s) × ${f360PixFormat(F360_PIX_UNIT)} = <strong>${f360PixFormat(amount)}</strong></p>
  ${paid?`<div class="notice">✓ Recebimento confirmado pela Administração em ${new Date(x.confirmed_at||x.updated_at).toLocaleDateString('pt-BR')}.</div>`:
  `${qr}<p style="text-align:center"><b>Destinatário:</b> ${escapeHtml(F360_PIX_RECIPIENT)}</p>
  <p class="f360pay-note">Pague exatamente ${f360PixFormat(amount)}. O QR Code e o Copia e Cola representam a mesma cobrança, não são dois pagamentos.</p>
  <div class="f360pay-code" id="f360PixCode">${escapeHtml(code)}</div>
  <div class="f360pay-actions" style="margin-top:12px"><button type="button" onclick="f360PixCopy()">📋 Copiar código Pix</button>
  ${f360PixCanManage()&&x.status==='pending'?`<button class="secondary" type="button" onclick="f360PixReport('${x.id}')">Já paguei</button>`:''}</div>
  <p class="f360pay-note">A confirmação não é automática. Após pagar, clique em “Já paguei”. O administrador verificará o recebimento no extrato bancário.</p>`}
  <div id="f360PixDetailMsg" class="f360pay-msg" role="status"></div>`;
}
async function f360PixCopy(){
 const x=f360PixInvoices.find(z=>z.id===f360PixSelectedId);if(!x)return;
 const code=f360PixPayload(x.vehicle_count);
 try{
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(code);
  else{
   const el=document.createElement('textarea');el.value=code;el.style.position='fixed';el.style.left='-9999px';document.body.appendChild(el);el.select();
   if(!document.execCommand('copy'))throw new Error('Não foi possível copiar.');el.remove();
  }
  f360PixSetMsg('f360PixDetailMsg','Código Pix copiado. Cole no aplicativo do seu banco.');
 }catch(e){f360PixSetMsg('f360PixDetailMsg','Não foi possível copiar automaticamente. Selecione o código acima e copie manualmente.')}
}
async function f360PixCreate(){
 if(!f360PixCanManage())return;
 const month=document.getElementById('f360PixMonth').value;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return f360PixSetMsg('f360PixMsg','Selecione um mês válido.');
 const btn=document.getElementById('f360PixCreate');btn.disabled=true;
 f360PixSetMsg('f360PixMsg','Gerando cobrança...');
 try{
  const {data,error}=await SB.rpc('f360_pix_create_invoice',{p_company_id:currentCompany.id,p_reference_month:month+'-01'});
  if(error)throw error;
  f360PixSelectedId=data.id;
  await f360LoadBilling();
  f360PixSetMsg('f360PixMsg','Cobrança pronta. O valor foi calculado e registrado no Supabase.');
 }catch(e){f360PixSetMsg('f360PixMsg','Erro ao gerar cobrança: '+(e?.message||e))}
 finally{btn.disabled=false}
}
async function f360PixReport(id){
 if(!f360PixCanManage())return;
 if(!confirm('Você já concluiu o Pix no aplicativo do banco? Informar pagamento NÃO libera o plano automaticamente.'))return;
 f360PixSetMsg('f360PixDetailMsg','Registrando informação...');
 try{
  const {error}=await SB.rpc('f360_pix_report_payment',{p_invoice_id:id});
  if(error)throw error;
  f360PixSelectedId=id;await f360LoadBilling();
  f360PixSetMsg('f360PixDetailMsg','Pagamento informado. Aguarde a conferência da Administração.');
 }catch(e){f360PixSetMsg('f360PixDetailMsg','Não foi possível informar pagamento: '+(e?.message||e))}
}

function f360PixAdminToggle(){
 const panel=document.getElementById('f360PixAdminPanel');
 panel.classList.toggle('hidden');
 if(!panel.classList.contains('hidden'))f360PixAdminLoad();
}
async function f360PixAdminForCompany(companyId){
 const panel=document.getElementById('f360PixAdminPanel');
 panel.classList.remove('hidden');
 await f360PixAdminLoad();
 document.getElementById('f360PixAdminCompany').value=String(companyId);
 f360PixAdminRender();
 f360PixSetMsg('f360PixAdminMsg','Selecione o mês e crie a cobrança, caso ainda não exista. Confirme o pagamento somente após verificar seu extrato bancário.');
 panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function f360PixAdminLoad(){
 const panel=document.getElementById('f360PixAdminList');
 const selector=document.getElementById('f360PixAdminCompany');
 const selectedCompany=selector.value;
 if(!document.getElementById('f360PixAdminMonth').value)document.getElementById('f360PixAdminMonth').value=f360PixMonth();
 selector.innerHTML='<option value="">Todas as empresas</option>'+v88Companies.map(x=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</option>`).join('');
 if([...selector.options].some(o=>o.value===selectedCompany))selector.value=selectedCompany;
 f360PixSetMsg('f360PixAdminMsg','Carregando cobranças...');
 try{
  const {data,error}=await SB.from('f360_pix_invoices').select('*').order('reference_month',{ascending:false}).order('created_at',{ascending:false}).limit(250);
  if(error)throw error;
  f360PixAdminInvoices=data||[];
  const pending=f360PixAdminInvoices.filter(x=>x.status==='reported').length;
  const received=f360PixAdminInvoices.filter(x=>x.status==='paid').reduce((a,x)=>a+Number(x.amount),0);
  document.getElementById('f360PixAdminSummary').textContent=`${f360PixAdminInvoices.length} cobrança(s) · ${pending} pagamento(s) para conferir · ${f360PixFormat(received)} confirmado(s) no histórico carregado`;
  f360PixAdminRender();
  f360PixSetMsg('f360PixAdminMsg','Confira cada recebimento no extrato bancário antes de confirmar.');
 }catch(e){panel.textContent='Erro: '+(e?.message||e);f360PixSetMsg('f360PixAdminMsg','Falha ao carregar cobranças.')}
}
function f360PixAdminRender(){
 const panel=document.getElementById('f360PixAdminList');
 const companyFilter=document.getElementById('f360PixAdminCompany')?.value||'';
 const rows=f360PixAdminInvoices.filter(x=>!companyFilter||x.company_id===companyFilter)
  .sort((a,b)=>(a.status==='reported'?-1:0)-(b.status==='reported'?-1:0));
 panel.innerHTML=rows.map(x=>{
  const c=v88Companies.find(z=>z.id===x.company_id);
  const name=c?.name||'Empresa '+String(x.company_id).slice(0,8);
  return `<article class="f360pay-admin-item"><div><b>${escapeHtml(name)}</b><small>${f360PixMonthName(x.reference_month)} · ${Number(x.vehicle_count)} veículo(s) · ${f360PixFormat(x.amount)}</small>${f360PixBadge(x.status)}
  ${x.reported_at?`<small>Informado em ${new Date(x.reported_at).toLocaleString('pt-BR')}</small>`:''}</div>
  ${x.status!=='paid'?`<div class="f360pay-actions"><button type="button" onclick="f360PixAdminReview('${x.id}','paid')">✓ Confirmar recebido</button>
  ${x.status==='reported'?`<button class="secondary" type="button" onclick="f360PixAdminReview('${x.id}','pending')">Não recebido</button>`:''}</div>`:
  `<small>Confirmado em ${new Date(x.confirmed_at||x.updated_at).toLocaleDateString('pt-BR')}</small>`}</article>`;
 }).join('')||'<div class="empty">Nenhuma cobrança encontrada. Selecione a empresa e o mês acima e clique em + Criar cobrança para registrar uma mensalidade.</div>';
}
async function f360PixAdminCreate(){
 const company=document.getElementById('f360PixAdminCompany').value;
 const month=document.getElementById('f360PixAdminMonth').value;
 if(!company||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return f360PixSetMsg('f360PixAdminMsg','Selecione empresa e mês.');
 f360PixSetMsg('f360PixAdminMsg','Criando cobrança...');
 try{
  const {error}=await SB.rpc('f360_pix_create_invoice',{p_company_id:company,p_reference_month:month+'-01'});
  if(error)throw error;
  await f360PixAdminLoad();f360PixSetMsg('f360PixAdminMsg','Cobrança criada. A empresa já pode visualizá-la em Pagamentos.');
 }catch(e){f360PixSetMsg('f360PixAdminMsg','Erro: '+(e?.message||e))}
}
async function f360PixAdminReview(id,decision){
 const x=f360PixAdminInvoices.find(z=>z.id===id);if(!x)return;
 const company=v88Companies.find(z=>z.id===x.company_id)?.name||'esta empresa';
 if(decision==='paid'&&!confirm(`Você conferiu no EXTRATO o Pix de ${f360PixFormat(x.amount)} recebido de ${company} para ${f360PixMonthName(x.reference_month)}?\n\nSó confirme se o valor realmente entrou na sua conta.`))return;
 let note=null;
 if(decision==='pending'){
  note=prompt('Motivo para devolver a cobrança para pendente (opcional):','Pagamento não identificado no extrato');
  if(note===null)return;
 }
 f360PixSetMsg('f360PixAdminMsg','Registrando decisão...');
 try{
  const {error}=await SB.rpc('f360_pix_review_payment',{p_invoice_id:id,p_decision:decision,p_note:note});
  if(error)throw error;
  await f360PixAdminLoad();
  if(typeof window.f360MatrizRefreshAfterPayment==='function')window.f360MatrizRefreshAfterPayment();
  f360PixSetMsg('f360PixAdminMsg',decision==='paid'?'Pagamento confirmado e assinatura atualizada.':'Cobrança devolvida para pendente.');
 }catch(e){f360PixSetMsg('f360PixAdminMsg','Erro ao revisar pagamento: '+(e?.message||e))}
}
