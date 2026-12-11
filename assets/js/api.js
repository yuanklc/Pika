// api.js — 底層 fetch 輔助函式（不含任何 UI 渲染）
// 來源：/tmp/pika-repo/index.html
//   postAction            通用化自原始各 POST 呼叫（行 943-959、1205-1211、2001-2013、2295-2305）
//   fetchProducts         原始 syncProductsFromSheet 行 2405-2430 之 GET 部分
//   trackView             原始 trackStoreView 行 940-963（含 detectTrafficSource 行 917-933）
//   queryOrder            原始 handleBuyerOrderLookup 行 1116-1119 之 GET 部分
//   verifyAdmin           原始 handleAdminLogin 行 1205-1211 之 POST 部分
//   getOrders             原始 refreshOrdersFromSheet 行 2366-2367 之 GET 部分
//   updateOrderStatus     原始 changeOrderStatus 行 2295-2305 之 POST 部分
//   reserveMyshipDirect   原始 confirmMyshipDirect 行 2001-2013 之 POST 部分
//   pingEndpoint          原始 testConnectionToSheet 行 2455-2460 之 GET 部分
// 拆分任務 Part B：僅搬移，不做任何修正。
// 約定：POST 一律 `text/plain;charset=utf-8` + JSON.stringify，
// GET 一律 `redirect: 'follow'`，與原始呼叫一致。
// 端點取自 state.googleSheetUrl（可由後台設定／localStorage 覆寫，
// 原始 onload 行 2532-2543）；呼叫端負責檢查狀態與更新 UI。

import { state } from './state.js';

// ---- 內部輔助 ----

function buildGetUrl(baseUrl, action) {
    return baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'action=' + action;
}

function normalizeSourceParam_(value) {
    const v = String(value || '').trim().toLowerCase();
    if (!v) return '';
    if (v.includes('thread')) return 'threads';
    if (v.includes('line')) return 'line';
    if (v.includes('google')) return 'google';
    if (v.includes('instagram') || v === 'ig') return 'instagram';
    // Facebook 不經營，不獨立列，歸入 other（由呼叫端在 referrer 階段處理）
    return 'other';
}

function detectTrafficSource() {
    try {
        const params = new URLSearchParams(window.location.search);
        // 1. UTM / src 最優先（發文連結帶的 UTM 一定認得到）
        const utm = normalizeSourceParam_(params.get('utm_source') || params.get('src') || '');
        if (utm) return utm;

        const ref = (document.referrer || '').toLowerCase();
        const ua = (navigator.userAgent || '').toLowerCase();
        // 2. referrer 網域
        if (ref.includes('google.')) return 'google';
        if (ref.includes('threads.net')) return 'threads';
        if (ref.includes('line.me')) return 'line';
        if (ref.includes('instagram.com')) return 'instagram';
        if (ref) return 'other';
        // 3. User-Agent（App 內瀏覽器）
        if (ua.includes('barcelona')) return 'threads';
        if (ua.includes('line/')) return 'line';
        if (ua.includes('instagram')) return 'instagram';
    } catch (e) {}
    // 4. 以上皆無 → direct（打網址、書籤、App 吃掉來源等）
    return 'direct';
}

function isInternalTraffic_() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('optout') === '1') {
            try {
                localStorage.setItem('ga_opt_out', '1');
                localStorage.setItem('pa_opt_out', '1');
            } catch (e) {}
            return true;
        }
        if (params.get('optin') === '1') {
            try {
                localStorage.removeItem('ga_opt_out');
                localStorage.removeItem('pa_opt_out');
            } catch (e) {}
        }
        if (localStorage.getItem('ga_opt_out') === '1') return true;
        if (localStorage.getItem('pa_opt_out') === '1') return true;
        const host = window.location.hostname || '';
        if (host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') return true;
    } catch (e) {}
    return false;
}

function taiwanDateStr_() {
    try {
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
}

// ---- 通用 POST ----

// 原始各 POST 呼叫的共通型態：POST + text/plain + JSON.stringify({ action, ...body })，回傳 res.json()
export async function postAction(action, body = {}) {
    const res = await fetch(state.googleSheetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, ...body })
    });
    return res.json();
}

// ---- 商品 ----

