'use strict';
// A stand-in for Supabase Storage, for the menu screens tests: it keeps the objects in memory and answers the
// handful of calls src/msstore.js makes, the way Supabase answers them. `down` makes every call fail like a dead network.
const BASE = 'https://erp-test.supabase.co';
const KEY = 'test-storage-key';

function fakeStorage({ bucket = false } = {}) {
  const st = { objects: new Map(), cache: new Map(), bucket, calls: [], down: false, refuse: false };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const noBucket = () => json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
  st.fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname.replace('/storage/v1', ''));
    st.calls.push({ method: init.method, path, apikey: init.headers?.apikey, auth: init.headers?.Authorization });
    if (st.down) throw new TypeError('fetch failed');
    if (st.refuse || init.headers?.apikey !== KEY || init.headers?.Authorization !== `Bearer ${KEY}`) return json(403, { message: 'Invalid API key' });
    let m;
    if (init.method === 'POST' && path === '/bucket') {
      if (st.bucket) return json(409, { message: 'The resource already exists' });
      const b = JSON.parse(init.body); st.bucket = b.id; st.public = b.public; return json(200, { name: b.id });
    }
    if ((m = /^\/object\/sign\/([^/]+)$/.exec(path)) && init.method === 'POST') {
      if (m[1] !== st.bucket) return noBucket();
      const b = JSON.parse(init.body);
      return json(200, b.paths.map((p) => (st.objects.has(p) ? { error: null, path: p, signedURL: `/object/sign/${m[1]}/${p}?token=t${b.expiresIn}` } : { error: 'Either the object does not exist or you do not have access to it', path: p, signedURL: null })));
    }
    if ((m = /^\/object\/([^/]+)$/.exec(path)) && init.method === 'DELETE') {
      if (m[1] !== st.bucket) return noBucket();
      const gone = []; for (const p of JSON.parse(init.body).prefixes) if (st.objects.delete(p)) gone.push({ name: p });
      return json(200, gone);
    }
    if ((m = /^\/object\/([^/]+)\/(.+)$/.exec(path))) {
      if (m[1] !== st.bucket) return noBucket();
      if (init.method === 'POST') { st.objects.set(m[2], Buffer.from(init.body)); st.cache.set(m[2], init.headers?.['cache-control']); return json(200, { Key: `${m[1]}/${m[2]}` }); }
      if (init.method === 'GET') return st.objects.has(m[2]) ? new Response(st.objects.get(m[2]), { status: 200 }) : json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
    return json(404, { message: 'Not found' });
  };
  return st;
}

module.exports = { fakeStorage, BASE, KEY };
