// products.js — 商品列表、系列側欄、分類、燈箱（Lightbox）與商品同步
// 來源：/tmp/pika-repo/index.html（單檔拆分）
// 修正已套用：NT$0 售完顯示（售完 = 庫存 <= 0 且非預購）、
// 商品深連結 ?product=（穩定 id 優先，無 id 時 fallback 為
// encodeURIComponent(商品名稱)）、
// XSS 跳脫（商品名稱、描述、系列標籤經 escapeHtml）。
// SEO（2026-12-10）：syncProductsFromSheet 完成後，updateProductJsonLd()
// 為有售價的商品動態產生 Product JSON-LD（售完為 OutOfStock，
// 價格為 0 或無價的商品不出 offers），每次重建前先清掉舊的。
// 注意：
// - 原全域變數改為 state.js 的 state 物件屬性（state.productsDatabase 等），
//   因為 ES 模組的 import 綁定不可由匯入端重新賦值；讀寫語義與原碼相同。
// - 原 initGallerySwipe IIFE 改為具名匯出函式 initGallerySwipe()，由 app.js 在 DOM 就緒後呼叫一次。
// - addToCartByName 由 './cart.js' 匯入；cart.js 也會讀取 state，但 products.js 只在執行期
//   （使用者點擊時）才呼叫它，故循環匯入風險僅限於模組載入期的靜態綁定，不影響執行。
// - trackStoreView 為 api.js 的 trackView 以別名匯入（api.js 匯出名為 trackView）；
//   syncProductsFromSheet 透過 './api.js' 的 fetchProducts() 取回資料，
//   假設其回傳值為原 fetch 回傳的 JSON 物件（含 status / products 欄位）。

import { state } from './state.js';
import { getProductImages, getRemainingStock, showToast, escapeHtml } from './utils.js';
import { addToCartByName } from './cart.js';
import { fetchProducts, trackView as trackStoreView } from './api.js';

// ==================== 深連結（?product=...）與售完判斷 ====================
// 商品識別碼：穩定 id 優先，名稱編碼為 fallback。
// - 穩定 id 來自試算表「寶可夢出入」商品庫存 J 欄，由 Apps Script
//   getProducts 回傳，前端商品物件會有 prod.id（小寫英文、數字、短橫線，
//   例如 snowman-pikachu）。id 已是網址安全格式，原樣回傳，不再編碼。
// - 沒有 id（舊商品／舊資料）時，fallback 到過渡方案
//   encodeURIComponent(商品名稱)，舊連結仍可用。
// - id 一旦發出就不要改，否則已發出的深連結會失效。
export function getProductId(prod) {
    if (prod && typeof prod.id === 'string' && prod.id) return prod.id;
    return encodeURIComponent(prod.name);
}

export function findProductById(productId) {
    if (!productId) return null;
    // 先用穩定 id 比對，找不到再用名稱比對：舊的編碼名稱連結
    // （瀏覽器 URLSearchParams 會自動解碼回商品名稱）還能打開。
    return state.productsDatabase.find(p => p.id === productId)
        || state.productsDatabase.find(p => p.name === productId)
        || null;
}

// 售完定義：庫存 <= 0 就是售完，預購也一樣。預購有名額上限，
// 試算表數量就是剩餘名額，0 件表示名額已滿，不可再下單。
export function isSoldOutProduct(prod) {
    return getRemainingStock(prod) <= 0;
}

// ==================== 商品 Product 結構化資料（SEO） ====================
// 商品同步完成後，為每件有售價的商品產生 Product JSON-LD，放進 head。
// 每次重建前先清掉舊的，避免重複累積；只影響結構化資料，
// 不動價格顯示、購物車、預購名額等任何商業邏輯。
function updateProductJsonLd() {
    document.querySelectorAll('script#product-jsonld').forEach(el => el.remove());
    const graph = state.productsDatabase
        .map(prod => {
            const price = Number(prod.price);
            const item = {
                '@type': 'Product',
                name: prod.name,
                url: 'https://yuanklc.github.io/Pika/?product=' + getProductId(prod),
            };
            if (typeof prod.description === 'string' && prod.description.trim()) {
                item.description = prod.description.trim();
            }
            // 只有售價 > 0 才出 offers；售完、無價或價格為 0 的商品不寫價格。
            if (Number.isFinite(price) && price > 0) {
                item.offers = {
                    '@type': 'Offer',
                    price: price,
                    priceCurrency: 'TWD',
                    availability: getRemainingStock(prod) > 0
                        ? 'https://schema.org/InStock'
                        : 'https://schema.org/OutOfStock',
                };
            }
            return item;
        });
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'product-jsonld';
    script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': graph,
    });
    document.head.appendChild(script);
}

