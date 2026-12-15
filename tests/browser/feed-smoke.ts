// The browser drivers provide navigation, assertions and interaction.
// Keep the product sequence identical across installed extensions.
export async function feedSmoke(host: {
  offFeed(): Promise<void>;
  enter(): Promise<void>;
  filtered(): Promise<void>;
  reveal(): Promise<void>;
  leave(): Promise<void>;
}) {
  await host.offFeed();
  await host.enter();
  await host.filtered();
  await host.reveal();
  await host.leave();
  await host.offFeed();
}
