export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message || 'Đã xảy ra lỗi khi xử lý yêu cầu.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'UNKNOWN_ERROR';
    this.details = details;
  }
}

export function buildQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    sp.set(key, String(value));
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export async function apiFetch(path, { method = 'GET', body, formData, signal } = {}) {
  const upperMethod = method.toUpperCase();
  const headers = {
    Accept: 'application/json',
  };

  if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }

  let fetchBody;
  if (formData) {
    fetchBody = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, {
      method: upperMethod,
      credentials: 'include',
      headers,
      body: fetchBody,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra đường truyền và thử lại.',
    );
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  let payload;
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  } else {
    const text = await response.text().catch(() => '');
    payload = text ? { message: text } : null;
  }

  if (!response.ok) {
    const errorObj = payload?.error || {};
    const code = errorObj.code || `HTTP_${response.status}`;
    const message =
      errorObj.message ||
      payload?.message ||
      (response.status === 401
        ? 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.'
        : response.status === 403
          ? 'Bạn không có quyền thực hiện thao tác này.'
          : response.status === 404
            ? 'Không tìm thấy dữ liệu yêu cầu.'
            : 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.');
    throw new ApiError(response.status, code, message, errorObj.details ?? null);
  }

  return payload;
}

export const authApi = {
  session(signal) {
    return apiFetch('/api/auth/session', { signal });
  },
  me(signal) {
    return apiFetch('/api/auth/me', { signal });
  },
  login(payload) {
    return apiFetch('/api/auth/login', { method: 'POST', body: payload });
  },
  register(payload) {
    return apiFetch('/api/auth/register', { method: 'POST', body: payload });
  },
  logout() {
    return apiFetch('/api/auth/logout', { method: 'POST' });
  },
  updateMe(payload) {
    return apiFetch('/api/auth/me', { method: 'PATCH', body: payload });
  },
  changePassword(payload) {
    return apiFetch('/api/auth/change-password', { method: 'POST', body: payload });
  },
};

export const catalogApi = {
  filters(signal) {
    return apiFetch('/api/catalog/filters', { signal });
  },
  products(params = {}, signal) {
    return apiFetch(`/api/products${buildQueryString(params)}`, { signal });
  },
  productDetail(slugOrId, signal) {
    return apiFetch(`/api/products/${encodeURIComponent(String(slugOrId))}`, { signal });
  },
};