// 寫入商品深連結，保留現有查詢參數（例如 UTM）。
function writeProductUrl(prod) {
    try {
        const url = new URL(window.location.href);
        url.searchParams.set('product', getProductId(prod));
        history.pushState({ product: prod.name }, '', url.pathname + url.search + url.hash);
    } catch (e) {}
}

// 還原為首頁網址，移除 product 參數，保留 UTM / src 等追蹤參數。
function restoreHomepageUrl() {
    try {
        const url = new URL(window.location.href);
        const keep = new URLSearchParams();
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'src'].forEach(k => {
            const v = url.searchParams.get(k);
            if (v !== null) keep.set(k, v);
        });
        const search = keep.toString();
        history.pushState({}, '', url.pathname + (search ? '?' + search : '') + url.hash);
    } catch (e) {}
}

export function copyProductLink() {
    const url = window.location.href;
    const done = () => showToast('🔗 已複製商品連結');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(() => fallbackCopy(url, done));
    } else {
        fallbackCopy(url, done);
    }
}

function fallbackCopy(text, done) {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        done();
    } catch (e) {
        showToast('⚠️ 複製失敗，請手動複製網址列');
    }
}

// 載入完成後依 ?product= 自動開燈箱；找不到商品時靜默顯示首頁，不報錯。
export function openProductFromUrl() {
    try {
        const id = new URLSearchParams(window.location.search).get('product');
        if (!id) return;
        const prod = findProductById(id);
        if (!prod) return;
        openGalleryModal(prod.name, 0, { updateUrl: false });
    } catch (e) {}
}

// 上一頁／下一頁：依網址的 product 參數開關燈箱，不再寫網址（避免循環）。
export function handleDeepLinkPopState() {
    try {
        const id = new URLSearchParams(window.location.search).get('product');
        if (id) {
            const prod = findProductById(id);
            if (!prod) return;
            if (!state.activeGalleryProduct || state.activeGalleryProduct.name !== prod.name) {
                openGalleryModal(prod.name, 0, { updateUrl: false });
            }
        } else if (state.activeGalleryProduct) {
            closeGalleryModal({ updateUrl: false });
        }
    } catch (e) {}
}

// ==================== 系列側欄 ====================
export function toggleSeriesSidebar(force) {
    state.isSeriesSidebarOpen = (typeof force === 'boolean') ? force : !state.isSeriesSidebarOpen;
    const wrapper = document.getElementById('series-sidebar-wrapper');
    if (wrapper) wrapper.classList.toggle('-translate-x-full', !state.isSeriesSidebarOpen);
}


// 專區深連結：?series=30周年 直接篩選該系列（Threads 連結用）
export function applySeriesFromUrl() {
    try {
        const series = new URLSearchParams(window.location.search).get('series');
        if (series) {
            state.activeSeries = series;
            const indicator = document.getElementById('active-series-indicator');
            if (indicator) indicator.classList.remove('hidden');
        }
    } catch (e) {}
}


// 專區橫幅：先切回全部分類再篩系列，避免分類與系列互相卡住看不到商品
export function openSeriesSection(seriesName) {
    selectCategory('all');
    selectSeries(seriesName);
    const grid = document.getElementById('products-grid');
    if (grid) grid.scrollIntoView({ behavior: 'smooth' });
}


// 一鍵清除系列篩選，回到全部商品
export function clearSeriesFilter() {
    selectCategory('all');
    selectSeries('all');
    const grid = document.getElementById('products-grid');
    if (grid) grid.scrollIntoView({ behavior: 'smooth' });
}

// 同步「目前只看」提示條顯示
export function syncActiveSeriesBar() {
    const bar = document.getElementById('active-series-bar');
    const name = document.getElementById('active-series-name');
    if (!bar) return;
    const active = state.activeSeries && state.activeSeries !== 'all';
    bar.classList.toggle('hidden', !active);
    bar.classList.toggle('flex', !!active);
    if (active && name) name.textContent = state.activeSeries;
}

