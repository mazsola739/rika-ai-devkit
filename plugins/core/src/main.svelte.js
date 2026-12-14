// The entry point: RikaCore.mount(element, { endpoint }) puts the Core visualization into an element and returns
// { setVisible(bool), destroy() }. The web page calls setVisible as its Core page is shown or left.
import { mount as svelteMount, unmount } from 'svelte';
import App from './App.svelte';

export function mount(target, { endpoint = '/core/events' } = {}) {
  const props = $state({ endpoint, visible: true });
  const app = svelteMount(App, { target, props });
  return {
    setVisible(v) {
      props.visible = v;
    },
    destroy() {
      unmount(app);
    },
  };
}
