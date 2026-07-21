const STORAGE_KEY = 'groceryPlannerV2';
const CLOUD_CONFIG_KEY = 'groceryCloudConfigV1';
const DEFAULT_STATE = { purchases: [], inventory: [], budget: 300, lastPlan: null, preferences: {}, customRecipes: [] };
let state = { ...DEFAULT_STATE, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || {}) };
state.customRecipes = Array.isArray(state.customRecipes) ? state.customRecipes : [];
let supabaseClient = null;
let currentUser = null;
let syncTimer = null;

const builtInRecipes = [
  {name:'洋蔥雞肉親子煮',minutes:25,tags:['雞肉','清爽','日式'],ingredients:[['雞肉',300,'公克'],['雞蛋',2,'顆'],['洋蔥',1,'顆']],steps:['雞肉切塊、洋蔥切絲。','洋蔥與雞肉加少量水煮熟。','倒入蛋液，蓋鍋燜至凝固。']},
  {name:'蒜炒高麗菜',minutes:12,tags:['青菜','清爽','快炒'],ingredients:[['高麗菜',0.5,'顆'],['蒜頭',3,'瓣']],steps:['高麗菜切片洗淨。','蒜末爆香後加入高麗菜。','大火快炒並調味。']},
  {name:'番茄豆腐蛋花湯',minutes:18,tags:['湯','豆腐','清爽'],ingredients:[['番茄',2,'顆'],['豆腐',1,'盒'],['雞蛋',1,'顆']],steps:['番茄切塊煮出湯汁。','加入豆腐與適量水。','淋入蛋液並調味。']},
  {name:'豬肉炒青菜',minutes:20,tags:['豬肉','青菜','家常'],ingredients:[['豬肉',250,'公克'],['青菜',1,'把'],['蒜頭',2,'瓣']],steps:['豬肉切片醃製。','蒜末爆香後炒豬肉。','加入青菜大火炒熟。']},
  {name:'蔬菜烘蛋',minutes:22,tags:['雞蛋','蔬菜','早餐'],ingredients:[['雞蛋',4,'顆'],['洋蔥',0.5,'顆'],['番茄',1,'顆']],steps:['蔬菜切丁。','與蛋液混合調味。','小火加蓋煎熟。']},
  {name:'味噌豆腐湯',minutes:15,tags:['湯','豆腐','日式'],ingredients:[['豆腐',1,'盒'],['味噌',2,'匙'],['青蔥',1,'把']],steps:['水煮滾後加入豆腐。','關小火溶入味噌。','撒上青蔥。']}
];

const allRecipes = () => [...builtInRecipes, ...(state.customRecipes || [])];
let pendingRecipeImage = '';

const $ = id => document.getElementById(id);
const money = n => `NT$ ${Math.round(n || 0).toLocaleString('zh-TW')}`;
const todayKey = () => new Date().toISOString().slice(0,10);
const normalize = s => String(s || '').trim().toLowerCase();
const foodIcon = name => { const n=normalize(name); if(n.includes('蛋')) return '🥚'; if(n.includes('雞')) return '🍗'; if(n.includes('豬')||n.includes('肉')) return '🥩'; if(n.includes('番茄')) return '🍅'; if(n.includes('豆腐')) return '◻'; if(n.includes('洋蔥')) return '🧅'; if(n.includes('菜')||n.includes('蔥')) return '🥬'; return '🧺'; };

function setCloudStatus(text, type='local') {
  const el = $('cloudStatus');
  if (!el) return;
  el.textContent = text;
  el.className = `cloud-status ${type}`;
}

function save({sync=true}={}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderAll();
  if (sync && currentUser) scheduleCloudSync();
}

function scheduleCloudSync() {
  clearTimeout(syncTimer);
  setCloudStatus('同步中…', 'syncing');
  syncTimer = setTimeout(syncToCloud, 450);
}

async function syncToCloud() {
  if (!supabaseClient || !currentUser) return;
  const { error } = await supabaseClient.from('app_state').upsert({
    user_id: currentUser.id,
    data: state,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });
  if (error) {
    console.error(error);
    setCloudStatus('同步失敗，已存本機', 'error');
  } else {
    setCloudStatus('雲端已同步', 'online');
  }
}

