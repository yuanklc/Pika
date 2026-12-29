// admin.js — 後台／買家查訂單／FAQ 模組
// 來源：/tmp/pika-repo/index.html 原始行 1089-1092（toggleOrderLookupModal）、
//   1093-1173（handleBuyerOrderLookup）、1175-1236（handleSecretAdminClick、
//   closeAdminAuthModal、handleAdminLogin、lockAdminMode）、1238-1264（switchTab）、
//   2196-2208（setOrderTab）、2210-2280（renderOrdersTable）、2282-2322
//   （changeOrderStatus）、2324-2357（updateStats）、2359-2388
//   （refreshOrdersFromSheet）、2390-2399（saveAdminSettings）、2401-2403
//   （toggleFaqModal）、2429-2502（testConnectionToSheet）。
// 拆分任務 Part E：僅搬移，邏輯原樣保留。
// 修正已套用：renderOrdersTable 與 handleBuyerOrderLookup、
// testConnectionToSheet 的回傳欄位經 escapeHtml 跳脫（XSS 修正）；
// 其餘邏輯、金額計算與後端呼叫未改。
// 適應 ES 模組的唯一改動：原本的裸全域變數改為 state.xxx
// （state.js 的單一可變物件，跨模組共用同一份），常數改為 import。
// 本檔依賴同目錄模組：utils.js（showToast）、products.js
// （syncProductsFromSheet，核對後確認其位於 products.js 而非 api.js）。
// 匯入名稱已與已建立的同目錄模組實際 export 核對一致。

import { MY_LINE_OA_ID, ORDER_STATUS_MAP } from './config.js';
import { state } from './state.js';
import { showToast, escapeHtml } from './utils.js';
import { syncProductsFromSheet } from './products.js';

// ==================== 買家自助「🔍 查訂單」邏輯 ====================
export function toggleOrderLookupModal(open) {
    document.getElementById('order-lookup-modal').classList.toggle('hidden', !open);
    if (open) {
        try {
            const last = JSON.parse(localStorage.getItem('pa_last_order') || 'null');
            if (last) {
                document.getElementById('lookup-order-id').value = last.orderId || '';
                document.getElementById('lookup-phone-last4').value = last.phoneLast4 || '';
            }
        } catch (e) {}
    }
}

