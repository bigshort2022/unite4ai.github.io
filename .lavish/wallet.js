(() => {
  const dialog = document.querySelector('#wallet');
  const trigger = document.querySelector('.wallet-trigger');
  const title = document.querySelector('#wallet-title');
  const intro = document.querySelector('#wallet-intro');
  const action = document.querySelector('#wallet-action');
  const status = document.querySelector('#wallet-status');
  const initial = intro.textContent;
  let connected, pending;

  const standalone = window.top === window && window.isSecureContext && location.protocol !== 'file:';
  if (!standalone) {
    action.hidden = true;
    intro.textContent = 'Open the standalone preview over HTTPS or localhost in a browser with an Ethereum wallet. Embedded and local file previews cannot connect.';
    return;
  }
  document.querySelector('#wallet-origin').textContent = 'Requesting site: ' + location.origin;

  function render(address, message) {
    const short = address && `${address.slice(0,6)}…${address.slice(-4)}`;
    trigger.toggleAttribute('data-connected', Boolean(short));
    trigger.querySelector('span').textContent = short ? `Wallet ${short}` : 'Connect wallet';
    trigger.title = short ? `Manage wallet ${short}` : 'Connect wallet';
    title.textContent = short ? 'Wallet connected' : 'Connect wallet';
    intro.textContent = short ? `Account ${short} is visible to this preview. To revoke site permission, use your wallet’s connected sites settings.` : initial;
    action.textContent = short ? 'Disconnect from preview' : 'Connect browser wallet';
    action.disabled = false;
    status.textContent = message;
  }
  function clear(message) {
    pending = undefined;
    if (connected) {
      connected.removeListener('accountsChanged', accountsChanged);
      connected.removeListener('disconnect', disconnected);
      connected = undefined;
    }
    render(null, message);
  }
  function disconnected() { clear('Wallet disconnected.'); }
  function accountsChanged(accounts) {
    const address = Array.isArray(accounts) && accounts[0];
    if (typeof address !== 'string' || !/^0x[0-9a-f]{40}$/i.test(address)) {
      clear('No account shared. Unlock your wallet or choose an account and try again.');
      return;
    }
    render(address, '');
  }
  // Closing the dialog cannot dismiss a provider prompt. Ignore any later approval.
  dialog.addEventListener('close', () => {
    if (pending) clear('Finish or cancel any pending request in your wallet before retrying.');
  });
  window.addEventListener('pagehide', () => clear(''));
  action.onclick = async () => {
    if (connected) {
      clear('Disconnected here. Revoke site permission separately in your wallet.');
      return;
    }
    const provider = window.ethereum;
    if (!provider || typeof provider.request !== 'function' || typeof provider.on !== 'function' || typeof provider.removeListener !== 'function') {
      status.textContent = 'No compatible Ethereum wallet detected. Enable your wallet extension or open this page in your wallet’s browser, then try again.';
      return;
    }
    const request = pending = Symbol();
    action.disabled = true;
    status.textContent = 'Approve or decline the account request in your wallet.';
    try {
      const accounts = await provider.request({ method: 'eth_requestAccounts' });
      if (pending !== request || !dialog.open) return;
      connected = provider;
      provider.on('accountsChanged', accountsChanged);
      provider.on('disconnect', disconnected);
      accountsChanged(accounts);
      pending = undefined;
    } catch (error) {
      if (pending !== request) return;
      clear(error?.code === 4001 ? 'Connection declined. No account connected.' :
        error?.code === -32002 ? 'A wallet request is already open. Check your wallet.' :
        'Could not connect. Check your wallet and try again.');
    }
  };
})();
