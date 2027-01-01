// Loaded into the Mac app's Core: Core leaves when the app has gone, even if it was forced to quit.
const app = Number(process.env.TVM_MAC_APP_PID);
if (Number.isInteger(app) && app > 1) {
  setInterval(() => {
    try { process.kill(app, 0); } catch { process.kill(process.pid, 'SIGTERM'); }
  }, 3000).unref();
}
