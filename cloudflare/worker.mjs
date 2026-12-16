const origin = 'https://total-informes-semanales.onrender.com';
const reads = /^\/(?:api|annual|health|photos\/[\w-]+|static\/[\w./-]+)?$/;
const writes = /^\/(?:login|logout|calendar|comparison|sellers|upload|validate-upload|photos|annual)$/;
const deny = status => new Response(null, {status, headers:{'Cache-Control':'no-store'}});

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (!env.PUBLIC_ORIGIN || u.origin !== env.PUBLIC_ORIGIN || u.protocol !== 'https:') return deny(403);
    const path = u.pathname;
    const post = request.method === 'POST';
    if (!['GET','HEAD','POST'].includes(request.method)) return deny(405);
    if (!(post ? writes : reads).test(path)) return deny(404);
    const h = request.headers;
    if (post && (h.get('origin') !== u.origin || h.get('sec-fetch-site') !== 'same-origin' || h.get('x-total') !== '1')) return deny(403);
    if (Number(h.get('content-length')) > 42*1024**2) return deny(413);
    try {
      if (path === '/login') {
        const ip = h.get('cf-connecting-ip');
        if (!ip || !env.LOGIN_LIMIT) return deny(503);
        if (!(await env.LOGIN_LIMIT.limit({key:ip})).success) return deny(429);
      }
      const headers = new Headers();
      for (const name of ['accept','content-type','x-total']) {
        if (h.has(name)) headers.set(name,h.get(name));
      }
      if (env.TOTAL_EDGE_KEY) headers.set('x-total-edge',env.TOTAL_EDGE_KEY);
      const session = (h.get('cookie') || '').match(/(?:^|;\s*)(sesion=[^;]+)/);
      if (session) headers.set('cookie',session[1]);
      if (post) {
        headers.set('origin',origin);
        headers.set('sec-fetch-site','same-origin');
      }
      const upstream = await fetch(origin + path + u.search, {
        method:request.method, headers, redirect:'manual', cache:'no-store',
        body:post ? request.body : undefined
      });
      const out = new Response(upstream.body,upstream);
      if (out.headers.has('location')) {
        const target = new URL(out.headers.get('location'),origin+path);
        if (target.origin !== origin || target.pathname !== '/') return deny(502);
        out.headers.set('location','/');
      }
      out.headers.set('Cache-Control','private, no-store');
      return out;
    } catch { return deny(502); }
  }
};
