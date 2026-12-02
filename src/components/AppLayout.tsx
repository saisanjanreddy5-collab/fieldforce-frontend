import { Suspense, useEffect, useMemo, useState } from "react";
import { Layout, Menu, Button, Drawer, Avatar, Modal, message } from "antd";
import type { MenuProps } from "antd";
import { MenuOutlined, SearchOutlined, UserOutlined } from "@ant-design/icons";
import { Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PageLoading } from "./PageLoading";
import { useHasPermission } from "../hooks/use-permission";
import { ALL_NAV_LEAVES, NAV_GROUPS } from "./nav-config";
import { GlobalSearch } from "./GlobalSearch";
import { ProfileDrawer } from "./ProfileDrawer";
import { appTokens, avatarGradient } from "../utils/design-system";
import { roleLabel } from "../utils/format";
import { useIsMobile } from "../hooks/use-is-mobile";
import { APP_NAME, BrandMark } from "./BrandMark";
import { NotificationProvider } from "../context/NotificationContext";
import { NotificationBell } from "./notifications/NotificationBell";

const { Header, Sider, Content } = Layout;
function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      style={{
        height: 56,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: 10,
        padding: collapsed ? 0 : "0 18px",
        color: "#fff",
        overflow: "hidden",
        whiteSpace: "nowrap",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <BrandMark size={28} />
      {!collapsed && <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.2 }}>{APP_NAME}</span>}
    </div>
  );
}

