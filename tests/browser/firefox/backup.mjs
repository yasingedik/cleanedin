import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitFor } from './driver.mjs';

export async function checkBackup({ request, run }, { downloads, feed, popup }) {
  const focus = (handle) => request('/window', { handle });
  const element = async (selector) => {
    const result = await request('/element', { using: 'css selector', value: selector });
    return '/element/' + result['element-6066-11e4-a52e-4f735466cecf'];
  };
  const click = async (selector) => request((await element(selector)) + '/click', {});
  const status = (expected) =>
    waitFor(expected, () =>
      run("return document.querySelector('#status').textContent === arguments[0]", expected)
    );
  async function upload(path, expected) {
    // Reopen between imports so an earlier identical status cannot satisfy this one.
    await request('/refresh', {});
    await waitFor('backup controls ready', () =>
      run("return !!document.querySelector('button[data-category=video]')")
    );
    await run("document.querySelector('details[data-section-key=data]').open = true");
    await request((await element('#importFile')) + '/value', { text: path });
    await status(expected);
  }
  async function checkFeed(filtered) {
    await focus(feed);
    await request('/refresh', {});
    await waitFor('ad, video and keyword decisions after reload', () =>
      run(
        `
      const hidden = id => getComputedStyle(document.getElementById(id)).display === 'none';
      return document.querySelectorAll('article[data-cleanedin-post-id]').length === 3 &&
        hidden('post-ad') && hidden('post-video') === arguments[0] &&
        hidden('post-unknown') === arguments[0];
    `,
        filtered
      )
    );
    await focus(popup);
  }
  async function checkRestored() {
    await request('/refresh', {});
    await waitFor('restored popup after reload', () =>
      run(`
      return document.querySelector('button[data-category=video]')?.textContent === 'Hide' &&
        document.querySelector('#excludeKeywords').value === 'plain' &&
        document.querySelector('#excludeKeywordsAction').textContent === 'Hide' &&
        document.querySelector('#enabled').checked;
    `)
    );
    await checkFeed(true);
  }

  await focus(popup);
  const seed = join(downloads, 'synthetic.json');
  writeFileSync(seed, JSON.stringify({ excludeKeywords: ['Plain'], excludeKeywordsAction: 'hide' }));
  await upload(seed, 'Imported');
  await checkFeed(true);

  // Validate the actual Firefox download, not just the popup acknowledgement.
  const backup = join(downloads, 'cleanedin-settings.json');
  await click('#exportBtn');
  await status('Exported');
  await waitFor('completed settings download', () => {
    if (!existsSync(backup) || existsSync(backup + '.part')) return false;
    const data = readFileSync(backup, 'utf8');
    return data.trimEnd().endsWith('}');
  });
  const saved = JSON.parse(readFileSync(backup, 'utf8'));
  assert.equal(saved.schemaVersion, 6);
  assert.equal(saved.categoryActions.video, 'hide');
  assert.deepEqual(saved.excludeKeywords, ['plain']);
  assert.equal(saved.excludeKeywordsAction, 'hide');

  const reset = join(downloads, 'reset.json');
  writeFileSync(
    reset,
    JSON.stringify({
      categoryActions: { video: 'show' },
      excludeKeywords: [],
      excludeKeywordsAction: 'off'
    })
  );
  await upload(reset, 'Imported');
  await checkFeed(false);
  await upload(backup, 'Imported');
  await checkRestored();
  console.log('Firefox downloaded backup restored category and keyword filtering after reload');

  const invalid = join(downloads, 'future.json');
  writeFileSync(invalid, JSON.stringify({ schemaVersion: saved.schemaVersion + 1, enabled: false }));
  await upload(invalid, 'Invalid settings file');
  await checkRestored();
  console.log('Unsupported backup rejected without changing saved filters');
}
