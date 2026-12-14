// The entry point: RikaCore.mount(element, { endpoint, demo }) puts the Core visualization into an element and
// returns { setVisible(bool), destroy() }. The web page calls setVisible as its Core page is shown or left.
// demo: the public demo site (the simulator only, no Live source).
import { createApp } from './app.js';

export function mount(target, { endpoint = '/core/events', demo = false } = {}) {
  return createApp(target, { endpoint, demo });
}