export function AppLayout() {
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { user } = useAuth();
  const hasPermission = useHasPermission();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();

  // Hides a nav item entirely once its role holds none of the permissions
  // behind it - "only what's granted is visible", not just blocked after the
  // click. An item with no `permissions` listed would stay unconditionally
  // visible. A group that ends up with zero visible items is dropped too, so
  // there's never a bare section header sitting above nothing.
  const menuItems: MenuProps["items"] = useMemo(
    () =>
      NAV_GROUPS.map((group, index) => ({
        key: `group-${index}`,
        type: "group" as const,
        label: group.groupLabel.toUpperCase(),
        children: group.items
          .filter((item) => !item.permissions || item.permissions.some((p) => hasPermission(p)))
          .map((item) => ({
            key: item.path,
            icon: item.icon,
            label: item.label,
          })),
      })).filter((group) => group.children.length > 0),
    [hasPermission]
  );

  // Whichever module the current route belongs to - its own page or a page
  // under it (/sales-force-management/people/<id> is still Sales force
  // management). The longest matching path wins. Falls back to "CRM" only
  // for a path with no matching nav leaf.
  const currentLeaf = useMemo(
    () =>
      ALL_NAV_LEAVES.filter((item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)).sort(
        (a, b) => b.path.length - a.path.length
      )[0],
    [location.pathname]
  );
  const currentModuleLabel = currentLeaf?.label ?? (location.pathname.startsWith("/notifications") ? "Notifications" : "CRM");

  // The Microsoft OAuth round-trip lands back here (the app root) regardless
  // of which page Connect was opened from, since AppLayout is mounted for
  // every authenticated route - so this is the one place that can reliably
  // catch the outcome and react to it, whatever page the user started on.
  useEffect(() => {
    const outcome = searchParams.get("microsoft");
    if (outcome === "connected") {
      message.success("Microsoft 365 connected");
      setProfileOpen(true);
      setSearchParams({}, { replace: true });
    } else if (outcome === "error") {
      message.error(searchParams.get("reason") ?? "Failed to connect Microsoft 365");
      setProfileOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const renderNavMenu = (inlineCollapsed: boolean) => (
    <Menu
      theme="dark"
      mode="inline"
      inlineCollapsed={inlineCollapsed}
      selectedKeys={[currentLeaf?.path ?? location.pathname]}
      items={menuItems}
      onClick={({ key }) => {
        const externalUrl = ALL_NAV_LEAVES.find((item) => item.path === key)?.externalUrl;
        if (externalUrl) {
          window.open(externalUrl, "_blank", "noopener,noreferrer");
        } else {
          navigate(key);
        }
        setMobileNavOpen(false);
      }}
    />
  );

  // The window itself never scrolls - only the nav list and the main content
  // area scroll independently, each capped to its own box. This avoids the
  // "scroll chaining" problem where scrolling inside the sidebar leaks out
  // into scrolling the whole page.
  return (
    <NotificationProvider>
    <Layout style={{ height: "100vh", overflow: "hidden" }}>
      {isMobile ? (
        <Drawer
          placement="left"
          closable={false}
          onClose={() => setMobileNavOpen(false)}
          open={mobileNavOpen}
          styles={{ body: { padding: 0, background: appTokens.sidebarBg, display: "flex", flexDirection: "column" } }}
          size={240}
        >
          <Logo collapsed={false} />
          <div
            className="scrollbar-thin"
            style={{ height: "calc(100vh - 56px)", overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain" }}
          >
            {renderNavMenu(false)}
          </div>
        </Drawer>
      ) : (
        <Sider collapsed={desktopCollapsed} onCollapse={setDesktopCollapsed} trigger={null} width={240} style={{ height: "100vh" }}>
          <Logo collapsed={desktopCollapsed} />
          <div
            className="scrollbar-thin"
            style={{ height: "calc(100vh - 56px)", overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain" }}
          >
            {renderNavMenu(desktopCollapsed)}
          </div>
        </Sider>
      )}
      <Layout style={{ height: "100vh" }}>
        <Header
          style={{
            background: appTokens.surface,
            padding: "0 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: `1px solid ${appTokens.borderLight}`,
            boxShadow: "0 1px 3px rgba(16,24,40,0.03)",
            flexShrink: 0,
            zIndex: 1,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
            <Button
              type="text"
              icon={<MenuOutlined />}
              onClick={() => (isMobile ? setMobileNavOpen(true) : setDesktopCollapsed(!desktopCollapsed))}
            />
            {/* Names the current module instead of a static "CRM" label - the
                page's own on-screen title moved up here (see LeadsPage/
                OpportunitiesPage), so this is now the one place that shows
                it. maxWidth+ellipsis handles a long module name (e.g. "Sales
                force management") without breaking the pill's shape or
                wrapping. */}
            <div
              title={currentModuleLabel}
              style={{
                background: appTokens.primarySoft,
                color: appTokens.primary,
                fontWeight: 700,
                fontSize: 12.5,
                lineHeight: "20px",
                padding: "4px 14px",
                borderRadius: 999,
                border: `1px solid ${appTokens.primarySoftBorder}`,
                letterSpacing: 0.3,
                maxWidth: 170,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {currentModuleLabel}
            </div>
          </div>

          {!isMobile && <GlobalSearch />}

          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 14, flexShrink: 0 }}>
            {isMobile && (
              <Button type="text" icon={<SearchOutlined />} aria-label="Search" onClick={() => setMobileSearchOpen(true)} />
            )}
            <NotificationBell />
            <div
              onClick={() => setProfileOpen(true)}
              style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer" }}
            >
              <Avatar
                size={32}
                icon={!user?.name && <UserOutlined />}
                style={user?.name ? { background: avatarGradient(user.name), fontWeight: 600, fontSize: 13 } : undefined}
              >
                {user?.name ? user.name.trim().charAt(0).toUpperCase() : undefined}
              </Avatar>
              {!isMobile && (
                <div style={{ lineHeight: 1.3, textAlign: "left" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: appTokens.textPrimary }}>{user?.name}</div>
                  <div style={{ fontSize: 11, color: appTokens.textTertiary }}>
                    {user?.designation ?? (user ? roleLabel(user.role) : "")}
                  </div>
                </div>
              )}
            </div>
          </div>
        </Header>
        {/* padding, not margin - with overflowY:auto here, the scrollbar sits
            at this box's own edge. Margin would put the gap between that
            edge and the window (leaving 0 room between content and the
            scrollbar itself); padding puts the gap where it's actually
            visible, between the content and the scrollbar. Shared by every
            page, so this one change fixes it everywhere at once. */}
        <Content style={{ padding: "16px 22px 16px 16px", overflowY: "auto", overscrollBehavior: "contain" }}>
          {/* The sidebar and header stay put while a page's code downloads. */}
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </Content>
      </Layout>
      <ProfileDrawer open={profileOpen} onClose={() => setProfileOpen(false)} />
      {/* Phones have no room for the header search box - same GlobalSearch,
          opened full-width from the header icon. */}
      <Modal
        open={isMobile && mobileSearchOpen}
        onCancel={() => setMobileSearchOpen(false)}
        footer={null}
        title="Search"
        destroyOnHidden
        style={{ top: 12 }}
      >
        <GlobalSearch fullWidth autoFocus onNavigate={() => setMobileSearchOpen(false)} />
      </Modal>
    </Layout>
    </NotificationProvider>
  );
}
