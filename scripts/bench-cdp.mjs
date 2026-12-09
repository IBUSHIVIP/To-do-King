// bench 用的极简 CDP 执行器：node bench-cdp.mjs <port> <expression>
// 只依赖 Node 22 自带的 fetch / WebSocket，不需要装任何东西
const port = process.argv[2];
const expr = process.argv[3];

const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = list.find((t) => t.type === 'page');
if (!page) {
  console.error('没有找到页面目标');
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params) =>
  new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

await new Promise((res) => ws.addEventListener('open', res));
const r = await send('Runtime.evaluate', {
  expression: expr,
  awaitPromise: true,
  returnByValue: true,
  userGesture: true
});
const details = r.result && r.result.exceptionDetails;
if (details) console.error('JS 报错: ' + (details.exception && details.exception.description));
else console.log(JSON.stringify(r.result && r.result.result ? r.result.result.value : null));
ws.close();