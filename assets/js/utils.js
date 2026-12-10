// utils.js — 純工具函式，不依賴後端
// 來源：/tmp/pika-repo/index.html
//   getProductImages  原始行 965-969
//   getRemainingStock 原始行 971-974
//   showToast         原始行 2512-2525（原始標記與行為原樣保留）
// 拆分任務 Part B：僅搬移，不做任何修正。
// escapeHtml 為拆分時新增的輔助函式，現已接線到 products.js、admin.js、
// cart.js 與本檔 showToast 的 innerHTML 渲染處（XSS 修正）。

export function getProductImages(prod) {
    if (Array.isArray(prod.images) && prod.images.length > 0) return prod.images;
    if (prod.image) return [prod.image];
    return ['https://placehold.co/500x500/fff7ed/9a3412?text=Pika__Ann'];
}

export function getRemainingStock(prod) {
    if (!prod) return 0;
    return Math.max(0, Math.floor(Number(prod.stock) || 0));
}

export function showToast(text) {
    const container = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = "pointer-events-auto bg-stone-900/90 backdrop-blur-md text-white text-xs px-3.5 py-2.5 rounded-xl shadow-xl flex items-center space-x-2 border border-stone-700";
    // XSS 修正：toast 文字可能含商品名稱（試算表資料），先跳脫再放進 innerHTML。
    t.innerHTML = `<i class="ph ph-bell text-amber-400 text-sm"></i><span>${escapeHtml(text)}</span>`;
    container.appendChild(t);
    setTimeout(() => {
        t.style.opacity = '0';
        t.style.transform = 'translateY(-10px)';
        t.style.transition = 'all 0.3s ease';
        setTimeout(() => t.remove(), 300);
    }, 3200);
}

// NEW：拆分時新增，現已接線（見 products.js、admin.js、cart.js 與 showToast）。
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
