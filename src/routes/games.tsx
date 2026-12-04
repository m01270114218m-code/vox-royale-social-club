import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

// اللعبة لا تُعرض كصفحة مستقلة؛ يتم فتحها حصرياً من مربعها داخل الغرفة.
export const Route = createFileRoute("/games")({
  head: () => ({ meta: [{ title: "الألعاب | VOX ROYALE" }] }),
  component: Games,
});

function Games() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/", replace: true });
  }, [navigate]);
  return null;
}
