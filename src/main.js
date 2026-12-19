import './style.css';
import './ui/tokens.css';
import './ui/components.css';
import './ui/access.css';
import './ui/experience.css';
import './ui/emotions-fidelity.css';
import './ui/training-fidelity.css';
import './ui/home-fidelity.css';
import './ui/remaining-views.css';
import './ui/history-fidelity.css';
import {mountLocalAccess} from './accounts/access.js';
import {createLocalAccounts} from './accounts/auth.js';
import {createOfflineCache} from './offline/cache.js';
import {createServerHistory} from './history/server.js';

const offline = createOfflineCache();
mountLocalAccess(document.querySelector('#app'), {
 accounts: createLocalAccounts(),
 offline,
 serverHistory:import.meta.env.PROD?createServerHistory(window.fetch.bind(window)):undefined,
 secure: window.isSecureContext && Boolean(window.crypto?.subtle),
});
if (import.meta.env.PROD) offline.start();
