// analytics.js — GA4 載入與自我排除
// 只在正式站 yuanklc.github.io 載入，localhost / 本機檔案不載入，
// 避免開發、分支測試污染正式流量。
// 自我排除有兩層：
//   1. GA4 後台的「內部流量」篩選（依 IP，見 GA4 設定步驟）
//   2. 本機 opt-out：造訪任一頁加上 ?optout=1，即在該瀏覽器寫入
//      localStorage 'ga_opt_out'='1'，之後不再載入 GA4。
//      適用 IP 會變的情況（手機網路、助理的雲端瀏覽器）。
// 造訪 ?optin=1 可清除 opt-out，恢復追蹤。

import { GA_MEASUREMENT_ID } from './config.js';

export function initAnalytics() {
    try {
        const params = new URLSearchParams(window.location.search);

        if (params.get('optout') === '1') {
            try { localStorage.setItem('ga_opt_out', '1'); localStorage.setItem('pa_opt_out', '1'); } catch (e) {}
            return;
        }
        if (params.get('optin') === '1') {
            try { localStorage.removeItem('ga_opt_out'); localStorage.removeItem('pa_opt_out'); } catch (e) {}
        }
        if (localStorage.getItem('ga_opt_out') === '1') return;
        if (localStorage.getItem('pa_opt_out') === '1') return;

        if (!GA_MEASUREMENT_ID || !GA_MEASUREMENT_ID.startsWith('G-')) return;

        const host = window.location.hostname;
        if (host !== 'yuanklc.github.io') return;

        // GA4 官方 opt-out 旗標（與 localStorage 雙重保險）
        window['ga-disable-' + GA_MEASUREMENT_ID] = false;

        const script = document.createElement('script');
        script.async = true;
        script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID);
        document.head.appendChild(script);

        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', GA_MEASUREMENT_ID);
    } catch (e) {
        // 追蹤失敗絕不能影響購物流程，靜默略過
    }
}

// 手動開關（瀏覽器主控台可用）：
//   window.pikaOptOutAnalytics()  之後不再追蹤
//   window.pikaOptInAnalytics()   恢復追蹤
window.pikaOptOutAnalytics = function () {
    try { localStorage.setItem('ga_opt_out', '1'); localStorage.setItem('pa_opt_out', '1'); } catch (e) {}
    if (GA_MEASUREMENT_ID) window['ga-disable-' + GA_MEASUREMENT_ID] = true;
};
window.pikaOptInAnalytics = function () {
    try { localStorage.removeItem('ga_opt_out'); localStorage.removeItem('pa_opt_out'); } catch (e) {}
    if (GA_MEASUREMENT_ID) window['ga-disable-' + GA_MEASUREMENT_ID] = false;
};