async function loadFromCloud() {
  if (!supabaseClient || !currentUser) return;
  setCloudStatus('讀取雲端…', 'syncing');
  const { data, error } = await supabaseClient.from('app_state').select('data').eq('user_id', currentUser.id).maybeSingle();
  if (error) {
    console.error(error);
    setCloudStatus('讀取失敗，使用本機資料', 'error');
    return;
  }
  if (data?.data) {
    state = { ...DEFAULT_STATE, ...data.data };
    save({sync:false});
  } else {
    await syncToCloud();
  }
  setCloudStatus('雲端已同步', 'online');
}

async function initCloud() {
  const config = JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY) || 'null');
  if (!config?.url || !config?.anonKey || !window.supabase) {
    setCloudStatus('本機保存', 'local');
    return;
  }
  supabaseClient = window.supabase.createClient(config.url, config.anonKey);
  const { data } = await supabaseClient.auth.getSession();
  currentUser = data.session?.user || null;
  updateAccountUI();
  if (currentUser) await loadFromCloud();
  supabaseClient.auth.onAuthStateChange(async (_event, session) => {
    currentUser = session?.user || null;
    updateAccountUI();
    if (currentUser) await loadFromCloud(); else setCloudStatus('本機保存', 'local');
  });
}

function updateAccountUI() {
  const email = currentUser?.email;
  $('accountText').textContent = email ? email.split('@')[0] : '設定雲端';
  $('authEmail').value = email || '';
  $('signOutBtn').classList.toggle('hidden', !currentUser);
  $('authActions').classList.toggle('hidden', !!currentUser);
  $('accountState').textContent = email ? `已登入：${email}` : '尚未登入。未登入時資料仍會保存在目前裝置。';
}

function openSettings() {
  const config = JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY) || 'null') || {};
  $('supabaseUrl').value = config.url || '';
  $('supabaseAnonKey').value = config.anonKey || '';
  $('settingsModal').showModal();
}

$('saveCloudConfig').addEventListener('click', async () => {
  const url = $('supabaseUrl').value.trim();
  const anonKey = $('supabaseAnonKey').value.trim();
  if (!url || !anonKey) return alert('請輸入 Supabase Project URL 與 anon public key。');
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify({url, anonKey}));
  alert('雲端設定已保存，頁面將重新載入。');
  location.reload();
});

$('signUpBtn').addEventListener('click', async () => {
  if (!supabaseClient) return alert('請先保存 Supabase 連線設定。');
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  if (!email || password.length < 6) return alert('請輸入電子郵件，密碼至少 6 碼。');
  const { error } = await supabaseClient.auth.signUp({email, password});
  if (error) return alert(`註冊失敗：${error.message}`);
  alert('註冊完成。若 Supabase 開啟信箱驗證，請先到信箱點擊確認連結。');
});

$('signInBtn').addEventListener('click', async () => {
  if (!supabaseClient) return alert('請先保存 Supabase 連線設定。');
  const { error } = await supabaseClient.auth.signInWithPassword({email:$('authEmail').value.trim(), password:$('authPassword').value});
  if (error) return alert(`登入失敗：${error.message}`);
  $('settingsModal').close();
});

$('signOutBtn').addEventListener('click', async () => {
  if (supabaseClient) await supabaseClient.auth.signOut();
  $('settingsModal').close();
});

$('accountBtn').addEventListener('click', openSettings);
$('closeSettings').addEventListener('click', () => $('settingsModal').close());

document.querySelectorAll('#quickChips button').forEach(btn => btn.addEventListener('click', () => { $('ingredientName').value = btn.dataset.name; $('ingredientName').focus(); }));
function addDays(date, days){ const d=new Date(date); d.setDate(d.getDate()+Number(days)); return d.toISOString().slice(0,10); }
function daysLeft(date){ return Math.ceil((new Date(date)-new Date(todayKey()))/86400000); }
function unitCost(p){ return p.totalPrice / p.quantity; }