export function selectSeries(seriesName) {
    state.activeSeries = seriesName;
    const indicator = document.getElementById('active-series-indicator');
    if (indicator) {
        indicator.classList.toggle('hidden', seriesName === 'all');
    }
    renderSeriesSidebar();
    syncActiveSeriesBar();
    renderProducts();

    if (state.isSeriesSidebarOpen) {
        toggleSeriesSidebar(false);
    }
}

export function renderSeriesSidebar() {
    const container = document.getElementById('series-sidebar-body');
    if (!container) return;

    const seriesCounts = {};
    state.productsDatabase.forEach(p => {
        const matchCat = (state.activeCategory === 'all') || (p.category === state.activeCategory);
        if (!matchCat) return;
        if (Array.isArray(p.series)) {
            p.series.forEach(tag => {
                if (tag) seriesCounts[tag] = (seriesCounts[tag] || 0) + 1;
            });
        }
    });

    const sortedTags = Object.keys(seriesCounts).sort((a, b) => seriesCounts[b] - seriesCounts[a]);

    if (state.activeSeries !== 'all' && !seriesCounts[state.activeSeries]) {
        state.activeSeries = 'all';
        const indicator = document.getElementById('active-series-indicator');
        if (indicator) indicator.classList.add('hidden');
    }

    container.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.onclick = () => selectSeries('all');
    allBtn.className = state.activeSeries === 'all'
        ? 'px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-stone-900 text-white flex items-center gap-1.5 transition text-left'
        : 'px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center gap-1.5 transition text-left';
    allBtn.innerHTML = `<span>🏷️ 全部系列</span>`;
    container.appendChild(allBtn);

    if (sortedTags.length === 0) {
        const emptyTip = document.createElement('div');
        emptyTip.className = 'text-[11px] text-stone-400 px-2 py-1';
        emptyTip.innerText = '目前尚無系列標籤';
        container.appendChild(emptyTip);
        return;
    }

    sortedTags.forEach(tag => {
        const isSelected = state.activeSeries === tag;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.onclick = () => selectSeries(tag);
        btn.className = isSelected
            ? 'px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-amber-500 text-white shadow-xs flex items-center gap-1.5 transition text-left'
            : 'px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-medium bg-stone-50 hover:bg-amber-50 text-stone-700 hover:text-amber-900 border border-stone-200/80 flex items-center gap-1.5 transition text-left';
        btn.innerHTML = `
            <span class="truncate"># ${escapeHtml(tag)}</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isSelected ? 'bg-white/25 text-white' : 'bg-stone-200 text-stone-700'}">${seriesCounts[tag]}</span>
        `;
        container.appendChild(btn);
    });
}

// ==================== 商品顯示 ====================
export function toggleHideSoldOut(checked) {
    try {
        localStorage.setItem('pa_hide_soldout', checked ? '1' : '0');
    } catch (e) {}
    renderProducts();
}

export function selectCategory(catKey) {
    state.activeCategory = catKey;
    document.querySelectorAll('.cat-pill').forEach(btn => {
        btn.className = "cat-pill whitespace-nowrap flex-shrink-0 px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center space-x-1 sm:space-x-1.5 bg-stone-100 text-stone-700 hover:bg-stone-200";
        const badge = btn.querySelector('span[id^="badge-count-"]');
        if (badge) badge.className = "text-[9px] sm:text-[10px] bg-stone-300 text-stone-800 px-1.5 py-0.2 rounded-full";
    });
    const activeBtn = document.getElementById(`cat-btn-${catKey}`);
    if (activeBtn) {
        activeBtn.className = "cat-pill whitespace-nowrap flex-shrink-0 px-2 py-1 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center space-x-1 sm:space-x-1.5 bg-amber-500 text-white shadow-sm shadow-amber-200";
        const activeBadge = activeBtn.querySelector('span[id^="badge-count-"]');
        if (activeBadge) activeBadge.className = "text-[9px] sm:text-[10px] bg-white/20 text-white px-1.5 py-0.2 rounded-full";
    }
    renderSeriesSidebar();
    renderProducts();
}

export function updateCategoryBadges() {
    const counts = { all: state.productsDatabase.length, doll: 0, keychain: 0, decor: 0, home: 0 };
    state.productsDatabase.forEach(p => {
        if (counts[p.category] !== undefined) counts[p.category]++;
    });
    const allBadge = document.getElementById('badge-count-all');
    if (allBadge) allBadge.innerText = counts.all;
    document.getElementById('badge-count-doll').innerText = counts.doll;
    document.getElementById('badge-count-keychain').innerText = counts.keychain;
    document.getElementById('badge-count-decor').innerText = counts.decor;
    document.getElementById('badge-count-home').innerText = counts.home;
}

