/** Credential fields are created only on the access screen and cleared on submit. */
export function mountAccessView(root, {openDevice, authenticate, focus, message}) {
 root.innerHTML = `
  <main id="main-content" class="access-page" tabindex="-1" aria-labelledby="access-heading">
   <div class="brand" aria-label="XGym"><span class="brand-mark" aria-hidden="true">x</span>gym</div>
   <h1 id="access-heading" tabindex="-1">Cuentas locales</h1>
   <p>Los datos de cada cuenta se cifran con su contraseña y se guardan solo en este navegador.</p>
   <section class="access-card" aria-label="Acceso con contraseña">
    <div data-account-form></div>
    <p class="access-error" role="alert" tabindex="-1" hidden></p>
    <p class="access-status" role="status">Consultando cuentas locales…</p>
   </section>
   <section class="access-card access-device" aria-labelledby="access-device-heading">
    <div>
     <h2 id="access-device-heading">Espacio de este dispositivo</h2>
     <p>Abre tus datos anteriores. Este espacio se abre sin contraseña.</p>
    </div>
    <button type="button" class="button button-outline" data-open-device>Abrir espacio del dispositivo</button>
   </section>
  </main>`;
 const panel = root.querySelector('.access-page');
 const formSlot = panel.querySelector('[data-account-form]');
 const errorSlot = panel.querySelector('[role="alert"]');
 const statusSlot = panel.querySelector('[role="status"]');
 const deviceButton = panel.querySelector('[data-open-device]');
 let accounts = [];
 let mode;
 let busy = false;
 let destroyed = false;

 function showError(value, moveFocus = false) {
  errorSlot.textContent = value;
  errorSlot.hidden = !value;
  if (moveFocus) errorSlot.focus();
 }

 function renderForm(nextMode) {
  mode = nextMode;
  const creating = mode === 'register';
  formSlot.innerHTML = `
   <form>
    <fieldset>
     <legend>${creating ? 'Crear cuenta local' : 'Entrar en una cuenta'}</legend>
     <label>Nombre de cuenta
      ${creating ? '<input name="name" required autocomplete="username" autocapitalize="none">' : '<select name="name" required autocomplete="username"></select>'}
     </label>
     <label>Contraseña
      <input type="password" name="password" required ${creating ? 'minlength="8" autocomplete="new-password" aria-describedby="access-password-help"' : 'autocomplete="current-password"'}>
     </label>
     ${creating ? '<label>Repite la contraseña<input type="password" name="confirmation" required minlength="8" autocomplete="new-password"></label>' : ''}
     ${creating ? '<p id="access-password-help">Usa al menos 8 caracteres. Si olvidas la contraseña o borras los datos del navegador, perderás el acceso a la cuenta.</p>' : ''}
     <button type="submit" class="button button-dark">${creating ? 'Crear cuenta' : 'Entrar'}</button>
     ${accounts.length ? `<button type="button" class="text-button" data-toggle-account-mode>${creating ? 'Entrar en una cuenta existente' : 'Crear cuenta local'}</button>` : ''}
    </fieldset>
   </form>`;
  if (!creating) {
   const select = formSlot.querySelector('select');
   for (const {id, name} of accounts) {
    const option = root.ownerDocument.createElement('option');
    option.value = id;
    option.textContent = name;
    select.append(option);
   }
  }
  formSlot.querySelector('fieldset').disabled = busy;
 }

 async function run(action, status) {
  busy = true;
  deviceButton.disabled = true;
  const fields = formSlot.querySelector('fieldset');
  if (fields) fields.disabled = true;
  showError('');
  statusSlot.textContent = status;
  try {
   await action();
  } catch (error) {
   if (destroyed) return;
   const expected = ['Nombre de cuenta o contraseña incorrectos.', 'Ya existe una cuenta con ese nombre.'];
   showError(expected.includes(error?.message) ? error.message : 'No se ha podido completar el acceso. Vuelve a intentarlo.', true);
  } finally {
   if (!destroyed) {
    busy = false;
    deviceButton.disabled = false;
    const fields = formSlot.querySelector('fieldset');
    if (fields) fields.disabled = false;
    statusSlot.textContent = '';
   }
  }
 }

 function onSubmit(event) {
  event.preventDefault();
  if (busy) return;
  const {name, password, confirmation} = event.target.elements;
  const credentials = {
   name: mode === 'register' ? name.value.trim() : accounts.find(account => account.id === name.value)?.name,
   password: password.value,
  };
  password.value = '';
  if (confirmation) {
   const matches = confirmation.value === credentials.password;
   confirmation.value = '';
   if (!credentials.name || !matches || credentials.password.length < 8) {
    showError(!credentials.name ? 'Escribe un nombre para la cuenta.' : !matches ? 'Las contraseñas deben coincidir.' : 'Usa al menos 8 caracteres.', true);
    return;
   }
  }
  run(() => authenticate(mode, credentials), mode === 'register' ? 'Creando la cuenta…' : 'Abriendo la cuenta…');
 }

 function onClick(event) {
  if (busy) return;
  if (event.target.closest('[data-open-device]')) {
   run(openDevice, 'Abriendo el espacio del dispositivo…');
  } else if (event.target.closest('[data-toggle-account-mode]')) {
   showError('');
   renderForm(mode === 'register' ? 'signIn' : 'register');
   formSlot.querySelector('[name="name"]').focus();
  }
 }

 showError(message);
 if (focus) panel.querySelector('#access-heading').focus();
 panel.addEventListener('submit', onSubmit);
 panel.addEventListener('click', onClick);
 return {
  setAccounts(entries) {
   accounts = entries;
   if (!busy) statusSlot.textContent = '';
   renderForm(accounts.length ? 'signIn' : 'register');
  },
  setUnavailable(reason) {
   if (!busy) statusSlot.textContent = '';
   showError(reason);
  },
  destroy() {
   destroyed = true;
   for (const field of panel.querySelectorAll('input[type="password"]')) field.value = '';
   panel.removeEventListener('submit', onSubmit);
   panel.removeEventListener('click', onClick);
   panel.remove();
  },
 };
}