export const customerApi = {
  addresses(signal) {
    return apiFetch('/api/addresses', { signal });
  },
  createAddress(payload) {
    return apiFetch('/api/addresses', { method: 'POST', body: payload });
  },
  updateAddress(addressId, payload) {
    return apiFetch(`/api/addresses/${encodeURIComponent(String(addressId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteAddress(addressId) {
    return apiFetch(`/api/addresses/${encodeURIComponent(String(addressId))}`, {
      method: 'DELETE',
    });
  },
  cart(signal) {
    return apiFetch('/api/cart', { signal });
  },
  upsertCartItem(payload) {
    return apiFetch('/api/cart/items', { method: 'PUT', body: payload });
  },
  removeCartItem(variantId) {
    return apiFetch(`/api/cart/items/${encodeURIComponent(String(variantId))}`, {
      method: 'DELETE',
    });
  },
  previewVoucher(voucherCode) {
    return apiFetch('/api/cart/voucher-preview', {
      method: 'POST',
      body: { voucher_code: voucherCode },
    });
  },
  checkout(payload) {
    return apiFetch('/api/orders/checkout', { method: 'POST', body: payload });
  },
  orders(params = {}, signal) {
    return apiFetch(`/api/orders${buildQueryString(params)}`, { signal });
  },
  orderDetail(orderId, signal) {
    return apiFetch(`/api/orders/${encodeURIComponent(String(orderId))}`, { signal });
  },
  cancelOrder(orderId) {
    return apiFetch(`/api/orders/${encodeURIComponent(String(orderId))}/cancel`, {
      method: 'POST',
    });
  },
  createReview(payload) {
    return apiFetch('/api/reviews', { method: 'POST', body: payload });
  },
  updateReview(orderItemId, payload) {
    return apiFetch(`/api/reviews/${encodeURIComponent(String(orderItemId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
};

export const adminApi = {
  dashboard(params = {}, signal) {
    return apiFetch(`/api/admin/dashboard${buildQueryString(params)}`, { signal });
  },
  lowStock(signal) {
    return apiFetch('/api/admin/inventory/low-stock', { signal });
  },

  // Taxonomy
  categories(signal) {
    return apiFetch('/api/admin/categories', { signal });
  },
  createCategory(payload) {
    return apiFetch('/api/admin/categories', { method: 'POST', body: payload });
  },
  updateCategory(id, payload) {
    return apiFetch(`/api/admin/categories/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteCategory(id) {
    return apiFetch(`/api/admin/categories/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
  },

  brands(signal) {
    return apiFetch('/api/admin/brands', { signal });
  },
  createBrand(payload) {
    return apiFetch('/api/admin/brands', { method: 'POST', body: payload });
  },
  updateBrand(id, payload) {
    return apiFetch(`/api/admin/brands/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteBrand(id) {
    return apiFetch(`/api/admin/brands/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
  },

  colors(signal) {
    return apiFetch('/api/admin/colors', { signal });
  },
  createColor(payload) {
    return apiFetch('/api/admin/colors', { method: 'POST', body: payload });
  },
  updateColor(id, payload) {
    return apiFetch(`/api/admin/colors/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteColor(id) {
    return apiFetch(`/api/admin/colors/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
  },

  sizes(signal) {
    return apiFetch('/api/admin/sizes', { signal });
  },
  createSize(payload) {
    return apiFetch('/api/admin/sizes', { method: 'POST', body: payload });
  },
  updateSize(id, payload) {
    return apiFetch(`/api/admin/sizes/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteSize(id) {
    return apiFetch(`/api/admin/sizes/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
  },

  // Products, Variants & R2 Images
  products(params = {}, signal) {
    return apiFetch(`/api/admin/products${buildQueryString(params)}`, { signal });
  },
  productDetail(productId, signal) {
    return apiFetch(`/api/admin/products/${encodeURIComponent(String(productId))}`, { signal });
  },
  createProduct(payload) {
    return apiFetch('/api/admin/products', { method: 'POST', body: payload });
  },
  updateProduct(productId, payload) {
    return apiFetch(`/api/admin/products/${encodeURIComponent(String(productId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  createVariant(productId, payload) {
    return apiFetch(`/api/admin/products/${encodeURIComponent(String(productId))}/variants`, {
      method: 'POST',
      body: payload,
    });
  },
  updateVariant(variantId, payload) {
    return apiFetch(`/api/admin/variants/${encodeURIComponent(String(variantId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  uploadProductImage(productId, formData) {
    return apiFetch(`/api/admin/products/${encodeURIComponent(String(productId))}/images/upload`, {
      method: 'POST',
      formData,
    });
  },
  updateImage(imageId, payload) {
    return apiFetch(`/api/admin/images/${encodeURIComponent(String(imageId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  deleteImage(imageId) {
    return apiFetch(`/api/admin/images/${encodeURIComponent(String(imageId))}`, {
      method: 'DELETE',
    });
  },

  // Orders
  orders(params = {}, signal) {
    return apiFetch(`/api/admin/orders${buildQueryString(params)}`, { signal });
  },
  orderDetail(orderId, signal) {
    return apiFetch(`/api/admin/orders/${encodeURIComponent(String(orderId))}`, { signal });
  },
  updateOrderStatus(orderId, status) {
    return apiFetch(`/api/admin/orders/${encodeURIComponent(String(orderId))}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  // Vouchers
  vouchers(signal) {
    return apiFetch('/api/admin/vouchers', { signal });
  },
  createVoucher(payload) {
    return apiFetch('/api/admin/vouchers', { method: 'POST', body: payload });
  },
  updateVoucher(voucherId, payload) {
    return apiFetch(`/api/admin/vouchers/${encodeURIComponent(String(voucherId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  // Suppliers & Receipts
  suppliers(signal) {
    return apiFetch('/api/admin/suppliers', { signal });
  },
  createSupplier(payload) {
    return apiFetch('/api/admin/suppliers', { method: 'POST', body: payload });
  },
  updateSupplier(supplierId, payload) {
    return apiFetch(`/api/admin/suppliers/${encodeURIComponent(String(supplierId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
  receipts(params = {}, signal) {
    return apiFetch(`/api/admin/receipts${buildQueryString(params)}`, { signal });
  },
  createReceipt(payload) {
    return apiFetch('/api/admin/receipts', { method: 'POST', body: payload });
  },
  receiptDetail(receiptId, signal) {
    return apiFetch(`/api/admin/receipts/${encodeURIComponent(String(receiptId))}`, { signal });
  },
  deleteReceipt(receiptId) {
    return apiFetch(`/api/admin/receipts/${encodeURIComponent(String(receiptId))}`, {
      method: 'DELETE',
    });
  },
  upsertReceiptItem(receiptId, payload) {
    return apiFetch(`/api/admin/receipts/${encodeURIComponent(String(receiptId))}/items`, {
      method: 'PUT',
      body: payload,
    });
  },
  deleteReceiptItem(receiptId, variantId) {
    return apiFetch(
      `/api/admin/receipts/${encodeURIComponent(String(receiptId))}/items/${encodeURIComponent(String(variantId))}`,
      { method: 'DELETE' },
    );
  },
  postReceipt(receiptId) {
    return apiFetch(`/api/admin/receipts/${encodeURIComponent(String(receiptId))}/post`, {
      method: 'POST',
    });
  },

  // Users (ADMIN only)
  users(signal) {
    return apiFetch('/api/admin/users', { signal });
  },
  updateUser(userId, payload) {
    return apiFetch(`/api/admin/users/${encodeURIComponent(String(userId))}`, {
      method: 'PATCH',
      body: payload,
    });
  },
};
