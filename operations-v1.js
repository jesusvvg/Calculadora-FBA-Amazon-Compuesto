(function(){
"use strict";
var KEY="amazon_compuesto_operations_v1",SELECTED_KEY="amazon_compuesto_selected_purchase_v1";

var operationFilter="current";
var JOURNAL_KEY="amazon_compuesto_operations_journal_v1";
function readList(raw){if(raw===null)return null;try{var x=JSON.parse(raw);return Array.isArray(x)?x:null}catch(e){return null}}
function load(){
 try{var raw=localStorage.getItem(KEY),x=readList(raw),journalRaw=localStorage.getItem(JOURNAL_KEY),journal=readList(journalRaw);
  if(x!==null){if(journalRaw===null)try{localStorage.setItem(JOURNAL_KEY,raw)}catch(e){}return x}
  if(journal!==null){try{localStorage.setItem(KEY,journalRaw)}catch(e){}return journal}
  if(raw!==null||journalRaw!==null)throw new Error("Registro ilegible");
  return [];
 }catch(e){if(typeof window.storageWarning==="function")window.storageWarning("No se pudo leer el historial de compras. No se guardarán operaciones hasta recuperar un respaldo válido.");return []}
}
function save(x){
 try{var old=localStorage.getItem(KEY),oldJournal=localStorage.getItem(JOURNAL_KEY);
  if((old!==null||oldJournal!==null)&&readList(old)===null&&readList(oldJournal)===null)return false;
  var raw=JSON.stringify(x);
  try{localStorage.setItem(JOURNAL_KEY,raw);localStorage.setItem(KEY,raw)}
  catch(e){try{if(oldJournal===null)localStorage.removeItem(JOURNAL_KEY);else localStorage.setItem(JOURNAL_KEY,oldJournal)}catch(rollbackError){}return false}
 }catch(e){return false}
 if(window.CALCULADOR_DISK)window.CALCULADOR_DISK.flush();
 window.dispatchEvent(new Event("motor-scoring-operations-changed"));return true
}
function esc(x){return String(x==null?"":x).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function money(x){return x==null||!isFinite(x)?"—":"$"+Number(x).toFixed(2)}
function num(x){if(x==null||String(x).trim()==="")return null;var n=Number(x);return isFinite(n)?n:null}
function delta(actual,pred){return actual==null||pred==null?null:actual-pred}
function pct(x){return x==null||!isFinite(x)?"—":(Number(x)*100).toFixed(1)+"%"}
function estimatedSales(units,summary){var u=num(units),price=num(summary&&summary.inputs&&summary.inputs.p_precio);return u!=null&&u>=0&&price!=null&&price>=0?u*price:null}
function realSales(actual){var a=actual||{},sales=num(a.sales),units=num(a.unitsSold),price=num(a.price);if(sales!=null)return sales>=0?sales:null;return units!=null&&units>=0&&price!=null&&price>=0?units*price:null}
function totalCosts(sales,profit){sales=num(sales);profit=num(profit);return sales!=null&&sales>=0&&profit!=null?sales-profit:null}
function costShare(sales,costs){sales=num(sales);return sales!=null&&sales>0&&costs!=null?costs/sales:null}

function readJevState(){try{var s=JSON.parse(localStorage.getItem("jev_v1")||"{}");return s&&typeof s==="object"?s:{}}catch(e){return {}}}
function domNumber(id){var el=document.getElementById(id);if(!el||el.value==="")return null;var n=Number(el.value);return isFinite(n)?n:null}
function domValue(id){var el=document.getElementById(id);return el?el.value:""}

function captureCostModel(){
 var s=readJevState(),costs=s.costs||{},checkout=costs.checkout||{},prep=costs.prep||{};
 var currency=domValue("p_moneda")||"USD";
 var rate=currency==="USD"?1:domNumber("p_tc");
 if(rate==null||rate<=0)rate=null;
 return {
  currency:currency,
  rate:rate,
  displayedUnit:checkout.displayedUnit==null?null:Number(checkout.displayedUnit),
  discountUnit:checkout.discountUnit==null?0:Number(checkout.discountUnit),
  taxUnit:checkout.taxUnit==null?null:Number(checkout.taxUnit),
  supplierToPrepLot:checkout.supplierToPrepLot==null?null:Number(checkout.supplierToPrepLot),
  prepUnit:prep.prepUnit==null?null:Number(prep.prepUnit),
  otherPrepLot:prep.otherPrepLot==null?0:Number(prep.otherPrepLot),
  prepToAmazonLot:prep.prepToAmazonLot==null?null:Number(prep.prepToAmazonLot)
 };
}

function costBreakdown(model,units){
 units=Number(units);
 if(!model||!isFinite(units)||units<1)return null;
 var rate=Number(model.rate);
 if(!isFinite(rate)||rate<=0)return null;
 var displayed=Number(model.displayedUnit),discount=Number(model.discountUnit||0),tax=Number(model.taxUnit);
 var supplier=Number(model.supplierToPrepLot),prepUnit=Number(model.prepUnit),other=Number(model.otherPrepLot||0),prepAmazon=Number(model.prepToAmazonLot);
 if(!isFinite(displayed)||!isFinite(discount)||!isFinite(tax)||!isFinite(supplier)||!isFinite(prepUnit)||!isFinite(other)||!isFinite(prepAmazon))return null;
 var checkoutPurchase=Math.max(0,displayed-discount+tax);
 var productUnitUSD=checkoutPurchase/rate;
 var supplierUSD=supplier/rate;
 var productTotal=productUnitUSD*units;
 var prepUnitTotal=prepUnit*units;
 var fixedLotTotal=supplierUSD+other+prepAmazon;
 var total=productTotal+prepUnitTotal+fixedLotTotal;
 return {
  units:units,
  productUnitUSD:productUnitUSD,
  productTotal:productTotal,
  prepUnit:prepUnit,
  prepUnitTotal:prepUnitTotal,
  supplierToPrepLotUSD:supplierUSD,
  otherPrepLot:other,
  prepToAmazonLot:prepAmazon,
  fixedLotTotal:fixedLotTotal,
  total:total
 };
}

// Actual costs remain independent of the frozen recommendation. USD fields are net amounts.
function modelFromActualParts(parts){
 if(!parts)return null;
 var a=parts.map(num);
 if(a.length!==5||a.some(function(v){return v===null||v<0}))return null;
 return {currency:"USD",rate:1,displayedUnit:a[0],discountUnit:0,taxUnit:0,supplierToPrepLot:a[1],prepUnit:a[2],otherPrepLot:a[3],prepToAmazonLot:a[4]};
}
function modelFromBreakdown(b){
 return b?modelFromActualParts([b.productUnitUSD,b.supplierToPrepLotUSD,b.prepUnit,b.otherPrepLot,b.prepToAmazonLot]):null;
}
function actualCostModel(o){
 var b=o.purchase||{},s=b.summary;
 return b.costModel||modelFromBreakdown(b.costBreakdown)||
 (s&&modelFromActualParts([s.checkout,s.supplier,s.prepUnit,s.other,s.prepAmazon]))||
 (o.prediction&&o.prediction.costModel)||null;
}
function sameActiveProduct(o){
 var p=readJevState().product||{},q=o.product||{};
 return !!q.asin&&String(p.asin||"").toUpperCase()===String(q.asin).toUpperCase()&&
 (!q.marketplace||p.marketplace===q.marketplace);
}
function roundMoney(n){return Math.round((Number(n)+Number.EPSILON)*100)/100}

function snapshot(kind){
 var e=window.MOTOR_SCORING_ENGINE;if(!e)return null;
 var s=readJevState();
 var p=s.product||{},f=e.financial||{},c=e.capital||{},d=e.final||{},r=window.MOTOR_SCORING_PHASE5&&window.MOTOR_SCORING_PHASE5.rotation,k=window.MOTOR_SCORING_PHASE5&&window.MOTOR_SCORING_PHASE5.risk,mk=window.MOTOR_SCORING_MARKET&&window.MOTOR_SCORING_MARKET.result;
 kind=kind==="COMPRA"?"COMPRA":"ANALISIS";
 return {
  id:"OP-"+Date.now(),
  createdAt:new Date().toISOString(),
  kind:kind,
  status:kind==="COMPRA"?"PENDIENTE_COMPRA":"ANALISIS",
  product:{asin:p.asin||"",upcEan:p.upcEan||"",brand:p.brand||"",marketplace:p.marketplace||""},
  prediction:{
   units:d.pilotUnits||c.pilotUnits||null,
   investment:d.pilotCapital||c.pilotCapital||null,
   roi:f.roi,
   margin:f.margin,
   price:Number(document.getElementById("p_precio")&&document.getElementById("p_precio").value)||null,
   daysToCash:r&&r.dtc!=null?r.dtc:null,
   financialScore:f.score,
   rotationScore:r&&r.score!=null?r.score:null,
   marketScore:mk&&mk.score!=null?mk.score:null,
   riskScore:k&&k.score!=null?k.score:null,
   capitalEfficiency:c.score,
   dataConfidence:e.confidence&&e.confidence.score,
   decision:d.decision,
   score:d.score,
   costModel:captureCostModel()
  },
  purchase:null,
  actual:{unitsSold:null,price:null,roi:null,margin:null,returns:null,daysToCash:null,profit:null}
 };
}

function styles(){
 if(document.getElementById("ops-style"))return;
 var x=document.createElement("style");x.id="ops-style";
 x.textContent=".ops-box{margin:14px 0;padding:14px;border:1px solid var(--line);background:var(--panel)}.ops-head{display:flex;justify-content:space-between;gap:10px;align-items:center}.ops-actions{display:flex;gap:8px;flex-wrap:wrap}.ops-btn{padding:9px 12px;border:1px solid var(--deep);background:var(--panel);cursor:pointer;font-weight:700}.ops-btn:disabled{opacity:.45;cursor:not-allowed}.ops-row{border-top:1px solid var(--line);padding:10px 0;font-size:12px;line-height:1.5}.ops-row .ops-actions{margin-top:9px}.ops-muted{color:var(--muted);font-size:11px}.ops-empty{color:var(--muted);padding-top:8px}.ops-close{margin-top:10px;padding:12px;border:1px solid var(--line);background:var(--panelAlt)}.ops-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.ops-grid label{font-size:11px;color:var(--muted)}.ops-grid input{width:100%;box-sizing:border-box;padding:8px;margin-top:4px;border:1px solid var(--line);background:var(--panel);color:var(--ink)}.ops-override{display:block;clear:both;margin:8px 0 10px;padding:8px 10px;border-left:3px solid var(--warn);background:var(--warnBg);font-size:11px;line-height:1.45}.ops-costs{margin:10px 0;padding:10px;border:1px solid var(--line);background:var(--panel);font-size:11px;line-height:1.55}.ops-costs-row{display:flex;justify-content:space-between;gap:12px}.ops-costs-total{margin-top:6px;padding-top:6px;border-top:1px solid var(--line);font-weight:700}.ops-danger{border-color:var(--bad);color:var(--bad)}@media(max-width:620px){.ops-head{align-items:flex-start;flex-direction:column}.ops-grid{grid-template-columns:1fr}}";
 document.head.appendChild(x)
 var archiveStyle=document.createElement("style");archiveStyle.textContent=".ops-archive-fold>summary{cursor:pointer;margin-bottom:0}.ops-archive-fold[open]>summary{margin-bottom:10px}.ops-closed-record{border-top:1px solid var(--line)}.ops-closed-record>summary{cursor:pointer;font-size:12px;font-weight:700;padding:10px 0}.ops-closed-record .ops-row{border-top:0}.ops-box[hidden]{display:none}.ops-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0;font-size:12px}.ops-filter select{max-width:100%;min-width:0;flex:1;padding:8px;border:1px solid var(--line);background:var(--panelAlt);color:var(--ink)}.ops-open-group{border:1px solid var(--line);padding:10px;margin-top:8px}.ops-open-group>summary,.ops-open-record>summary{cursor:pointer;font-weight:700;overflow-wrap:anywhere}.ops-open-group>summary{font-size:13px}.ops-open-record{margin-top:8px;border-top:1px solid var(--line)}.ops-open-record>summary{font-size:12px;padding:10px 0}.ops-open-record .ops-row{border-top:0;padding-top:0}";document.head.appendChild(archiveStyle);
}

function editorHost(id){
 var root=document.getElementById("operations_history"),host=document.getElementById("ops-editor");if(!root||!host)return null;
 var row=null;if(id)Array.prototype.some.call(root.querySelectorAll(".ops-row"),function(node){if(node.getAttribute("data-operation-id")===id){row=node;return true}return false});
 if(id&&!row)return null;
 if(row){var fold=row.closest(".ops-open-record"),group=row.closest(".ops-open-group");if(fold)fold.open=true;if(group)group.open=true;if(host.parentNode!==row)row.appendChild(host)}else root.insertBefore(host,document.getElementById("ops-list"));
 return host;
}

function overrideFor(q,units){var rec=q&&q.units!=null?Number(q.units):null;return {recommended:rec,isOverride:rec!=null&&units>rec}}

function projectedInvestment(q,units){
 var b=costBreakdown(q&&q.costModel,units);
 if(b)return b.total;
 var recUnits=q&&q.units!=null?Number(q.units):null,recInvestment=q&&q.investment!=null?Number(q.investment):null;
 if(recUnits==null||recUnits<=0||recInvestment==null||units==null||units<1)return recInvestment;
 return recInvestment/recUnits*units;
}

function costBreakdownHtml(q,units){
 return breakdownHtml(costBreakdown(q&&q.costModel,units));
}
function breakdownHtml(b){
 if(!b)return '<div class="ops-muted">Desglose no disponible para este registro anterior; se usa el cálculo compatible previo.</div>';
 return '<div class="ops-costs">'+
  '<div class="ops-muted"><b>Desglose de capital antes de vender</b> · “por unidad” se multiplica; “por lote” se suma una sola vez.</div>'+
  '<div class="ops-costs-row"><span>Producto / checkout</span><span>'+esc(Math.round(b.units))+' × '+money(b.productUnitUSD)+' = '+money(b.productTotal)+'</span></div>'+
  '<div class="ops-costs-row"><span>Prep Center por unidad</span><span>'+esc(Math.round(b.units))+' × '+money(b.prepUnit)+' = '+money(b.prepUnitTotal)+'</span></div>'+
  '<div class="ops-costs-row"><span>Flete proveedor → Prep · lote</span><span>'+money(b.supplierToPrepLotUSD)+'</span></div>'+
  '<div class="ops-costs-row"><span>Otros costos Prep · lote</span><span>'+money(b.otherPrepLot)+'</span></div>'+
  '<div class="ops-costs-row"><span>Flete Prep → Amazon · lote</span><span>'+money(b.prepToAmazonLot)+'</span></div>'+
  '<div class="ops-costs-row ops-costs-total"><span>Capital total comprometido</span><span>'+money(b.total)+'</span></div>'+
 '</div>';
}


function lotFiguresHtml(units,investment,financial,summary){
 var f=financial||{},netTotal=f.netTotal!=null?f.netTotal:(f.net!=null?f.net*units:null),netUnit=f.netUnit!=null?f.netUnit:f.net,sales=estimatedSales(units,summary),costs=totalCosts(sales,netTotal);
 return '<div class="ops-costs"><b>Resumen de este lote · '+esc(units)+' unidades</b>'+
 '<div class="ops-costs-row"><span>Facturación estimada del lote</span><span>'+money(estimatedSales(units,summary))+'</span></div>'+
 '<div class="ops-costs-row"><span>Costos totales estimados del lote</span><span class="ops-lot-cost-total">'+money(costs)+'</span></div>'+
 '<div class="ops-muted">Facturación − ganancia neta · <span class="ops-lot-cost-share">'+pct(costShare(sales,costs))+'</span> de lo facturado · incluye capital y costos de venta.</div>'+
 '<div class="ops-costs-row"><span>Ganancia neta estimada del lote</span><span>'+money(netTotal)+'</span></div>'+
 '<div class="ops-costs-row"><span>Ganancia estimada por unidad</span><span>'+money(netUnit)+'</span></div>'+
 '<div class="ops-costs-row"><span>Margen del lote</span><span>'+pct(f.margin)+'</span></div>'+
 '<div class="ops-costs-row"><span>ROI del lote</span><span>'+pct(f.roi)+'</span></div>'+
 '<div class="ops-costs-row"><span>Capital de este lote</span><span>'+money(investment)+'</span></div>'+
 '<div class="ops-costs-row"><span>Costo de entrada por unidad</span><span>'+money(units>0?investment/units:null)+'</span></div>'+
 '<div class="ops-costs-row"><span>Precio mínimo por unidad</span><span>'+money(f.breakEven)+'</span></div>'+
 '</div>';
}
function renderEditorFigures(units,investment){
 var host=document.getElementById("ops-editor");if(!host)return;
 var node=document.getElementById("op-lot-figures");
 if(!node){node=document.createElement("div");node.id="op-lot-figures";host.appendChild(node)}
 var f=purchaseEstimate(units,investment),balance=window.AMAZON_CAPITAL_BALANCE&&window.AMAZON_CAPITAL_BALANCE(window.AMAZON_PURCHASE_PREVIEW&&window.AMAZON_PURCHASE_PREVIEW.operationId,investment);
 var html=lotFiguresHtml(units,investment,f,{inputs:{p_precio:domNumber("p_precio")}})+(balance&&balance.complete?'<div class="ops-muted">Disponible si guardas este lote: '+money(balance.afterPurchase)+' · incluye otras compras y reserva.</div>':'');
 if(node.innerHTML!==html)node.innerHTML=html;
}
function operationLotHtml(o){
 var b=o.purchase;if(!b)return "";
 return '<details class="ops-lot-details" data-id="'+esc(o.id)+'"><summary>Detalle financiero de este lote</summary>'+lotFiguresHtml(b.units,b.investment,b.estimate||b.summary&&b.summary.financial,b.summary)+breakdownHtml(b.costBreakdown||costBreakdown(actualCostModel(o),b.units))+'</details>';
}

function previewPurchase(q,units,investment){
 var b=costBreakdown(q.costModel,units);
 if(b&&units>0&&isFinite(investment)&&investment>=0){
  window.AMAZON_PURCHASE_PREVIEW={units:units,checkout:b.productUnitUSD,supplier:b.supplierToPrepLotUSD,prepUnit:b.prepUnit,other:b.otherPrepLot,prepAmazon:b.prepToAmazonLot,fixedLot:b.fixedLotTotal,total:investment,landed:investment/units};
 }else window.AMAZON_PURCHASE_PREVIEW=null;
 renderEditorFigures(units,investment);
 if(window.JEV_FINANCIAL_SYNC)window.JEV_FINANCIAL_SYNC.sync();
}
function purchaseEstimate(units,investment){var e=window.MOTOR_SCORING_ENGINE,f=e&&e.evaluatePurchaseFinancial&&e.evaluatePurchaseFinancial(units,investment);return f&&f.complete?{netUnit:f.net,netTotal:f.net*units,margin:f.margin,roi:f.roi,breakEven:f.breakEven}:null}
function clearPurchasePreview(){window.AMAZON_PURCHASE_PREVIEW=null;if(window.JEV_FINANCIAL_SYNC)window.JEV_FINANCIAL_SYNC.sync()}

function copy(x){return x==null?null:JSON.parse(JSON.stringify(x))}
function selected(){try{return JSON.parse(localStorage.getItem(SELECTED_KEY)||"null")}catch(e){return null}}
function freezePreview(id){
 var b=window.AMAZON_PURCHASE_PREVIEW,e=window.MOTOR_SCORING_ENGINE;if(!b||!e||!e.evaluatePurchaseFinancial)return null;
 var f=e.evaluatePurchaseFinancial(b.units,b.total);if(!f||!f.complete)return null;
 var x=copy(b);x.operationId=id;x.financial=copy(f);x.budget=domNumber("p_presu");x.inputs={};
 ["p_precio","p_ref","p_fba","p_almac","c_venta","p_ppc"].forEach(function(k){x.inputs[k]=domNumber(k)});
 return x;
}
function selectPurchase(o,summary){
 if(!o||o.status!=="ABIERTA"||!o.purchase)return;
 if(!summary)summary=o.purchase.summary;
 if(!summary){previewPurchase({costModel:actualCostModel(o)},o.purchase.units,o.purchase.investment);summary=freezePreview(o.id)}
 if(!summary){alert("Faltan datos para mostrar el resumen de esta compra. Revisa su edición y el análisis.");return}
 var x={id:o.id,summary:copy(summary)};try{localStorage.setItem(SELECTED_KEY,JSON.stringify(x))}catch(e){}
 window.AMAZON_PURCHASE_PREVIEW=copy(x.summary);if(window.JEV_FINANCIAL_SYNC)window.JEV_FINANCIAL_SYNC.sync();
}
function restoreSelected(){
 var x=selected();if(!x)return;
 var o=load().filter(function(o){return o.id===x.id&&o.status==="ABIERTA"&&o.purchase})[0];
 if(!o||!x.summary||!x.summary.financial||!x.summary.financial.complete){forgetSelected();return}
 window.AMAZON_PURCHASE_PREVIEW=copy(x.summary);if(window.JEV_FINANCIAL_SYNC)window.JEV_FINANCIAL_SYNC.sync();
}
function forgetSelected(){try{localStorage.removeItem(SELECTED_KEY)}catch(e){}clearPurchasePreview()}
function cancelPreview(){clearPurchasePreview();restoreSelected()}


function checkPurchaseCapital(investment,excludeId){
 var balance=window.AMAZON_CAPITAL_BALANCE&&window.AMAZON_CAPITAL_BALANCE(excludeId,investment);
 if(!balance||!balance.complete){alert(balance?balance.reason:"El balance de capital todavía no está listo.");return false}
 if(balance.afterPurchase < -0.005){alert("Esta compra requiere "+money(investment)+", pero solo hay "+money(balance.available)+" disponibles después de compras abiertas y reserva.");return false}
 return true;
}

function purchaseForm(o){
 var q=o.prediction||{},host=editorHost();if(!host)return;
 var initial=projectedInvestment(q,q.units);
 host.innerHTML='<div class="ops-close"><b>Registrar compra '+esc(o.id)+'</b><div class="ops-muted">La recomendación del Motor Scoring queda congelada como predicción. La inversión se recalcula separando costos por unidad y costos por lote.</div><div class="ops-grid"><label>Unidades compradas<input id="op-buy-units" type="number" min="1" step="1" value="'+esc(q.units==null?"":q.units)+'"></label><label>Inversión real US$<input id="op-buy-investment" type="number" min="0" step="0.01" value="'+esc(initial==null?"":Number(initial).toFixed(2))+'"></label></div><div id="op-buy-breakdown"></div><div id="op-buy-warning"></div><button id="op-buy-confirm" class="ops-btn">Confirmar compra</button> <button id="op-buy-cancel" class="ops-btn">Cancelar</button></div>';
 function refreshPurchase(){
  var units=num(document.getElementById("op-buy-units").value),w=document.getElementById("op-buy-warning"),inv=document.getElementById("op-buy-investment"),bd=document.getElementById("op-buy-breakdown");
  if(inv&&units!=null&&units>=1){var projected=projectedInvestment(q,units);if(projected!=null&&isFinite(projected))inv.value=Number(projected).toFixed(2)}
  if(bd)bd.innerHTML=costBreakdownHtml(q,units);
  previewPurchase(q,units,inv&&inv.value!==""?Number(inv.value):NaN);
  if(!w)return;
  var z=overrideFor(q,units);
  w.innerHTML=(z.isOverride)?'<div class="ops-override"><b>Override:</b> Motor Scoring recomendó máximo '+esc(z.recommended)+' unidad'+(z.recommended===1?'':'es')+' y estás registrando '+esc(Math.round(units))+'. Si confirmas, la operación quedará marcada como override manual.</div>':''
 }
 var investmentInput=document.getElementById("op-buy-investment");if(investmentInput)investmentInput.addEventListener("input",function(){previewPurchase(q,num(document.getElementById("op-buy-units").value),this.value!==""?Number(this.value):NaN)});
 var ui=document.getElementById("op-buy-units");if(ui)ui.addEventListener("input",refreshPurchase);refreshPurchase();
 document.getElementById("op-buy-cancel").onclick=function(){host.innerHTML="";cancelPreview()};
 document.getElementById("op-buy-confirm").onclick=function(){
  var units=num(document.getElementById("op-buy-units").value),investment=num(document.getElementById("op-buy-investment").value);
  if(units==null||units<1||investment==null||investment<0){alert("Completa unidades e inversión real de la compra.");return}
  units=Math.round(units);if(!checkPurchaseCapital(investment,null))return;var z=overrideFor(q,units),breakdown=costBreakdown(q.costModel,units);
  if(z.isOverride&&!confirm("Motor Scoring recomendó máximo "+z.recommended+" unidad"+(z.recommended===1?"":"es")+" y estás registrando "+units+". Esto excede la recomendación del motor. ¿Confirmas el override manual?"))return;
  o.purchase={units:units,investment:investment,estimate:purchaseEstimate(units,investment),costBreakdown:breakdown,registeredAt:new Date().toISOString(),override:z.isOverride?{manual:true,type:"UNIDADES_SOBRE_RECOMENDACION",recommendedUnits:z.recommended,actualUnits:units,confirmedAt:new Date().toISOString()}:null,editHistory:[]};
  o.status="ABIERTA";o.purchase.summary=freezePreview(o.id);var ops=load();ops.push(o);if(!save(ops)){alert("No se pudo registrar la compra. Revisa el almacenamiento.");return}selectPurchase(o,o.purchase.summary);render(true,true)
 };
}

function editPurchaseForm(id){
 var ops=load(),o=ops.filter(function(x){return x.id===id})[0];if(!o||o.status!=="ABIERTA"||!o.purchase)return;
 var q=o.prediction||{},buy=o.purchase,host=editorHost(id);if(!host)return;
 var original=JSON.stringify(buy),fields=[
  ["checkout","Producto / checkout · por unidad"],
  ["supplier","Flete proveedor → Prep · lote"],
  ["prep","Prep Center · por unidad"],
  ["other","Otros costos Prep · lote"],
  ["amazon","Flete Prep → Amazon / ubicación · lote"]
 ];
 function field(id,label){return '<label>'+esc(label)+' · US$<input id="op-edit-'+id+'" type="number" min="0" step="any"></label>'}
 host.innerHTML='<div class="ops-close"><b>Editar compra '+esc(id)+'</b><div class="ops-muted">La predicción original no cambia. Edita únicamente los costos de este lote en USD. La inversión se calcula automáticamente.</div><div class="ops-grid"><label>Unidades compradas<input id="op-edit-units" type="number" min="1" step="1" value="'+esc(buy.units)+'"></label><label>Inversión del lote US$ (calculada)<input id="op-edit-investment" type="number" readonly></label></div><div class="ops-grid">'+fields.map(function(f){return field(f[0],f[1])}).join("")+'</div><button type="button" id="op-edit-use-current" class="ops-btn">Usar costos del análisis de este ASIN</button><div id="op-edit-breakdown"></div><div id="op-edit-warning"></div><button id="op-edit-confirm" class="ops-btn">Guardar cambios</button> <button id="op-edit-cancel" class="ops-btn">Cancelar</button></div>';
 function readModel(){return modelFromActualParts(fields.map(function(f){return domNumber("op-edit-"+f[0])}))}
 function fillModel(model){
  var required=["displayedUnit","taxUnit","supplierToPrepLot","prepUnit","prepToAmazonLot","rate"];
  var valid=model&&required.every(function(k){return num(model[k])!==null});
  var b=valid?costBreakdown(model,1):null,vals=b?[b.productUnitUSD,b.supplierToPrepLotUSD,b.prepUnit,b.otherPrepLot,b.prepToAmazonLot]:[];
  fields.forEach(function(f,i){document.getElementById("op-edit-"+f[0]).value=vals[i]==null?"":vals[i]});
 }
 function refreshEdit(){
  var units=domNumber("op-edit-units"),w=document.getElementById("op-edit-warning"),inv=document.getElementById("op-edit-investment"),bd=document.getElementById("op-edit-breakdown"),model=readModel();
  var b=Number.isInteger(units)&&units>0&&model?costBreakdown(model,units):null;
  if(b)b.total=roundMoney(b.total);
  inv.value=b?b.total.toFixed(2):"";
  bd.innerHTML=breakdownHtml(b);
  var matching=sameActiveProduct(o),z=overrideFor(q,units),notes=[];
  if(!matching)notes.push("Carga el ASIN y marketplace de esta compra en Análisis de producto antes de recalcular su resultado.");
  if(!b)notes.push("Completa todos los costos no negativos y una cantidad entera positiva.");
  if(z.isOverride)notes.push("Override: Motor Scoring recomendó máximo "+z.recommended+" unidades.");
  if(b&&Math.abs(Number(buy.investment)-b.total)>=.005)notes.push("Inversión anterior: "+money(buy.investment)+" · inversión corregida: "+money(b.total)+".");
  w.innerHTML=notes.length?'<div class="ops-override">'+notes.map(esc).join("<br>")+'</div>':"";
  if(b&&matching){
   previewPurchase({costModel:model},units,b.total);
   if(window.AMAZON_PURCHASE_PREVIEW){window.AMAZON_PURCHASE_PREVIEW.operationId=id;renderEditorFigures(units,b.total);if(window.JEV_FINANCIAL_SYNC)window.JEV_FINANCIAL_SYNC.sync()}
  }else{
   clearPurchasePreview();
   // Keep the existing form mounted, and avoid displaying another ASIN's estimate.
   var node=document.getElementById("op-lot-figures");
   if(!node){node=document.createElement("div");node.id="op-lot-figures";host.appendChild(node)}
   var price=buy.summary&&buy.summary.inputs&&buy.summary.inputs.p_precio;
   node.innerHTML=b?lotFiguresHtml(units,b.total,null,{inputs:{p_precio:price}}):"";
  }
  return b;
 }
 fillModel(actualCostModel(o));
 fields.forEach(function(f){document.getElementById("op-edit-"+f[0]).addEventListener("input",refreshEdit)});
 document.getElementById("op-edit-units").addEventListener("input",refreshEdit);
 document.getElementById("op-edit-use-current").onclick=function(){
  if(!sameActiveProduct(o)){alert("Carga primero el ASIN y marketplace de esta compra.");return}
  var model=captureCostModel();
  if(["displayedUnit","taxUnit","supplierToPrepLot","prepUnit","prepToAmazonLot","rate"].some(function(k){return model[k]===null||model[k]===undefined})){alert("Completa los costos del análisis antes de importarlos.");return}
  fillModel(model);refreshEdit();
 };
 refreshEdit();
 document.getElementById("op-edit-cancel").onclick=function(){host.innerHTML="";cancelPreview()};
 document.getElementById("op-edit-confirm").onclick=function(){
  var units=domNumber("op-edit-units"),model=readModel(),b=refreshEdit();
  if(!b||!model){alert("Completa todos los costos y unidades de la compra.");return}
  if(!sameActiveProduct(o)){alert("Carga el ASIN y marketplace de esta compra antes de guardar.");return}
  var investment=b.total; if(!checkPurchaseCapital(investment,id))return;
  var z=overrideFor(q,units);
  if(z.isOverride&&!confirm("Motor Scoring recomendó máximo "+z.recommended+" unidad(es) y estás editando la compra a "+units+". ¿Confirmas el override manual?"))return;
  var estimate=purchaseEstimate(units,investment),summary=freezePreview(id);
  if(!estimate||!summary){alert("Completa el análisis financiero de este ASIN antes de guardar el lote.");return}
  // Re-read the journal to avoid replacing operations changed in another view.
  var latest=load(),record=latest.filter(function(x){return x.id===id})[0];
  if(!record||record.status!=="ABIERTA"||JSON.stringify(record.purchase)!==original){alert("La compra cambió desde que abriste el editor. Cancela y vuelve a abrirla.");return}
  var prev=record.purchase,old={units:prev.units,investment:prev.investment,costModel:copy(prev.costModel||null),costBreakdown:copy(prev.costBreakdown||null),estimate:copy(prev.estimate),summary:copy(prev.summary),override:copy(prev.override||null),changedAt:new Date().toISOString()};
  var history=Array.isArray(prev.editHistory)?prev.editHistory.slice():[];history.push(old);
  prev.units=units;prev.investment=investment;prev.costModel=model;prev.estimate=estimate;prev.costBreakdown=b;
  prev.override=z.isOverride?{manual:true,type:"UNIDADES_SOBRE_RECOMENDACION",recommendedUnits:z.recommended,actualUnits:units,confirmedAt:new Date().toISOString()}:null;
  prev.summary=summary;prev.editHistory=history;prev.lastEditedAt=new Date().toISOString();
  if(!save(latest)){alert("No se pudo guardar la modificación de la compra.");return}
  selectPurchase(record,prev.summary);render(true,true);
 };
}

function deleteOperation(id){
 var ops=load(),o=ops.filter(function(x){return x.id===id})[0];if(!o)return;
 if(o.status!=="ABIERTA"&&o.status!=="CERRADA"){alert("Solo se pueden eliminar compras abiertas o cerradas desde este control.");return}
 var warning=o.status==="CERRADA"?" Sus resultados dejarán de contar en los totales y el capital.":"";
 if(!confirm("¿Eliminar definitivamente "+id+" del historial local?"+warning+" Esta acción no se puede deshacer."))return;
 if(!save(ops.filter(function(x){return x.id!==id}))){alert("No se pudo eliminar la operación. El registro se conserva; revisa el almacenamiento del navegador.");return}render(true)
}

function closeForm(id){
 var o=load().filter(function(x){return x.id===id})[0];if(!o||o.status!=="ABIERTA"||!o.purchase)return;var a=o.actual||{},buy=o.purchase;
 if(num(buy.investment)==null||buy.investment<0||num(buy.units)==null||buy.units<1||buy.units%1!==0){alert("Corrige las unidades e inversión de esta compra antes de cerrarla.");return}
 var html='<div class="ops-close"><b>Cerrar '+esc(id)+'</b><div class="ops-muted">Lote de '+esc(buy.units)+' unidades · inversión '+money(buy.investment)+'. Registra resultados finales del lote, con sus costos y pérdidas incluidos. El plan profesional se registra aparte: no lo descuentes aquí. Si aún hay inventario por vender o pagos pendientes, conserva la operación abierta.</div><div class="ops-grid">'+
 '<label>Unidades vendidas netas de devoluciones<input id="op-units" type="number" min="0" step="1" max="'+esc(buy.units)+'" value="'+esc(a.unitsSold==null?"":a.unitsSold)+'"></label>'+
 '<label>Precio promedio real/u · US$<input id="op-price" type="number" min="0" step="0.01" value="'+esc(a.price==null?"":a.price)+'"></label>'+
 '<label>Unidades devueltas<input id="op-returns" type="number" min="0" step="1" max="'+esc(buy.units)+'" value="'+esc(a.returns==null?"":a.returns)+'"></label>'+
 '<label>Días hasta recuperar el dinero<input id="op-dtc" type="number" min="0" step="1" value="'+esc(a.daysToCash==null?"":a.daysToCash)+'"></label>'+
 '<label>Resultado real del lote antes del plan · US$<input id="op-profit" type="number" step="0.01" value="'+esc(a.profit==null?"":a.profit)+'"></label></div><div id="op-close-figures" class="ops-costs" aria-live="polite"></div><label class="ops-muted"><input id="op-settled" type="checkbox"> El lote está liquidado: recibí los fondos y contabilicé cualquier pérdida o inventario residual.</label><div class="ops-muted">El cierre libera la inversión y suma la ganancia real (o resta la pérdida) al capital. No sumes ese resultado nuevamente al presupuesto.</div><button id="op-confirm" class="ops-btn">Cerrar operación</button> <button id="op-cancel" class="ops-btn">Cancelar</button></div>';
 var host=editorHost(id);if(!host)return;host.innerHTML=html;
 function results(){
  var units=domNumber("op-units"),price=domNumber("op-price"),profit=domNumber("op-profit"),investment=num(buy.investment),sales=units!=null&&price!=null?units*price:null;
  return {sales:sales,roi:profit!=null&&investment>0?profit/investment:null,margin:profit!=null&&sales>0?profit/sales:null};
 }
 function refresh(){var r=results(),profit=domNumber("op-profit"),balance=window.AMAZON_CAPITAL_BALANCE&&window.AMAZON_CAPITAL_BALANCE();
  document.getElementById("op-close-figures").innerHTML='<div class="ops-costs-row"><span>Ventas reales netas</span><span>'+money(r.sales)+'</span></div><div class="ops-costs-row"><span>ROI real · ganancia / inversión</span><span>'+pct(r.roi)+'</span></div><div class="ops-costs-row"><span>Margen real · ganancia / ventas</span><span>'+pct(r.margin)+'</span></div><div class="ops-costs-row"><span>Capital disponible después del cierre</span><span>'+money(balance&&balance.complete&&profit!=null?balance.available+Number(buy.investment)+profit:null)+'</span></div>';
 }
 ["op-units","op-price","op-profit"].forEach(function(k){document.getElementById(k).addEventListener("input",refresh)});refresh();
 document.getElementById("op-cancel").onclick=function(){host.innerHTML="";cancelPreview()};
 document.getElementById("op-confirm").onclick=function(){
  var units=domNumber("op-units"),price=domNumber("op-price"),returns=domNumber("op-returns"),dtc=domNumber("op-dtc"),profit=domNumber("op-profit");
  if(units==null||price==null||returns==null||dtc==null||profit==null){alert("Completa todos los resultados reales antes de cerrar. Si un valor es cero, escríbelo explícitamente.");return}
  if(units<0||units%1!==0||units>buy.units||returns<0||returns%1!==0||returns>buy.units||price<0||dtc<0||dtc%1!==0){alert("Revisa unidades y devoluciones: deben ser enteras entre cero y las compradas. El precio y los días no pueden ser negativos; los días deben ser enteros.");return}
  if(units>0&&price===0){alert("Ingresa un precio positivo para las unidades vendidas.");return}
  if(!document.getElementById("op-settled").checked){alert("Confirma que el lote está liquidado y los fondos ya están disponibles antes de liberar su capital.");return}
  var ops=load(),current=ops.filter(function(x){return x.id===id})[0];
  if(!current||current.status!=="ABIERTA"||JSON.stringify(current.purchase)!==JSON.stringify(buy)){alert("La operación cambió. Abre nuevamente su formulario de cierre.");return}
  var r=results(),q=current.prediction||{},estimate=buy.estimate||{},inputs=buy.summary&&buy.summary.inputs;
  o=current;o.actual={unitsSold:units,price:price,sales:r.sales,roi:r.roi,margin:r.margin,returns:returns,daysToCash:dtc,profit:profit,capitalSettled:true};
  o.status="CERRADA";o.closedAt=new Date().toISOString();
  o.variance={price:delta(o.actual.price,inputs?inputs.p_precio:q.price),roi:delta(o.actual.roi,estimate.roi),margin:delta(o.actual.margin,estimate.margin),profit:delta(o.actual.profit,estimate.netTotal),daysToCash:delta(o.actual.daysToCash,q.daysToCash)};
  if(!save(ops)){alert("No se pudo guardar el cierre. La operación sigue abierta; revisa el almacenamiento del navegador.");return}render(true)
 }
}

function operationRowHtml(o){
  var q=o.prediction||{},a=o.actual||{},v=o.variance||{},kind=o.kind||(o.status==="ANALISIS"?"ANALISIS":"COMPRA"),buy=o.purchase||null,ov=buy&&buy.override&&buy.override.manual?buy.override:null,sales=buy?estimatedSales(buy.units,buy.summary):null,estimatedCosts=totalCosts(sales,buy&&buy.estimate&&buy.estimate.netTotal),actualSales=realSales(a),actualCosts=totalCosts(actualSales,a.profit);
  return '<div class="ops-row" data-operation-id="'+esc(o.id)+'"><b>'+esc(o.id)+'</b> · '+esc(kind)+' · '+esc(o.status)+' · '+esc((o.product||{}).asin||"SIN ASIN")+
   '<br><b>PREDICCIÓN:</b> '+esc(q.decision||"—")+' · '+(q.units==null?'u —':'u '+q.units)+' · inversión '+money(q.investment)+' · ROI '+pct(q.roi)+' · margen '+pct(q.margin)+' · DTC '+(q.daysToCash==null?"—":Math.round(q.daysToCash)+" días")+
   (buy?'<br><b>COMPRA REAL:</b> '+buy.units+' u · inversión '+money(buy.investment):'')+
   (buy&&buy.estimate?'<br><b>ESTIMACIÓN DEL LOTE:</b> facturación '+money(estimatedSales(buy.units,buy.summary))+' · costos estimados <span class="ops-estimated-costs">'+money(estimatedCosts)+'</span> (<span class="ops-estimated-cost-share">'+pct(costShare(sales,estimatedCosts))+'</span> de la facturación) · ganancia '+money(buy.estimate.netTotal)+' · margen '+pct(buy.estimate.margin)+' · ROI '+pct(buy.estimate.roi):'')+
   (buy?operationLotHtml(o):'')+
   (ov?'<div class="ops-override"><b>OVERRIDE MANUAL</b><br>Recomendación Motor Scoring: '+esc(ov.recommendedUnits)+' u · Compra registrada: '+esc(ov.actualUnits)+' u.</div>':'')+
   (o.status==="CERRADA"?'<br><b>RESULTADO REAL:</b> facturación '+money(realSales(a))+' · costos reales <span class="ops-actual-costs">'+money(actualCosts)+'</span> (<span class="ops-actual-cost-share">'+pct(costShare(actualSales,actualCosts))+'</span> de la facturación) · beneficio '+money(a.profit)+' · ROI '+pct(a.roi)+' · margen '+pct(a.margin)+' · DTC '+Math.round(a.daysToCash)+' días · devoluciones '+a.returns+'<br><span class="ops-muted">Costos reales = facturación − beneficio neto registrado.</span><br><span class="ops-muted">DESVIACIÓN'+(a.capitalSettled?' vs estimación del lote':'')+': precio '+money(v.price)+' · ROI '+pct(v.roi)+' · margen '+pct(v.margin)+' · '+(a.capitalSettled?'ganancia '+money(v.profit)+' · ':'')+'DTC '+(v.daysToCash==null?"—":(v.daysToCash>0?"+":"")+Math.round(v.daysToCash)+" días")+'</span>':
    (o.status==="ABIERTA"?'<div class="ops-actions"><button class="ops-btn ops-summary-btn" data-id="'+esc(o.id)+'">Ver resumen del lote</button><button class="ops-btn ops-close-btn" data-id="'+esc(o.id)+'">Registrar resultado real</button><button class="ops-btn ops-edit-btn" data-id="'+esc(o.id)+'">Editar compra</button><button class="ops-btn ops-delete-btn ops-danger" data-id="'+esc(o.id)+'">Eliminar operación</button></div>':''))+
   (o.status==="CERRADA"?'<div class="ops-actions"><button class="ops-btn ops-delete-btn ops-danger" data-id="'+esc(o.id)+'">Eliminar operación</button></div>':'')+
   '<br><span class="ops-muted">Financial '+(q.financialScore==null?"—":q.financialScore)+' · Rotation '+(q.rotationScore==null?"—":q.rotationScore)+' · Market '+(q.marketScore==null?"—":q.marketScore)+' · Risk '+(q.riskScore==null?"—":q.riskScore)+' · Confidence '+(q.dataConfidence==null?"—":q.dataConfidence)+'</span></div>'
}

function renderClosed(ops){
 var out=document.getElementById("p_out"),section=document.getElementById("p-closed")||document.getElementById("p-prod")||(out&&out.parentNode);if(!section)return;
 var archive=document.getElementById("closed_operations_history");
 if(!archive){archive=document.createElement("div");archive.id="closed_operations_history";archive.className="ops-box";section.appendChild(archive)}
 var closed=ops.filter(function(o){return o.status==="CERRADA"}).slice().reverse();
 var empty=document.getElementById("closed-operations-empty");if(empty)empty.hidden=!!closed.length;
 archive.hidden=!closed.length;
 var html=closed.length?'<details class="ops-archive-fold"><summary class="cardtitle">Operaciones cerradas · consulta</summary>'+closed.map(function(o){return '<details class="ops-closed-record" data-id="'+esc(o.id)+'"><summary>'+esc(o.id)+'</summary>'+operationRowHtml(o)+'</details>'}).join("")+'</details>':"";
 if(archive._motorScoringHtml!==html){archive.innerHTML=html;archive._motorScoringHtml=html;}
}

function normalizedAsin(value){return String(value||"").trim().toUpperCase()}
function operationAsin(o){return normalizedAsin((o.product||{}).asin)}
function operationListHtml(active,root){
 var current=normalizedAsin((readJevState().product||{}).asin),asins=Array.from(new Set(active.map(operationAsin).filter(Boolean))).sort();
 if(operationFilter.indexOf("asin:")===0&&asins.indexOf(operationFilter.slice(5))===-1)asins.push(operationFilter.slice(5));
 function matches(o){var asin=operationAsin(o);return operationFilter==="all"||(operationFilter==="current"?!!current&&asin===current:operationFilter==="unassigned"?!asin:operationFilter==="asin:"+asin)}
 function option(value,label){return '<option value="'+esc(value)+'"'+(operationFilter===value?' selected':'')+'>'+esc(label)+'</option>'}
 var options=option("current","ASIN actual"+(current?" · "+current:" (sin ASIN)"))+option("all","Todas las compras y análisis")+asins.map(function(asin){return option("asin:"+asin,asin)}).join("")+
  (active.some(function(o){return !operationAsin(o)})||operationFilter==="unassigned"?option("unassigned","Sin ASIN registrado"):"");
 var expanded=new Set(Array.from(root.querySelectorAll(".ops-open-record[open]")).map(function(el){return el.getAttribute("data-id")}));
 function group(id,label,items,defaultOpen){
  var visible=items.filter(matches).slice().reverse(),previous=root.querySelector("#"+id),open=previous?previous.open:defaultOpen;
  var count=visible.length===items.length?items.length:visible.length+" de "+items.length;
  return '<details class="ops-open-group" id="'+id+'"'+(open?' open':'')+'><summary>'+label+' ('+count+')</summary>'+
   (visible.length?visible.map(function(o){
    var buy=o.purchase,q=o.prediction||{},summary=esc(o.id)+' · '+esc(operationAsin(o)||"SIN ASIN")+
     (buy?' · '+esc(buy.units)+' u · '+money(buy.investment):(q.decision?' · '+esc(q.decision):''));
    return '<details class="ops-open-record" data-id="'+esc(o.id)+'"'+(expanded.has(String(o.id))?' open':'')+'><summary>'+summary+'</summary>'+operationRowHtml(o)+'</details>'
   }).join(""):'<div class="ops-empty">'+(items.length?"No hay registros de este ASIN. Cambia el filtro para ver otros.":"No hay registros.")+'</div>')+'</details>'
 }
 return '<div class="ops-filter"><label for="ops-asin-filter">Mostrar</label><select id="ops-asin-filter">'+options+'</select></div>'+
 group("ops-open-purchases","Compras abiertas",active.filter(function(o){return o.status==="ABIERTA"}),true)+
 group("ops-saved-analyses","Análisis guardados",active.filter(function(o){return o.status!=="ABIERTA"}),false)
}

function render(resetEditor,keepPreview){
 if(resetEditor&&!keepPreview)forgetSelected();
 var root=document.getElementById("operations_history");if(!root)return;
 var editor=document.getElementById("ops-editor");
 if(!resetEditor&&editor&&editor.childElementCount){return}
 var ops=load(),active=ops.filter(function(o){return o.status!=="CERRADA"}),engine=window.MOTOR_SCORING_ENGINE,canBuy=!!(engine&&engine.final&&engine.final.decision==="COMPRAR PILOTO");
 var listHtml=operationListHtml(active,root);
 root.innerHTML='<div class="ops-head"><div><div class="cardtitle">Registro de análisis y operaciones · v1</div><div class="ops-muted">ANÁLISIS guarda la evaluación del Motor Scoring. COMPRA abre seguimiento real y permite comparar predicción vs resultado.</div></div><div class="ops-actions"><button id="ops-analysis" class="ops-btn">Guardar análisis</button><button id="ops-buy" class="ops-btn" '+(canBuy?'':'disabled')+'>Registrar compra</button></div></div><div id="ops-editor"></div><div id="ops-list">'+
 listHtml+'</div>';
 var filter=document.getElementById("ops-asin-filter");filter.onchange=function(){var host=document.getElementById("ops-editor");if(host&&host.childElementCount){this.value=operationFilter;alert("Guarda o cancela el formulario abierto antes de cambiar el filtro.");return}operationFilter=this.value;render(false,true)};
 renderClosed(ops);
 Array.prototype.forEach.call(document.querySelectorAll(".ops-close-btn"),function(x){x.onclick=function(){closeForm(this.getAttribute("data-id"))}});
 Array.prototype.forEach.call(document.querySelectorAll(".ops-edit-btn"),function(x){x.onclick=function(){editPurchaseForm(this.getAttribute("data-id"))}});
 Array.prototype.forEach.call(document.querySelectorAll(".ops-delete-btn"),function(x){x.onclick=function(){deleteOperation(this.getAttribute("data-id"))}});
 Array.prototype.forEach.call(document.querySelectorAll(".ops-summary-btn"),function(x){x.onclick=function(){var row=x.closest(".ops-row"),detail=row&&row.querySelector(".ops-lot-details");if(detail){detail.open=!detail.open;if(detail.open&&detail.scrollIntoView)detail.scrollIntoView({block:"nearest"})}}});
 var a=document.getElementById("ops-analysis");if(a)a.onclick=function(){var o=snapshot("ANALISIS");if(!o){alert("El Motor Scoring todavía no está listo.");return}var list=load();list.push(o);if(!save(list)){alert("No se pudo guardar el análisis.");return}render(true)};
 var b=document.getElementById("ops-buy");if(b)b.onclick=function(){var o=snapshot("COMPRA");if(!o||o.prediction.decision!=="COMPRAR PILOTO"){alert("Motor Scoring no recomienda compra con la decisión actual.");return}purchaseForm(o)};
}

function init(attempt){
 attempt=attempt||0;var anchor=document.getElementById("jev_final_decision");
 if(!anchor){if(attempt<80)setTimeout(function(){init(attempt+1)},100);return}
 if(document.getElementById("operations_history"))return;
 styles();var d=document.createElement("div");d.id="operations_history";d.className="ops-box";anchor.parentNode.insertBefore(d,anchor.nextSibling);render();restoreSelected();
 document.addEventListener("input",function(event){var target=event.target;if(target&&target.closest&&target.closest("#operations_history"))return;forgetSelected()},true);
 document.addEventListener("change",function(event){var target=event.target;if(target&&target.closest&&target.closest("#operations_history"))return;forgetSelected()},true);
 if(window.MutationObserver)new MutationObserver(function(){var b=document.getElementById("ops-buy"),e=window.MOTOR_SCORING_ENGINE;if(b)b.disabled=!(e&&e.final&&e.final.decision==="COMPRAR PILOTO")}).observe(anchor,{childList:true,subtree:true,characterData:true})
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){setTimeout(function(){init(0)},50)});else setTimeout(function(){init(0)},50);
window.AMAZON_COMPOUND_OPERATIONS={load:load,render:render,snapshot:snapshot,mount:function(){init(0)}};
})();
