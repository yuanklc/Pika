// checkout.js — 7-11 賣貨便確認框與預扣跳轉、下單傳送、結帳 modal 切換、銀行帳號複製
// 來源：/tmp/pika-repo/index.html 原始行 1863-2195（copyBankInfo 為原始行 979-1006；toggleCartModal / toggleCheckoutModal 為原始行 2504-2511）
// 拆分任務 Part D：僅搬移，不做任何修正（不含 NT$0、深連結、XSS 修正）。
// 匯入契約：state.js 匯出 `state`（state.cart / state.orders / state.productsDatabase /
// state.pendingMyshipPayload / state.googleSheetUrl / state.myshipStoreUrl）；
// config.js 匯出 MYSHIP_INSTOCK_URL、MY_LINE_OA_ID；utils.js 匯出 showToast；
// cart.js 匯出 calculateCartFinance、updateCartUI；products.js 匯出 syncProductsFromSheet、renderProducts；admin.js 匯出 renderOrdersTable、updateStats。
// 注意：原始 HTML 內的 onclick="handleCartProceed()" 等仍以全域函式名稱呼叫，
// app.js 整合時須將本模組匯出函式掛上 window。

import { state} from './state.js';
import { MYSHIP_INSTOCK_URL, MY_LINE_OA_ID} from './config.js';
import { showToast} from './utils.js';
import { calculateCartFinance, updateCartUI} from './cart.js';
import { syncProductsFromSheet} from './products.js';
import { renderProducts} from './products.js';
import { renderOrdersTable, updateStats} from './admin.js';

// 只複製純數字銀行帳號
export function copyBankInfo() {
const bankTextEl = document.getElementById('success-bank-text');
if (!bankTextEl) return;

let accountOnly = (bankTextEl.dataset.account || '').trim();
if (!accountOnly) {
const rawText = bankTextEl.innerText || '';
const specificMatch = rawText.match(/帳號[：:\s]*(\d{8,16})/);
if (specificMatch) {
accountOnly = specificMatch[1];
} else {
const digitsMatch = rawText.replace(/\(\d+\)/g, '').match(/\d{8,16}/);
accountOnly = digitsMatch? digitsMatch[0]: '';
}
}

if (!accountOnly) {
showToast('⚠️ 找不到可複製的帳號，請聯繫 LINE@ 客服');
return;
}

navigator.clipboard.writeText(accountOnly).then(() => {
showToast(`📋 已複製純數字帳號：${accountOnly}`);
}).catch(() => {
showToast(`⚠️ 請手動複製帳號：${accountOnly}`);
});
}

// ==================== 7-11 賣貨便便利自填單確認框與預扣跳轉邏輯 ====================
export function closeMyshipConfirmModal() {
document.getElementById('myship-confirm-modal').classList.add('hidden');
state.pendingMyshipPayload = null;

const goBtn = document.getElementById('myship-final-go-btn');
if (goBtn) {
goBtn.disabled = false;
goBtn.className = 'w-2/3 py-2.5 bg-myship hover:bg-orange-700 text-white rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center space-x-1.5';
goBtn.innerHTML = `<i class="ph ph-arrow-square-out text-base"></i><span>確認前往 7-11 賣貨便下單</span>`;
}

const cancelCloseBtn = document.getElementById('myship-cancel-close-btn');
if (cancelCloseBtn) {
cancelCloseBtn.innerText = '返回修改';
cancelCloseBtn.className = 'w-1/3 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition';
}
}

export function recopyMyshipDetail() {
if (!state.pendingMyshipPayload ||!state.pendingMyshipPayload.clipboardText) return;
navigator.clipboard.writeText(state.pendingMyshipPayload.clipboardText).then(() => {
showToast('📋 已重新複製賣貨便自填單明細！');
}).catch(() => {
showToast('⚠️ 請長按上方框內文字手動複製');
});
}

