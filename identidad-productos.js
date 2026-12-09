// ARSLAN LISTAS NEXT · identidad única de productos 2026-12-09.
// Esta capa NO borra ni reescribe líneas históricas. Unifica únicamente la
// identidad lógica utilizada por Global, Proveedores, Compras y Reparto.

const ARSLAN_IDENTITY_EXACT_ALIASES=Object.freeze({
 BANAN:'BANANA',BANANAS:'BANANA',
 PUERRO:'PUERROS',
 'LECHUGA ICEBERG':'ICEBERG',
 'PLATANO MACHO VERDE':'MACHO VERDE',
 'PLATANO MACHO MADURO':'MACHO MADURO',
 NAME:'YAME',
 'CEBOLLA MORADA':'CEBOLLA ROJA',
 'PIMIENTO DE PADRON':'PIMIENTO PADRON',
 'TOMATE DE RAMA':'TOMATE RAMA',
 'PINK LADY':'MANZANA PINK LADY',
 'GRANNY SMITH':'MANZANA GRANNY SMITH',
 'GOLDEN 20':'MANZANA GOLDEN 20',
 'GOLDEN 24':'MANZANA GOLDEN 24',
 'GOLDEN 28':'MANZANA GOLDEN 28',
 'AGUACATE 1':'AGUACATE PRIMERA',
 'AGUACATE 1A':'AGUACATE PRIMERA',
 'AGUACATE PRIMERA CALIDAD':'AGUACATE PRIMERA',
 'LIMON 1':'LIMON PRIMERA',
 'LIMON 1A':'LIMON PRIMERA',
 'LIMON 2':'LIMON SEGUNDA',
 'LIMON 2A':'LIMON SEGUNDA',
 'AJO 1':'AJO PRIMERA',
 'AJO 1A':'AJO PRIMERA',
 'PLATANO CANARIO 1':'PLATANO CANARIO PRIMERA',
 'PLATANO CANARIO 1A':'PLATANO CANARIO PRIMERA'
});

const ARSLAN_IDENTITY_TOKEN_MAP=Object.freeze({
 MANZANAS:'MANZANA',TOMATES:'TOMATE',BANANAS:'BANANA',PERAS:'PERA',
 PATATAS:'PATATA',CEBOLLAS:'CEBOLLA',NARANJAS:'NARANJA',LIMONES:'LIMON',
 MANDARINAS:'MANDARINA',PIMIENTOS:'PIMIENTO',PLATANOS:'PLATANO',
 PEPINOS:'PEPINO',AGUACATES:'AGUACATE',ZANAHORIAS:'ZANAHORIA',
 CHAMPINONES:'CHAMPINON',KIWIS:'KIWI',CALABACINES:'CALABACIN',
 MELONES:'MELON',PUERROS:'PUERRO',BROCOLIS:'BROCOLI',ACELGAS:'ACELGA',
 NUECES:'NUEZ',SETAS:'SETA',BERENJENAS:'BERENJENA',SANDIAS:'SANDIA',
 PAPAYAS:'PAPAYA',MANGOS:'MANGO',COLIFLORES:'COLIFLOR',GRANADAS:'GRANADA',
 MORADA:'ROJA',MORADO:'ROJA',RAF:'RAFF'
});

const ARSLAN_IDENTITY_OPTIONAL_PREFIXES=new Set(['MANZANA','LECHUGA','PLATANO']);
const ARSLAN_IDENTITY_STOPWORDS=new Set(['DE','DEL','LA','EL','TIPO','CALIBRE','CALIDAD']);
const ARSLAN_IDENTITY_GENERIC_FAMILIES=new Set([
 'AGUACATE','LIMON','TOMATE','CEBOLLA','NARANJA','MANDARINA','MANZANA',
 'PERA','PIMIENTO','PLATANO','KIWI','PATATA','UVA'
]);
const ARSLAN_IDENTITY_PROTECTED_GROUPS=[
 new Set(['PRIMERA','SEGUNDA','TERCERA']),
 new Set(['VERDE','MADURO']),
 new Set(['GRANEL','LISO','TROPICAL']),
 new Set(['RAMA','ROSA','PERA','RAFF','DANIELA','CHERRY','ASURCADO']),
 new Set(['NORMAL','DULCE','ROJA','BLANCA']),
 new Set(['ZUMO','MESA','HOJA']),
 new Set(['ROJO','VERDE','AMARILLO','MARRON','AZUL','BLANCO','NEGRO'])
];
const ARSLAN_IDENTITY_CACHE=new WeakMap();

