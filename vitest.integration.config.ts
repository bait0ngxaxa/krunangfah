import { defineConfig } from "vitest/config";
import path from "path";
import { loadIntegrationDatabaseTarget } from "./tests/integration/database-target";

loadIntegrationDatabaseTarget(__dirname);

export default defineConfig({
    test: {
        globals: true,
        environment: "node",
        env: {
            NODE_ENV: "test",
            KRUNANGFAH_INTEGRATION_PROJECT_ROOT: __dirname,
        },
        setupFiles: ["./tests/integration/setup.ts"],
        // Some suites read or update the database-wide current academic term.
        fileParallelism: false,
        include: ["tests/integration/**/*.test.ts"],
        exclude: ["node_modules/**"],
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./"),
        },
    },
});