export async function handleCartProceed() {
if (state.cart.length === 0) return;
const finance = calculateCartFinance();

if (finance.effectiveMode === 'myship_direct') {
const activeInstockUrl = (state.myshipStoreUrl && state.myshipStoreUrl.startsWith('http'))? state.myshipStoreUrl: MYSHIP_INSTOCK_URL;
if (!activeInstockUrl ||!activeInstockUrl.startsWith('http')) {
showToast('⚠️ 賣家尚未設定現貨賣貨便連結，請改選「匯款」或聯繫 LINE@ 客服！');
return;
}

const reserveOrderId = 'PA-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
const nowString = new Date().toLocaleString('zh-TW', { hour12: false});
const copyLines = state.cart.map(i => `${i.product.name} x${i.quantity} ($${i.product.price * i.quantity})`).join('\n');
const clipboardText = `\n訂單識別碼：${reserveOrderId}\n${copyLines}\n自填單應填商品金額：NT$ ${finance.subtotal.toLocaleString()} (${finance.isFreeShipping? '已達 $1,500 免運': '賣貨便另計運費 $38'})`;

state.pendingMyshipPayload = {
orderId: reserveOrderId,
orderDate: nowString,
clipboardText: clipboardText,
reserved: false,
cartItems: state.cart.map(i => ({ name: i.product.name, type: i.product.type, qty: i.quantity}))
};

try {
await navigator.clipboard.writeText(clipboardText);
} catch (clipErr) {}

document.getElementById('myship-confirm-subtotal').innerText = `NT$ ${finance.subtotal.toLocaleString()}`;
document.getElementById('myship-confirm-ship-note').innerText = finance.isFreeShipping
? '🎉 您的商品小計已滿 NT$ 1,500！自填單請填入上方「商品金額」，賣貨便系統將自動套用免運優惠。'
: '※ 請填入上方「商品金額（不含運費）」，賣貨便系統結帳時會自動加上運費 NT$ 38。';
document.getElementById('myship-confirm-preview').innerText = clipboardText;

toggleCartModal(false);
document.getElementById('myship-confirm-modal').classList.remove('hidden');
return;
}

// 情況 2：現貨選「匯款」或包含「海外預購」➔ 開啟對應表單
document.getElementById('modal-subtotal').innerText = `NT$ ${finance.subtotal.toLocaleString()}`;
document.getElementById('modal-shipping').innerText = finance.shippingFee === 0? 'NT$ 0 (免運)': `NT$ ${finance.shippingFee}`;
document.getElementById('modal-total').innerText = `NT$ ${finance.total.toLocaleString()}`;

const titleEl = document.getElementById('checkout-modal-title');
const bannerEl = document.getElementById('checkout-flow-banner');
const storeField = document.getElementById('bank-store-field');
const storeInput = document.getElementById('cust-store');
const shipLabel = document.getElementById('modal-shipping-label');

if (finance.effectiveMode === 'bank_transfer') {
titleEl.innerText = '填寫現貨匯款 / 純取貨寄件資料';
shipLabel.innerText = '7-11 純取貨運費 ($60，滿 $2,000 免運)';
storeField.classList.remove('hidden');
storeInput.required = true;
bannerEl.className = "bg-amber-50 border border-amber-200 p-3 rounded-xl text-xs space-y-1 text-amber-950";
bannerEl.innerHTML = `
<div class="flex items-center space-x-1.5 font-bold text-amber-800">
<i class="ph ph-bank text-base"></i>
<span>現貨匯款結帳流程</span>
</div>
<p class="text-[11px] leading-relaxed">
1. 送出表單後，畫面將<strong>直接顯示匯款帳號</strong>，同時請點擊按鈕至 LINE@ 傳送訂單編號完成綁定（未綁定視為下單未完成）。<br>
2. 匯款完成並於 LINE 回報帳號後五碼後，賣家將直接建立 <strong>7-11 純取貨寄件單</strong> 寄出！
</p>
`;
} else {
titleEl.innerText = '填寫代購委託聯絡資料';
shipLabel.innerText = '7-11 賣貨便運費 ($38，滿 $1,500 免運)';
storeField.classList.add('hidden');
storeInput.required = false;
bannerEl.className = "bg-rose-50 border border-rose-200 p-3 rounded-xl text-xs space-y-1 text-rose-950";
bannerEl.innerHTML = `
<div class="flex items-center space-x-1.5 font-bold text-rose-800">
<i class="ph ph-warning-circle text-base"></i>
<span>重要交易流程說明（請務必閱讀）</span>
</div>
<p class="text-[11px] leading-relaxed">
1. 送出表單後，<strong>必須點擊畫面按鈕至 LINE@ 傳送訂單編號完成綁定</strong>；<strong>未傳送編號綁定 LINE 將視為「下單未完成」</strong>。<br>
2. 商品空運抵台檢驗完成後，系統將自動推播 <strong>7-11 賣貨便下單連結</strong> 給您選擇取件門市並貨到付款。
</p>
`;
}

toggleCartModal(false);
toggleCheckoutModal(true);
}