export function switchCardImage(prodName, newIndex) {
    const prod = state.productsDatabase.find(p => p.name === prodName);
    if (!prod) return;
    const imgs = getProductImages(prod);
    if (imgs.length <= 1) return;

    const safeIdx = (newIndex + imgs.length) % imgs.length;
    state.cardImageIndices[prodName] = safeIdx;

    const imgEl = document.querySelector(`[data-card-img="${CSS.escape(prodName)}"]`);
    const counterEl = document.querySelector(`[data-card-counter="${CSS.escape(prodName)}"]`);
    const dots = document.querySelectorAll(`[data-card-dot="${CSS.escape(prodName)}"]`);

    if (imgEl) imgEl.src = imgs[safeIdx];
    if (counterEl) counterEl.innerText = `${safeIdx + 1}/${imgs.length}`;
    dots.forEach((dot, idx) => {
        dot.className = idx === safeIdx
            ? "w-2 h-1.5 rounded-full bg-amber-400 transition-all"
            : "w-1.5 h-1.5 rounded-full bg-white/75 transition-all";
    });
}


// ==================== 規格選項（同品名不同款式合併一張卡） ====================
// 命名規則：「品名-款式」，同品名且至少 2 款自動合併；試算表仍是各款獨立 SKU，
// 名額/庫存各自扣減，購物車與後端完全不變。單一商品含「-」不會被合併。
export function splitVariantName(name) {
    const idx = String(name || '').lastIndexOf('-');
    if (idx <= 0 || idx === name.length - 1) return null;
    return { base: name.slice(0, idx), variant: name.slice(idx + 1) };
}

export function getVariantGroup(product) {
    const split = splitVariantName(product && product.name);
    if (!split) return [product];
    const group = state.productsDatabase.filter(p => {
        const sp = splitVariantName(p.name);
        return sp && sp.base === split.base && p.type === product.type;
    });
    return group.length > 1 ? group : [product];
}

