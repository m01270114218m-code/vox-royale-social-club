import { createFileRoute } from "@tanstack/react-router";
import { ControlPanel } from '@/components/app/ControlPanel';

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "لوحة التحكم | الوحدة العربية" }, { name: "description", content: "إدارة الوحدة العربية: الأصول والمتجر والمستخدمون وطلبات الشحن والرسائل" }, { name: "robots", content: "noindex" }, { property: "og:title", content: "لوحة التحكم | الوحدة العربية" }, { property: "og:description", content: "إدارة الوحدة العربية: الأصول والمتجر والمستخدمون وطلبات الشحن والرسائل" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ControlPanel,
});
