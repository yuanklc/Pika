// cart.js — 購物車、雙免運門檻與「自動湊免運推薦」
// 來源：/tmp/pika-repo/index.html 原始行 1622-1861（isCartAllInstock、setCheckoutMode 為原始行 968-976）
// 修正已套用：售完定義與 products.js 共用（庫存 <= 0 且非預購），
// 預購庫存為 0 時不設加入上限；湊免運推薦與購物車品項名稱經 escapeHtml 跳脫。
// 匯入契約：state.js 匯出 `state`（state.cart / state.productsDatabase / state.selectedInstockMode）；
// config.js 匯出運費與免運門檻常數；utils.js 匯出 showToast、getRemainingStock、getProductImages。
// 注意：原始 HTML 模板內的 onclick="addToCartByName(...)" / "updateCartQtyByName(...)"
// 仍以全域函式名稱呼叫，app.js 整合時須將本模組匯出函式掛上 window。

import { state } from './state.js';
import { SHIPPING_FEE_MYSHIP, SHIPPING_FEE_BANK, FREE_SHIPPING_MYSHIP, FREE_SHIPPING_BANK } from './config.js';
import { showToast, getRemainingStock, getProductImages, escapeHtml } from './utils.js';

export function isCartAllInstock() {
    if (state.cart.length === 0) return true;
    return state.cart.every(item => item.product.type === 'instock');
}

export function setCheckoutMode(mode) {
    state.selectedInstockMode = mode;
    updateCartUI();
}

// ==================== 購物車、雙免運門檻與「自動湊免運推薦」 ====================
export function addToCartByName(productName) {
    const product = state.productsDatabase.find(p => p.name === productName);
    if (!product) return;

    const maxStock = getRemainingStock(product);
    // 售完定義與 products.js 共用：庫存 <= 0 且非預購才算售完。
    // 預購商品即使庫存為 0 仍可加入（預購名額由後端／試算表控管），
    // 庫存 > 0 時仍受上限限制；非預購庫存 <= 0 時擋下。
    if (maxStock <= 0 && product.type !== 'preorder') {
        showToast('⚠️ 此商品已售完！');
        return;
    }

    const existing = state.cart.find(i => i.product.name === productName);
    if (existing) {
        // 庫存 > 0 時才受上限限制；預購庫存為 0 時不設上限。
        if (maxStock > 0 && existing.quantity + 1 > maxStock) {
            showToast(`⚠️ 庫存僅剩 ${maxStock} 件，已達上限！`);
            return;
        }
        existing.quantity += 1;
    } else {
        state.cart.push({ product, quantity: 1 });
    }
    updateCartUI();
    showToast(`🛒 已加入「${product.name}」`);
}

export function updateCartQtyByName(productName, delta) {
    const item = state.cart.find(i => i.product.name === productName);
    if (item) {
        if (delta > 0) {
            const maxStock = getRemainingStock(item.product);
            // 預購庫存為 0 時不設上限（與 addToCartByName 的售完定義一致）；
            // 庫存 > 0 時仍受上限限制。
            if (maxStock > 0 && item.quantity + delta > maxStock) {
                showToast(`⚠️ 庫存僅剩 ${maxStock} 件！`);
                return;
            }
        }
        item.quantity += delta;
        if (item.quantity <= 0) {
            state.cart = state.cart.filter(i => i.product.name !== productName);
        }
    }
    updateCartUI();
}

export function calculateCartFinance() {
    const allInstock = isCartAllInstock();
    const effectiveMode = allInstock ? state.selectedInstockMode : 'preorder_myship';
    const isBankMode = effectiveMode === 'bank_transfer';

    const threshold = isBankMode ? FREE_SHIPPING_BANK : FREE_SHIPPING_MYSHIP;
    const baseShipping = isBankMode ? SHIPPING_FEE_BANK : SHIPPING_FEE_MYSHIP;

    const subtotal = state.cart.reduce((acc, i) => acc + (i.product.price * i.quantity), 0);
    const isFreeShipping = subtotal >= threshold;
    const shippingFee = (state.cart.length === 0 || isFreeShipping) ? 0 : baseShipping;
    const total = subtotal + shippingFee;
    const diff = Math.max(0, threshold - subtotal);
    const percent = Math.min(100, Math.round((subtotal / threshold) * 100));

    return { subtotal, isFreeShipping, shippingFee, baseShipping, total, diff, percent, threshold, effectiveMode, allInstock };
}

