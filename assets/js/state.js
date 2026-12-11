// state.js — 單一可變 state 物件，收納原始全域變數
// 來源：/tmp/pika-repo/index.html 原始行 874-875、891-907
// 拆分任務 Part B：僅搬移，不做任何修正。
// 注意：各模組須以 `state.xxx` 存取（取代原本的裸全域變數），
// 重新賦值請寫 `state.cart = [...]`，勿用解構後再賦值，以免脫離同一物件。
//
// 關於 isSeriesSidebarOpen：原始行 893 為 `window.innerWidth >= 1024`，
// 需 window 才能求值。此處保留相同寫法（以 typeof window 守衛，
// 非瀏覽器環境時預設 false）；app.js 於 window.onload 時可再依裝置
// 寬度覆寫 state.isSeriesSidebarOpen，行為與原始 onload（行 2565-2568）一致。

import { DEFAULT_SHEET_URL, MYSHIP_INSTOCK_URL } from './config.js';

export const state = {
    productsDatabase: [],
    isProductsLoading: true,

    activeCategory: 'all',
    activeSeries: 'all',
    isSeriesSidebarOpen: (typeof window !== 'undefined') ? window.innerWidth >= 1024 : false,

    cart: [],
    orders: [],
    viewStatsByDate: [],
    currentOrderTab: 'ALL',

    isAdminLoggedIn: false,
    adminClickTimer: null,
    adminClickCount: 0,

    googleSheetUrl: DEFAULT_SHEET_URL,
    myshipStoreUrl: MYSHIP_INSTOCK_URL,

    selectedInstockMode: 'myship_direct',
    pendingMyshipPayload: null,

    cardImageIndices: {},
    activeGalleryProduct: null,
    activeGalleryIndex: 0
};
