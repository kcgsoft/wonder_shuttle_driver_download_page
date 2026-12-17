'use strict';

const button = document.getElementById('download');
const action = document.getElementById('action');
const message = document.getElementById('message');
const version = document.getElementById('version');
const storageName = 'wonder-shuttle-driver-install-key';

function getKey() {
  const fragment = location.hash;
  let key;
  if (fragment) {
    history.replaceState(null, '', location.pathname);
    key = new URLSearchParams(fragment.slice(1)).get('key');
  }
  try {
    if (fragment) {
      sessionStorage.removeItem(storageName);
      if (validKey(key)) sessionStorage.setItem(storageName, key);
    } else {
      key = sessionStorage.getItem(storageName);
    }
  } catch {
    // Private browsers may prevent storage. The link still works in this document.
  }
  if (!validKey(key)) return null;
  const decoded = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '=');
  return Uint8Array.from(decoded, c => c.charCodeAt(0));
}

function validKey(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

async function readFile(path, format, timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(path, {
      signal: controller.signal, cache: 'no-store', credentials: 'omit', redirect: 'error'
    });
    if (!response.ok) throw new Error('network');
    return await response[format]();
  } finally {
    clearTimeout(timer);
  }
}

async function getRelease() {
  const release = await readFile('version.json?t=' + Date.now(), 'json', 15000);
  const {versionCode, versionName, sha256, file} = release;
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0 ||
      typeof versionName !== 'string' || !versionName || versionName.length > 48 ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) ||
      file !== 'driver-' + versionCode + '.apk.enc') throw new Error('release');
  version.textContent = '버전 ' + versionName + ' (' + versionCode + ')';
  return release;
}

async function decryptFile(keyBytes, release, encrypted) {
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  const apk = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: encrypted.subarray(0, 12)
  }, key, encrypted.subarray(12));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', apk));
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== release.sha256) throw new Error('integrity');
  return apk;
}

function saveFile(bytes, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], {type: 'application/vnd.android.package-archive'}));
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function show(label, text, {busy = false, error = false} = {}) {
  action.textContent = label;
  button.hidden = !label;
  button.disabled = !label || busy;
  message.classList.toggle('error', error);
  message.textContent = text;
}

async function init() {
  const key = getKey();
  if (!key) {
    show('', '담당자에게 받은 전용 설치 링크를 열어 주세요.\n링크가 없으면 배차 담당자에게 요청하세요.');
    return;
  }
  if (!window.crypto || !window.crypto.subtle) {
    show('', '담당자에게 받은 설치 링크를 안드로이드 휴대폰의 Chrome에서 열어 주세요.');
    return;
  }
  let release;
  async function check() {
    show('버전 확인 중…', '잠시 기다려 주세요.', {busy: true});
    try {
      release = await getRelease();
      show('기사앱 다운로드', '파일을 받은 뒤 알림에서 ‘열기’를 누르세요.');
    } catch {
      show('다시 확인', '버전을 확인하지 못했습니다.\n인터넷 연결을 확인하고 다시 시도해 주세요.', {error: true});
    }
  }

  button.addEventListener('click', async () => {
    if (!release) return check();
    show('설치 파일 가져오는 중…', '이 화면에서 잠시 기다려 주세요.', {busy: true});
    let encrypted;
    try {
      encrypted = new Uint8Array(await readFile(release.file, 'arrayBuffer', 120000));
    } catch {
      show('다운로드 다시 시도', '파일을 받지 못했습니다.\n인터넷 연결을 확인하고 다시 시도해 주세요.', {error: true});
      return;
    }
    try {
      const apk = await decryptFile(key, release, encrypted);
      saveFile(apk, 'driver-' + release.versionCode + '.apk');
      show('다시 다운로드', '다운로드가 끝나면 ‘열기’를 누르세요.\n알림이 없으면 Chrome의 다운로드 목록에서 driver-' + release.versionCode + '.apk를 여세요.');
    } catch {
      show('다시 시도', '설치 파일을 확인할 수 없습니다.\n담당자에게 받은 최신 링크를 Chrome에서 다시 열어 주세요.', {error: true});
    }
  });
  await check();
}

init().catch(() => show('', '설치 링크를 Chrome에서 다시 열어 주세요.', {error: true}));

window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#key=')) location.reload();
});
