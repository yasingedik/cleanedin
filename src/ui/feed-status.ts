const messages = {
  checking: 'Checking feed…',
  'no-posts': 'No posts detected. Feed may be empty or unsupported.',
  limited: 'Some post layouts are unfamiliar. Filtering is limited.',
  reading: 'Feed detected'
};

export interface FeedStatusSource {
  status: keyof typeof messages;
  exportReport(): string;
}

export function createFeedStatus(source: FeedStatusSource, signal: AbortSignal) {
  const row = document.createElement('div');
  row.className = 'cleanedin-feed-status';
  const label = document.createElement('span');
  label.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Download report';
  button.title = 'Download local feed counts and timing only';
  button.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted) return;
      const link = document.createElement('a');
      link.download = 'cleanedin-diagnostics.json';
      // The report has a fixed, small schema. Keep it off the shared DOM.
      link.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(source.exportReport());
      link.click();
    },
    { signal }
  );
  row.append(label, button);
  function update(status: FeedStatusSource['status']) {
    row.dataset.status = status;
    label.textContent = messages[status];
  }
  update(source.status);
  return { row, update };
}