$('purchaseForm').addEventListener('submit', e => {
  e.preventDefault();
  const purchase = {id:crypto.randomUUID(),date:todayKey(),name:$('ingredientName').value.trim(),totalPrice:Number($('totalPrice').value),quantity:Number($('quantity').value),unit:$('unit').value,shelfLife:Number($('shelfLife').value||5),store:$('store').value.trim()};
  state.purchases.unshift(purchase);
  state.inventory.unshift({id:crypto.randomUUID(),purchaseId:purchase.id,name:purchase.name,remaining:purchase.quantity,original:purchase.quantity,unit:purchase.unit,totalPrice:purchase.totalPrice,expiry:addDays(purchase.date,purchase.shelfLife)});
  e.target.reset(); $('shelfLife').value=5; save();
});

$('plannerForm').addEventListener('submit', e => {e.preventDefault();generatePlan();});
$('inventorySearch').addEventListener('input', renderInventory);
$('resetBtn').addEventListener('click', () => {if(confirm('確定要清除目前帳號的採買、庫存與預算資料嗎？')){state={...DEFAULT_STATE};save();}});

document.querySelectorAll('.bottom-nav button').forEach(btn=>btn.addEventListener('click',()=>{
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b===btn));
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===btn.dataset.page));
  if(btn.dataset.page==='analytics')renderAnalytics();
  if(btn.dataset.page==='recipesPage')renderCustomRecipes();
}));

