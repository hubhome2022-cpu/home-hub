// Shown for an address the app doesn't know.
import { html } from '../vendor.js';

export function NotFound() {
  return html`<div class="empty">
    <h1 class="h2">That page doesn't exist</h1>
    <a class="btn btn-ink" href="#/home">Go to Home</a>
  </div>`;
}