export function renderProducts() {
    syncActiveSeriesBar();
    const grid = document.getElementById('products-grid');
    if (state.isProductsLoading) {
        grid.innerHTML = `
            <div class="col-span-full py-16 text-center text-stone-500 bg-white rounded-2xl border border-stone-200 space-y-2">
                <i class="ph ph-spinner animate-spin text-3xl text-amber-600"></i>
                <p class="text-xs font-medium">⏳ 正在連線最新選品庫存...</p>
            </div>
        `;
        return;
    }

    const searchVal = document.getElementById('product-search').value.toLowerCase().trim();
    const typeFilter = document.getElementById('type-filter').value;
    const sortFilter = document.getElementById('sort-filter') ? document.getElementById('sort-filter').value : 'newest';
    const hideSoldOut = document.getElementById('hide-soldout-filter') ? document.getElementById('hide-soldout-filter').checked : false;
    grid.innerHTML = '';

    const indexedProducts = state.productsDatabase.map((item, idx) => ({ ...item, _listOrder: idx }));

    const filtered = indexedProducts.filter(item => {
        const matchCat = (state.activeCategory === 'all') || (item.category === state.activeCategory);
        const matchSeries = (state.activeSeries === 'all') || (Array.isArray(item.series) && item.series.includes(state.activeSeries));
        const matchType = (typeFilter === 'all') || (item.type === typeFilter);
        const seriesText = Array.isArray(item.series) ? item.series.join(' ').toLowerCase() : '';
        const matchSearch = item.name.toLowerCase().includes(searchVal) || item.description.toLowerCase().includes(searchVal) || seriesText.includes(searchVal);
        const matchStock = !hideSoldOut || (getRemainingStock(item) > 0);
        return matchCat && matchSeries && matchType && matchSearch && matchStock;
    });

    filtered.sort((a, b) => {
        // 售完排序與顯示共用同一定義（見 isSoldOutProduct）：庫存 <= 0 就是售完，預購也一樣。
        const aSoldOut = isSoldOutProduct(a);
        const bSoldOut = isSoldOutProduct(b);

        if (aSoldOut !== bSoldOut) {
            return aSoldOut ? 1 : -1;
        }

        if (sortFilter === 'newest') {
            return b._listOrder - a._listOrder;
        } else if (sortFilter === 'oldest') {
            return a._listOrder - b._listOrder;
        } else if (sortFilter === 'price_asc') {
            return (Number(a.price) || 0) - (Number(b.price) || 0);
        } else if (sortFilter === 'price_desc') {
            return (Number(b.price) || 0) - (Number(a.price) || 0);
        }
        return 0;
    });

    if (filtered.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full py-12 text-center text-stone-400 bg-white rounded-2xl border border-dashed border-stone-300">
                <i class="ph ph-magnifying-glass text-3xl mb-1 text-stone-300"></i>
                <p class="text-xs">此條件下暫無商品</p>
            </div>
        `;
        return;
    }

    // 同品名多款式合併成一張卡，代表款優先選未售完者
    const displayItems = [];
    const seenGroups = new Set();
    filtered.forEach(item => {
        const group = getVariantGroup(item);
        if (group.length > 1) {
            const base = splitVariantName(item.name).base;
            if (seenGroups.has(base)) return;
            seenGroups.add(base);
            const inFiltered = group.filter(g => filtered.some(f => f.name === g.name));
            const rep = inFiltered.find(g => !isSoldOutProduct(g)) || inFiltered[0] || item;
            displayItems.push({ ...rep, _variants: group });
        } else {
            displayItems.push({ ...item, _variants: [item] });
        }
    });

    displayItems.forEach(p => {
        const variants = p._variants || [p];
        const isGroup = variants.length > 1;
        const displayName = isGroup ? splitVariantName(p.name).base : p.name;
        const isPreorder = p.type === 'preorder';
        const remaining = isGroup
            ? variants.reduce((sum, v) => sum + Math.max(0, getRemainingStock(v)), 0)
            : getRemainingStock(p);
        // 售完 = 庫存 <= 0 且非預購。預購商品即使庫存為 0，仍維持預購顯示與價格。
        const isSoldOut = isGroup ? variants.every(v => isSoldOutProduct(v)) : isSoldOutProduct(p);
        const stockDisplayText = isSoldOut
            ? '⚡ 已售完 (剩 0 件)'
            : isGroup
                ? `${isPreorder ? '✈️ 海外預購' : '現貨 24H 寄出'} (${variants.length} 款可選 · 共剩 ${remaining} 件)`
                : isPreorder
                    ? `✈️ 海外預購 (剩 ${remaining} 件)`
                    : `現貨 24H 寄出 (剩 ${remaining} 件)`;
        const groupPrices = variants.map(v => Number(v.price) || 0);
        const priceDisplay = isGroup && Math.min(...groupPrices) !== Math.max(...groupPrices)
            ? `NT$${Math.min(...groupPrices).toLocaleString()} 起`
            : `NT$${p.price.toLocaleString()}`;

        const imgs = getProductImages(p);
        const hasMultiple = imgs.length > 1;
        const curIdx = Math.min(state.cardImageIndices[p.name] || 0, imgs.length - 1);
        const escapedNameAttr = p.name.replace(/"/g, '&quot;');

        const seriesBadgesHtml = (Array.isArray(p.series) && p.series.length > 0)
            ? `<div class="flex flex-wrap gap-1 mb-1">
                ${p.series.map(tag => `<span class="text-[9px] bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.2 rounded font-medium">#${escapeHtml(tag)}</span>`).join('')}
               </div>`
            : '';

        const card = document.createElement('div');
        card.className = `group bg-white rounded-xl border border-stone-200/90 overflow-hidden shadow-xs transition-all flex flex-col select-none ${
            isSoldOut ? 'opacity-70' : 'hover:shadow-md hover:border-amber-400'
        }`;

        const imgBox = document.createElement('div');
        imgBox.className = "relative w-full aspect-square overflow-hidden bg-stone-100 cursor-zoom-in";

        let touchStartX = 0;
        let touchMoved = false;

        imgBox.addEventListener('touchstart', (e) => {
            touchStartX = e.touches[0].clientX;
            touchMoved = false;
        }, { passive: true });

        imgBox.addEventListener('touchmove', (e) => {
            if (Math.abs(e.touches[0].clientX - touchStartX) > 12) {
                touchMoved = true;
            }
        }, { passive: true });

        imgBox.addEventListener('touchend', (e) => {
            const diffX = e.changedTouches[0].clientX - touchStartX;
            if (hasMultiple && Math.abs(diffX) > 35) {
                const current = state.cardImageIndices[p.name] || 0;
                switchCardImage(p.name, diffX < 0 ? current + 1 : current - 1);
            }
        });

        imgBox.addEventListener('click', () => {
            if (!touchMoved) {
                openGalleryModal(p.name, state.cardImageIndices[p.name] || 0);
            }
        });

        const dotsHtml = hasMultiple
            ? `<div class="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center space-x-1 bg-stone-900/50 backdrop-blur-xs px-2 py-1 rounded-full">
                ${imgs.map((_, idx) => `<span data-card-dot="${escapedNameAttr}" class="${idx === curIdx ? 'w-2 h-1.5 bg-amber-400' : 'w-1.5 h-1.5 bg-white/75'} rounded-full transition-all"></span>`).join('')}
               </div>`
            : '';

        const multiBadgeHtml = hasMultiple
            ? `<div class="absolute top-2 right-2 bg-stone-900/75 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded-md shadow-sm flex items-center space-x-1 backdrop-blur-xs">
                 <i class="ph ph-images text-xs text-amber-300"></i>
                 <span data-card-counter="${escapedNameAttr}">${curIdx + 1}/${imgs.length}</span>
               </div>`
            : `<div class="absolute bottom-2 right-2 bg-stone-900/60 text-white p-1.5 rounded-lg opacity-80 group-hover:opacity-100 transition">
                 <i class="ph ph-magnifying-glass-plus text-xs"></i>
               </div>`;

        imgBox.innerHTML = `
            <img loading="lazy" decoding="async" data-card-img="${escapedNameAttr}" src="${imgs[curIdx]}" alt="${escapedNameAttr}" class="w-full h-full object-cover ${isSoldOut ? 'grayscale' : 'group-hover:scale-105'} transition-transform duration-300" onerror="this.src='https://placehold.co/400x400/fff7ed/9a3412?text=Pika__Ann'">
            <div class="absolute top-2 left-2">
                ${isSoldOut
                    ? `<span class="bg-stone-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-sm flex items-center space-x-1">
                         <span>已售完</span>
                       </span>`
                    : isPreorder 
                        ? `<span class="bg-amber-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-sm flex items-center space-x-1">
                             <i class="ph ph-airplane-tilt"></i><span>海外預購</span>
                           </span>`
                        : `<span class="bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-sm flex items-center space-x-1 badge-pulse">
                             <i class="ph ph-lightning"></i><span>現貨</span>
                           </span>`
                }
            </div>
            ${multiBadgeHtml}
            ${dotsHtml}
        `;

        const infoBox = document.createElement('div');
        infoBox.className = `p-3 flex-1 flex flex-col justify-between space-y-2 ${
            isSoldOut ? 'cursor-not-allowed' : 'cursor-pointer active:bg-amber-50/70'
        }`;

        if (!isSoldOut) {
            infoBox.onclick = isGroup
                ? () => openGalleryModal(p.name, state.cardImageIndices[p.name] || 0)
                : () => addToCartByName(p.name);
        }

        infoBox.innerHTML = `
            <div>
                ${seriesBadgesHtml}
                <h3 class="font-bold text-xs text-stone-900 line-clamp-2 leading-snug group-hover:text-amber-700 transition" title="${escapedNameAttr}">
                    ${escapeHtml(displayName)}
                </h3>
                <p class="text-[11px] text-stone-500 mt-1 line-clamp-1">${escapeHtml(p.description)}</p>
                <p class="text-[11px] font-semibold mt-1.5 ${isSoldOut ? 'text-stone-400' : (isPreorder ? 'text-amber-700' : 'text-emerald-700')}">${stockDisplayText}</p>
            </div>
            <div class="pt-2 border-t border-stone-100 flex items-center justify-between gap-1">
                ${isSoldOut
                    ? `<div><span class="text-sm font-bold text-stone-500">已售完</span></div>`
                    : `<div>
                    ${p.originalPrice > p.price ? `<span class="text-[10px] text-stone-400 line-through block leading-none">NT$${p.originalPrice}</span>` : ''}
                    <span class="text-sm font-bold text-stone-900 font-mono">${priceDisplay}</span>
                </div>`}
                <span class="${isSoldOut ? 'bg-stone-200 text-stone-500' : 'bg-stone-900 group-hover:bg-amber-600 text-white'} text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition shadow-xs flex items-center space-x-1">
                    <i class="ph ph-bag-simple-bold"></i>
                    <span>${isSoldOut ? '售完' : (isGroup ? '選規格' : '加入')}</span>
                </span>
            </div>
        `;

        card.appendChild(imgBox);
        card.appendChild(infoBox);
        grid.appendChild(card);
    });
}

// ==================== 全螢幕大圖燈箱 (Lightbox) ====================
export function openGalleryModal(productName, startIndex = 0, opts = {}) {
    const prod = state.productsDatabase.find(p => p.name === productName);
    if (!prod) return;

    trackStoreView('product', prod.name, prod.id || '');

    state.activeGalleryProduct = prod;
    const imgs = getProductImages(prod);
    state.activeGalleryIndex = Math.max(0, Math.min(startIndex, imgs.length - 1));

    const remaining = getRemainingStock(prod);
    // 售完 = 庫存 <= 0，預購也一樣（見 isSoldOutProduct）。
    const isSoldOut = isSoldOutProduct(prod);

    // 深連結：開燈箱時把 ?product= 寫入網址（保留 UTM 等參數）；
    // 由載入自動開啟或上一頁／下一頁觸發時不重寫，避免歷史紀錄循環。
    if (opts.updateUrl !== false) writeProductUrl(prod);

    document.getElementById('gallery-title').innerText = prod.name;
    document.getElementById('gallery-desc').innerText = prod.description || '正品代購選品';
    // 售完顯示「已售完」，不顯示價格；非售完時補上原價（與列表卡片一致），
    // 原價在上、較小、淺灰、刪除線，特價在下、較大、黑色粗體。
    const galleryPriceEl = document.getElementById('gallery-price');
    if (isSoldOut) {
        galleryPriceEl.innerHTML = `<span class="text-base font-bold text-stone-500">已售完</span>`;
    } else if (prod.originalPrice > prod.price) {
        galleryPriceEl.innerHTML = `<span class="text-xs text-stone-400 line-through block leading-none">NT$${prod.originalPrice}</span><span class="text-base font-bold text-stone-900 font-mono">NT$${prod.price.toLocaleString()}</span>`;
    } else {
        galleryPriceEl.innerText = `NT$${prod.price.toLocaleString()}`;
    }
    document.getElementById('gallery-stock').innerText = isSoldOut
        ? '⚡ 已售完'
        : prod.type === 'preorder'
            ? `✈️ 海外預購 (剩 ${remaining} 件)`
            : `現貨剩 ${remaining} 件`;

    const seriesBox = document.getElementById('gallery-series-tags');
    if (seriesBox) {
        seriesBox.innerHTML = (Array.isArray(prod.series) && prod.series.length > 0)
            ? prod.series.map(tag => `<span class="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold">#${escapeHtml(tag)}</span>`).join('')
            : '';
    }

    // 規格選項：同品名多款式時顯示款式按鈕，點選切換該款價格/名額
    const variantBox = document.getElementById('gallery-variants');
    if (variantBox) {
        const group = getVariantGroup(prod);
        if (group.length > 1) {
            variantBox.classList.remove('hidden');
            variantBox.innerHTML = `<p class="text-[11px] font-bold text-stone-700 mb-1.5">選擇規格</p><div class="flex flex-wrap gap-1.5"></div>`;
            const chipWrap = variantBox.querySelector('div');
            group.forEach(v => {
                const vSplit = splitVariantName(v.name);
                const vSoldOut = isSoldOutProduct(v);
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.disabled = vSoldOut;
                chip.className = v.name === prod.name
                    ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-stone-900 text-white border border-stone-900'
                    : vSoldOut
                        ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-stone-100 text-stone-400 border border-stone-200 line-through cursor-not-allowed'
                        : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-stone-700 border border-stone-300 hover:border-amber-500 hover:text-amber-700 transition';
                chip.textContent = vSoldOut ? `${vSplit.variant}（售完）` : `${vSplit.variant}（剩 ${getRemainingStock(v)}）`;
                chip.onclick = () => openGalleryModal(v.name, 0);
                chipWrap.appendChild(chip);
            });
        } else {
            variantBox.classList.add('hidden');
            variantBox.innerHTML = '';
        }
    }

    const addBtn = document.getElementById('gallery-add-btn');
    if (isSoldOut) {
        addBtn.disabled = true;
        addBtn.className = "w-full py-3 rounded-xl bg-stone-300 text-stone-500 text-xs font-bold cursor-not-allowed flex items-center justify-center space-x-1.5";
        addBtn.innerHTML = `<span>此商品已售完</span>`;
        addBtn.onclick = null;
    } else {
        addBtn.disabled = false;
        addBtn.className = "w-full py-3 rounded-xl bg-stone-900 hover:bg-amber-600 text-white text-xs font-bold transition shadow flex items-center justify-center space-x-1.5";
        addBtn.innerHTML = `<i class="ph ph-shopping-bag-open text-base"></i><span>加入購物車 (NT$${prod.price.toLocaleString()})</span>`;
        addBtn.onclick = () => {
            addToCartByName(prod.name);
            closeGalleryModal();
        };
    }

    const hasMultiple = imgs.length > 1;
    document.getElementById('gallery-prev-btn').classList.toggle('hidden', !hasMultiple);
    document.getElementById('gallery-next-btn').classList.toggle('hidden', !hasMultiple);
    document.getElementById('gallery-thumbs').classList.toggle('hidden', !hasMultiple);

    renderGallerySlide();
    document.getElementById('gallery-modal').classList.remove('hidden');
}

