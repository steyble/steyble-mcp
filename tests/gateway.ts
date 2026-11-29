/** The gateway's source is not public: the tests that check the MCP against it skip here and run in Steyble's CI. */
export const repoRoot = process.cwd();
export const gatewayDir: string | null = null;
export const migrationsDir: string | null = null;
export const inMonorepo = false;