function renderAll(){
  const todaySpend=state.purchases.filter(p=>p.date===todayKey()).reduce((s,p)=>s+p.totalPrice,0); const budget=state.budget||300; const remain=budget-todaySpend;
  const activeInventory=state.inventory.filter(i=>i.remaining>0); const expiring=activeInventory.filter(i=>daysLeft(i.expiry)<=2).length;
  $('todaySpend').textContent=money(todaySpend); $('dailyBudget').value=budget; $('budgetRemain').textContent=money(remain); $('inventoryCount').textContent=`${activeInventory.length} 項`; $('expiringCount').textContent=`${expiring} 項`;
  $('budgetProgress').style.width=`${Math.min(100,Math.max(0,todaySpend/Math.max(1,budget)*100))}%`;
  $('budgetStatus').textContent=todaySpend===0?'尚未支出':remain>=0?`已用 ${Math.round(todaySpend/budget*100)}%`:'已超出預算';
  renderPurchases();renderInventory();renderAnalytics();renderCustomRecipes();if(state.lastPlan)renderPlan(state.lastPlan);
}
function renderPurchases(){const box=$('recentPurchases');box.innerHTML='';state.purchases.slice(0,8).forEach(p=>{const el=document.createElement('div');el.className='list-item';el.innerHTML=`<div class="list-main"><div class="item-icon">${foodIcon(p.name)}</div><div class="list-copy"><div class="list-title">${escapeHtml(p.name)}</div><div class="list-meta">${p.date}｜${p.quantity} ${p.unit}${p.store?`｜${escapeHtml(p.store)}`:''}<br>單位成本：${money(unitCost(p))}／${p.unit}</div></div></div><div class="amount">${money(p.totalPrice)}</div>`;box.appendChild(el);});if(!box.children.length)box.appendChild($('emptyTemplate').content.cloneNode(true));}
function renderInventory(){const q=normalize($('inventorySearch').value);const box=$('inventoryList');box.innerHTML='';state.inventory.filter(i=>i.remaining>0&&normalize(i.name).includes(q)).sort((a,b)=>a.expiry.localeCompare(b.expiry)).forEach(i=>{const left=daysLeft(i.expiry);const value=i.totalPrice*(i.remaining/i.original);const badge=left<0?'<span class="badge danger">已過期</span>':left<=2?`<span class="badge warning">${left} 天內到期</span>`:`<span class="badge">剩 ${left} 天</span>`;const el=document.createElement('div');el.className='list-item';el.innerHTML=`<div class="list-main"><div class="item-icon">${foodIcon(i.name)}</div><div class="list-copy"><div class="list-title">${escapeHtml(i.name)} ${badge}</div><div class="list-meta">剩餘 ${round(i.remaining)} ${i.unit}｜估值 ${money(value)}<br>效期 ${i.expiry}</div></div></div><div class="list-actions"><button class="secondary-btn" onclick="consume('${i.id}')">使用</button><button class="danger-btn" onclick="finishItem('${i.id}')">用完</button></div>`;box.appendChild(el);});if(!box.children.length)box.appendChild($('emptyTemplate').content.cloneNode(true));}
window.consume=id=>{const item=state.inventory.find(i=>i.id===id);if(!item)return;const val=prompt(`輸入使用數量（目前 ${round(item.remaining)} ${item.unit}）`);if(val===null)return;const n=Number(val);if(!n||n<0)return alert('請輸入正確數量');item.remaining=Math.max(0,item.remaining-n);save();};
window.finishItem=id=>{const item=state.inventory.find(i=>i.id===id);if(item&&confirm(`將「${item.name}」標記為已用完？`)){item.remaining=0;save();}};
function inventoryAmount(name){return state.inventory.filter(i=>i.remaining>0&&normalize(i.name).includes(normalize(name))).reduce((s,i)=>s+i.remaining,0);}
function ingredientCost(name,qty){const items=state.inventory.filter(i=>i.remaining>0&&normalize(i.name).includes(normalize(name)));if(!items.length)return qty*30;return(items.reduce((s,i)=>s+i.totalPrice/i.original,0)/items.length)*qty;}
function generatePlan(){state.budget=Number($('dailyBudget').value);state.preferences={servings:Number($('servings').value),preferences:$('preferences').value,exclusions:$('exclusions').value,maxMinutes:Number($('maxMinutes').value),mealType:$('mealType').value};const pref=normalize(state.preferences.preferences);const excl=normalize(state.preferences.exclusions);const max=state.preferences.maxMinutes;const scored=allRecipes().filter(r=>r.minutes<=max&&!r.tags.some(t=>excl.includes(normalize(t)))&&!excl.includes(normalize(r.name))).map(r=>{let score=0;if(pref){r.tags.forEach(t=>{if(pref.includes(normalize(t)))score+=4});if(pref.includes(normalize(r.name)))score+=6;}r.ingredients.forEach(([name,qty])=>{if(inventoryAmount(name)>=qty)score+=3;else if(inventoryAmount(name)>0)score+=1;});return{...r,score};}).sort((a,b)=>b.score-a.score||a.minutes-b.minutes);const result={budget:state.budget,servings:state.preferences.servings,mealType:state.preferences.mealType,recipes:scored.slice(0,2)};result.recipes=result.recipes.map(r=>{const missing=[];let cost=0;r.ingredients.forEach(([name,qty,unit])=>{const available=inventoryAmount(name);cost+=ingredientCost(name,qty);if(available<qty)missing.push(`${name} ${round(qty-available)} ${unit}`);});return{...r,cost,missing};});result.totalCost=result.recipes.reduce((s,r)=>s+r.cost,0);state.lastPlan=result;save();}
function renderPlan(plan){const box=$('recipeResult');box.classList.remove('hidden');box.innerHTML=`<div class="recipe-overview"><div class="section-heading"><div><p class="eyebrow">${plan.mealType}建議</p><h2>今日菜單</h2></div><span class="badge ${plan.totalCost>plan.budget?'warning':''}">${plan.totalCost<=plan.budget?'符合預算':'超出預算'}</span></div><div class="recipe-summary"><div><span>預估成本</span><strong>${money(plan.totalCost)}</strong></div><div><span>預算</span><strong>${money(plan.budget)}</strong></div><div><span>剩餘</span><strong>${money(plan.budget-plan.totalCost)}</strong></div></div></div>`;plan.recipes.forEach(r=>{const card=document.createElement('article');card.className='recipe-card';card.innerHTML=`<h3>${escapeHtml(r.name)}</h3><div class="list-meta">約 ${r.minutes} 分鐘｜預估 ${money(r.cost)}</div><div class="ingredients"><strong>材料：</strong>${r.ingredients.map(x=>`${x[0]} ${x[1]} ${x[2]}`).join('、')}<br><strong>缺少：</strong>${r.missing.length?r.missing.join('、'):'無，可直接使用現有庫存'}<br><strong>步驟：</strong>${r.steps.map((s,i)=>`${i+1}. ${s}`).join(' ')}</div>`;box.appendChild(card);});const btn=document.createElement('button');btn.className='primary-btn full';btn.style.marginTop='14px';btn.textContent='完成料理並扣除庫存';btn.onclick=()=>applyPlan(plan);box.appendChild(btn);}
function applyPlan(plan){if(!confirm('確認已完成料理並依食譜用量扣除庫存？'))return;plan.recipes.forEach(r=>r.ingredients.forEach(([name,qty])=>consumeByName(name,qty)));state.lastPlan=null;$('recipeResult').classList.add('hidden');save();alert('已完成庫存扣除');}
function consumeByName(name,qty){let need=qty;const items=state.inventory.filter(i=>i.remaining>0&&normalize(i.name).includes(normalize(name))).sort((a,b)=>a.expiry.localeCompare(b.expiry));for(const i of items){const used=Math.min(i.remaining,need);i.remaining-=used;need-=used;if(need<=0)break;}}
function renderAnalytics(){const month=todayKey().slice(0,7);const ps=state.purchases.filter(p=>p.date.startsWith(month));const total=ps.reduce((s,p)=>s+p.totalPrice,0);$('monthSpend').textContent=money(total);$('avgPurchase').textContent=money(ps.length?total/ps.length:0);$('stockValue').textContent=money(state.inventory.reduce((s,i)=>s+i.totalPrice*(i.remaining/i.original),0));const grouped={};ps.forEach(p=>grouped[p.name]=(grouped[p.name]||0)+p.totalPrice);const box=$('spendRanking');box.innerHTML='';Object.entries(grouped).sort((a,b)=>b[1]-a[1]).forEach(([name,val],idx)=>{const el=document.createElement('div');el.className='list-item';el.innerHTML=`<div class="list-main"><div class="item-icon">${idx+1}</div><div class="list-copy"><div class="list-title">${escapeHtml(name)}</div><div class="list-meta">占本月 ${total?Math.round(val/total*100):0}%</div></div></div><div class="amount">${money(val)}</div>`;box.appendChild(el);});if(!box.children.length)box.appendChild($('emptyTemplate').content.cloneNode(true));}
function round(n){return Math.round(n*100)/100;}function escapeHtml(v){return String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}