function arslanIdentityUnit(unit){
 const value=canonical(unit||'BULTO');
 if(!value)return 'BULTO';
 if(['BULTO','BULTOS','CAJA','CAJAS','SACO','SACOS','BOLSA','BOLSAS','BANDEJA','BANDEJAS','PAQUETE','PAQUETES'].includes(value))return 'BULTO';
 if(['KG','KGS','KILO','KILOS'].includes(value))return 'KG';
 if(['MANOJO','MANOJOS','RAMO','RAMOS'].includes(value))return 'MANOJO';
 if(['UD','UDS','UND','UNDS','UNIDAD','UNIDADES','PIEZA','PIEZAS'].includes(value))return 'UD';
 return value;
}

function arslanIdentityAliasKey(name){
 const key=canonical(name);
 return canonical(ARSLAN_IDENTITY_EXACT_ALIASES[key]||key);
}
function arslanIdentityTokens(name){
 let key=arslanIdentityAliasKey(name);
 let tokens=key.split(' ').filter(Boolean);
 if(tokens.length>1&&ARSLAN_IDENTITY_OPTIONAL_PREFIXES.has(tokens[0]))tokens=tokens.slice(1);
 tokens=tokens
  .map(token=>ARSLAN_IDENTITY_TOKEN_MAP[token]||token)
  .filter(token=>!ARSLAN_IDENTITY_STOPWORDS.has(token));
 return tokens;
}
function arslanIdentitySignature(name){
 return arslanIdentityTokens(name).slice().sort((a,b)=>a.localeCompare(b,'es',{numeric:true})).join(' ');
}
function arslanIdentityNumbers(tokens){return tokens.filter(token=>/^\d+(?:[,.]\d+)?$/.test(token)).sort();}
function arslanIdentitySameArray(a,b){return a.length===b.length&&a.every((value,index)=>value===b[index]);}
function arslanIdentityProtected(tokens){
 return ARSLAN_IDENTITY_PROTECTED_GROUPS.map(group=>tokens.filter(token=>group.has(token)).sort());
}
function arslanIdentityCompatible(inputTokens,candidateTokens,{strictNumbers=false}={}){
 const inputNumbers=arslanIdentityNumbers(inputTokens),candidateNumbers=arslanIdentityNumbers(candidateTokens);
 if(inputNumbers.length&&(strictNumbers?!arslanIdentitySameArray(inputNumbers,candidateNumbers):!inputNumbers.every(number=>candidateNumbers.includes(number))))return false;
 const inputGroups=arslanIdentityProtected(inputTokens),candidateGroups=arslanIdentityProtected(candidateTokens);
 for(let index=0;index<inputGroups.length;index++){
  if(inputGroups[index].length&&candidateGroups[index].length&&!arslanIdentitySameArray(inputGroups[index],candidateGroups[index]))return false;
 }
 return true;
}
function arslanIdentityDistance(a,b){
 const left=String(a||''),right=String(b||''),m=left.length,n=right.length;
 const previous=Array.from({length:n+1},(_,index)=>index),current=Array(n+1).fill(0);
 for(let i=1;i<=m;i++){
  current[0]=i;
  for(let j=1;j<=n;j++)current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(left[i-1]===right[j-1]?0:1));
  for(let j=0;j<=n;j++)previous[j]=current[j];
 }
 return previous[n];
}
function arslanIdentityAliasTarget(name,state){
 let key=canonical(name),guard=0;
 const aliases=state?.aliases||{};
 while(aliases[key]&&guard++<5){
  const next=canonical(aliases[key]);
  if(!next||next===key)break;
  key=next;
 }
 return arslanIdentityAliasKey(key);
}
function arslanIdentityIndex(state){
 const catalog=Array.isArray(state?.catalog)?state.catalog:[];
 const aliases=state?.aliases||{};
 const stamp=[catalog.length,canonical(catalog[0]||''),canonical(catalog[catalog.length-1]||''),Object.keys(aliases).length].join('|');
 const cached=state&&ARSLAN_IDENTITY_CACHE.get(state);
 if(cached&&cached.catalog===catalog&&cached.aliases===aliases&&cached.stamp===stamp)return cached;
 const exact=new Map(),signature=new Map(),entries=[];
 for(const source of catalog){
  const product=canonical(source);if(!product||exact.has(product))continue;
  const tokens=arslanIdentityTokens(product),sign=tokens.slice().sort((a,b)=>a.localeCompare(b,'es',{numeric:true})).join(' ');
  const entry={product:source,canonical:product,tokens,signature:sign};
  exact.set(product,source);entries.push(entry);
  if(!signature.has(sign))signature.set(sign,[]);
  signature.get(sign).push(entry);
 }
 const index={catalog,aliases,stamp,exact,signature,entries};
 if(state)ARSLAN_IDENTITY_CACHE.set(state,index);
 return index;
}
function arslanIdentityInvalidate(state){if(state)ARSLAN_IDENTITY_CACHE.delete(state);}
function arslanIdentityResolve(name,state,{allowTypo=true}={}){
 const index=arslanIdentityIndex(state),raw=arslanIdentityAliasTarget(name,state);
 if(!raw)return null;
 const exact=index.exact.get(raw);if(exact)return exact;
 const signature=arslanIdentitySignature(raw),same=index.signature.get(signature)||[];
 if(same.length===1)return same[0].product;
 if(!allowTypo)return null;
 const tokens=arslanIdentityTokens(raw);
 if(!tokens.length)return null;
 const threshold=signature.replace(/\s/g,'').length>=15?2:1;
 const candidates=index.entries
  .filter(entry=>entry.tokens.length===tokens.length&&arslanIdentityCompatible(tokens,entry.tokens,{strictNumbers:true}))
  .map(entry=>({...entry,distance:arslanIdentityDistance(signature,entry.signature)}))
  .filter(entry=>entry.distance<=threshold)
  .sort((a,b)=>a.distance-b.distance||a.product.localeCompare(b.product,'es',{numeric:true}));
 if(!candidates.length)return null;
 if(candidates.length>1&&candidates[1].distance===candidates[0].distance)return null;
 return candidates[0].product;
}
function arslanIdentityRelated(name,state,limit=5){
 const index=arslanIdentityIndex(state),raw=arslanIdentityAliasTarget(name,state),tokens=arslanIdentityTokens(raw),signature=arslanIdentitySignature(raw);
 if(!tokens.length)return [];
 const tokenSet=new Set(tokens),family=tokens[0];
 return index.entries
  .filter(entry=>arslanIdentityCompatible(tokens,entry.tokens))
  .map(entry=>{
   const overlap=entry.tokens.reduce((sum,token)=>sum+(tokenSet.has(token)?1:0),0);
   const familyMatch=entry.tokens.includes(family)?1:0;
   const distance=arslanIdentityDistance(signature,entry.signature);
   return {...entry,score:distance-overlap*3-familyMatch*2,overlap};
  })
  .filter(entry=>entry.overlap>0||entry.distance<=Math.max(2,Math.ceil(signature.length*.34)))
  .sort((a,b)=>a.score-b.score||b.overlap-a.overlap||a.product.localeCompare(b.product,'es',{numeric:true}))
  .slice(0,limit).map(entry=>entry.product);
}
function arslanIdentityAmbiguousCreation(name,state){
 const tokens=arslanIdentityTokens(name);
 if(!tokens.length)return [];
 const family=tokens[0];
 if(!ARSLAN_IDENTITY_GENERIC_FAMILIES.has(family))return [];
 const related=arslanIdentityRelated(name,state,8).filter(product=>arslanIdentityTokens(product).includes(family));
 return [...new Set(related)];
}

