// app.js — 應用程式進入點（entry module）
// 來源：/tmp/pika-repo/index.html 原始行 2526-2575（window.onload）。
// 修正已套用：接線 copyProductLink（window 橋接）、
// 註冊 popstate 監聽（handleDeepLinkPopState）；其餘 onload 邏輯原樣保留。
// 適應 ES 模組的唯一改動：原本的裸全域變數改為 state.xxx，
// 常數與跨模組函式改為 import；window.onload 本體逐行保留。
//
// 為何需要 window.* 橋接：
// ES 模組的頂層宣告不會成為全域變數，但 index.html 內仍有大量
// 行內 onclick="..."/onsubmit="..."（例如 onclick="switchTab('store')"、
// onsubmit="submitOrder(event)"、renderOrdersTable 產生的
// onchange="changeOrderStatus(...)"）。瀏覽器執行這些行內處理器時，
// 只會在全域作用域（window）找函式，找不到就會報錯、按鈕失效。
// 因此本檔把所有行內處理器會用到的函式逐一掛到 window 上，
// 函式本身仍由各模組 export、邏輯不變；待 HTML 改為 addEventListener
// 後，這段橋接即可移除。
// 匯入來源（已與已建立的同目錄模組實際 export 核對一致；
// 與任務書假設不同的三處已按實際情況調整，見下方標註）：
//   - api.js：trackView（原始函式名 trackStoreView；以
//     `trackView as trackStoreView` 別名匯入，onload 呼叫寫法不變）
//   - products.js：selectCategory、updateCategoryBadges、renderProducts、
//     toggleHideSoldOut、toggleSeriesSidebar、selectSeries、switchCardImage、
//     openGalleryModal、closeGalleryModal、stepGallery、initGallerySwipe、
//     syncProductsFromSheet（核對後確認 syncProductsFromSheet 位於
//     products.js 而非 api.js）
//   - cart.js：updateCartUI、addToCartByName、updateCartQtyByName、
//     setCheckoutMode（核對後確認 setCheckoutMode 位於 cart.js）
//   - checkout.js：toggleCartModal（核對後確認其位於 checkout.js 而非
//     cart.js）、toggleCheckoutModal、submitOrder、closeSuccessModal、
//     copyBankInfo、handleCartProceed、closeMyshipConfirmModal、
//     recopyMyshipDetail、executeMyshipReserveAndRedirect
//   - admin.js：本任務產出的 13 個 export（見下方）

import { MY_LINE_OA_ID } from './config.js';
import { initAnalytics } from './analytics.js';
import { state } from './state.js';
import { trackView as trackStoreView } from './api.js';
import {
    selectCategory,
    updateCategoryBadges,
    renderProducts,
    toggleHideSoldOut,
    toggleSeriesSidebar,
    selectSeries,
    openSeriesSection,
    switchCardImage,
    openGalleryModal,
    closeGalleryModal,
    stepGallery,
    initGallerySwipe,
    syncProductsFromSheet,
    copyProductLink,
    handleDeepLinkPopState
} from './products.js';
import {
    updateCartUI,
    addToCartByName,
    updateCartQtyByName,
    setCheckoutMode
} from './cart.js';
import {
    toggleCartModal,
    toggleCheckoutModal,
    submitOrder,
    closeSuccessModal,
    copyBankInfo,
    handleCartProceed,
    closeMyshipConfirmModal,
    recopyMyshipDetail,
    executeMyshipReserveAndRedirect
} from './checkout.js';
import {
    toggleOrderLookupModal,
    handleBuyerOrderLookup,
    handleSecretAdminClick,
    closeAdminAuthModal,
    handleAdminLogin,
    lockAdminMode,
    switchTab,
    setOrderTab,
    changeOrderStatus,
    refreshOrdersFromSheet,
    saveAdminSettings,
    testConnectionToSheet,
    toggleFaqModal
} from './admin.js';