export function renderGallerySlide() {
    if (!state.activeGalleryProduct) return;
    const imgs = getProductImages(state.activeGalleryProduct);
    const total = imgs.length;

    document.getElementById('gallery-counter').innerText = `${state.activeGalleryIndex + 1} / ${total}`;
    document.getElementById('gallery-main-img').src = imgs[state.activeGalleryIndex];

    const thumbsContainer = document.getElementById('gallery-thumbs');
    thumbsContainer.innerHTML = '';
    if (total > 1) {
        imgs.forEach((url, idx) => {
            const btn = document.createElement('button');
            btn.className = `w-14 h-14 rounded-lg overflow-hidden border-2 flex-shrink-0 transition ${
                idx === state.activeGalleryIndex ? 'border-amber-500 scale-105 shadow-xs' : 'border-transparent opacity-60 hover:opacity-100'
            }`;
            btn.onclick = () => {
                state.activeGalleryIndex = idx;
                renderGallerySlide();
            };
            btn.innerHTML = `<img src="${url}" class="w-full h-full object-cover">`;
            thumbsContainer.appendChild(btn);
        });
    }
}

export function stepGallery(delta) {
    if (!state.activeGalleryProduct) return;
    const imgs = getProductImages(state.activeGalleryProduct);
    if (imgs.length <= 1) return;
    state.activeGalleryIndex = (state.activeGalleryIndex + delta + imgs.length) % imgs.length;
    renderGallerySlide();
}