const arslanIdentityOriginalNormalizedProductName=normalizedProductName;
normalizedProductName=function(name,state){
 const original=arslanIdentityOriginalNormalizedProductName(name,state);
 return arslanIdentityResolve(original,state,{allowTypo:true})||arslanIdentityAliasTarget(original,state)||canonical(original);
};
matchCatalog=function(name,state){return arslanIdentityResolve(name,state,{allowTypo:true});};
suggest=function(name,catalog){
 const fake={catalog:Array.isArray(catalog)?catalog:[],aliases:{}};
 return arslanIdentityRelated(name,fake,3).map(canonical);
};
normalizedProductKey=function(state,key){
 const raw=String(key||''),split=raw.lastIndexOf('|');
 if(split<0)return canonical(normalizedProductName(raw,state));
 return canonical(normalizedProductName(raw.slice(0,split),state))+'|'+arslanIdentityUnit(raw.slice(split+1));
};
sameProductKey=function(state,a,b){return normalizedProductKey(state,a)===normalizedProductKey(state,b);};

totals=function(state){
 const map=new Map();
 for(const line of state.orders||[]){
  if(!(Number(line.q)>0))continue;
  const product=normalizedProductName(line.product,state),unit=arslanIdentityUnit(line.unit),key=canonical(product)+'|'+unit;
  let item=map.get(key);
  if(!item){item={key,product,unit,total:0,by:{},unresolved:false,sourceUnits:new Set(),sourceNames:new Set()};map.set(key,item);}
  item.total=fix(item.total+Number(line.q));
  item.by[line.dest]=fix((item.by[line.dest]||0)+Number(line.q));
  item.sourceUnits.add(canonical(line.unit||'BULTO'));
  item.sourceNames.add(canonical(line.product));
  item.unresolved ||= Boolean(line.review&&!matchCatalog(line.product,state));
 }
 return [...map.values()].map(item=>({...item,sourceUnits:[...item.sourceUnits],sourceNames:[...item.sourceNames]}))
  .sort((a,b)=>a.product.localeCompare(b.product,'es',{numeric:true})||a.unit.localeCompare(b.unit,'es'));
};

