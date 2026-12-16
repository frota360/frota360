const motoItems = [
 ["rodas","Pneus e rodas","Dianteiro e traseiro, desgaste, cortes, bolhas e aros."],
 ["freios","Freios","Confira os comandos dianteiro e traseiro e sinais de vazamento."],
 ["luzes","Iluminação e sinalização","Farol alto e baixo, lanterna, setas e luz de freio pelos dois comandos."],
 ["espelhos","Retrovisores e buzina","Verifique fixação, ajuste e funcionamento."],
 ["comandos","Guidão e comandos","Guidão, acelerador, manetes, pedais, pedaleiras e embreagem, se houver."],
 ["transmissao","Transmissão","Quando houver corrente, confira estado, lubrificação e folga conforme o manual."],
 ["oleo","Óleo e vazamentos","Confira o nível conforme o manual e procure sinais de vazamento."],
 ["estrutura","Cavalete e estrutura","Descanso, banco, carenagens, escapamento, placa e baú, se houver."],
 ["painel","Painel e combustível","Confira o hodômetro, o nível de combustível e as luzes de alerta."]
];
const carLabels = {pneus:"Pneus",luzes:"Luzes",freios:"Freios",estepe:"Estepe",ferramentas:"Ferramentas",lataria_vidros:"Lataria / vidros"};
const carItems = [
 ["pneus","Pneus e rodas","Observe desgaste, cortes, bolhas e danos nas rodas. Ex.: pneu dianteiro direito careca."],
 ["farois","Faróis e lanternas","Confira faróis altos e baixos, lanternas e luzes de freio. Ex.: farol baixo esquerdo queimado."],
 ["setas","Setas e pisca-alerta","Confira as setas dianteiras e traseiras dos dois lados e o pisca-alerta."],
 ["freios","Freios","Confira o pedal, o freio de estacionamento e sinais de vazamento."],
 ["estepe","Estepe ou kit de reparo","Confira o equipamento previsto para o veículo e seu estado."],
 ["ferramentas","Ferramentas e triângulo","Confira macaco, chave de roda e triângulo, conforme o veículo."],
 ["lataria_vidros","Carroceria e vidros","Observe portas, para-brisa, vidros e retrovisores."],
 ["limpadores","Limpadores e lavador","Confira as palhetas e o esguicho do para-brisa."],
 ["cintos","Cintos de segurança","Confira as fitas, as travas e o recolhimento dos cintos."],
 ["painel","Painel e buzina","Confira o hodômetro, o combustível, as luzes de alerta e a buzina."]
];
function inspectionForm(items, type) {
 return items.map(([key,label,hint])=>`<div class="check-item"><label for="m_${key}">${label}</label><small>${hint}</small>
 <select id="m_${key}" onchange="toggleInspectionProblem('${key}')"><option value="">Selecione…</option><option value="ok">Conforme</option><option value="bad">Com problema</option><option value="na">Não se aplica</option></select>
 <div id="issue_${key}" hidden><label for="note_${key}">Descreva o problema *</label><textarea maxlength="500" id="note_${key}"></textarea><label for="photo_${key}">Foto do problema (opcional)</label>
 ${type==="carro"?`<button type="button" class="mini" onclick="pickCarPhoto('${key}',true)">Tirar foto</button> <button type="button" class="mini" onclick="pickCarPhoto('${key}',false)">Escolher da galeria</button><span id="filename_${key}" aria-live="polite"></span>`:""}
 <input id="photo_${key}" multiple type="file" accept="image/*" ${type==="carro"?`hidden onchange="document.getElementById('filename_${key}').textContent=Array.from(this.files,f=>f.name).join(', ')"`:""}></div></div>`).join("");
}
function pickCarPhoto(key,camera){
 const input=document.getElementById("photo_"+key);
 if(camera)input.setAttribute("capture","environment");
 else input.removeAttribute("capture");
 input.click();
}
function toggleInspectionProblem(key) {
 document.getElementById("issue_"+key).hidden=document.getElementById("m_"+key).value!=="bad";
}
function renderInspectionType() {
 const type=document.getElementById("iKind").value;
 const grid=document.getElementById("inspectionChecklist");
 grid.innerHTML=type?inspectionForm(type==="moto"?motoItems:carItems,type):"";
 grid.classList.toggle("hidden",!type);
 document.getElementById("pTrunk").parentElement.classList.toggle("hidden",type!=="carro");
 document.getElementById("iDamages").placeholder=type==="moto"?"Ex.: Risco na carenagem lateral direita.":"Descreva a avaria e onde ela está.";
}
async function chooseInspectionVehicle(vehicle) {
 const picker=document.getElementById("iKind");
 picker.disabled=!vehicle;
 picker.value=vehicle?.vehicle_type||"";
 renderInspectionType();
 if(!vehicle || picker.value)return;
 const {data}=await SB.from("inspections").select("checklist").eq("company_id",vehicle.company_id).eq("vehicle_id",vehicle.id)
   .not("checklist->>tipo_veiculo","is",null).order("created_at",{ascending:false}).limit(1);
 if(iVehicle.value!==vehicle.id || picker.value)return;
 const previous=data?.[0]?.checklist?.tipo_veiculo;
 if(["moto","carro"].includes(previous)){picker.value=previous;renderInspectionType()}
}
function collectInspectionChecks(kind) {
 const values={},notes={},photos=[];
 for(const [key,label] of (kind==="moto"?motoItems:carItems)){
   const input=document.getElementById("m_"+key);
   if(!input.value){input.focus();throw new Error("Selecione a condição de "+label+".")}
   values[key]=input.value;
   if(input.value!=="bad")continue;
   const note=document.getElementById("note_"+key);
   if(!note.value.trim()){note.focus();throw new Error("Descreva o problema em "+label+".")}
   notes[key]=note.value.trim();
   for(const file of document.getElementById("photo_"+key).files)
   if(file)photos.push(["avaria",file,(kind==="carro"?"car-item-":"item-")+key]);
 }
 return {values,notes,photos};
}
function checklistItems(c) {
 if(c?.tipo_veiculo==="moto")return motoItems;
 if(c?.tipo_veiculo==="carro" && Object.hasOwn(c,"farois"))return carItems;
 return Object.entries(carLabels);
}
function inspectionLines(c={}) {
 c=c||{};
 const moto=c.tipo_veiculo==="moto";
 const labels=checklistItems(c);
 const modernCar=labels===carItems;
 const states={ok:moto||modernCar?"Conforme":"OK",attention:"Atenção",bad:moto||modernCar?"Com problema":"Irregular",na:"Não se aplica"};
 const rows=c.tipo_veiculo?[moto?"Tipo de veículo: Moto":"Tipo de veículo: Carro"]:[];
 for(const [key,label] of labels){
   if(!c[key])continue;
   const note= c[key]==="bad" && c.problemas?.[key];
   rows.push(label+": "+(states[c[key]]||c[key])+(note?" — "+note:""));
 }
 return rows;
}
function inspectionItemPhoto(path) {
 const match=(path||"").split("/").pop().match(/^(car-item-|item-)([a-z_]+)_\d+_/);
 if(!match)return "";
 const items=match[1]==="car-item-"?carItems:motoItems;
 return items.find(([key])=>key===match[2])?.[1]||"";
}