export function closeGalleryModal(opts = {}) {
    document.getElementById('gallery-modal').classList.add('hidden');
    state.activeGalleryProduct = null;
    // 關燈箱時還原為首頁網址，移除 product 參數、保留 UTM；
    // 由上一頁／下一頁觸發時不重寫，避免歷史紀錄循環。
    if (opts.updateUrl !== false) restoreHomepageUrl();
}

// 原為 IIFE（載入時立即執行）；改為具名匯出函式，由 app.js 在 DOM 就緒後呼叫一次。
export function initGallerySwipe() {
    const touchArea = document.getElementById('gallery-touch-area');
    if (!touchArea) return;
    let startX = 0;
    touchArea.addEventListener('touchstart', (e) => {
        startX = e.touches[0].clientX;
    }, { passive: true });
    touchArea.addEventListener('touchend', (e) => {
        const diffX = e.changedTouches[0].clientX - startX;
        if (Math.abs(diffX) > 40) {
            stepGallery(diffX < 0 ? 1 : -1);
        }
    });
}

// ==================== 商品同步 ====================
export async function syncProductsFromSheet() {
    if (!state.googleSheetUrl || !state.googleSheetUrl.includes('/exec')) {
        state.isProductsLoading = false;
        applySeriesFromUrl();
        renderSeriesSidebar();
        renderProducts();
        updateProductJsonLd();
        openProductFromUrl();
        return;
    }
    try {
        const data = await fetchProducts();
        if (data && data.status === 'success' && Array.isArray(data.products)) {
            state.productsDatabase = data.products;
        }
    } catch (err) {
        console.warn("⚠️ 無法自動同步商品庫存:", err);
    } finally {
        state.isProductsLoading = false;
        updateCategoryBadges();
        applySeriesFromUrl();
        renderSeriesSidebar();
        renderProducts();
        updateProductJsonLd();
        // 深連結：商品同步完成後，若網址有 ?product= 且找得到商品，
        // 自動開啟該商品燈箱；找不到時靜默顯示首頁，不報錯。
        openProductFromUrl();
    }
}
