// config.js — 靜態常數，來源：/tmp/pika-repo/index.html 原始行 870-889、908-914
// 拆分任務 Part B：僅搬移，不做任何修正（不含 NT$0、深連結、XSS 修正）。
// 敏感值說明：以下端點網址與 LINE OA ID 為原始碼中已公開寫死的設定值，
// 拆分後為維持功能必須原樣保留；未包含任何密碼或帳號。

export const DEFAULT_SHEET_URL = 'https://script.google.com/macros/s/AKfycbxhcuPL99aT5FRGvnlWw7-hsu-HQQOJGIHey4nB5wfRZrYlfHSETxMmE4BMxYBeEfE/exec';
export const MYSHIP_INSTOCK_URL = "https://myship.7-11.com.tw/cart/easy/GM2612020543239";
export const MYSHIP_PREORDER_URL = "https://myship.7-11.com.tw/general/detail/GM2508203564365";

export const SHIPPING_FEE_MYSHIP = 38;
export const SHIPPING_FEE_BANK = 60;
export const FREE_SHIPPING_MYSHIP = 1500;
export const FREE_SHIPPING_BANK = 2000;

export const MY_LINE_OA_ID = '@730clyju';

// GA4 測量 ID，格式 G-XXXXXXXXXX。填入後才會載入追蹤碼，
// 未填（空字串）時 analytics.js 會直接略過，不影響網站。
// 取得方式：Google Analytics > 建立資源 > 網頁資料串流 > 複製 G- 開頭的 ID。
export const GA_MEASUREMENT_ID = 'G-JHDPZ58YZF';

export const CATEGORY_NAMES = {
    all: '所有商品',
    doll: '娃娃 / 吊飾',
    keychain: '鑰匙圈',
    decor: '裝飾品',
    home: '居家用品'
};

export const ORDER_STATUS_MAP = {
    'NEW': { label: '新進訂單 (待確認)', color: 'bg-amber-100 text-amber-800' },
    'PURCHASING': { label: '海外採購 / 待對帳', color: 'bg-blue-100 text-blue-800' },
    'FLIGHT': { label: '國際空運抵台檢驗中', color: 'bg-purple-100 text-purple-800' },
    'SHIPPED': { label: '已出貨至 7-11 賣貨便', color: 'bg-emerald-100 text-emerald-800' },
    'COMPLETED': { label: '買家已簽收 (完成交易)', color: 'bg-stone-200 text-stone-800' },
    'AUTO_MYSHIP': { label: '自動開賣場', color: 'bg-orange-100 text-orange-800' },
    'MYSHIP_OPENED': { label: '已開賣場', color: 'bg-teal-100 text-teal-800' }
};
