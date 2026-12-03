import { createFileRoute } from "@tanstack/react-router";
import { VipScreen } from "@/components/vip/VipScreen";
export const Route = createFileRoute("/vip")({
 head:()=>({meta:[{title:"VIP | صدى شات"},{name:"description",content:"واجهة VIP الأصلية بمستوياتها وامتيازاتها وحركات الدخول."}]}),
 component:VipScreen,
});
