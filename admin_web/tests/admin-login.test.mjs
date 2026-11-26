import { before, after } from 'node:test';
import { createEnvironment } from './support.mjs';
import { registerAdminLoginTests } from './admin-login-cases.mjs';

let app;
before(async () => { app = await createEnvironment(); });
after(async () => { await app?.close(); });
registerAdminLoginTests(() => app);