export async function executeMyshipReserveAndRedirect() {
if (!state.pendingMyshipPayload) return;

const goBtn = document.getElementById('myship-final-go-btn');
const activeInstockUrl = (state.myshipStoreUrl && state.myshipStoreUrl.startsWith('http'))? state.myshipStoreUrl: MYSHIP_INSTOCK_URL;

try {
await navigator.clipboard.writeText(state.pendingMyshipPayload.clipboardText);
} catch (clipErr) {}

if (state.pendingMyshipPayload.reserved) {
showToast('📋 已重新複製明細，正在開啟賣貨便...');
window.open(activeInstockUrl, '_blank');
return;
}

goBtn.disabled = true;
goBtn.innerHTML = `<i class="ph ph-spinner animate-spin text-base"></i><span>正在鎖定庫存...</span>`;

try {
if (state.googleSheetUrl && state.googleSheetUrl.includes('/exec')) {
const res = await fetch(state.googleSheetUrl, {
method: 'POST',
headers: { 'Content-Type': 'text/plain;charset=utf-8'},
body: JSON.stringify({
action: 'reserveMyshipDirect',
orderId: state.pendingMyshipPayload.orderId,
orderDate: state.pendingMyshipPayload.orderDate,
cartItems: state.pendingMyshipPayload.cartItems
})
});
const result = await res.json();
if (!result || result.status!== 'success') {
showToast(`❌ ${(result && result.message) || '庫存不足，請重新確認購物車'}`);
closeMyshipConfirmModal();
await syncProductsFromSheet();
return;
}
}

state.pendingMyshipPayload.reserved = true;
state.cart.forEach(item => {
const targetProd = state.productsDatabase.find(p => p.name === item.product.name);
if (targetProd) {
targetProd.stock = Math.max(0, (Number(targetProd.stock) || 0) - item.quantity);
}
});
state.cart = [];
updateCartUI();
renderProducts();

const shipNoteEl = document.getElementById('myship-confirm-ship-note');
if (shipNoteEl) {
shipNoteEl.innerHTML = `<span class="text-emerald-700 font-bold">✅ 庫存已為您保留 30 分鐘（單號：${state.pendingMyshipPayload.orderId}）！</span><br>若剛才未貼上明細，可點上方「再複製一次」；完成賣貨便下單後，請自行點擊下方「已完成下單，關閉視窗」。`;
}

const cancelCloseBtn = document.getElementById('myship-cancel-close-btn');
if (cancelCloseBtn) {
cancelCloseBtn.innerText = '已完成下單，關閉視窗';
cancelCloseBtn.className = 'w-1/2 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold transition shadow-xs';
}

showToast('📋 已鎖定庫存並複製明細！請於賣貨便備註欄貼上');
window.open(activeInstockUrl, '_blank');
} catch (err) {
showToast('⚠️ 連線異常，正在開啟賣貨便賣場...');
window.open(activeInstockUrl, '_blank');
} finally {
goBtn.disabled = false;
if (state.pendingMyshipPayload && state.pendingMyshipPayload.reserved) {
goBtn.className = 'w-1/2 py-2.5 bg-myship hover:bg-orange-700 text-white rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center space-x-1.5';
goBtn.innerHTML = `<i class="ph ph-arrow-square-out text-base"></i><span>再次開啟賣貨便</span>`;
} else {
goBtn.innerHTML = `<i class="ph ph-arrow-square-out text-base"></i><span>確認前往 7-11 賣貨便下單</span>`;
}
}
}