export async function handleBuyerOrderLookup(e) {
    e.preventDefault();
    const orderIdInput = document.getElementById('lookup-order-id').value.trim().toUpperCase();
    const phoneLast4Input = document.getElementById('lookup-phone-last4').value.trim();
    const resultBox = document.getElementById('lookup-result-box');
    const submitBtn = document.getElementById('lookup-submit-btn');

    if (!orderIdInput || phoneLast4Input.length !== 4) {
        showToast('⚠️ 請輸入完整訂單編號與手機號碼後四碼');
        return;
    }

    if (!state.googleSheetUrl || !state.googleSheetUrl.includes('/exec')) {
        showToast('⚠️ 系統連線端點尚未設定');
        return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="ph ph-spinner animate-spin"></i><span>查詢中...</span>`;
    resultBox.classList.remove('hidden');
    resultBox.innerHTML = `<div class="text-center py-4 text-stone-500">⏳ 正在核對訂單資料...</div>`;

    try {
        const queryUrl = `${state.googleSheetUrl}?action=queryOrder&orderId=${encodeURIComponent(orderIdInput)}&phoneLast4=${encodeURIComponent(phoneLast4Input)}`;
        const res = await fetch(queryUrl, { method: 'GET', redirect: 'follow' });
        const data = await res.json();

        if (data && data.status === 'success' && data.order) {
            const o = data.order;
            const bindBadge = o.lineBound
                ? `<span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold text-[10px]">✅ 已綁定 LINE@</span>`
                : `<a href="https://line.me/R/oaMessage/${encodeURIComponent(MY_LINE_OA_ID)}/?${encodeURIComponent(o.orderId)}" target="_blank" class="bg-rose-100 text-rose-800 hover:bg-rose-200 px-2 py-0.5 rounded font-bold text-[10px] underline">⚠️ 未綁定，點此立即傳送編號</a>`;

            resultBox.innerHTML = `
                <div class="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2">
                    <div class="flex items-center justify-between border-b border-stone-200 pb-2">
                        <span class="font-mono font-bold text-stone-900">${escapeHtml(o.orderId)}</span>
                        ${bindBadge}
                    </div>
                    <div class="flex justify-between">
                        <span class="text-stone-500">目前進度：</span>
                        <span class="font-bold text-amber-700">${escapeHtml(o.orderStatus)}</span>
                    </div>
                    <div class="flex justify-between">
                        <span class="text-stone-500">訂購人：</span>
                        <span class="text-stone-800">${escapeHtml(o.customerName)} (${escapeHtml(o.orderDate)})</span>
                    </div>
                    ${o.storeName ? `
                    <div class="flex justify-between">
                        <span class="text-stone-500">取件門市：</span>
                        <span class="text-stone-800">${escapeHtml(o.storeName)}</span>
                    </div>` : ''}
                    <div class="pt-1 border-t border-stone-200/70">
                        <span class="text-stone-500 block mb-1">購買明細：</span>
                        <div class="bg-white p-2 rounded-lg border border-stone-200 text-[11px] text-stone-800 leading-relaxed">${escapeHtml(o.itemsSummary)}</div>
                    </div>
                    ${o.myshipLink ? `
                    <a href="${escapeHtml(o.myshipLink)}" target="_blank" class="block text-center bg-orange-500 hover:bg-orange-600 text-white py-2.5 rounded-xl text-sm font-black">🛒 點此前往賣貨便確認下單</a>` : `
                    <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-2.5 text-center font-bold">⏳ 賣場建立中，請稍後再查詢，或綁定 LINE@ 接收推播</div>`}
                    <div class="flex justify-between items-center pt-1 font-mono font-bold text-stone-900">
                        <span>應付總額 (含運 $${Number(o.shippingFee || 0)})</span>
                        <span class="text-sm text-amber-700">NT$ ${Number(o.totalAmount).toLocaleString()}</span>
                    </div>
                </div>
            `;
        } else {
            resultBox.innerHTML = `
                <div class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-center">
                    ${escapeHtml((data && data.message) || '查無符合的訂單編號或手機後四碼，請確認後再試。')}
                </div>
            `;
        }
    } catch (err) {
        resultBox.innerHTML = `
            <div class="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-center">
                ⚠️ 查詢連線失敗，請稍後再試或直接聯繫 LINE@ 客服。
            </div>
        `;
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="ph ph-magnifying-glass"></i><span>立即查詢訂單狀態</span>`;
    }
}

// 後台解鎖
export function handleSecretAdminClick() {
    state.adminClickCount++;
    clearTimeout(state.adminClickTimer);
    state.adminClickTimer = setTimeout(() => { state.adminClickCount = 0; }, 600);
    if (state.adminClickCount >= 3) {
        state.adminClickCount = 0;
        document.getElementById('admin-password-input').value = '';
        document.getElementById('admin-auth-modal').classList.remove('hidden');
    }
}

export function closeAdminAuthModal() {
    document.getElementById('admin-auth-modal').classList.add('hidden');
}

export async function handleAdminLogin(e) {
    e.preventDefault();
    const pwd = document.getElementById('admin-password-input').value.trim();
    if (!pwd) return;

    if (!state.googleSheetUrl || !state.googleSheetUrl.includes('/exec')) {
        showToast('⚠️ 尚未設定預設 API 端點，請先填入 DEFAULT_SHEET_URL！');
        return;
    }

    const loginBtn = document.getElementById('admin-login-btn');
    loginBtn.disabled = true;
    loginBtn.innerText = '驗證中...';

    try {
        const res = await fetch(state.googleSheetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'verifyAdmin', password: pwd })
        });
        const result = await res.json();

        if (result && result.status === 'success') {
            if (result.token) sessionStorage.setItem('pa_admin_token', result.token);
            state.isAdminLoggedIn = true;
            closeAdminAuthModal();
            document.getElementById('admin-nav-group').classList.remove('hidden');
            switchTab('admin');
            showToast('🔑 歡迎 Ann！已通過後端安全驗證進入賣家後台！');
            refreshOrdersFromSheet();
        } else {
            showToast('❌ 密碼錯誤！');
        }
    } catch (err) {
        console.error('後台驗證連線失敗:', err);
        showToast('⚠️ 驗證連線失敗，請確認已部署最新版 Code.gs！');
    } finally {
        loginBtn.disabled = false;
        loginBtn.innerText = '進入後台';
    }
}

