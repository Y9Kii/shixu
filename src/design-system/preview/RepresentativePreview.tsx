import { FitnessApp } from "../../app/FitnessApp";
import type { createPreviewRepositories, PreviewScene } from "./previewRepositories";
import "./representatives.css";
import { EditorialDietHome } from "./EditorialDietHome";

export function RepresentativePreview({ repositories, variant, page, scene, dark, showControls = true }: {
  repositories: Awaited<ReturnType<typeof createPreviewRepositories>>;
  variant: "a" | "b" | "plus";
  page: "diet" | "training";
  scene: PreviewScene;
  dark: boolean;
  showControls?: boolean;
}) {
  const query = (next: Record<string, string>) => {
    const params = new URLSearchParams({ variant, page, scene, theme: dark ? "dark" : "light", ...next });
    return `?${params}#${params.get("page") === "training" ? "training" : "today"}`;
  };
  return <div className={`sx-concept-shell sx-concept-${variant === "plus" ? "b" : variant}${variant !== "a" ? " sx-round2" : ""}`} data-preview-theme={dark ? "dark" : "light"}>
    <header className="sx-concept-tools" hidden={!showControls}>
      <p><strong>代表性页面探索 · {variant === "plus" ? "B+" : variant.toUpperCase()}</strong> · {page === "diet" ? variant === "a" ? "每日手记（保守备选）" : variant === "b" ? "第二轮 · 饮食手记" : "第二轮 · 日常展开页" : variant === "a" ? "训练准备页" : "动作主题占位页"}</p>
      <nav aria-label="设计方案">
        <a href={query({ page: "diet", variant: "a" })}>饮食 A</a>
        <a href={query({ page: "diet", variant: "b" })}>饮食 B</a>
        <a href={query({ page: "diet", variant: "plus" })}>饮食 B+</a>
        <a href={query({ page: "training", variant: "a" })}>训练 A</a>
        <a href={query({ page: "training", variant: "b" })}>训练 B</a>
      </nav>
      <nav aria-label="合成场景">
        <a href={query({ scene: "regular" })}>完整样本</a><a href={query({ scene: "partial" })}>缺项样本</a>
        <a href={query({ scene: "empty" })}>空态</a><a href={query({ scene: "long" })}>长名单</a>
        <a href={query({ scene: "unknown" })}>全未知</a><a href={query({ scene: "mixed" })}>不同覆盖</a>
        <a href={query({ scene: "four" })}>四位数</a><a href={query({ scene: "decimal" })}>长小数</a>
        <a href={query({ scene: "wide" })}>极长数值（布局压力）</a>
        <a href={query({ theme: dark ? "light" : "dark" })}>{dark ? "浅色" : "暗色"}</a>
        <a href="/design-system.html">组件展示</a>
      </nav>
      <p>独立实验 · 参考目标与餐食均为合成数据；切换方案重置演示。实际记餐/编辑/日期/详情沿用正式组件。训练功能尚未开放。</p>
    </header>
    <FitnessApp repository={repositories.repository} personalRepository={repositories.personalRepository} today="2026-12-01"
      renderDietHome={variant === "a" ? undefined : props => <EditorialDietHome {...props} variant={variant} />} />
  </div>;
}
