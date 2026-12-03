import { spawn } from 'node:child_process';

// Build produksi terpisah dari .next/dev yang dipakai sesi pengembangan pengguna.
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
  stdio: 'inherit', windowsHide: true,
  env: { ...process.env, WISMA_TEST_DIST_DIR: process.env.WISMA_TEST_DIST_DIR ?? '.next-pp-test', NEXT_TELEMETRY_DISABLED: '1' },
});
child.on('error', () => { console.error('Tidak dapat memulai build pengujian.'); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
