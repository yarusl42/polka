import { getCurrencyVersion, hasLocalCurrency, loadRates, setCurrency, subscribeCurrency } from "@/lib/currency";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Toaster } from "sonner";
import { authApi, messagesApi, pickupApi, sellerApi, type PublicUser } from "@/lib/api";
import { SuspendedNotice } from "@/pages/onboarding/ReviewState";
import { setUnauthorizedHandler } from "@/lib/api/http";
import { useQuery } from "@/hooks/useApi";
import { SessionContext, pointState, storeState, useSession } from "@/components/app/session";
import { isRtl } from "@/i18n";
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from "@/pages/Auth";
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
import { AccountLayout, AccountOverview, MessagesPage, OrdersPage, ProfilePage, PickupPointsPage, PaymentsPage, ReturnsPage, SecurityPage } from "@/pages/customer/Account";
import OrderDetailPage from "@/pages/customer/OrderDetail";
import SellerDashboard from "@/pages/seller/Dashboard";
import SellerProducts from "@/pages/seller/Products";
import ProductEditor from "@/pages/seller/ProductEditor";
import SellerOrders from "@/pages/seller/Orders";
import SellerOrderDetail from "@/pages/seller/OrderDetail";
import SellerReturns from "@/pages/seller/Returns";
import SellerFinance from "@/pages/seller/Finance";
import SellerSettings from "@/pages/seller/Settings";
import { JoinStorePage, SellerMessages, SellerTeam } from "@/pages/seller/Team";
import StoreOnboarding from "@/pages/onboarding/StoreOnboarding";
import PointOnboarding, { JoinPointPage } from "@/pages/onboarding/PointOnboarding";
import PickupDashboard from "@/pages/pickup/Dashboard";
import PickupIncoming from "@/pages/pickup/Incoming";
import PickupIssue from "@/pages/pickup/Issue";
import PickupReturns from "@/pages/pickup/Returns";
import PickupHistory from "@/pages/pickup/History";
import PickupStorage from "@/pages/pickup/Storage";
import PickupSettings from "@/pages/pickup/Settings";
import NotFound from "@/pages/NotFound";
import AdminLayout from "@/layouts/AdminLayout";
import { AdminDisputes, AdminModeration, AdminOverview, AdminPointDetail, AdminPoints, AdminSettings, AdminStoreDetail, AdminStores, AdminSupport, AdminUsers } from "@/pages/admin/Admin";

/** Signed-in users only; others go to the sign-in page and come back afterwards. */
function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}

/** The seller workspace needs a store that finished onboarding. */
function RequireStore({ children }: { children: JSX.Element }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  const st = storeState(user);
  if (st === "none" || st === "onboarding" || st === "pending_review") return <Navigate to="/seller/onboarding" replace />;
  if (st === "suspended") return <StoreSuspended />;
  return children;
}

function StoreSuspended() {
  const { data } = useQuery(() => sellerApi.store(), []);
  return <SuspendedNotice kind="store" name={data?.name ?? ""} note={data?.reviewNote} />;
}

function PointSuspended() {
  const { data } = useQuery(() => pickupApi.point(), []);
  return <SuspendedNotice kind="point" name={data?.name ?? ""} note={data?.reviewNote} />;
}

/** Marketplace admins only. */
function RequireAdmin({ children }: { children: JSX.Element }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (!user.isAdmin) return <NotFound />;
  return children;
}

function RequirePoint({ children }: { children: JSX.Element }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  const st = pointState(user);
  if (st === "none" || st === "onboarding" || st === "pending_review") return <Navigate to="/pickup/onboarding" replace />;
  if (st === "suspended") return <PointSuspended />;
  return children;
}