// ==================== 下單傳送 ====================
export async function submitOrder(e) {
e.preventDefault();

if (!state.googleSheetUrl ||!state.googleSheetUrl.includes('/exec')) {
showToast("⚠️ 系統尚未設定預設 API 端點！請聯繫賣家確認。");
return;
}

const submitBtn = document.getElementById('submit-btn');
submitBtn.disabled = true;
submitBtn.innerHTML = `<i class="ph ph-spinner animate-spin text-sm"></i><span>正在核對庫存並建立訂單...</span>`;

const finance = calculateCartFinance();
const isBankMode = finance.effectiveMode === 'bank_transfer';

const name = document.getElementById('cust-name').value.trim();
const phone = document.getElementById('cust-phone').value.trim();
const lineId = document.getElementById('cust-line').value.trim();
const storeName = isBankMode? document.getElementById('cust-store').value.trim(): '';
const note = document.getElementById('cust-note').value.trim();

try {
localStorage.setItem('pa_buyer_info', JSON.stringify({ name, phone, lineId, storeName}));
} catch (err) {}

const orderId = 'PA-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
const nowString = new Date().toLocaleString('zh-TW', { hour12: false});

const itemsSummary = state.cart.map(i => `${i.product.name} (x${i.quantity}) [${i.product.type === 'preorder'? '預購': '現貨'}]`).join('；');
const categories = Array.from(new Set(state.cart.map(i => i.product.categoryName))).join(', ');
const types = Array.from(new Set(state.cart.map(i => i.product.type === 'preorder'? '海外預購': '現貨'))).join(', ');

const cartItemsPayload = state.cart.map(i => ({
name: i.product.name,
type: i.product.type,
qty: i.quantity
}));

const orderPayload = {
orderId: orderId,
orderDate: nowString,
customerName: name,
phone: phone,
lineId: lineId,
paymentMethod: finance.effectiveMode,
storeName: storeName,
cartItems: cartItemsPayload,
note: note
};

try {
const res = await fetch(state.googleSheetUrl, {
method: 'POST',
headers: { 'Content-Type': 'text/plain;charset=utf-8'},
body: JSON.stringify(orderPayload)
});
const result = await res.json();

if (!result || result.status!== 'success') {
showToast(`❌ ${result && result.message? result.message: '建立訂單失敗，請重新確認庫存'}`);
await syncProductsFromSheet();
return;
}

const verifiedTotal = result.totalAmount!== undefined? result.totalAmount: finance.total;

const confirmedOrder = {
orderId: result.orderId || orderId,
orderDate: nowString,
customerName: name,
phone: phone,
lineId: lineId,
paymentMethod: finance.effectiveMode,
supplyModeLabel: isBankMode? '現貨匯款(純取貨)': types,
storeName: storeName,
itemsSummary: itemsSummary,
categories: categories,
subtotal: result.subtotal!== undefined? result.subtotal: finance.subtotal,
shippingFee: result.shippingFee!== undefined? result.shippingFee: finance.shippingFee,
totalAmount: verifiedTotal,
note: note,
status: 'NEW',
lineBound: false
};

state.cart.forEach(item => {
const targetProd = state.productsDatabase.find(p => p.name === item.product.name);
if (targetProd) {
targetProd.stock = Math.max(0, (Number(targetProd.stock) || 0) - item.quantity);
}
});

state.orders.unshift(confirmedOrder);
state.cart = [];
updateCartUI();
renderProducts();
await syncProductsFromSheet();
toggleCheckoutModal(false);
renderOrdersTable();
updateStats();

document.getElementById('success-order-id').innerText = confirmedOrder.orderId;

const bankBox = document.getElementById('success-bank-box');
const bankTextEl = document.getElementById('success-bank-text');
if (isBankMode) {
bankBox.classList.remove('hidden');
document.getElementById('success-bank-amount').innerText = `應匯：NT$ ${verifiedTotal.toLocaleString()}`;
bankTextEl.innerText = result.bankInfo || '請點擊下方按鈕前往 LINE@ 取得匯款帳號';
bankTextEl.dataset.account = result.bankAccount || '';
document.getElementById('success-modal-desc').innerText =
'請先複製上方純數字帳號完成匯款，並點擊下方綠色按鈕至 LINE@ 傳送訂單編號完成綁定與回報帳號後五碼！';
document.getElementById('success-line-btn-label').innerText = '前往 LINE@ 綁定編號並回報後五碼';
} else {
bankBox.classList.add('hidden');
bankTextEl.innerText = '';
bankTextEl.dataset.account = '';
document.getElementById('success-modal-desc').innerText =
'點擊下方綠色按鈕傳送訂單編號後，才算完成排單；商品抵台時將透過 LINE@ 傳送賣貨便下單連結給您！';
document.getElementById('success-line-btn-label').innerText = '立即前往 LINE@ 傳送編號完成下單';
}

document.getElementById('success-line-link').href = `https://line.me/R/oaMessage/${encodeURIComponent(MY_LINE_OA_ID)}/?${encodeURIComponent(confirmedOrder.orderId)}`;
document.getElementById('order-success-modal').classList.remove('hidden');
pollMyshipLink(confirmedOrder.orderId, phone);

} catch (netErr) {
console.error("發送訂單連線異常:", netErr);
showToast("⚠️ 網路連線異常或伺服器忙碌中，訂單尚未建立，請稍後再試！");
} finally {
submitBtn.disabled = false;
submitBtn.innerHTML = `<i class="ph ph-paper-plane-tilt text-sm"></i><span>下一步：產生訂單編號並前往 LINE@ 綁定</span>`;
}
}

