import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Mirrors the 404 router in .github/workflows/deploy-web.yml and the
// restore snippet in each app's index.html.
function route(path, search = '', hash = '') {
  const bases = ['/Yobou_Market/admin/', '/Yobou_Market/partner/', '/Yobou_Market/web/', '/Yobou_Market/'];
  const base = bases.filter((b) => path.indexOf(b) === 0)[0] || '/Yobou_Market/';
  const rest = path.slice(base.length);
  const query = search ? '&' + search.slice(1).replace(/&/g, '~and~') : '';
  return base + '?/' + rest.replace(/&/g, '~and~') + query + hash;
}
function restore(pathname, search, hash = '') {
  if (search && search[1] === '/') {
    const decoded = search.slice(1).split('&').map((s) => s.replace(/~and~/g, '&')).join('?');
    return pathname.replace(/\/$/, '') + decoded + hash;
  }
  return pathname + search + hash;
}

test('admin deep link routes to admin app, not customer onboarding', () => {
  assert.equal(route('/Yobou_Market/admin/login'), '/Yobou_Market/admin/?/login');
  assert.equal(restore('/Yobou_Market/admin/', '?/login'), '/Yobou_Market/admin/login');
});
test('partner/web/customer deep links keep their app and query', () => {
  assert.equal(route('/Yobou_Market/partner/orders', '?a=1&b=2'), '/Yobou_Market/partner/?/orders&a=1~and~b=2');
  assert.equal(restore('/Yobou_Market/partner/', '?/orders&a=1~and~b=2'), '/Yobou_Market/partner/orders?a=1&b=2');
  assert.equal(route('/Yobou_Market/login'), '/Yobou_Market/?/login');
  assert.equal(route('/Yobou_Market/web/cart'), '/Yobou_Market/web/?/cart');
});
test('admin route stubs exist and every index.html carries restore', () => {
  for (const r of ['login', 'dashboard', 'products', 'products/new', 'orders', 'vendors']) {
    const stub = readFileSync(new URL(`../Internal_Web_Admin/public/${r}/index.html`, import.meta.url), 'utf8');
    assert.match(stub, new RegExp(`\\?/${r.replace('/', '\\/')}`), r);
  }
  for (const app of ['APP_shopper_and_buyer', 'Internal_Web_Admin', 'Partner_Web_Vendor', 'Web_Version_APP']) {
    const html = readFileSync(new URL(`../${app}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /SPA deep-link restore/, app);
  }
});