export function renderCartUpsell(finance) {
    const upsellBox = document.getElementById('cart-upsell-box');
    const upsellList = document.getElementById('cart-upsell-list');
    const upsellTitle = document.getElementById('cart-upsell-title');
    if (!upsellBox || !upsellList) return;

    if (state.cart.length === 0 || finance.isFreeShipping || finance.diff > 450) {
        upsellBox.classList.add('hidden');
        return;
    }

    const cartNames = new Set(state.cart.map(c => c.product.name));
    const candidates = state.productsDatabase.filter(p => {
        if (cartNames.has(p.name)) return false;
        if (getRemainingStock(p) <= 0) return false;
        if (finance.allInstock && p.type !== 'instock') return false;
        return p.price > 0 && p.price <= 600;
    });

    if (candidates.length === 0) {
        upsellBox.classList.add('hidden');
        return;
    }

    candidates.sort((a, b) => Math.abs(a.price - finance.diff) - Math.abs(b.price - finance.diff));
    const picks = candidates.slice(0, 2);

    upsellTitle.innerText = `差 NT$${finance.diff} 免運！推薦加購小物輕鬆湊單：`;
    upsellList.innerHTML = '';

    picks.forEach(prod => {
        const safeNameArg = prod.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const imgUrl = getProductImages(prod)[0];
        const row = document.createElement('div');
        row.className = "flex items-center justify-between bg-white p-1.5 rounded-lg border border-amber-200/80 gap-2";
        row.innerHTML = `
            <div class="flex items-center space-x-2 min-w-0">
                <img src="${imgUrl}" class="w-8 h-8 rounded object-cover flex-shrink-0">
                <div class="min-w-0">
                    <div class="text-[11px] font-bold text-stone-800 truncate">${escapeHtml(prod.name)}</div>
                    <div class="text-[10px] font-mono text-amber-700 font-bold">NT$${prod.price}</div>
                </div>
            </div>
            <button type="button" onclick="addToCartByName('${safeNameArg}')" class="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-[10px] font-bold flex-shrink-0 transition">
                + 湊免運
            </button>
        `;
        upsellList.appendChild(row);
    });

    upsellBox.classList.remove('hidden');
}