export function lockAdminMode() {
    sessionStorage.removeItem('pa_admin_token');
    state.isAdminLoggedIn = false;
    document.getElementById('admin-nav-group').classList.add('hidden');
    switchTab('store');
    showToast('🔒 已安全登出賣家後台。');
}

export function switchTab(tab) {
    const vStore = document.getElementById('view-store');
    const vSheet = document.getElementById('view-sheet');
    const vAdmin = document.getElementById('view-admin');
    const bStore = document.getElementById('nav-btn-store');
    const bSheet = document.getElementById('nav-btn-sheet');
    const bAdmin = document.getElementById('nav-btn-admin');

    [vStore, vSheet, vAdmin].forEach(el => el.classList.add('hidden'));
    [bStore, bSheet, bAdmin].forEach(btn => {
        if (btn) btn.className = "px-3 py-1 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900";
    });

    if (tab === 'store') {
        vStore.classList.remove('hidden');
        if (bStore) bStore.className = "px-3 py-1 rounded-lg text-xs font-semibold bg-white text-stone-900 shadow-sm";
    } else if (tab === 'sheet') {
        vSheet.classList.remove('hidden');
        if (bSheet) bSheet.className = "px-3 py-1 rounded-lg text-xs font-semibold bg-white text-stone-900 shadow-sm";
    } else {
        vAdmin.classList.remove('hidden');
        if (bAdmin) bAdmin.className = "px-3 py-1 rounded-lg text-xs font-semibold bg-white text-stone-900 shadow-sm";
        renderOrdersTable();
        updateStats();
    }
}

// ==================== 後台訂單狀態分頁 (Tabs) 邏輯 ====================
export function setOrderTab(statusKey) {
    state.currentOrderTab = statusKey;

    document.querySelectorAll('.order-tab-btn').forEach(btn => {
        btn.className = "order-tab-btn py-2.5 px-3 border-b-2 border-transparent text-stone-500 hover:text-stone-800 flex items-center space-x-1.5 transition";
    });
    const activeBtn = document.getElementById(`tab-btn-${statusKey}`);
    if (activeBtn) {
        activeBtn.className = "order-tab-btn py-2.5 px-3 border-b-2 border-stone-900 text-stone-900 flex items-center space-x-1.5 transition";
    }

    renderOrdersTable();
}

