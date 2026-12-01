const DEFAULT_CACHE_DAYS = 7;
const input = document.getElementById('username');
const daysInput = document.getElementById('cacheDays');
const status = document.getElementById('status');

chrome.storage.local.get('bwp:config', ({ 'bwp:config': config }) => {
  input.value = (config && config.username) || '';
  daysInput.value = (config && config.cacheDays) || DEFAULT_CACHE_DAYS;
});

document.getElementById('save').addEventListener('click', () => {
  const username = input.value.trim();
  let cacheDays = Math.round(Number(daysInput.value));
  if (!(cacheDays >= 1)) cacheDays = DEFAULT_CACHE_DAYS;
  cacheDays = Math.min(cacheDays, 365);
  daysInput.value = cacheDays;

  chrome.storage.local.set({ 'bwp:config': { username, cacheDays } }, () => {
    status.textContent = '저장됨 · 페이지를 새로고침하세요';
  });
});

document.getElementById('clear').addEventListener('click', () => {
  chrome.storage.local.get(null, (all) => {
    const keys = Object.keys(all).filter((k) => k.startsWith('bwp:') && k !== 'bwp:config');
    chrome.storage.local.remove(keys, () => {
      status.textContent = `캐시 ${keys.length}개 삭제됨`;
    });
  });
});
