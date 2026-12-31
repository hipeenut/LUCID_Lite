/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { customerApi } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);

const EMPTY_CART = {
  cart_id: null,
  items: [],
  subtotal: 0,
  item_count: 0,
};

function normalizeCart(data) {
  if (!data) return EMPTY_CART;
  const items = Array.isArray(data.items) ? data.items : [];
  const computedCount = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  return {
    cart_id: data.cart_id ?? null,
    items,
    subtotal: Number(data.subtotal ?? 0),
    item_count: data.item_count !== undefined ? Number(data.item_count) : computedCount,
  };
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const isCustomer = user?.role === 'CUSTOMER';
  const [cart, setCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(
    async (signal) => {
      if (!isCustomer) {
        setCart(EMPTY_CART);
        return EMPTY_CART;
      }
      setLoading(true);
      try {
        const data = await customerApi.cart(signal);
        const normalized = normalizeCart(data);
        setCart(normalized);
        return normalized;
      } catch (err) {
        if (err?.name === 'AbortError') return EMPTY_CART;
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [isCustomer],
  );

  useEffect(() => {
    if (!isCustomer) {
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const data = await customerApi.cart(controller.signal);
        if (!cancelled) {
          setCart(normalizeCart(data));
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isCustomer, user?.user_id]);

  const upsertItem = useCallback(async (variantId, quantity) => {
    const data = await customerApi.upsertCartItem({
      variant_id: String(variantId),
      quantity: Number(quantity),
    });
    const normalized = normalizeCart(data);
    setCart(normalized);
    return normalized;
  }, []);

  const removeItem = useCallback(async (variantId) => {
    const data = await customerApi.removeCartItem(variantId);
    const normalized = normalizeCart(data);
    setCart(normalized);
    return normalized;
  }, []);

  const clearLocalCart = useCallback(() => {
    setCart(EMPTY_CART);
  }, []);

  const activeCart = isCustomer ? cart : EMPTY_CART;
  const activeLoading = isCustomer ? loading : false;

  const value = useMemo(
    () => ({
      cart: activeCart,
      loading: activeLoading,
      itemCount: activeCart.item_count,
      refreshCart,
      upsertItem,
      removeItem,
      clearLocalCart,
    }),
    [activeCart, activeLoading, refreshCart, upsertItem, removeItem, clearLocalCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