let myshipPollTimer = null;
async function pollMyshipLink(orderId, phone) {
    const box = document.getElementById('success-myship-box');
    const linkEl = document.getElementById('success-myship-link');
    box.classList.add('hidden');
    const phoneLast4 = String(phone || '').slice(-4);
    let tries = 0;
    const check = async () => {
        tries++;
        try {
            const res = await fetch(`${state.googleSheetUrl}?action=queryOrder&orderId=${encodeURIComponent(orderId)}&phoneLast4=${encodeURIComponent(phoneLast4)}`);
            const data = await res.json();
            if (data && data.order && data.order.myshipLink) {
                linkEl.href = data.order.myshipLink;
                box.classList.remove('hidden');
                clearInterval(myshipPollTimer);
                return;
            }
        } catch (e) { /* 繼續輪詢 */ }
        if (tries >= 40) clearInterval(myshipPollTimer); // 最多等約 10 分鐘
    };
    check();
    clearInterval(myshipPollTimer);
    myshipPollTimer = setInterval(check, 15000);
}

export function closeSuccessModal() {
clearInterval(myshipPollTimer);
document.getElementById('order-success-modal').classList.add('hidden');
}

export function toggleCartModal(open) {
document.getElementById('cart-modal').classList.toggle('hidden',!open);
}

export function toggleCheckoutModal(open) {
document.getElementById('checkout-modal').classList.toggle('hidden',!open);
}