// ---- window.* 橋接：供 index.html 行內 onclick / onsubmit 使用 ----
// admin.js（13 個）
window.handleSecretAdminClick = handleSecretAdminClick;
window.switchTab = switchTab;
window.toggleOrderLookupModal = toggleOrderLookupModal;
window.toggleFaqModal = toggleFaqModal;
window.testConnectionToSheet = testConnectionToSheet;
window.saveAdminSettings = saveAdminSettings;
window.refreshOrdersFromSheet = refreshOrdersFromSheet;
window.setOrderTab = setOrderTab;
window.handleBuyerOrderLookup = handleBuyerOrderLookup;
window.handleAdminLogin = handleAdminLogin;
window.closeAdminAuthModal = closeAdminAuthModal;
window.lockAdminMode = lockAdminMode;
window.changeOrderStatus = changeOrderStatus;
// products.js
window.selectCategory = selectCategory;
window.renderProducts = renderProducts;
window.toggleHideSoldOut = toggleHideSoldOut;
window.toggleSeriesSidebar = toggleSeriesSidebar;
window.closeGalleryModal = closeGalleryModal;
window.stepGallery = stepGallery;
window.switchCardImage = switchCardImage;
window.selectSeries = selectSeries;
window.openSeriesSection = openSeriesSection;
window.openGalleryModal = openGalleryModal;
window.copyProductLink = copyProductLink;
// cart.js
window.toggleCartModal = toggleCartModal;
window.addToCartByName = addToCartByName;
window.updateCartQtyByName = updateCartQtyByName;
// checkout.js
window.closeMyshipConfirmModal = closeMyshipConfirmModal;
window.recopyMyshipDetail = recopyMyshipDetail;
window.executeMyshipReserveAndRedirect = executeMyshipReserveAndRedirect;
window.toggleCheckoutModal = toggleCheckoutModal;
window.submitOrder = submitOrder;
window.closeSuccessModal = closeSuccessModal;
window.copyBankInfo = copyBankInfo;
window.setCheckoutMode = setCheckoutMode;
window.handleCartProceed = handleCartProceed;

// ---- 畫廊左右滑動：原始為立即執行函式（原始行 1607-1621），在 script
// 載入時直接執行；products.js 已將其改為具名 export initGallerySwipe，
// 在此於 window.onload 指派前呼叫，執行時機與原始 IIFE 一致
// （模組為 deferred，DOM 已解析完成）。
// ---- 深連結：上一頁／下一頁依網址的 ?product= 開關燈箱 ----
// 監聽器在模組載入（deferred，DOM 已解析）時註冊；
// 商品同步完成後由 syncProductsFromSheet 內的 openProductFromUrl()
// 處理初次載入的 ?product=，此處只處理之後的 popstate。
window.addEventListener('popstate', handleDeepLinkPopState);

initGallerySwipe();
initAnalytics();

window.onload = function () {
    const baseLineUrl = `https://line.me/R/ti/p/${MY_LINE_OA_ID}`;
    ['top-line-link', 'nav-line-link', 'footer-line-link'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.href = baseLineUrl;
    });

    const cachedSheetUrl = localStorage.getItem('pa_sheet_url');
    if (cachedSheetUrl && cachedSheetUrl.includes('/exec')) {
        state.googleSheetUrl = cachedSheetUrl;
    }
    const cachedMyshipUrl = localStorage.getItem('pa_myship_url');
    if (cachedMyshipUrl && cachedMyshipUrl.startsWith('http')) {
        state.myshipStoreUrl = cachedMyshipUrl;
    }

    const input = document.getElementById('sheet-app-url');
    if (input && state.googleSheetUrl) input.value = state.googleSheetUrl;
    const myshipInput = document.getElementById('myship-store-url');
    if (myshipInput && state.myshipStoreUrl) myshipInput.value = state.myshipStoreUrl;

    try {
        const savedBuyer = JSON.parse(localStorage.getItem('pa_buyer_info') || '{}');
        if (savedBuyer.name) document.getElementById('cust-name').value = savedBuyer.name;
        if (savedBuyer.phone) document.getElementById('cust-phone').value = savedBuyer.phone;
        if (savedBuyer.lineId) document.getElementById('cust-line').value = savedBuyer.lineId;
        if (savedBuyer.storeName) document.getElementById('cust-store').value = savedBuyer.storeName;
    } catch (e) {}

    // 還原「隱藏售完」開關上次狀態
    try {
        const savedHideSoldOut = localStorage.getItem('pa_hide_soldout') === '1';
        const hideCheckbox = document.getElementById('hide-soldout-filter');
        if (hideCheckbox) hideCheckbox.checked = savedHideSoldOut;
    } catch (e) {}

    // 依裝置螢幕寬度設定「系列標籤快選」初始展開或收合狀態
    const seriesBody = document.getElementById('series-sidebar-body');
    const seriesIcon = document.getElementById('series-chevron-icon');
    if (seriesBody) seriesBody.classList.toggle('hidden', !state.isSeriesSidebarOpen);
    if (seriesIcon) seriesIcon.style.transform = state.isSeriesSidebarOpen ? 'rotate(0deg)' : 'rotate(180deg)';

    selectCategory('all');
    updateCategoryBadges();
    updateCartUI();
    syncProductsFromSheet();
    trackStoreView('page');
};