export function updateCartUI() {
    document.getElementById('cart-count').innerText = state.cart.reduce((acc, c) => acc + c.quantity, 0);
    const finance = calculateCartFinance();

    const topLabel = document.getElementById('top-shipping-label');
    const freeBar = document.getElementById('free-shipping-bar');
    const freeTag = document.getElementById('free-shipping-tag');
    if (topLabel) {
        topLabel.innerText = finance.effectiveMode === 'bank_transfer'
            ? '匯款免運進度 ($2,000 門檻)'
            : '7-11 賣貨便免運進度 ($1,500 門檻)';
    }
    if (finance.isFreeShipping && finance.subtotal > 0) {
        freeBar.style.width = '100%';
        freeTag.innerText = '🎉 已達標！享免運優惠';
        freeTag.className = 'font-bold text-emerald-300';
    } else {
        freeBar.style.width = `${finance.percent}%`;
        freeTag.innerText = `還差 $${finance.diff}`;
        freeTag.className = 'font-bold text-amber-200';
    }

    const container = document.getElementById('cart-items-container');
    const subtotalEl = document.getElementById('cart-subtotal');
    const shippingEl = document.getElementById('cart-shipping-fee');
    const totalEl = document.getElementById('cart-total');
    const cartBar = document.getElementById('cart-free-shipping-progress');
    const cartTip = document.getElementById('cart-free-shipping-tip');
    const cartRuleTitle = document.getElementById('cart-shipping-rule-title');

    cartRuleTitle.innerText = finance.effectiveMode === 'bank_transfer'
        ? '匯款免運門檻 ($2,000)'
        : '7-11 賣貨便免運門檻 ($1,500)';

    if (finance.isFreeShipping && finance.subtotal > 0) {
        cartBar.style.width = '100%';
        cartTip.innerText = '🎉 已達標！享免運優惠！';
        cartTip.className = 'text-emerald-600 font-bold';
        shippingEl.innerHTML = '<span class="text-emerald-600 font-bold">NT$ 0 (免運)</span>';
    } else {
        cartBar.style.width = `${finance.percent}%`;
        cartTip.innerText = `還差 NT$ ${finance.diff} 免運`;
        cartTip.className = 'text-orange-700 font-bold';
        shippingEl.innerText = `NT$ ${finance.baseShipping}`;
    }

    renderCartUpsell(finance);

    const instockBox = document.getElementById('instock-method-box');
    const preorderBox = document.getElementById('preorder-notice-box');
    const btnMyship = document.getElementById('btn-mode-myship');
    const btnBank = document.getElementById('btn-mode-bank');
    const proceedBtn = document.getElementById('checkout-start-btn');

    container.innerHTML = '';
    if (state.cart.length === 0) {
        instockBox.classList.add('hidden');
        preorderBox.classList.add('hidden');
        container.innerHTML = `
            <div class="h-56 flex flex-col items-center justify-center text-stone-400 text-center space-y-2">
                <i class="ph ph-shopping-bag text-4xl text-stone-300"></i>
                <p class="text-xs">購物清單是空的</p>
            </div>
        `;
        subtotalEl.innerText = '$0';
        totalEl.innerText = '$0';
        proceedBtn.disabled = true;
        proceedBtn.className = "w-full bg-stone-900 text-white py-3 rounded-xl font-bold text-xs opacity-50 cursor-not-allowed flex items-center justify-center space-x-1.5";
        proceedBtn.innerHTML = `<i class="ph ph-check-circle text-sm"></i><span>前往結帳</span>`;
        return;
    }

    proceedBtn.disabled = false;

    if (finance.allInstock) {
        instockBox.classList.remove('hidden');
        preorderBox.classList.add('hidden');

        if (state.selectedInstockMode === 'myship_direct') {
            btnMyship.className = "p-2 rounded-xl border-2 border-orange-600 bg-orange-50 text-left transition";
            btnBank.className = "p-2 rounded-xl border border-stone-300 bg-white text-left transition hover:border-stone-400";
            proceedBtn.className = "w-full bg-myship hover:bg-orange-700 text-white py-3 rounded-xl font-bold text-xs transition shadow-sm flex items-center justify-center space-x-1.5";
            proceedBtn.innerHTML = `<i class="ph ph-arrow-square-out text-base"></i><span>預扣庫存、複製明細並前往賣貨便</span>`;
        } else {
            btnMyship.className = "p-2 rounded-xl border border-stone-300 bg-white text-left transition hover:border-stone-400";
            btnBank.className = "p-2 rounded-xl border-2 border-stone-900 bg-stone-100 text-left transition";
            proceedBtn.className = "w-full bg-stone-900 hover:bg-stone-800 text-white py-3 rounded-xl font-bold text-xs transition shadow-sm flex items-center justify-center space-x-1.5";
            proceedBtn.innerHTML = `<i class="ph ph-bank text-base"></i><span>填寫收件資料 (匯款結帳)</span>`;
        }
    } else {
        instockBox.classList.add('hidden');
        preorderBox.classList.remove('hidden');
        proceedBtn.className = "w-full bg-stone-900 hover:bg-stone-800 text-white py-3 rounded-xl font-bold text-xs transition shadow-sm flex items-center justify-center space-x-1.5";
        proceedBtn.innerHTML = `<i class="ph ph-check-circle text-sm"></i><span>填寫代購委託單 (送入試算表與 LINE)</span>`;
    }

    state.cart.forEach(i => {
        const safeNameArg = i.product.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const firstImg = getProductImages(i.product)[0];
        const div = document.createElement('div');
        div.className = "flex space-x-2.5 p-2.5 bg-stone-50 rounded-xl border border-stone-200 items-center text-xs";
        div.innerHTML = `
            <img src="${firstImg}" class="w-14 h-14 object-cover rounded-lg border border-stone-200 flex-shrink-0">
            <div class="flex-1 min-w-0">
                <span class="text-[9px] px-1 py-0.2 rounded font-bold ${i.product.type === 'preorder' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">
                    ${i.product.type === 'preorder' ? '預購' : '現貨'}
                </span>
                <h4 class="text-xs font-bold text-stone-900 truncate mt-0.5">${escapeHtml(i.product.name)}</h4>
                <div class="text-[11px] font-mono font-bold text-stone-800 mt-0.5">NT$${i.product.price}</div>
                <div class="flex items-center space-x-1.5 mt-1.5">
                    <button onclick="updateCartQtyByName('${safeNameArg}', -1)" class="w-6 h-6 rounded bg-white border border-stone-300 font-bold flex items-center justify-center">-</button>
                    <span class="text-xs font-mono font-bold px-1">${i.quantity}</span>
                    <button onclick="updateCartQtyByName('${safeNameArg}', 1)" class="w-6 h-6 rounded bg-white border border-stone-300 font-bold flex items-center justify-center">+</button>
                </div>
            </div>
            <div class="text-right">
                <div class="text-xs font-bold font-mono text-stone-900">NT$${(i.product.price * i.quantity).toLocaleString()}</div>
            </div>
        `;
        container.appendChild(div);
    });

    subtotalEl.innerText = `NT$ ${finance.subtotal.toLocaleString()}`;
    totalEl.innerText = `NT$ ${finance.total.toLocaleString()}`;
}