const arslanIdentityOriginalConfirmProduct=confirmProduct;
confirmProduct=function(state,lineId,target,options={}){
 const requested={create:false,remember:true,...options};
 const resolved=arslanIdentityResolve(target,state,{allowTypo:true});
 let nextTarget=resolved||target,nextOptions=requested;
 if(requested.create&&resolved)nextOptions={...requested,create:false,remember:true};
 else if(requested.create&&!resolved){
  const ambiguous=arslanIdentityAmbiguousCreation(target,state);
  if(ambiguous.length)throw Error('Nombre ambiguo. Elige uno existente: '+ambiguous.slice(0,5).map(canonical).join(' · '));
 }
 const result=arslanIdentityOriginalConfirmProduct(state,lineId,nextTarget,nextOptions);
 arslanIdentityInvalidate(state);
 return result;
};

// Herramienta de diagnóstico sin mutación: útil para auditorías y pruebas.
function arslanIdentityDuplicateSummary(state){
 const groups=new Map();
 for(const line of state?.orders||[]){
  const product=normalizedProductName(line.product,state),unit=arslanIdentityUnit(line.unit),key=canonical(product)+'|'+unit;
  if(!groups.has(key))groups.set(key,{key,product,unit,lines:0,total:0,destinations:new Set(),sourceNames:new Set(),sourceUnits:new Set()});
  const group=groups.get(key);group.lines++;group.total=fix(group.total+(Number(line.q)||0));group.destinations.add(line.dest);group.sourceNames.add(canonical(line.product));group.sourceUnits.add(canonical(line.unit||'BULTO'));
 }
 return [...groups.values()].filter(group=>group.lines>1).map(group=>({...group,destinations:[...group.destinations],sourceNames:[...group.sourceNames],sourceUnits:[...group.sourceUnits]}));
}
