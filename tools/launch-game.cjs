'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const host = '127.0.0.1';
const port = 49761;
const authority = host + ':' + port;
const gameUrl = 'http://' + authority + '/abyss/';
const healthPath = '/abyss/launcher-health';
const installation = createHash('sha256').update(root).digest('hex');
const pages = new Map([
  ['/abyss/', ['index.html', 'text/html; charset=utf-8']],
  ['/abyss/cookie-store.js', ['cookie-store.js', 'text/javascript; charset=utf-8']]
]);

function createGameServer() {
  return http.createServer({ maxHeaderSize: 192 * 1024 }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.headers.host !== authority) {
      response.writeHead(400).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (request.url === healthPath) {
      response.writeHead(204, { 'X-Abyss-Installation': installation }).end();
      return;
    }
    const page = pages.get(request.url.split('?')[0]);
    if (!page) {
      response.writeHead(404).end();
      return;
    }
    try {
      const bytes = await fs.readFile(path.join(root, page[0]));
      response.writeHead(200, { 'Content-Type': page[1], 'Content-Length': bytes.length });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch {
      response.writeHead(500).end();
    }
  });
}

function existingGameIsRunning() {
  return new Promise(resolve => {
    const probe = http.request({ hostname: host, port, path: healthPath, method: 'HEAD' }, response => {
      response.resume();
      resolve(response.statusCode === 204 && response.headers['x-abyss-installation'] === installation);
    });
    probe.setTimeout(1500, () => probe.destroy());
    probe.on('error', () => resolve(false));
    probe.end();
  });
}

function openGame() {
  const entry = pathToFileURL(path.join(root, 'index.html'));
  entry.hash = 'abyss-cookie-launch';
  const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', entry.href], {
    windowsHide: true, stdio: 'ignore'
  });
  browser.on('error', () => console.error('브라우저에서 ' + gameUrl + ' 주소를 여세요.'));
  browser.unref();
}

if (require.main === module) {
  const server = createGameServer();
  server.once('error', async error => {
    if (error.code === 'EADDRINUSE' && await existingGameIsRunning()) {
      openGame();
      return;
    }
    console.error(error.code === 'EADDRINUSE'
      ? '게임 포트 ' + port + '을 다른 프로그램에서 사용 중입니다. 해당 프로그램을 종료한 뒤 실행해 주세요.'
      : '게임 서버를 시작할 수 없습니다. ' + error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log('심연 강하  ' + gameUrl + '\n플레이 중에는 이 창을 열어 두세요. 창을 닫으면 게임 서버가 종료됩니다.');
    openGame();
  });
}

module.exports = { createGameServer };
