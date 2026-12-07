import { createFileRoute } from "@tanstack/react-router";
import { SubHeader } from "@/components/app/AppShell";
import { FarmWheelGame } from "@/components/game/FarmWheelGame";
export const Route=createFileRoute("/farm-wheel")({head:()=>({meta:[{title:"عجلة المزرعة | VOX ROYALE"},{name:"description",content:"لعبة عجلة المزرعة داخل التطبيق"}]}),component:FarmWheelPage});
function FarmWheelPage(){return <section className="min-h-[calc(100dvh-48px)] bg-[#14233d]"><SubHeader title="عجلة المزرعة" dark/><FarmWheelGame/></section>;}