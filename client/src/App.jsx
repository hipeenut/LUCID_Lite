import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import StoreLayout from './components/StoreLayout.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { LoadingSpinner } from './components/LoadingState.jsx';

import HomePage from './pages/store/HomePage.jsx';
import ProductsPage from './pages/store/ProductsPage.jsx';
import ProductDetailPage from './pages/store/ProductDetailPage.jsx';
import CartPage from './pages/store/CartPage.jsx';
import CheckoutPage from './pages/store/CheckoutPage.jsx';
import LoginPage from './pages/store/LoginPage.jsx';
import RegisterPage from './pages/store/RegisterPage.jsx';
import AccountPage from './pages/store/AccountPage.jsx';
import OrderDetailPage from './pages/store/OrderDetailPage.jsx';
import NotFoundPage from './pages/store/NotFoundPage.jsx';

const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage.jsx'));
const AdminProductsPage = lazy(() => import('./pages/admin/AdminProductsPage.jsx'));
const AdminOrdersPage = lazy(() => import('./pages/admin/AdminOrdersPage.jsx'));
const AdminVouchersPage = lazy(() => import('./pages/admin/AdminVouchersPage.jsx'));
const AdminWarehousePage = lazy(() => import('./pages/admin/AdminWarehousePage.jsx'));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage.jsx'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <ScrollToTop />
            <Routes>
              {/* Storefront Routes */}
              <Route element={<StoreLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/products/:slugOrId" element={<ProductDetailPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                <Route
                  path="/cart"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <CartPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/checkout"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <CheckoutPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/account"
                  element={
                    <ProtectedRoute>
                      <AccountPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/account/orders/:orderId"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <OrderDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Admin Portal Routes */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route
                  index
                  element={
                    <Suspense fallback={<LoadingSpinner label="Đang tải bảng điều khiển..." />}>
                      <AdminDashboardPage />
                    </Suspense>
                  }
                />
                <Route
                  path="products"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Đang tải quản lý sản phẩm..." />}>
                      <AdminProductsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="orders"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Đang tải đơn hàng..." />}>
                      <AdminOrdersPage />
                    </Suspense>
                  }
                />
                <Route
                  path="vouchers"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Đang tải voucher..." />}>
                      <AdminVouchersPage />
                    </Suspense>
                  }
                />
                <Route
                  path="warehouse"
                  element={
                    <Suspense fallback={<LoadingSpinner label="Đang tải kho hàng..." />}>
                      <AdminWarehousePage />
                    </Suspense>
                  }
                />
                <Route
                  path="users"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <Suspense fallback={<LoadingSpinner label="Đang tải quản lý tài khoản..." />}>
                        <AdminUsersPage />
                      </Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
