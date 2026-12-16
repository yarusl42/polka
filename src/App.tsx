import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { authApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { SessionContext, useSession } from "@/components/app/session";
import { DemoGuide } from "@/components/app/DemoGuide";
import type { Role } from "@/lib/db/schema";
import LoginPage from "@/pages/Login";
import CustomerLayout from "@/layouts/CustomerLayout";
import SellerLayout from "@/layouts/SellerLayout";
import PickupLayout from "@/layouts/PickupLayout";
import HomePage from "@/pages/customer/Home";
import CatalogPage from "@/pages/customer/Catalog";
import ProductPage from "@/pages/customer/Product";
import CartPage from "@/pages/customer/Cart";
import CheckoutPage from "@/pages/customer/Checkout";
import OrderSuccessPage from "@/pages/customer/OrderSuccess";
import FavoritesPage from "@/pages/customer/Favorites";
import { AccountLayout, AccountOverview, OrdersPage, ProfilePage, PickupPointsPage, PaymentsPage, ReturnsPage } from "@/pages/customer/Account";
import OrderDetailPage from "@/pages/customer/OrderDetail";
import SellerDashboard from "@/pages/seller/Dashboard";
import SellerProducts from "@/pages/seller/Products";
import ProductEditor from "@/pages/seller/ProductEditor";
import SellerOrders from "@/pages/seller/Orders";
import SellerOrderDetail from "@/pages/seller/OrderDetail";
import SellerReturns from "@/pages/seller/Returns";
import SellerFinance from "@/pages/seller/Finance";
import PickupDashboard from "@/pages/pickup/Dashboard";
import PickupIncoming from "@/pages/pickup/Incoming";
import PickupIssue from "@/pages/pickup/Issue";
import PickupReturns from "@/pages/pickup/Returns";
import PickupHistory from "@/pages/pickup/History";
import PickupStorage from "@/pages/pickup/Storage";
import NotFound from "@/pages/NotFound";
import { getDb } from "@/lib/db/storage";

function RequireRole({ role, children }: { role: Role; children: JSX.Element }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  // While the session query catches up with a just-switched account, wait instead of redirecting.
  if (loading || (user?.id ?? null) !== getDb().session.userId) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (user.role !== role) return <Navigate to={user.role === "seller" ? "/seller" : user.role === "pickup" ? "/pickup" : "/"} replace />;
  return children;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const { data: user, loading } = useQuery(() => authApi.me(), []);
  return (
    <SessionContext.Provider value={{ user: user ?? null, loading: loading && user === undefined }}>
      <ScrollToTop />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<CustomerLayout />}>
          <Route index element={<HomePage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="product/:id" element={<ProductPage />} />
          <Route path="cart" element={<RequireRole role="customer"><CartPage /></RequireRole>} />
          <Route path="checkout" element={<RequireRole role="customer"><CheckoutPage /></RequireRole>} />
          <Route path="order-success/:id" element={<RequireRole role="customer"><OrderSuccessPage /></RequireRole>} />
          <Route path="favorites" element={<RequireRole role="customer"><FavoritesPage /></RequireRole>} />
          <Route path="account" element={<RequireRole role="customer"><AccountLayout /></RequireRole>}>
            <Route index element={<AccountOverview />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="returns" element={<ReturnsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="pickup-points" element={<PickupPointsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
          </Route>
        </Route>
        <Route path="/seller" element={<RequireRole role="seller"><SellerLayout /></RequireRole>}>
          <Route index element={<SellerDashboard />} />
          <Route path="products" element={<SellerProducts />} />
          <Route path="products/new" element={<ProductEditor />} />
          <Route path="products/:id" element={<ProductEditor />} />
          <Route path="orders" element={<SellerOrders />} />
          <Route path="orders/:id" element={<SellerOrderDetail />} />
          <Route path="returns" element={<SellerReturns />} />
          <Route path="finance" element={<SellerFinance />} />
        </Route>
        <Route path="/pickup" element={<RequireRole role="pickup"><PickupLayout /></RequireRole>}>
          <Route index element={<PickupDashboard />} />
          <Route path="incoming" element={<PickupIncoming />} />
          <Route path="issue" element={<PickupIssue />} />
          <Route path="storage" element={<PickupStorage />} />
          <Route path="returns" element={<PickupReturns />} />
          <Route path="history" element={<PickupHistory />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <DemoGuide />
      <Toaster position="top-center" richColors closeButton toastOptions={{ className: "font-sans" }} />
    </SessionContext.Provider>
  );
}