export function renderOrdersTable() {
    const tbody = document.getElementById('orders-table-body');
    const empty = document.getElementById('orders-empty-state');
    tbody.innerHTML = '';

    const filteredOrders = state.orders.filter(o => {
        if (state.currentOrderTab === 'ALL') return true;
        return o.status === state.currentOrderTab;
    });

    if (filteredOrders.length === 0) {
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    filteredOrders.forEach(order => {
        const isBound = order.lineBound || (order.lineId && String(order.lineId).startsWith('U'));
        const isBank = order.paymentMethod === 'bank_transfer' || String(order.supplyModeLabel || '').includes('匯款');
        // XSS 修正：訂單欄位多為買家填寫（姓名、電話、LINE、備註、明細），
        // 全部先以 escapeHtml 跳脫再放進 innerHTML；金額以 Number() 處理。
        // orderId 用於行內 onchange 參數，另以單引號跳脫處理。
        const safeOrderIdArg = String(order.orderId).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const tr = document.createElement('tr');
        tr.className = "hover:bg-stone-50 border-b border-stone-100 text-xs";
        tr.innerHTML = `
            <td class="p-3 align-top font-mono">
                <div class="font-bold text-stone-900">${escapeHtml(order.orderId)}</div>
                <div class="text-[10px] text-stone-400 mt-0.5">${escapeHtml(order.orderDate)}</div>
                <span class="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded font-sans font-bold ${isBank ? 'bg-amber-100 text-amber-900' : 'bg-purple-100 text-purple-900'}">
                    ${escapeHtml(order.supplyModeLabel || (isBank ? '現貨匯款(純取貨)' : '預購抵台賣貨便'))}
                </span>
            </td>
            <td class="p-3 align-top">
                <div class="font-bold text-stone-800">${escapeHtml(order.customerName)}</div>
                <div class="text-stone-500 text-[11px]">${escapeHtml(order.phone)}</div>
                <div class="mt-1">
                    ${isBound 
                        ? `<span class="inline-flex items-center space-x-1 text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded text-[10px] font-bold">
                             <i class="ph ph-check-circle"></i><span>已綁定 LINE</span>
                           </span>`
                        : `<span class="inline-flex items-center space-x-1 text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded text-[10px] font-bold" title="填寫名稱：${escapeHtml(order.lineId)}">
                             <i class="ph ph-warning-circle"></i><span>未綁定 (未完成)</span>
                           </span>`
                    }
                </div>
            </td>
            <td class="p-3 align-top">
                ${order.storeName 
                    ? `<div class="font-semibold text-stone-800 flex items-center space-x-1"><i class="ph ph-storefront text-orange-600"></i><span>${escapeHtml(order.storeName)}</span></div>`
                    : `<span class="text-[10px] text-stone-400">抵台後買家自選</span>`
                }
            </td>
            <td class="p-3 align-top max-w-xs">
                <div class="text-stone-700 text-[11px] leading-tight">${escapeHtml(order.itemsSummary)}</div>
                ${order.note ? `<div class="text-[10px] text-amber-800 bg-amber-50 p-1 rounded mt-1">備註: ${escapeHtml(order.note)}</div>` : ''}
            </td>
            <td class="p-3 align-top font-mono">
                <div class="text-stone-500 text-[10px]">小計: $${Number(order.subtotal || 0)}</div>
                <div class="text-orange-700 text-[10px]">運費: $${Number(order.shippingFee || 0)}</div>
                <div class="text-xs font-bold text-stone-900">總額: NT$ ${Number(order.totalAmount || 0).toLocaleString()}</div>
            </td>
            <td class="p-3 align-top">
                <select onchange="changeOrderStatus('${safeOrderIdArg}', this.value)" class="text-xs font-semibold rounded-lg border border-stone-300 bg-white p-1.5 focus:ring-2 focus:ring-line focus:outline-none cursor-pointer">
                    <option value="NEW" ${order.status === 'NEW' ? 'selected' : ''}>新進訂單 (待確認)</option>
                    <option value="PURCHASING" ${order.status === 'PURCHASING' ? 'selected' : ''}>海外採購 / 已對帳備貨</option>
                    <option value="AUTO_MYSHIP" ${order.status === 'AUTO_MYSHIP' ? 'selected' : ''}>自動開賣場 (擴充功能建賣場)</option>
                    <option value="MYSHIP_OPENED" ${order.status === 'MYSHIP_OPENED' ? 'selected' : ''}>已開賣場 (連結已回填)</option>
                    <option value="FLIGHT" ${order.status === 'FLIGHT' ? 'selected' : ''}>國際空運抵台檢驗中 (發賣場卡)</option>
                    <option value="SHIPPED" ${order.status === 'SHIPPED' ? 'selected' : ''}>已出貨至 7-11 賣貨便</option>
                    <option value="COMPLETED" ${order.status === 'COMPLETED' ? 'selected' : ''}>買家已簽收 (完成交易)</option>
                </select>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

export async function changeOrderStatus(orderId, newStatus) {
    const order = state.orders.find(o => o.orderId === orderId);
    if (!order) return;

    const prevStatus = order.status;
    order.status = newStatus;
    updateStats();
    renderOrdersTable();

    if (state.googleSheetUrl) {
        try {
            const res = await fetch(state.googleSheetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'updateStatus',
                    token: sessionStorage.getItem('pa_admin_token') || '',
                    orderId: order.orderId,
                    newStatus: newStatus,
                    newStatusLabel: ORDER_STATUS_MAP[newStatus].label,
                    customerName: order.customerName
                })
            });
            const result = await res.json();
            if (result && result.status === 'success') {
                if (newStatus === 'FLIGHT') {
                    showToast(`✈️ 已更新 ${orderId} 為抵台，並自動推播 7-11 賣貨便下單卡片！`);
                } else {
                    showToast(`✅ 已更新 ${orderId} 為「${ORDER_STATUS_MAP[newStatus].label}」！`);
                }
            } else {
                throw new Error(result ? result.message : '更新失敗');
            }
        } catch (e) {
            console.error("狀態同步失敗:", e);
            order.status = prevStatus;
            updateStats();
            renderOrdersTable();
            showToast(`❌ 狀態更新失敗：${e.message || '請檢查網路連線'}`);
        }
    }
}

export function updateStats() {
    const counts = {
        ALL: state.orders.length,
        NEW: 0,
        PURCHASING: 0,
        FLIGHT: 0,
        SHIPPED: 0,
        COMPLETED: 0
    };

    state.orders.forEach(o => {
        if (counts[o.status] !== undefined) {
            counts[o.status]++;
        }
    });

    document.getElementById('tab-count-ALL').innerText = counts.ALL;
    document.getElementById('tab-count-NEW').innerText = counts.NEW;
    document.getElementById('tab-count-PURCHASING').innerText = counts.PURCHASING;
    document.getElementById('tab-count-FLIGHT').innerText = counts.FLIGHT;
    document.getElementById('tab-count-SHIPPED').innerText = counts.SHIPPED;
    document.getElementById('tab-count-COMPLETED').innerText = counts.COMPLETED;

    document.getElementById('stat-total-orders').innerText = state.orders.length;
    const pending = state.orders.filter(o => o.status !== 'COMPLETED').length;
    document.getElementById('stat-pending-orders').innerText = pending;
    document.getElementById('admin-badge').innerText = pending;

    const freeShips = state.orders.filter(o => o.shippingFee === 0).length;
    document.getElementById('stat-free-ship-orders').innerText = freeShips;

    const rev = state.orders.reduce((sum, o) => sum + o.totalAmount, 0);
    document.getElementById('stat-total-revenue').innerText = '$' + rev.toLocaleString();
}

// ---- 流量統計重寫 2026-12-12：日期為主、項目為輔（近 7 天） ----
// 後端回傳 viewStatsByDate（見流量重寫設計第 7.2 節）；若後端尚未更新，
// 沒有這個欄位時顯示提示，不把舊累計數硬塞進日期表。
export function renderTrafficByDate(viewStatsByDate) {
    const dateBody = document.getElementById('traffic-by-date-body');
    const dateNote = document.getElementById('traffic-by-date-note');
    const prodBody = document.getElementById('traffic-products-body');
    const prodNote = document.getElementById('traffic-products-note');
    if (!dateBody || !prodBody) return;

    const rows = Array.isArray(viewStatsByDate) ? viewStatsByDate.slice(0, 7) : [];
    if (rows.length === 0) {
        if (dateNote) dateNote.textContent = '尚無按日期的流量資料（後端 Code.gs 尚未更新為新版，或改版後還沒有進站紀錄）。';
        if (prodNote) prodNote.textContent = '尚無按日期的商品點擊資料。';
        dateBody.innerHTML = '';
        prodBody.innerHTML = '';
        return;
    }
    if (dateNote) dateNote.textContent = '近 7 天，日期由新到舊。進站是每 session 算 1 次；商品點擊是同一人同一天同一件只算 1 次。';
    if (prodNote) prodNote.textContent = '同一天同一件商品的點擊次數，依日期由新到舊、次數由多到少。';

    const num = (v) => Number(v || 0).toLocaleString();
    dateBody.innerHTML = rows.map((r) => {
        const total = Number(r.total || 0) || (Number(r.direct || 0) + Number(r.google || 0) + Number(r.threads || 0) + Number(r.line || 0) + Number(r.instagram || 0) + Number(r.other || 0));
        return `<tr class="border-t border-stone-100 text-xs">
            <td class="px-3 py-2 font-mono whitespace-nowrap">${escapeHtml(String(r.date || ''))}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.direct)}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.google)}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.threads)}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.line)}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.instagram)}</td>
            <td class="px-3 py-2 text-right font-mono">${num(r.other)}</td>
            <td class="px-3 py-2 text-right font-mono font-bold">${num(total)}</td>
        </tr>`;
    }).join('');

    const prodRows = [];
    rows.forEach((r) => {
        (Array.isArray(r.products) ? r.products : []).forEach((p) => {
            prodRows.push({ date: r.date, name: p.productName || p.productId || '', count: Number(p.count || 0) });
        });
    });
    prodRows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.count - a.count);
    prodBody.innerHTML = prodRows.length === 0
        ? ''
        : prodRows.map((p) => `<tr class="border-t border-stone-100 text-xs">
            <td class="px-3 py-2 font-mono whitespace-nowrap">${escapeHtml(String(p.date || ''))}</td>
            <td class="px-3 py-2">${escapeHtml(String(p.name || ''))}</td>
            <td class="px-3 py-2 text-right font-mono font-bold">${num(p.count)}</td>
        </tr>`).join('');
}

export async function refreshOrdersFromSheet() {
    if (!state.googleSheetUrl) {
        showToast("請先設定試算表網址！");
        return;
    }
    showToast("⏳ 正在從試算表讀取所有訂單與流量...");
    try {
        const res = await fetch(`${state.googleSheetUrl}?action=getOrders&token=${encodeURIComponent(sessionStorage.getItem('pa_admin_token') || '')}`);
        const result = await res.json();
        if (result.status === "success" && Array.isArray(result.orders)) {
            state.orders = result.orders;
            state.viewStatsByDate = Array.isArray(result.viewStatsByDate) ? result.viewStatsByDate : [];
            renderTrafficByDate(state.viewStatsByDate);
            if (result.viewStats) {
                const todayEl = document.getElementById('stat-today-views');
                const totalEl = document.getElementById('stat-total-views');
                const threadsEl = document.getElementById('stat-src-threads');
                const lineEl = document.getElementById('stat-src-line');
                if (todayEl) todayEl.innerText = Number(result.viewStats.todayViews || 0).toLocaleString();
                if (totalEl) totalEl.innerText = Number(result.viewStats.totalViews || 0).toLocaleString();
                if (threadsEl) threadsEl.innerText = Number(result.viewStats.threadsViews || 0).toLocaleString();
                if (lineEl) lineEl.innerText = Number(result.viewStats.lineViews || 0).toLocaleString();
            }
            updateStats();
            renderOrdersTable();
            showToast(`✅ 成功載入 ${state.orders.length} 筆訂單！`);
        } else if (result && result.status === 'error') {
            showToast('🔒 後台登入已過期，請登出後重新登入');
        }
    } catch (err) {
        console.error("讀取訂單異常:", err);
        showToast("⚠️ 讀取失敗，請確認部署權限為所有人 (Anyone)");
    }
}

export function saveAdminSettings() {
    const urlInput = document.getElementById('sheet-app-url');
    const myshipInput = document.getElementById('myship-store-url');
    state.googleSheetUrl = urlInput.value.trim();
    state.myshipStoreUrl = myshipInput.value.trim();
    localStorage.setItem('pa_sheet_url', state.googleSheetUrl);
    localStorage.setItem('pa_myship_url', state.myshipStoreUrl);
    showToast('✅ 端點與賣貨便網址配置已儲存！');
    syncProductsFromSheet();
}

export function toggleFaqModal(open) {
    document.getElementById('faq-modal').classList.toggle('hidden', !open);
}

export async function testConnectionToSheet() {
    const url = document.getElementById('sheet-app-url').value.trim();
    const resultBox = document.getElementById('conn-result-box');
    const testBtn = document.getElementById('test-conn-btn');

    if (!url) {
        resultBox.className = "p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs space-y-1";
        resultBox.innerHTML = `<div class="font-bold flex items-center space-x-1"><i class="ph ph-warning-circle text-base"></i><span>請先輸入 Apps Script 網址！</span></div><p>請貼上結尾為 <code>/exec</code> 的網頁應用程式網址後再點擊測試。</p>`;
        resultBox.classList.remove('hidden');
        return;
    }

    if (!url.includes('/exec')) {
        resultBox.className = "p-4 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 text-xs space-y-1";
        resultBox.innerHTML = `<div class="font-bold flex items-center space-x-1"><i class="ph ph-x-circle text-base"></i><span>網址格式不正確</span></div><p>您的網址未包含 <code>/exec</code>（請勿使用測試用的 <code>/dev</code> 網址）。</p>`;
        resultBox.classList.remove('hidden');
        return;
    }

    testBtn.disabled = true;
    testBtn.innerHTML = `<i class="ph ph-spinner animate-spin"></i><span>連線測試中...</span>`;
    resultBox.className = "p-4 rounded-xl border border-stone-200 bg-stone-50 text-stone-700 text-xs";
    resultBox.innerHTML = `<div class="flex items-center space-x-2"><i class="ph ph-spinner animate-spin text-base"></i><span>正在向 Google Apps Script 端點發送測試請求...</span></div>`;
    resultBox.classList.remove('hidden');

    try {
        const testUrl = url + (url.includes('?') ? '&' : '?') + 'action=ping';
        const res = await fetch(testUrl, { method: 'GET', redirect: 'follow' });
        const text = await res.text();
        
        let data = null;
        try { data = JSON.parse(text); } catch (parseErr) {}

        if (data && data.status === "online") {
            resultBox.className = "p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs space-y-1";
            resultBox.innerHTML = `
                <div class="font-bold text-emerald-800 flex items-center space-x-1.5 text-sm">
                    <i class="ph ph-check-circle text-lg text-emerald-600"></i>
                    <span>🎉 端點連線成功！(品牌：${escapeHtml(data.brand || 'Pika__Ann')})</span>
                </div>
                <p class="text-emerald-800">Google Apps Script 後端已正常在線運作，請記得點擊右下角「儲存端點配置」。</p>
            `;
            showToast("🎉 端點連線測試成功！");
        } else {
            resultBox.className = "p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs space-y-1";
            resultBox.innerHTML = `
                <div class="font-bold text-emerald-800 flex items-center space-x-1.5 text-sm">
                    <i class="ph ph-check-circle text-lg text-emerald-600"></i>
                    <span>✅ 端點伺服器有回應！(HTTP ${res.status})</span>
                </div>
                <p class="text-emerald-800">網址可正常連通！請記得點擊右下角「儲存端點配置」，即可開始測試前台下單。</p>
            `;
            showToast("✅ 端點連線正常！");
        }
    } catch (e) {
        resultBox.className = "p-4 rounded-xl border border-rose-300 bg-rose-50 text-rose-950 text-xs space-y-1.5";
        resultBox.innerHTML = `
            <div class="font-bold text-rose-800 flex items-center space-x-1.5 text-sm">
                <i class="ph ph-warning-octagon text-lg text-rose-600"></i>
                <span>❌ 連線受阻或權限未開放</span>
            </div>
            <p>瀏覽器無法讀取該網址回應，請檢查以下兩點：</p>
            <ul class="list-disc pl-4 space-y-0.5 text-rose-900">
                <li>Apps Script 部署時，「誰可以存取」是否已設為 <strong>「所有人 (Anyone)」</strong>？</li>
                <li>是否已將修改後的 <code>Code.gs</code> 建立<strong>「新版本 (New version)」</strong>重新部署？</li>
            </ul>
            <div class="text-[10px] font-mono bg-white/80 p-1.5 rounded text-rose-700">錯誤細節：${escapeHtml(e.toString())}</div>
        `;
        showToast("❌ 端點連線測試失敗");
    } finally {
        testBtn.disabled = false;
        testBtn.innerHTML = `<i class="ph ph-plugs-connected"></i><span>測試端點連線狀態</span>`;
    }
}