function parseIngredientLines(text){
  return String(text||'').split(/\n+/).map(x=>x.trim()).filter(Boolean).map(line=>{
    const cleaned=line.replace(/^[-•*\d.、)（(\s]+/,'').trim();
    const match=cleaned.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(.*)$/);
    if(match)return[match[1].trim(),Number(match[2]),match[3].trim()||'份'];
    return[cleaned,1,'份'];
  });
}
function splitLines(text){return String(text||'').split(/\n+/).map(x=>x.replace(/^[-•*\d.、)（(\s]+/,'').trim()).filter(Boolean);}
function openRecipeImport(){
  pendingRecipeImage='';
  $('customRecipeForm').reset();$('customRecipeMinutes').value=30;$('customRecipeServings').value=2;
  $('recipeImagePreview').src='';$('recipeImagePreview').classList.add('hidden');$('recipeImageEmpty').classList.remove('hidden');$('removeRecipeImage').classList.add('hidden');
  $('recipeImportModal').showModal();
}
$('openRecipeImport').addEventListener('click',openRecipeImport);
$('closeRecipeImport').addEventListener('click',()=>$('recipeImportModal').close());
$('chooseRecipeImage').addEventListener('click',()=>$('recipeImageInput').click());
$('recipePasteZone').addEventListener('click',()=>$('recipePasteZone').focus());
$('recipeImageInput').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)processRecipeImage(f);});
$('removeRecipeImage').addEventListener('click',()=>{pendingRecipeImage='';$('recipeImagePreview').src='';$('recipeImagePreview').classList.add('hidden');$('recipeImageEmpty').classList.remove('hidden');$('removeRecipeImage').classList.add('hidden');});
document.addEventListener('paste',e=>{
  if(!$('recipeImportModal').open)return;
  const item=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
  if(item){e.preventDefault();processRecipeImage(item.getAsFile());}
});
async function processRecipeImage(file){
  if(!file||!file.type.startsWith('image/'))return alert('請選擇圖片檔案。');
  try{
    pendingRecipeImage=await compressImage(file,1280,.76);
    $('recipeImagePreview').src=pendingRecipeImage;$('recipeImagePreview').classList.remove('hidden');$('recipeImageEmpty').classList.add('hidden');$('removeRecipeImage').classList.remove('hidden');
  }catch(err){console.error(err);alert('圖片讀取失敗，請改用另一張圖片。');}
}
function compressImage(file,maxSize,quality){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{let w=img.width,h=img.height;const scale=Math.min(1,maxSize/Math.max(w,h));w=Math.round(w*scale);h=Math.round(h*scale);const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(img,0,0,w,h);resolve(canvas.toDataURL('image/jpeg',quality));};img.src=reader.result;};reader.readAsDataURL(file);});}
$('customRecipeForm').addEventListener('submit',e=>{
  e.preventDefault();
  const ingredients=parseIngredientLines($('customRecipeIngredients').value);
  const steps=splitLines($('customRecipeSteps').value);
  if(!ingredients.length||!steps.length)return alert('請至少輸入一項材料及一個料理步驟。');
  const recipe={id:crypto.randomUUID(),custom:true,name:$('customRecipeName').value.trim(),minutes:Number($('customRecipeMinutes').value||30),servings:Number($('customRecipeServings').value||2),tags:$('customRecipeTags').value.split(/[，,、]/).map(x=>x.trim()).filter(Boolean),ingredients,steps,image:pendingRecipeImage,rawText:$('customRecipeRawText').value.trim(),createdAt:new Date().toISOString()};
  state.customRecipes.unshift(recipe);save();$('recipeImportModal').close();
  document.querySelector('[data-page="recipesPage"]').click();
});
function renderCustomRecipes(){
  const box=$('customRecipeList');if(!box)return;box.innerHTML='';const list=state.customRecipes||[];$('recipeCount').textContent=`${list.length} 道`;
  list.forEach(r=>{const card=document.createElement('article');card.className='library-card';card.innerHTML=`${r.image?`<img src="${r.image}" alt="${escapeHtml(r.name)} 截圖">`:''}<div class="library-body"><div class="library-top"><div><h3>${escapeHtml(r.name)}</h3><p>${r.minutes} 分鐘｜${r.servings||2} 人份</p></div><span class="badge">自訂</span></div><div class="tag-row">${(r.tags||[]).map(t=>`<span>${escapeHtml(t)}</span>`).join('')}</div><div class="library-detail"><strong>材料</strong><p>${r.ingredients.map(x=>`${escapeHtml(x[0])} ${round(x[1])} ${escapeHtml(x[2])}`).join('、')}</p><strong>步驟</strong><ol>${r.steps.map(s=>`<li>${escapeHtml(s)}</li>`).join('')}</ol></div><div class="library-actions"><button class="secondary-btn" onclick="useCustomRecipe('${r.id}')">用這道規劃</button><button class="danger-btn" onclick="deleteCustomRecipe('${r.id}')">刪除</button></div></div>`;box.appendChild(card);});
  if(!box.children.length)box.appendChild($('emptyTemplate').content.cloneNode(true));
}
window.deleteCustomRecipe=id=>{const r=state.customRecipes.find(x=>x.id===id);if(r&&confirm(`確定刪除「${r.name}」？`)){state.customRecipes=state.customRecipes.filter(x=>x.id!==id);save();}};
window.useCustomRecipe=id=>{const r=state.customRecipes.find(x=>x.id===id);if(!r)return;$('preferences').value=r.name;$('maxMinutes').value=[15,30,45,60].find(x=>x>=r.minutes)||60;document.querySelector('[data-page="planner"]').click();};

if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
renderAll();initCloud();
