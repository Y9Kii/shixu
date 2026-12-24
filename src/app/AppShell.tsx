import { SelectField } from "../shared/SelectField";
import { useState, type ReactNode } from "react";
import { modules, topLevelModule, type ModuleId } from "./modules";

export function AppShell({
  active,
  children,
  onNavigate,
  coreDesign = "legacy",
}: {
  active: ModuleId;
  children: ReactNode;
  onNavigate: (id: ModuleId) => void;
  coreDesign?: "legacy" | "editorial";
}) {
  const activeSection = topLevelModule(active);
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("shixu.theme.v1");
      return saved === "dark" || saved === "auto" ? saved : "light";
    } catch {
      return "light";
    }
  });
  return (
    <div className="app-frame" data-theme={theme} data-core-design={coreDesign === "editorial" ? "editorial" : undefined}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        跳到主要内容
      </a>
      <div className="app-layout">
        <aside className="sidebar">
          <a
            className="brand"
            href="#today"
            onClick={(event) => {
              event.preventDefault();
              onNavigate("today");
            }}
            aria-label="食序，回到今日"
          >
            <span className="brand-mark">序</span>
            <span>
              食序<small>食物日志</small>
            </span>
          </a>
          <nav className="desktop-nav" aria-label="应用导航">
            {modules.map(({ id, label, icon: Icon }) => (
              <a
                href={`#${id}`}
                key={id}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(id);
                }}
                aria-current={activeSection === id ? "page" : undefined}
              >
                <Icon aria-hidden="true" />
                {label}
                {activeSection === id && <span className="nav-dot" />}
              </a>
            ))}
          </nav>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <a
              className="mobile-brand"
              href="#today"
              onClick={(event) => {
                event.preventDefault();
                onNavigate("today");
              }}
            >
              <span className="brand-mark">序</span>食序
            </a>
            <span className="topbar-title">轻盈日常</span>
          </header>
          <main id="main-content" tabIndex={-1}>
            {children}
            {active === "settings" && <div className="appearance settings-appearance">
              <span>外观</span>
              <SelectField
                label="外观模式"
                value={theme}
                onChange={(value) => {
                  setTheme(value);
                  try {
                    localStorage.setItem("shixu.theme.v1", value);
                  } catch {
                    /* Appearance still works for this session. */
                  }
                }}
                options={[
                  { value: "auto", label: "跟随系统" },
                  { value: "light", label: "浅色" },
                  { value: "dark", label: "深色" },
                ]}
              />
            </div>}
          </main>
          <footer className="workspace-footer">
            <span>食序 · 食物日志</span>
            <span>记录由当前食序服务保存</span>
          </footer>
        </div>
      </div>
      <nav className="mobile-nav" aria-label="手机应用导航">
        {modules.map(({ id, label, icon: Icon }) => (
          <a
            href={`#${id}`}
            key={id}
            onClick={(event) => {
              event.preventDefault();
              onNavigate(id);
            }}
            aria-current={activeSection === id ? "page" : undefined}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
