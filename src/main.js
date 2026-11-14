import './style.css';
import './ui/tokens.css';
import './ui/components.css';
import {mountPersistentApp} from './bootstrap.js';
import {createOfflineCache} from './offline/cache.js';
const offline=createOfflineCache();
mountPersistentApp(document.querySelector('#app'),{offline});
if(import.meta.env.PROD)offline.start();
