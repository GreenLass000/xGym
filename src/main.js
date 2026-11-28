import './style.css';
import './ui/tokens.css';
import './ui/components.css';
import './ui/access.css';
import {mountLocalAccess} from './accounts/access.js';
import {createLocalAccounts} from './accounts/auth.js';
import {createOfflineCache} from './offline/cache.js';

const offline = createOfflineCache();
mountLocalAccess(document.querySelector('#app'), {
 accounts: createLocalAccounts(),
 offline,
 secure: window.isSecureContext && Boolean(window.crypto?.subtle),
});
if (import.meta.env.PROD) offline.start();
