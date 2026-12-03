import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
export default defineConfig({ plugins: [tanstackStart({ spa: { enabled: process.env["CAPACITOR"] === "1", prerender: { retryCount: 2, failOnError: false } } }), react(), tailwindcss(), tsconfigPaths()] });