// 原始 syncProductsFromSheet：GET ?action=getProducts，回傳後端 JSON（呼叫端判斷 status 並寫入 state.productsDatabase）
export async function fetchProducts() {
    const syncUrl = buildGetUrl(state.googleSheetUrl, 'getProducts');
    const res = await fetch(syncUrl, { method: 'GET', redirect: 'follow' });
    return res.json();
}

// ---- 流量追蹤 ----

// 原始 trackStoreView：page 類型每 session 只送一次；失敗靜默忽略（.catch(() => {})）
// 重寫 2026-12-12：來源定義見流量重寫設計；自我排除（opt-out / localhost）
// 先檢查；商品點擊改為同一人同一天同一件只算一次（localStorage 去重）。
export function trackView(viewType = 'page', productName = '', productId = '') {
    if (!state.googleSheetUrl || !state.googleSheetUrl.includes('/exec')) return;
    if (isInternalTraffic_()) return;

    if (viewType === 'page') {
        try {
            if (sessionStorage.getItem('pa_page_viewed') === '1') return;
            sessionStorage.setItem('pa_page_viewed', '1');
        } catch (e) {}
    }

    if (viewType === 'product') {
        try {
            const keyBase = String(productId || productName || '').trim();
            if (!keyBase) return;
            const dedupKey = 'pa_product_viewed_' + taiwanDateStr_() + '_' + encodeURIComponent(keyBase);
            if (localStorage.getItem(dedupKey) === '1') return;
            localStorage.setItem(dedupKey, '1');
        } catch (e) {}
    }

    const source = detectTrafficSource();
    fetch(state.googleSheetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
            action: 'trackView',
            viewType: viewType,
            productName: productName,
            productId: productId || '',
            source: source
        })
    }).catch(() => {});
}

// ---- 買家查訂單 ----

// 原始 handleBuyerOrderLookup：GET ?action=queryOrder&orderId=...&phoneLast4=...，回傳後端 JSON
export async function queryOrder(orderId, phoneLast4) {
    const queryUrl = `${state.googleSheetUrl}?action=queryOrder&orderId=${encodeURIComponent(orderId)}&phoneLast4=${encodeURIComponent(phoneLast4)}`;
    const res = await fetch(queryUrl, { method: 'GET', redirect: 'follow' });
    return res.json();
}

// ---- 後台驗證 ----

// 原始 handleAdminLogin：POST { action: 'verifyAdmin', password }，回傳後端 JSON
export async function verifyAdmin(password) {
    return postAction('verifyAdmin', { password });
}

// ---- 訂單列表 ----

// 原始 refreshOrdersFromSheet：GET ?action=getOrders，回傳後端 JSON（含 orders 與 viewStats）
export async function getOrders() {
    const res = await fetch(`${state.googleSheetUrl}?action=getOrders`);
    return res.json();
}

// ---- 訂單狀態更新 ----

// 原始 changeOrderStatus：POST { action: 'updateStatus', orderId, newStatus, newStatusLabel, customerName }
// label 呼叫端傳入 ORDER_STATUS_MAP[newStatus].label（與原始行 2301 一致）
export async function updateOrderStatus(orderId, newStatus, label, customerName) {
    return postAction('updateStatus', {
        orderId: orderId,
        newStatus: newStatus,
        newStatusLabel: label,
        customerName: customerName
    });
}

// ---- 賣貨便直購庫存保留 ----

// 原始 confirmMyshipDirect：POST { action: 'reserveMyshipDirect', orderId, orderDate, cartItems }
// payload 為 { orderId, orderDate, cartItems }（原始行 2003-2008）
export async function reserveMyshipDirect(payload) {
    return postAction('reserveMyshipDirect', {
        orderId: payload.orderId,
        orderDate: payload.orderDate,
        cartItems: payload.cartItems
    });
}

// ---- 端點連線測試 ----

// 原始 testConnectionToSheet：GET <url>?action=ping，
// 後端可能回非 JSON 文字，故先取 text 再 try 解析；回傳 { status, text, data }（data 解析失敗時為 null）
export async function pingEndpoint(url) {
    const testUrl = url + (url.includes('?') ? '&' : '?') + 'action=ping';
    const res = await fetch(testUrl, { method: 'GET', redirect: 'follow' });
    const text = await res.text();

    let data = null;
    try { data = JSON.parse(text); } catch (parseErr) {}

    return { status: res.status, text, data };
}