/** Notification links point at /admin/messages/:id; send them to the right inbox. */
function AdminMessageRedirect() {
  const { id = "" } = useParams();
  const { data } = useQuery(() => messagesApi.get(id), [id]);
  if (!data) return null;
  return <Navigate to={`/admin/${data.kind === "dispute" ? "disputes" : "support"}/${id}`} replace />;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const { data, loading } = useQuery(() => authApi.me(), []);
  const [override, setOverride] = useState<{ user: PublicUser | null } | null>(null);
  // The latest server answer wins once it arrives after a local sign in / sign out.
  useEffect(() => {
    if (data !== undefined) setOverride(null);
  }, [data]);
  const user = override ? override.user : data ?? null;
  useEffect(() => {
    setUnauthorizedHandler(() => setOverride({ user: null }));
    loadRates();
  }, []);
  // Re-render prices when the display currency or exchange rates change
  useSyncExternalStore(subscribeCurrency, getCurrencyVersion);
  // A device without its own choice follows the account's currency
  useEffect(() => {
    if (user?.currency && !hasLocalCurrency()) setCurrency(user.currency);
  }, [user?.currency]);

  return (
    <SessionContext.Provider value={{ user, loading: loading && data === undefined && !override, setUser: (u) => setOverride({ user: u }) }}>
      <ScrollToTop />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/seller/onboarding" element={<RequireAuth><StoreOnboarding /></RequireAuth>} />
        <Route path="/pickup/onboarding" element={<RequireAuth><PointOnboarding /></RequireAuth>} />
        <Route path="/pickup/join" element={<RequireAuth><JoinPointPage /></RequireAuth>} />
        <Route path="/seller/join" element={<RequireAuth><JoinStorePage /></RequireAuth>} />
        <Route element={<CustomerLayout />}>
          <Route index element={<HomePage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="product/:id" element={<ProductPage />} />
          <Route path="cart" element={<RequireAuth><CartPage /></RequireAuth>} />
          <Route path="checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
          <Route path="order-success/:id" element={<RequireAuth><OrderSuccessPage /></RequireAuth>} />
          <Route path="favorites" element={<RequireAuth><FavoritesPage /></RequireAuth>} />
          <Route path="account" element={<RequireAuth><AccountLayout /></RequireAuth>}>
            <Route index element={<AccountOverview />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="returns" element={<ReturnsPage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="messages/:id" element={<MessagesPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="security" element={<SecurityPage />} />
            <Route path="pickup-points" element={<PickupPointsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
          </Route>
        </Route>
        <Route path="/seller" element={<RequireStore><SellerLayout /></RequireStore>}>
          <Route index element={<SellerDashboard />} />
          <Route path="products" element={<SellerProducts />} />
          <Route path="products/new" element={<ProductEditor />} />
          <Route path="products/:id" element={<ProductEditor />} />
          <Route path="orders" element={<SellerOrders />} />
          <Route path="orders/:id" element={<SellerOrderDetail />} />
          <Route path="returns" element={<SellerReturns />} />
          <Route path="finance" element={<SellerFinance />} />
          <Route path="settings" element={<SellerSettings />} />
          <Route path="team" element={<SellerTeam />} />
          <Route path="messages" element={<SellerMessages />} />
          <Route path="messages/:id" element={<SellerMessages />} />
        </Route>
        <Route path="/pickup" element={<RequirePoint><PickupLayout /></RequirePoint>}>
          <Route index element={<PickupDashboard />} />
          <Route path="incoming" element={<PickupIncoming />} />
          <Route path="issue" element={<PickupIssue />} />
          <Route path="storage" element={<PickupStorage />} />
          <Route path="returns" element={<PickupReturns />} />
          <Route path="history" element={<PickupHistory />} />
          <Route path="settings" element={<PickupSettings />} />
        </Route>
        <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
          <Route index element={<AdminOverview />} />
          <Route path="stores" element={<AdminStores />} />
          <Route path="stores/:id" element={<AdminStoreDetail />} />
          <Route path="points" element={<AdminPoints />} />
          <Route path="points/:id" element={<AdminPointDetail />} />
          <Route path="moderation" element={<AdminModeration />} />
          <Route path="disputes" element={<AdminDisputes />} />
          <Route path="disputes/:id" element={<AdminDisputes />} />
          <Route path="support" element={<AdminSupport />} />
          <Route path="support/:id" element={<AdminSupport />} />
          <Route path="messages/:id" element={<AdminMessageRedirect />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster position="top-center" dir={isRtl() ? "rtl" : "ltr"} richColors closeButton toastOptions={{ className: "font-sans" }} />
    </SessionContext.Provider>
  );
}
