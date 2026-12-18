import assert from 'node:assert/strict';
import { waitFor } from './driver.mjs';

// Work only in the temporary profile. The test tab observes the actual
// action popup through Firefox's getViews API, without changing the ZIP.
export async function checkRecovery({ run, chrome, request }, { id, popup, feed, handle }) {
  const focus = (handle) => request('/window', { handle });
  const widget = id.toLowerCase().replace(/[^a-z0-9_-]/g, '_') + '-browser-action';
  const origin = 'https://www.linkedin.com/*';
  await focus(handle);
  await run(`
    window.toolbarResult = null;
    const timer = setInterval(() => {
      const views = browser.extension.getViews({type: 'popup'});
      const control = views[0]?.document.querySelector('button[data-category=video]');
      if (views.length !== 1 || control?.textContent !== 'Hide') return;
      clearInterval(timer);
      window.toolbarResult = views[0].location.href;
      control.click();
    }, 100);
  `);
  await focus(feed);
  await chrome('CustomizableUI.addWidgetToArea(arguments[0], CustomizableUI.AREA_NAVBAR)', widget);
  await waitFor('pinned toolbar action', () =>
    chrome("return !!document.getElementById(arguments[0])?.querySelector('toolbarbutton')", widget)
  );
  await chrome("document.getElementById(arguments[0]).querySelector('toolbarbutton').click()", widget);
  await waitFor('open browser action panel', () => chrome(`
    return Array.from(document.querySelectorAll('browser')).some(b =>
      b.currentURI?.spec === arguments[0] && b.closest('panel')?.state === 'open')
  `, popup));
  await waitFor('toolbar edit reached feed', () =>
    run("return getComputedStyle(document.querySelector('#post-video')).display !== 'none'")
  );
  await chrome(`
    const panel = Array.from(document.querySelectorAll('browser')).find(b =>
      b.currentURI?.spec === arguments[0] && b.closest('panel')?.state === 'open');
    panel.closest('panel').hidePopup();
  `, popup);
  await focus(handle);
  assert.equal(await run('return window.toolbarResult'), popup);
  await waitFor('toolbar edit persisted', () =>
    run("return browser.storage.sync.get('categoryActions').then(s => s.categoryActions.video === 'show')")
  );
  console.log('Native toolbar popup opened, updated the feed and saved a rule');

  // Exercise a real permission change on the declared fixture origin.
  // No native consent prompt is tested. Restore only the original permission.
  const granted = () => chrome(`
    return WebExtensionPolicy.getByID(arguments[0]).allowedOrigins.patterns
      .some(p => p.pattern === arguments[1])
  `, id, origin);
  assert.equal(await granted(), true);
  assert.equal(await run('return browser.permissions.remove({ origins: [arguments[0]] })', origin), true);
  await waitFor('site access removed', async () => !(await granted()));
  await focus(feed);
  await request('/refresh', {});
  assert.equal(await run(`
    return document.readyState === 'complete' && !document.documentElement.dataset.cleanedinContentBoot &&
      !document.querySelector('#cleanedin-floating-options, .cleanedin-badge') &&
      getComputedStyle(document.querySelector('#post-ad')).display !== 'none'
  `), true);
  await chrome(`
    const {ExtensionPermissions} = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    return ExtensionPermissions.add(arguments[0], {origins:[arguments[1]],permissions:[]},
      WebExtensionPolicy.getByID(arguments[0]).extension)
  `, id, origin);
  await waitFor('site access restored', granted);
  await request('/refresh', {});
  await waitFor('one panel and restored rules after regrant', () => run(`
    const hidden = id => getComputedStyle(document.getElementById(id)).display === 'none';
    return document.querySelectorAll('#cleanedin-floating-options iframe').length === 1 &&
      hidden('post-ad') && hidden('post-unknown') && !hidden('post-video')
  `));
  console.log('Revoking access stopped injection. Restoring it recovered the saved rules');
}
