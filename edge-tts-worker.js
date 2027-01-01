/**
 * 真声朗读中转（Cloudflare Worker）
 * ============================================
 * 语文闯关岛 · 微软神经网络语音（儿童音）中转服务
 *
 * 为什么需要它：微软的在线朗读接口只允许自家 Edge 浏览器的"大声朗读"工具
 * 直连（校验固定的 Origin 标识），普通网页会被拒绝。这个中转只有十几行，
 * 只做一件事：替你的网页补上这个标识，把语音请求原样转发过去。
 *
 * 免费额度：Cloudflare 免费版每天 100,000 次请求，家庭使用绰绰有余，
 * 无需信用卡，也无需支付任何费用。
 *
 * ── 搭建步骤（约 5 分钟）─────────────────────────────
 *
 * 1. 打开 https://dash.cloudflare.com/sign-up 注册（免费）。
 * 2. 登录后，在左侧菜单点「Workers 和 Pages」（Workers & Pages），
 *    再点「创建应用程序」→「创建 Worker」。
 * 3. 名字随意（比如 yuwen-tts），点「部署」。
 *    部署完成后你会得到一个地址，形如：
 *    https://yuwen-tts.你的用户名.workers.dev
 * 4. 点「编辑代码」，把下面的代码全部删除，
 *    粘贴本文件「===== 复制以下全部代码 =====」之后的所有内容，再点「部署」。
 * 5. 打开语文闯关岛 → 家长看板 → 「真人朗读语音（儿童音）」，
 *    把你的 https://...workers.dev 地址粘贴进去，点「保存」，
 *    然后点「试听」——听到小女孩说"你好呀，我是云夏"就成功了！
 * 6. 回到点读页，点句子就是真声朗读；点「声音」按钮可以在
 *    云夏（童声女孩）、云希（童声男孩）、晓晓、晓伊、云扬之间切换，
 *    也可以切回系统自带语音。
 *
 * ── 常见问题 ────────────────────────────────────────
 * · 点「试听」10 秒后没声音：确认步骤 4 已点「部署」；确认地址以
 *   https:// 开头且没有多余空格。
 * · 需要联网使用；断网或中转失效时，应用会自动改用系统语音，不影响其它功能。
 * · 中转只转发语音请求，不保存任何数据。
 *
 * ===== 复制以下全部代码 =====
 */

export default {
  async fetch(request) {
    const upgrade = request.headers.get('Upgrade') || '';
    if (upgrade.toLowerCase() !== 'websocket') {
      return new Response('yuwen tts proxy ok', { status: 200 });
    }

    const url = new URL(request.url);
    const gec = url.searchParams.get('gec') || '';
    const cid = url.searchParams.get('cid') || '';
    const upstream =
      'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1' +
      '?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4' +
      '&Sec-MS-GEC=' + encodeURIComponent(gec) +
      '&Sec-MS-GEC-Version=2-143.0.3650.75' +
      '&ConnectionId=' + encodeURIComponent(cid);

    const upstreamResp = await fetch(upstream, {
      headers: {
        'Upgrade': 'websocket',
        'Origin': 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
        'Pragma': 'no-cache',
        'Cache-Control': 'no-cache'
      }
    });

    const upstreamWs = upstreamResp.webSocket;
    if (!upstreamWs) {
      return new Response('upstream failed', { status: 502 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();
    upstreamWs.accept();

    const buf = [];
    upstreamWs.addEventListener('open', () => {
      while (buf.length) {
        try { upstreamWs.send(buf.shift()); } catch (e) { break; }
      }
    });
    upstreamWs.addEventListener('message', (e) => {
      if (server.readyState === 1) server.send(e.data);
    });
    upstreamWs.addEventListener('close', () => { try { server.close(); } catch (e) {} });
    upstreamWs.addEventListener('error', () => { try { server.close(); } catch (e) {} });

    server.addEventListener('message', (e) => {
      if (upstreamWs.readyState === 1) upstreamWs.send(e.data);
      else buf.push(e.data);
    });
    server.addEventListener('close', () => { try { upstreamWs.close(); } catch (e) {} });
    server.addEventListener('error', () => { try { upstreamWs.close(); } catch (e) {} });

    return new Response(null, { status: 101, webSocket: client });
  }
};
