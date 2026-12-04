import { describe, expect, it } from 'vitest';
import { db } from '../src/config/db';
import { api, staffAgent } from './helpers';

describe('SEO portal and public blogs', () => {
  it('lets seo_manager manage blogs and hides drafts from the public', async () => {
    const { agent } = await staffAgent('seo_manager');
    const created = await agent
      .post('/api/v1/seo/blogs')
      .send({
        slug: `guide-${Date.now()}`,
        title: 'Personal loan guide',
        excerpt: 'How to compare offers',
        body: '## Steps\n\n1. Check eligibility\n2. Compare APR',
        status: 'draft',
      })
      .expect(201);
    const id = created.body.data.id as string;
    const slug = created.body.data.slug as string;

    await api().get(`/api/v1/blogs/${slug}`).expect(404);

    await agent
      .put(`/api/v1/seo/blogs/${id}`)
      .send({
        slug,
        title: 'Personal loan guide',
        excerpt: 'How to compare offers',
        body: '## Steps\n\nPublished body',
        status: 'published',
        metaTitle: 'Personal loan guide | DeepFinServ',
        metaDescription: 'Compare personal loan offers',
      })
      .expect(200);

    const pub = await api().get(`/api/v1/blogs/${slug}`).expect(200);
    expect(pub.body.data.title).toBe('Personal loan guide');
    expect(pub.body.data.body).toContain('Published body');

    const list = await api().get('/api/v1/blogs').expect(200);
    expect(list.body.data.some((b: { id: string }) => b.id === id)).toBe(true);

    await agent.delete(`/api/v1/seo/blogs/${id}`).expect(204);
  });

  it('blocks agents from the SEO API and blocks seo_manager from admin lender writes', async () => {
    const agentUser = await staffAgent('agent');
    await agentUser.agent.get('/api/v1/seo/summary').expect(403);

    const seo = await staffAgent('seo_manager');
    await seo.agent
      .post('/api/v1/admin/lenders')
      .send({
        name: 'Blocked Bank',
        lenderType: 'private_bank',
        regulator: 'RBI',
        active: true,
      })
      .expect(403);
  });

  it('upserts page SEO and serves it publicly', async () => {
    const { agent } = await staffAgent('seo_manager');
    await agent
      .put('/api/v1/seo/pages')
      .send({
        path: '/about',
        metaTitle: 'About us override',
        metaDescription: 'Custom about description',
        noindex: false,
      })
      .expect(200);

    const all = await api().get('/api/v1/page-seo').expect(200);
    expect(all.body.data['/about'].metaTitle).toBe('About us override');
    expect(await db('audit_log').where({ action: 'upsert', entity: 'page_seo' }).first()).toBeTruthy();
  });

  it('keeps draft page documents off the public site until publish', async () => {
    const { agent } = await staffAgent('seo_manager');
    const before = await api().get('/api/v1/page-content').expect(200);
    const prevH1 = before.body.data['/']?.document?.onPage?.h1 as string;

    const docRes = await agent.get('/api/v1/seo/pages/document').query({ path: '/' }).expect(200);
    const draft = structuredClone(docRes.body.data.draft);
    draft.onPage.h1 = `Draft home H1 ${Date.now()}`;

    await agent.put('/api/v1/seo/pages/document').send({ path: '/', document: draft }).expect(200);

    const mid = await api().get('/api/v1/page-content').expect(200);
    expect(mid.body.data['/'].document.onPage.h1).toBe(prevH1);
    expect(mid.body.data['/'].document.onPage.h1).not.toBe(draft.onPage.h1);

    await agent.post('/api/v1/seo/pages/publish').send({ path: '/' }).expect(200);

    const after = await api().get('/api/v1/page-content').expect(200);
    expect(after.body.data['/'].document.onPage.h1).toBe(draft.onPage.h1);
    expect(after.body.data['/'].publishedAt).toBeTruthy();

    const seo = await api().get('/api/v1/page-seo').expect(200);
    expect(seo.body.data['/'].metaTitle).toBeTruthy();

    await agent.get('/api/v1/seo/pages/document').query({ path: '/not-a-real-path' }).expect(404);
  });

  it('blocks agents from page document edits', async () => {
    const { agent } = await staffAgent('agent');
    await agent.get('/api/v1/seo/pages/document').query({ path: '/' }).expect(403);
    await agent.post('/api/v1/seo/pages/publish').send({ path: '/' }).expect(403);
  });

  it('creates, drafts, publishes and exposes SEO landing pages publicly', async () => {
    const { agent } = await staffAgent('seo_manager');
    const products = await agent.get('/api/v1/seo/products').expect(200);
    const productId = products.body.data[0].id as string;
    const states = await agent.get('/api/v1/seo/locations/states').expect(200);
    const stateId = states.body.data[0].id as string;
    const cities = await agent.get(`/api/v1/seo/locations/cities/${stateId}`).expect(200);
    const cityId = cities.body.data[0].id as string;
    const productSlug = products.body.data[0].slug as string;
    const stateSlug = states.body.data[0].slug as string;
    const citySlug = cities.body.data[0].slug as string;
    const path = `${productSlug}/${stateSlug}/${citySlug}-t${Date.now().toString(36)}`;

    const bodyHtml = `<p>${'Local lending guidance for borrowers in this city. '.repeat(12)}</p>`;
    const created = await agent
      .post('/api/v1/seo/landings')
      .send({
        productId,
        stateId,
        cityId,
        heading: 'Test landing page',
        path,
        shortDescription: '<p>Short</p>',
        mainDescription: bodyHtml,
        subDescription: '',
        metaTitle: 'Test landing meta title for SEO checks here',
        metaDescription:
          'A sufficiently long meta description for this test landing page covering local loan help and process.',
        status: 'draft',
        faqs: [{ question: 'Is this free?', answer: 'Yes for borrowers.' }],
        robotsIndex: true,
        robotsFollow: true,
      })
      .expect(201);

    const id = created.body.data.id as string;
    await api().get('/api/v1/seo-landings/by-path').query({ path }).expect(404);

    await agent.patch(`/api/v1/seo/landings/${id}/status`).send({ status: 'published' }).expect(200);
    const pub = await api().get('/api/v1/seo-landings/by-path').query({ path }).expect(200);
    expect(pub.body.data.heading).toBe('Test landing page');
    expect(pub.body.data.mainDescription).not.toContain('<script');

    const list = await api().get('/api/v1/seo-landings').expect(200);
    expect(list.body.data.some((r: { path: string }) => r.path === path)).toBe(true);

    await agent.delete(`/api/v1/seo/landings/${id}`).expect(204);
  });

  it('blocks agents from landing APIs and strips script tags', async () => {
    const agentUser = await staffAgent('agent');
    await agentUser.agent.get('/api/v1/seo/landings').expect(403);

    const { agent } = await staffAgent('seo_manager');
    const products = await agent.get('/api/v1/seo/products').expect(200);
    const productId = products.body.data[0].id as string;
    const slug = products.body.data[0].slug as string;
    const path = `${slug}/sanitize-${Date.now().toString(36)}`;
    const created = await agent
      .post('/api/v1/seo/landings')
      .send({
        productId,
        heading: 'Sanitize test page',
        path,
        mainDescription:
          '<p>Safe</p><script>alert(1)</script><a href="//evil.example/p">link</a><img onerror="alert(2)" src="http://bad/x.png">',
        metaTitle: 'Sanitize test meta title long enough',
        metaDescription:
          'Sanitize test meta description that is long enough to satisfy soft SEO length guidance for pages.',
        status: 'published',
        robotsIndex: true,
        robotsFollow: true,
        internalLinks: [{ label: 'Home loans', href: '/loans/home-loan', sortOrder: 0 }],
      })
      .expect(201);
    expect(created.body.data.mainDescription).not.toContain('script');
    expect(created.body.data.mainDescription).not.toContain('//evil.example');
    expect(created.body.data.mainDescription).not.toContain('onerror');
    expect(created.body.data.mainDescription).not.toContain('http://bad');

    const dup = await agent
      .post(`/api/v1/seo/landings/${created.body.data.id}/duplicate`)
      .send({})
      .expect(201);
    expect(dup.body.data.internalLinks).toHaveLength(1);
    expect(dup.body.data.internalLinks[0].href).toBe('/loans/home-loan');

    await agent.get('/api/v1/seo/landings?page=abc').expect(422);
    await agent.get('/api/v1/seo/pages/document').expect(422);
    await agent.get('/api/v1/seo/landings/not-a-uuid').expect(404);
    await agent.get('/api/v1/seo/blogs/not-a-uuid').expect(404);

    await agent.delete(`/api/v1/seo/landings/${dup.body.data.id}`).expect(204);
    await agent.delete(`/api/v1/seo/landings/${created.body.data.id}`).expect(204);
  });
});
